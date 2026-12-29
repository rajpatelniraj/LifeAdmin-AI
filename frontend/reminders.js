'use strict';
(()=>{
 const panel=$('reminders'),list=$('agenda'),toggle=$('alerts'),info=$('alertInfo');
 const enabled=()=>localStorage.getItem(accountName+'-life-alert')==='yes' &&
   'Notification' in window && Notification.permission==='granted';
 let version,requestId=0;
 function display(){
   toggle.textContent=enabled()?'ब्राउज़र अलर्ट बंद करें':'ब्राउज़र अलर्ट चालू करें';
   info.textContent=enabled()?'टैब खुला रखें। एक दिन में एक अलर्ट मिलेगा।':'ब्राउज़र अलर्ट बंद हैं।';
 }
 function notify(r){
   if(!enabled()||!r.ready||!r.items.length||localStorage.getItem(accountName+'-life-day')===r.day)return;
   try{
     new Notification('LifeAdmin • आज की कार्यसूची',{
       body:r.items.length+' काम की तारीखें जाँचें।',tag:'life-'+r.day});
     localStorage.setItem(accountName+'-life-day',r.day);
   }catch{info.textContent='इस ब्राउज़र में अलर्ट उपलब्ध नहीं हैं। डैशबोर्ड देखें।'}
 }
 async function refresh(){
   const id=++requestId;
   panel.hidden=demo||revision===null;
   if(panel.hidden)return;
   try{
     const response=await fetch('/api/reminders');
     if(!response.ok)throw Error();
     const r=await response.json();
     if(id!==requestId||demo)return;
     const status={waiting:'प्रतीक्षा',attempted:'भेजने का प्रयास हुआ, पुष्टि बाकी',sent:'SMTP ने स्वीकार किया',failed:'भेजने की पुष्टि नहीं मिली'};
     $('mailState').textContent=fmt(r.day)+' • '+r.time+' IST • ईमेल '+(r.mode==='off'?'बंद':r.mode==='invalid'?'सेटिंग जाँचें':status[r.status]);
     list.replaceChildren();
     if(!r.items.length)el(list,'p','कोई पिछला या अगले सात दिनों तक का काम बाकी नहीं है।');
     for(const item of r.items){
       const line=el(list,'div','',item.days<=0?'urgent':'');
       el(line,'b',item.label);
       el(line,'span',item.name+' · '+item.kind+' · '+fmt(item.date));
     }
     notify(r);
   }catch{
     if(id===requestId){list.replaceChildren();$('mailState').textContent='सर्वर से रिमाइंडर नहीं मिले।'}
   }
 }
 toggle.onclick=async()=>{
   if(enabled())localStorage.removeItem(accountName+'-life-alert');
   else{
     if(!('Notification' in window)||await Notification.requestPermission()!=='granted'){
       info.textContent='अलर्ट के लिए ब्राउज़र की अनुमति चाहिए।';return;
     }
     localStorage.setItem(accountName+'-life-alert','yes');
   }
   display();refresh();
 };
 function update(){
   const value=demo+'-'+revision;
   if(version!==value){version=value;refresh()}
 }
 document.addEventListener('life-render',update);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 display();update();setInterval(refresh,60000);
})();

'use strict';
(()=>{
 const box=$('report'), status=$('feedback'), button=$('analyze');
 const token=()=>JSON.stringify([today(),revision,demo,rows()]);
 let current=null;
 function check(){
   if(current!==null && current!==token()){
     current=null;box.hidden=true;box.replaceChildren();
     status.textContent='सूची या दिन बदल गया है। फिर से रिपोर्ट बनाएँ।';
   }
 }
 document.addEventListener('life-render',check);
 setInterval(check,60000);
 function draw(r,list){
   box.replaceChildren();
   const label=i=>[list[i].name,list[i].vendor,amt(list[i].amount),fmt(list[i].date),list[i].state==='done'?'पूरा':'बाकी'].filter(Boolean).join(' · ');
   const d=r.deadlines,w=r.warranties;
   const stats=el(box,'div','','stats');
   for(const [text,n] of [['तारीख बीती',d.past.length],['आज',d.today.length],['अगले ७ दिन',d.week.length],['८ से ३० दिन',d.month.length],['३० दिन के बाद',d.later.length]]){
     const item=el(stats,'div',text);el(item,'b',n);
   }
   el(box,'h3','पहले ये काम देखें');
   if(!r.actions.length)el(box,'p','कोई पिछला या अगले ३० दिन का काम और कोई मिलती भुगतान एंट्री नहीं मिली।');
   for(const a of r.actions){
     const task=el(box,'div','','task');
     el(task,'b',a.reason);
     for(const i of a.ids){
       const line=el(task,'div','','row');
       el(line,'span',label(i));
       el(line,'button','खोलें').onclick=()=>{check();if(current&&!busy)formAt(i)};
     }
   }
   el(box,'h3','भुगतान की जाँच');
   el(box,'div',r.payments.length?'मिलती एंट्रियाँ दोहरे भुगतान का प्रमाण नहीं हैं।':'कोई मिलती भुगतान एंट्री नहीं मिली।');
   for(const g of r.payments)el(box,'div',list[g.ids[0]].name+' • '+g.ids.length+' एंट्री में से '+g.done+' पूरी चिह्नित');
   el(box,'h3','वारंटी');
   el(box,'div','तारीख बीती '+w.past.length+' · आज '+w.today.length+' · अगले ३० दिन '+(w.week.length+w.month.length)+' · बाद में '+w.later.length);
   el(box,'h3','रिकॉर्ड के प्रकार');
   el(box,'div',Object.entries(r.documents.counts).map(([k,v])=>k+' '+v).join(' · ')||'सूची खाली है।');
   for(const [i,k] of Object.entries(r.documents.hints)){
     const line=el(box,'div','','row');
     el(line,'span',list[i].name+' • क्या इसका प्रकार “'+k+'” है?');
     el(line,'button','प्रकार देखें').onclick=()=>{check();if(current&&!busy)formAt(+i)};
   }
   const bar=el(box,'div','','row controls');
   el(bar,'button','रिपोर्ट डाउनलोड करें').onclick=()=>{
     check();if(!current)return;
     const copy=box.cloneNode(true);
     copy.querySelectorAll('button').forEach(x=>x.remove());
     copy.querySelectorAll('.stats b').forEach(x=>x.prepend(' '));
     copy.querySelectorAll('div,h3,b').forEach(x=>x.append('\n'));
     download('LifeAdmin-'+r.today+'.txt',status.textContent+'\n'+copy.textContent,'text/plain');
   };
   el(bar,'button','बंद करें').onclick=()=>{box.hidden=true;status.textContent='';current=null};
   box.hidden=false;
 }
 button.onclick=async()=>{
   if(busy||(!demo&&revision===null)){status.textContent='पहले सूची लोड करें।';return}
   button.disabled=true;box.hidden=true;current=token();
   const list=rows().map(clean);
   status.textContent='जाँच चल रही है…';
   try{
     const res=await fetch('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({records:list})});
     if(!res.ok)throw Error();
     const r=await res.json();
     check();if(!current)return;
     status.textContent=(demo?'अभ्यास':'मेरे रिकॉर्ड')+' • '+fmt(r.today)+' IST • '+list.length+' रिकॉर्ड';
     draw(r,list);
   }catch{status.textContent='रिपोर्ट नहीं बन पाई। स्थानीय सर्वर जाँचें।'}
   finally{button.disabled=false}
 };
})();

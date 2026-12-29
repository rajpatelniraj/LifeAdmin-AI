'use strict';
(()=>{
 const info=$('scanInfo'),file=$('upload'),button=$('scan');
 let job;
 function reset(){
   job?.abort();job=null;button.disabled=false;info.textContent='';
 }
 document.addEventListener('reset-reader',()=>{
   reset();file.value='';$('page').value=1;$('force').checked=false;
 });
 file.onchange=()=>{reset();$('page').value=1};
 $('page').oninput=$('force').onchange=reset;
 button.onclick=async()=>{
   const input=file.files[0],page=Number($('page').value);
   if(!input||input.size>8388608||!input.size){info.textContent='8 MB तक की फ़ाइल चुनें।';return}
   if(!Number.isSafeInteger(page)||page<1){info.textContent='सही पन्ना चुनें।';return}
   if((editing>=0||$('source').value||Object.values(record()).some((x,i)=>![2,5].includes(i)&&x)) &&
     !confirm('फ़ाइल पढ़ने पर फ़ॉर्म की मौजूदा जानकारी बदलेगी। आगे बढ़ें?'))return;
   const task=job=new AbortController();
   const before=JSON.stringify([record(),$('source').value]);
   button.disabled=true;info.textContent='स्थानीय सर्वर पर पढ़ रहे हैं…';
   try{
     const res=await fetch('/api/scan?page='+page+'&force='+$('force').checked,{
       method:'POST',headers:{'Content-Type':'application/octet-stream'},body:input,signal:task.signal});
     const result=await res.json();
     if(job!==task)return;
     if(!res.ok){info.textContent=result.detail||'फ़ाइल जाँचें।';return}
     if(before!==JSON.stringify([record(),$('source').value])){
       info.textContent='फ़ॉर्म बदल गया। दोबारा पढ़ें।';return;
     }
     $('name').value=$('vendor').value='';
     $('source').value=result.text;
     $('extract').onclick();
     info.textContent=result.method+' · पन्ना '+page+' / '+result.pages+
       (result.truncated?' · सिर्फ़ पहले 6000 अक्षर':'')+
       (result.method==='OCR · eng'?' · हिंदी के लिए hin डेटा जोड़ें।':'');
   }catch{if(job===task)info.textContent='स्थानीय सर्वर से कनेक्शन जाँचें।'}
   finally{if(job===task){job=null;button.disabled=false}}
 };
})();

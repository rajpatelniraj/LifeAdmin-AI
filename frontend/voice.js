'use strict';
(()=>{
 const input=$('command'),lang=$('language'),out=$('voiceResult');
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 const synth=window.speechSynthesis;
 const locale=()=>lang.value==='en-IN'?'en-IN':'hi-IN';
 let mic=null,utterance=null,previous;
 const say=text=>out.textContent=text;
 function stop(){
   const old=mic;mic=null;old?.abort();
   utterance=null;synth?.cancel();
   $('mic').textContent='माइक चालू करें';
 }
 function examples(){
   stop();say('');
   $('example').textContent={
     'hi-IN':'“बिजली बिल 1250 रुपये कल जोड़ो”  ·  “आज के बिल दिखाओ”',
     'en-IN':'“Add electricity bill 1250 rupees tomorrow”  ·  “Show overdue bills”',
     'bho-IN':'“काल्ह बिजली बिल 1250 रुपइया जोड़ दीं”  ·  “हमार बिल देखाईं”'
   }[lang.value];
   if(!Speech)say('इस ब्राउज़र में माइक से पहचान उपलब्ध नहीं है। कमांड टाइप करें।');
 }
 lang.onchange=examples;examples();
 $('silence').onclick=()=>{stop();say('रोक दिया।')};
 $('mic').onclick=()=>{
   if(!Speech){say('कमांड टाइप करें या माइक्रोफ़ोन समर्थित ब्राउज़र खोलें।');return}
   if(mic){stop();say('सुनना बंद किया।');return}
   stop();
   try{
     const session=mic=new Speech();
     session.lang=locale();session.continuous=false;session.interimResults=false;
     session.onresult=e=>{
       if(mic!==session)return;
       input.value=e.results[0][0].transcript.slice(0,240);
       stop();say('सुने गए शब्द जाँचें। सही हों तो कमांड चलाएँ।');
     };
     session.onerror=()=>{if(mic===session){stop();say('माइक की अनुमति या कनेक्शन जाँचें। आप टाइप भी कर सकते हैं।')}};
     session.onend=()=>{if(mic===session){mic=null;$('mic').textContent='माइक चालू करें';say('कुछ सुनाई नहीं दिया। फिर बोलें।')}};
     input.value='';session.start();$('mic').textContent='माइक बंद करें';say('सुन रहा हूँ…');
   }catch{stop();say('माइक शुरू नहीं हुआ। कमांड लिखें।')}
 };
 input.oninput=()=>{if(mic)stop()};
 function read(){
   stop();
   const tasks=rows().filter(x=>x.state==='open'&&days(x)<=7).sort((a,b)=>days(a)-days(b));
   const en=lang.value==='en-IN',bho=lang.value==='bho-IN';
   const lines=tasks.slice(0,5).map(x=>{
     const n=days(x);
     const when=en?(n<0?-n+' days overdue':n===0?'today':'in '+n+' days'):
       bho?(n<0?-n+' दिन बीत गइल':n===0?'आज बा':n+' दिन बाद बा'):
       (n<0?-n+' दिन बीत गए':n===0?'आज':n+' दिन बाद');
     return x.name+', '+when;
   });
   const text=(demo?(en?'Practice. ':'अभ्यास। '):'')+(lines.length?lines.join('. '):
     en?'No reminders for now.':bho?'अभी कवनो काम बाकी नइखे।':'अभी कोई रिमाइंडर नहीं है।');
   say(text+(tasks.length>5?' • पहले 5 काम दिखाए गए।':''));
   const unavailable=()=>say(text+' • आवाज़ उपलब्ध नहीं है।');
   if(!synth||!window.SpeechSynthesisUtterance){unavailable();return}
   const u=utterance=new SpeechSynthesisUtterance(text);
   u.lang=locale();u.rate=.95;
   const voice=synth.getVoices().find(x=>x.localService&&x.lang.replace('_','-')===u.lang);
   if(voice)u.voice=voice;
   u.onerror=()=>{if(utterance===u)unavailable()};
   try{synth.speak(u)}catch{unavailable()}
 }
 $('listen').onclick=read;
 $('commandForm').onsubmit=e=>{
   e.preventDefault();stop();
   if(busy||(!demo&&revision===null)){say('सूची लोड होने दें।');return}
   const cmd=parseCommand(input.value,today());
   if(!cmd){say('ऊपर दिए उदाहरण की तरह कमांड लिखें।');return}
   if(cmd.action==='read'){read();return}
   if(cmd.action==='find'){
     $('search').value=cmd.query;filter='all';render();
     say('खोज परिणाम • '+$('count').textContent);$('title').scrollIntoView({block:'center'});return;
   }
   if((editing>=0||$('source').value||['name','vendor','date','amount'].some(k=>$(k).value))&&
      !confirm('मौजूदा फ़ॉर्म हटाकर नया ड्राफ्ट खोलें?'))return;
   formAt(-1);
   $('name').value=cmd.name;$('amount').value=cmd.amount;$('date').value=cmd.date;
   const kind=[1,2,4,0,3].find(i=>aliases[i].test(cmd.name));
   $('kind').value=kinds[kind??3];$('form').oninput();
   $('heading').textContent=(demo?'अभ्यास • ':'')+'ड्राफ्ट जाँचें और सेव करें';
   say('नाम, रकम, प्रकार और तारीख मिलाएँ। रिकॉर्ड अभी सेव नहीं हुआ है।');
 };
 document.addEventListener('life-render',()=>{
   const state=String(demo)+revision;
   if(previous!==state){stop();input.value='';say('');previous=state}
 });
 window.addEventListener('pagehide',stop);
})();

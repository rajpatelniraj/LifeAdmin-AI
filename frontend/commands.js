'use strict';
// Pure parser. Commands never write to storage.
function parseCommand(raw, base){
 let text=raw.normalize('NFC').replace(/़/g,'').replace(/[०-९]/g,c=>c.charCodeAt(0)-2406)
   .replace(/\s+/g,' ').trim().replace(/[।.!?]+$/,'').toLowerCase();
 const add=/\b(?:add|create|jodo|jodiye)\b|जोडीं|जोडें|जोडो|जोडना|जोड\s+दीं|जोड\s+द|जोड|दर्ज करो|लिख ल|बना दो/g;
 const find=/\b(?:show|find|search|dikhao|dikhawa)\b|देखाईं|दिखाईं?|दिखाओ|दिखाव|दिखा द|दिखाएँ|खोजो|खोजीं|बताओ/g;
 if(!text||/हटाओ|मिटाओ|डिलीट|\b(?:delete|pay|remove|cancel)\b/.test(text))return null;
 if(/सुनाओ|सुनाईं?|पढ़ो|पढो|सुना द|\b(?:read|speak|sunao)\b/.test(text))return {action:'read'};
 if(!text.match(add)){
   if(!text.match(find)&&!/(?:overdue|बकाया|बाकी|आज|today)/.test(text))return null;
   const query=text.replace(find,' ').replace(/बकाया|तारीख बीती/g,'overdue')
    .replace(/हमार|सभी|सभे?|वाले|वाला|बिलवा|खातिर|\b(?:for|due|please)\b/g,x=>x==='बिलवा'?'बिल':' ')
    .replace(/अगिला|आने वाले/g,'अगले').replace(/सात|seven/g,'7')
    .replace(/दिनन/g,'दिन').replace(/\s+/g,' ').trim();
   return {action:'find',query};
 }
 text=text.replace(add,' ').replace(/\s+/g,' ').trim();
 let date='',amount='';
 const relative=text.match(/आज|काल्हि?|कल|\b(?:today|tomorrow|kal|aaj)\b/);
 const numeric=text.match(/\b(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})\b/);
 const months=['january जनवरी','february फरवरी','march मार्च','april अप्रैल','may मई','june जून','july जुलाई','august अगस्त','september सितंबर सितम्बर','october अक्टूबर','november नवंबर नवम्बर','december दिसंबर दिसम्बर'];
 const named=text.match(/(?:^|\s)(\d{1,2})\s+([a-z\u0900-\u097f]+)\s+(\d{4})\b/);
 const month=named?months.findIndex(x=>x.split(' ').includes(named[2]))+1:0;
 if(numeric||month){
   let [d,m,y]=numeric?numeric.slice(1):[named[1],String(month),named[3]];
   if(d.length===4)[y,d]=[d,y];
   const candidate=[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-');
   if(/^\d{4}-\d{2}-\d{2}$/.test(candidate)&&+y>=1900&&+y<=2200&&
     Number.isFinite(Date.parse(candidate))&&new Date(candidate).toISOString().startsWith(candidate))date=candidate;
   text=text.replace((numeric||named)[0],' ');
 }else if(relative){
   date=/आज|today|aaj/.test(relative[0])?base:new Date(Date.parse(base)+86400000).toISOString().slice(0,10);
   text=text.replace(relative[0],' ');
 }
 const price=text.match(/(?:₹|rs\.?|inr|राशि|रकम|amount)\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])|([\d,]+(?:\.\d{1,2})?)\s*(?:रुपये|रुपए|रुपया|रुपइया|rupees?|rupaye|rs\b)/);
 if(price){
   const n=(price[1]||price[2]).replaceAll(',','');
   if(n&&Number(n)<=1e9)amount=n;
   text=text.replace(price[0],' ');
 }
 const name=text.replace(/\b(?:due date|due|for|on|a|please|by)\b|तारीख|देय|(?:^|\s)(?:का|की|के|को|में|तक|बा|द|एक)(?=\s|$)/g,' ').replace(/\s+/g,' ').trim();
 return {action:'add',name:name.slice(0,70),date,amount};
}
if(typeof module!=='undefined')module.exports=parseCommand;

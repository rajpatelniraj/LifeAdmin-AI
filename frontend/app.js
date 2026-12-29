
'use strict';
const $=id=>document.getElementById(id),day=86400000;
const iso=ms=>new Date(ms).toISOString().slice(0,10),today=()=>iso(Date.now()+19800000);
const shift=(d,n)=>iso(Date.parse(d)+day*n),fmt=d=>d.split('-').reverse().join('/');
const amt=x=>x===''?'':'₹'+Number(x).toLocaleString('en-IN',{maximumFractionDigits:2});
const norm=s=>s.toLowerCase().normalize('NFC').replace(/़/g,'').replace(/\s+/g,' ').trim();
const kinds=Array.from($('kind').options,o=>o.value);
const aliases=[/बिल|\bbills?\b|bijli|बिजली/i,/वारंटी|वारन्टी|warrant(y|ies)|guarantee/i,/बीमा|इंश्योरेंस|insurance|policy|premium/i,/दस्तावेज|document|passport|license|licence|पासपोर्ट/i,/सदस्यता|subscription|membership/i];
const fields=['name','vendor','kind','amount','date','state'];
let data=[],demo=false,editing=-1,filter='all',revision=null,busy=false,selected=null;
let examples;
function exampleData(){
 return [['बिजली बिल','ऊर्जा सेवा',0,'1250',3,'open'],['फ्रिज की वारंटी','घर स्टोर',1,'',19,'open'],['स्कूटर बीमा','सुरक्षा बीमा',2,'2100',-2,'open'],['इंटरनेट बिल','नेट सेवा',0,'599',-5,'done'],['इंटरनेट बिल','नेट सेवा',0,'599',-5,'done']].map(([name,vendor,k,amount,n,state])=>({name,vendor,kind:kinds[k],amount,date:shift(today(),n),state}));
}
const rows=()=>demo?examples:data;
const days=r=>(Date.parse(r.date)-Date.parse(today()))/day;
const record=()=>Object.fromEntries(fields.map(k=>[k,$(k).value.trim()]));
function valid(r){
 return r&&fields.every(k=>typeof r[k]==='string')&&r.name.trim()&&r.name.length<=70&&r.vendor.length<=60&&kinds.includes(r.kind)&&
 (r.amount===''||(/^\d{1,11}(\.\d{1,2})?$/.test(r.amount)&&Number(r.amount)<=1e9))&&
 /^\d{4}-\d{2}-\d{2}$/.test(r.date)&&r.date>='1900-01-01'&&r.date<='2200-12-31'&&Number.isFinite(Date.parse(r.date))&&iso(Date.parse(r.date))===r.date&&['open','done'].includes(r.state);
}
function duplicate(r,i){
 return Number(r.amount)>0&&rows().some((x,j)=>i!==j&&x.date===r.date&&+x.amount===+r.amount&&x.kind===r.kind&&norm(x.vendor||x.name)===norm(r.vendor||r.name));
}
function message(t){$('note').textContent=t}
const clean=r=>Object.fromEntries(fields.map(k=>[k,r[k]]));
async function request(method='GET',path='records',body){
 if(busy)return false;
 if(method!=='GET'&&revision===null){message('पहले सूची फिर लाएँ।');return false}
 busy=true;
 const controls=[...document.querySelectorAll('button,input,select,textarea')].filter(c=>!c.disabled);
 controls.forEach(c=>c.disabled=true);
 try{
  const response=await fetch('/api/'+path+(method==='GET'?'':'?revision='+revision),{
   method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  if(!response.ok){
   const info=await response.json().catch(()=>({}));
   if(response.status===409)throw Error('दूसरे टैब से सूची बदल गई है। आपके बदलाव सेव नहीं हुए। सूची फिर लाएँ और दोबारा कोशिश करें।');
   if(info.detail==='limit')throw Error('अधिकतम 3000 रिकॉर्ड रख सकते हैं।');
   throw Error('रिकॉर्ड सेव नहीं हुआ। जानकारी जाँचें और सूची फिर लाएँ।');
  }
  const out=await response.json();
  data=out.records;revision=out.revision;
  $('db').textContent='● SQLite जुड़ा है • '+data.length+' रिकॉर्ड';
  message(method==='GET'?'सूची अपडेट हुई।':path==='import'?out.added+' रिकॉर्ड जोड़े गए।':'बदलाव सेव हो गए।');
  return true;
 }catch(e){
  if(e instanceof TypeError)$('db').textContent='कनेक्शन नहीं मिला';
  message(e instanceof TypeError?'Start.bat चलाएँ और सूची फिर लाएँ।':e.message);
  $('note').scrollIntoView({block:'center'});return false;
 }finally{
  controls.forEach(c=>c.disabled=false);busy=false;
 }
}
async function reloadList(){
 if(await request()){demo=false;resetView()}
}
$('sync').onclick=()=>{if(editing<0||confirm('फॉर्म में अधूरे बदलाव हटेंगे। सूची फिर लाएँ?'))reloadList()};
function clearForm(){
 document.dispatchEvent(new Event("reset-reader"));
 editing=-1;$('form').reset();$('heading').textContent='नया रिकॉर्ड';$('warning').textContent=$('source').value=$('found').textContent='';
}
function formAt(i){
 clearForm();editing=i;
 if(i>=0){fields.forEach(k=>$(k).value=rows()[i][k]);$('heading').textContent='रिकॉर्ड सुधारें'}
 $('edit').scrollIntoView({block:'center'});$('name').focus();
}
function matches(r){
 let q=norm($('search').value);
 if(!q)return true;
 const d=days(r);
 const when=q.match(/(?:अगले|अगला|next|agle)?\s*(\d{1,3})\s*(?:दिन|days?|din)/);
 if(when){if(r.state==='done'||d<0||d>+when[1])return false;q=q.replace(when[0],'')}
 if(/आज|today/.test(q)){if(d!==0)return false;q=q.replace(/आज|today/g,'')}
 if(/बीती|overdue|late/.test(q)){if(d>=0||r.state==='done')return false;q=q.replace(/बीती|overdue|late/g,'')}
 const corpus=norm([r.name,r.vendor,r.kind,r.date,fmt(r.date),r.amount,r.state==='done'?'paid पूरा भुगतान':'बाकी pending'].join(' '));
 return q.split(/\s+/).filter(w=>!['मेरे','मेरी','का','की','के','में','दिखाओ','दिखाएँ','कौन','से','हैं','show','my','in','the','me','all',''].includes(w)).every(w=>corpus.includes(w)||aliases[kinds.indexOf(r.kind)].test(w));
}
function el(root,tag,text='',cls=''){const x=document.createElement(tag);x.className=cls;x.textContent=text;root.append(x);return x}
function render(){
 document.dispatchEvent(new Event("life-render"));
 const all=rows(),open=all.filter(r=>r.state==='open').sort((a,b)=>days(a)-days(b));
 const tests={late:r=>days(r)<0,soon:r=>days(r)>=0&&days(r)<=7,month:r=>days(r)>=0&&days(r)<=30};
 for(const [k,fn] of Object.entries(tests))$(k).textContent=open.filter(fn).length;
 $('today').textContent=fmt(today());$('next').textContent=open.length?'पहले देखें • '+open[0].name+' · '+fmt(open[0].date):'अभी कोई लंबित तारीख नहीं है।';
 $('title').textContent=demo?'अभ्यास के रिकॉर्ड':'मेरे रिकॉर्ड';$('demo').textContent=demo?'मेरे रिकॉर्ड पर लौटें':'उदाहरण देखें';
 $('heading').textContent=(demo?'अभ्यास • ':'')+(editing<0?'नया रिकॉर्ड':'रिकॉर्ड सुधारें');
 for(const id of ['mode','wipe','import','export'])$(id).disabled=demo;
 document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.filter===filter));
 $('list').replaceChildren();
 const sorted=all.map((r,i)=>({r,i})).filter(({r,i})=>matches(r)&&(filter==='all'||filter===r.state||(filter==='dup'&&duplicate(r,i))||(tests[filter]&&r.state==='open'&&tests[filter](r)))).sort((a,b)=>(a.r.state==='done')-(b.r.state==='done')||days(a.r)-days(b.r));
 $('count').textContent=sorted.length+' / '+all.length;$('empty').hidden=!!sorted.length;
 $('empty').textContent=all.length?'कोई मिलान नहीं। खोज या फ़िल्टर बदलें।':'पहला रिकॉर्ड जोड़ें या ऊपर उदाहरण देखें।';
 for(const {r,i} of sorted){
  const a=el($('list'),'article'),line=el(a,'div','','row'),n=days(r),done=r.state==='done';
  el(line,'h3',r.name);el(line,'span',done?'पूरा':n<0?-n+' दिन पहले':n===0?'आज':n+' दिन बाकी','tag '+(done?'':n<0?'late':n<=7?'soon':''));
  el(a,'p',[r.kind,r.vendor,fmt(r.date),amt(r.amount)].filter(Boolean).join(' • '));
  if(duplicate(r,i))el(a,'p','मिलती हुई एंट्री है। रसीद मिलाएँ। दोहरा भुगतान साबित नहीं हुआ है।','warning');
  const actions=el(a,'div','','row');
  function action(t,fn){el(actions,'button',t).onclick=fn}
  action(done?'फिर खोलें':'पूरा करें',async()=>{
    const state=done?'open':'done';
    if(demo)r.state=state;
    else if(!await request('PUT','records/'+r.id,{...clean(r),state}))return;
    if(editing===i)$('state').value=state;render();
  });
  action('बदलें',()=>formAt(i));action('कैलेंडर',()=>calendar(r));action('ईमेल',()=>{selected=r;$('why').selectedIndex=r.kind==='वारंटी'?1:r.kind==='बीमा'?2:0;draft();$('dialog').showModal()});
  action('हटाएँ',async()=>{if(confirm(r.name+' का रिकॉर्ड हटाएँ?')){
    if(demo)all.splice(i,1);else if(!await request('DELETE','records/'+r.id))return;
    clearForm();render();
  }});
 }
}
function resetView(){filter='all';$('search').value='';clearForm();render()}
$('demo').onclick=()=>{demo=!demo;if(demo)examples=exampleData();resetView();message(demo?'अभ्यास मोड • ये काल्पनिक रिकॉर्ड हैं। अपने रिकॉर्ड के लिए ऊपर वापस लौटें।':'अपने रिकॉर्ड खुले हैं।')};
$('new').onclick=()=>{if(demo){demo=false;resetView();message('अपने रिकॉर्ड खुले हैं।')}formAt(-1)};
$('cancel').onclick=()=>{clearForm();render()};
$('form').oninput=()=>{$('warning').textContent=duplicate(record(),editing)?'संभावित डुप्लिकेट • राशि, कंपनी या नाम, प्रकार और तारीख मिलते हैं।':''};
$('form').onsubmit=async e=>{
 e.preventDefault();const r=record();
 if(!valid(r)){$('warning').textContent='नाम, राशि और तारीख जाँचें।';return}
 if(duplicate(r,editing)&&!confirm('मिलता हुआ रिकॉर्ड पहले से है। फिर भी रखें?'))return;
 if(demo){
  if(editing<0)examples.push(r);else examples[editing]=r;
  message('अभ्यास मोड • डेटाबेस नहीं बदला।');
 }else if(!await request(editing<0?'POST':'PUT',editing<0?'records':'records/'+data[editing].id,r))return;
 resetView();$('title').scrollIntoView({block:'center'});
};
$('search').oninput=render;document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render()});
$('sample').onclick=()=>$('source').value='Bijli Bill\nAmount Due Rs 1250\nDue Date '+fmt(shift(today(),5));
$('extract').onclick=()=>{
 const text=norm($('source').value.replace(/[०-९]/g,c=>c.charCodeAt(0)-2406));
 const kind=[1,2,4,0,3].find(i=>aliases[i].test(text) || (i===0 && /invoice|amount due/.test(text)));
 const lines=$('source').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const vendor=lines.map(x=>x.match(/^(?:vendor|company|seller|कंपनी|विक्रेता)\s*[:=-]\s*(.+)/i)).find(Boolean);
 if(vendor&&!$('vendor').value)$('vendor').value=vendor[1].slice(0,60);
 const amount=text.match(/(?:amount due|total due|amount payable|कुल देय|देय राशि)\s*[:=]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])/i) || text.match(/(?:amount due|total due|bill amount|amount payable|grand total|\btotal|राशि|कुल देय|देय राशि|premium)\s*[:=]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])/i);
 const date=text.match(/(?:due date|valid (?:until|till|through)|expir(?:y|es)(?: date| on)?|renewal date|अंतिम तिथि|अंतिम तारीख|देय तिथि|समाप्ति तिथि)\s*[:=-]?\s*(\d{1,4})[.\/-](\d{1,2})[.\/-](\d{1,4})/);
 if(!text){$('found').textContent='पहले टेक्स्ट डालें।';return}
 let dayValue='';
 if(date){let [,d,m,y]=date;if(d.length===4)[d,y]=[y,d];dayValue=[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-')}
 $('date').value=dayValue;$('amount').value=amount?amount[1].replaceAll(',',''):'';
 $('kind').value=kinds[kind??3];
 if(!$('name').value)$('name').value=lines.find(x=>x.length<=70 && !/\d|[:@]/.test(x) && aliases.some(re=>re.test(x))) || $('kind').value;
 $('found').textContent='प्रकार, नाम, राशि और तारीख मूल से मिलाएँ। छूटी जानकारी खुद भरें।';$('form').oninput();
};
function download(name,text,type){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
function calendar(r){
 const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
 const value=r.date.replaceAll('-','');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//LifeAdmin//Hindi//IN','BEGIN:VEVENT','UID:'+Date.now()+'@lifeadmin.local','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+value,'DTEND;VALUE=DATE:'+shift(r.date,1).replaceAll('-',''),'SUMMARY:'+r.name.replace(/[\\,;]/g,'\\$&').replace(/[\r\n]/g,' '),'BEGIN:VALARM','TRIGGER:-P1D','ACTION:DISPLAY','DESCRIPTION:LifeAdmin reminder','END:VALARM','END:VEVENT','END:VCALENDAR',''];
 const fold=line=>{let s='',n=0;for(const c of line){const size=new TextEncoder().encode(c).length;if(n+size>74){s+='\r\n ';n=1}s+=c;n+=size}return s};
 download('LifeAdmin-'+value+'.ics',lines.map(fold).join('\r\n'),'text/calendar');
 message('ICS फ़ाइल अपने कैलेंडर में आयात करें। एक दिन पहले का अलर्ट जाँचें।');
}
function draft(){
 const r=selected;
 $('draft').value='विषय — '+$('why').value+' • '+r.name+'\n\nनमस्कार '+(r.vendor||'सेवा टीम')+',\n\n'+r.name+' के लिए मेरे रिकॉर्ड की तारीख '+fmt(r.date)+' है। '+(r.amount?'दर्ज राशि '+amt(r.amount)+' है। ':'')+['कृपया भुगतान की स्थिति जाँचें। यदि अतिरिक्त भुगतान प्राप्त हुआ हो तो रिफंड की प्रक्रिया और समय बताएं।','कृपया वारंटी के अंतर्गत मेरी समस्या [समस्या लिखें] की जाँच कर सेवा का समय और शिकायत संख्या भेजें।','कृपया नवीनीकरण की अंतिम तारीख, शुल्क और आवश्यक दस्तावेज़ बताएं।'][$('why').selectedIndex]+'\n\nधन्यवाद,\n[आपका नाम]';
 $('copied').textContent='';
}
$('why').onchange=draft;$('close').onclick=()=>$('dialog').close();
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('draft').value);$('copied').textContent='कॉपी हो गया।'}catch{$('draft').select();$('copied').textContent='टेक्स्ट चुन लिया है। अब कॉपी करें।'}};
$('txt').onclick=()=>download('LifeAdmin-draft.txt',$('draft').value,'text/plain;charset=utf-8');
$('export').onclick=()=>{
 if(revision===null){message('पहले सूची फिर लाएँ।');return}
 download('LifeAdmin-'+today()+'.json',JSON.stringify(data.map(clean),null,2),'application/json');
};
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{
 const file=$('file').files[0],mode=$('mode').value;$('file').value='';
 if(!file||demo||busy)return;
 try{
  if(file.size>3000000)throw Error();
  const batch=JSON.parse(await file.text());
  if(!Array.isArray(batch)||!batch.every(valid)||batch.length>3000)throw Error();
  if(demo||busy)return;
  const text=mode==='merge'?batch.length+' रिकॉर्ड जोड़ें? पूरी तरह समान एंट्री छोड़ दी जाएँगी।':'मौजूदा '+data.length+' रिकॉर्ड हटाकर बैकअप के '+batch.length+' रिकॉर्ड रखें?';
  if(confirm(text)&&await request('POST','import',{mode,records:batch.map(clean)}))resetView();
 }catch{message('सही LifeAdmin JSON बैकअप चुनें। अधिकतम 3 MB और 3000 रिकॉर्ड।')}
};
$('wipe').onclick=async()=>{
 if(!demo&&confirm('सभी '+data.length+' रिकॉर्ड हटाएँ? पहले बैकअप रख लें।')&&await request('POST','import',{mode:'replace',records:[]})){
  resetView();message('सभी रिकॉर्ड हट गए।');
 }
};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)render()});
render();reloadList();

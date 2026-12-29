'use strict';
const accountName=document.getElementById('accountName').textContent;
(()=>{
 const nativeFetch=window.fetch.bind(window);
 function leave(){document.body.replaceChildren();location.replace('/login')}
 window.fetch=async(url,options={})=>{
   if(typeof url!=='string'||!url.startsWith('/api/'))return nativeFetch(url,options);
   const headers=new Headers(options.headers);
   headers.set('X-LifeAdmin-User',accountName);
   const result=await nativeFetch(url,{...options,headers});
   if(result.status===401)leave();
   return result;
 };
 window.addEventListener('storage',e=>{if(e.key==='life-session')leave()});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 document.getElementById('logout').onclick=async()=>{
   try{
     const res=await fetch('/api/account/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
     if(!res.ok)throw Error();
     localStorage.setItem('life-session',Date.now());leave();
   }catch{alert('लॉगआउट की पुष्टि नहीं हुई। सर्वर जाँचें।')}
 };
})();

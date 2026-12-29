'use strict';
const $=id=>document.getElementById(id);
let registering=false;
$('switch').onclick=()=>{
 registering=!registering;
 $('repeat').hidden=!registering;
 $('again').required=registering;
 $('feedback').textContent=$('password').value=$('again').value='';
 $('password').autocomplete=registering?'new-password':'current-password';
 $('modeTitle').textContent=$('submit').textContent=registering?'खाता बनाएँ':'लॉगिन करें';
 $('switch').textContent=registering?'पहले से खाता है':'नया खाता बनाएँ';
};
$('signin').onsubmit=async e=>{
 e.preventDefault();
 const password=$('password').value,username=$('user').value;
 if(registering&&password!==$('again').value){$('feedback').textContent='दोनों पासवर्ड मिलाएँ।';return}
 $('submit').disabled=$('switch').disabled=true;
 try{
  const res=await fetch('/api/account/'+(registering?'register':'login'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
  if(res.ok){localStorage.setItem('life-session',Date.now());location.replace('/');return}
  $('feedback').textContent=({401:'यूज़रनेम या पासवर्ड जाँचें।',409:'यह नाम पहले से है। दूसरा नाम चुनें।',429:'पाँच मिनट बाद फिर कोशिश करें।'})[res.status]||'जानकारी जाँचें।';
 }catch{$('feedback').textContent='स्थानीय सर्वर से कनेक्शन जाँचें।'}
 finally{$('submit').disabled=$('switch').disabled=false}
};

// Shared across the three owner tools. No tokens or manuscript text in the activity record.
function protectSession(client,exit){
 const name='research.active.v1',limit=30*60000;
 let closing=false;
 function check(touch=false){
  if(closing)return;
  const now=Date.now();
  let last;
  try{last=Number(localStorage.getItem(name))}catch{return}
  if(last&&now-last>=limit){
   closing=true;
   document.documentElement.style.visibility='hidden';
   client.auth.signOut({scope:'local'}).catch(()=>{}).finally(()=>{
    localStorage.removeItem('gd.owner.v1');localStorage.removeItem(name);exit();
   });
  }else if(!last||touch&&now-last>5000)localStorage.setItem(name,String(now));
 }
 client.auth.onAuthStateChange((event)=>{
  if(event==='SIGNED_OUT'&&!closing){closing=true;localStorage.removeItem(name);exit()}
 });
 for(const evt of ['pointerdown','keydown','wheel','touchstart'])addEventListener(evt,e=>{if(e.isTrusted)check(true)},{passive:true});
 addEventListener('storage',e=>{if(e.key==='gd.owner.v1'&&!e.newValue&&!closing){closing=true;exit()}});
 addEventListener('pageshow',e=>{if(e.persisted)exit();else check()});
 document.addEventListener('visibilitychange',()=>check());
 setInterval(()=>check(),15000);
 check(true);
 return ()=>{check();return !closing};
}

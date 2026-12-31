import {problemGroups} from './problems.mjs?v=1';
import {kinds,texCards,findProof} from './extract.mjs?v=2';
import {mode,paragraphs} from './notes.mjs?v=2';
const $=id=>document.getElementById(id),el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n};
const row=(cls='')=>el('div','','row '+cls),chip=(txt,hot=false)=>el('span',txt,'chip'+(hot?' warm':''));
const button=(t,cb,css='')=>{const b=el('button',t,css);b.type='button';b.onclick=async()=>{b.disabled=true;try{await cb(b)}catch(e){notice(e.message)}finally{b.disabled=false}};return b};
const external=(t,url)=>{const a=el('a',t+' ↗');if(/^https:\/\/[^\s]+$/.test(url)){a.href=url;a.target='_blank';a.rel='noopener noreferrer'}return a};
const opt=(n,items)=>n.replaceChildren(...items.map(x=>Array.isArray(x)?new Option(x[1],x[0]):new Option(x,x)));
const localOnly=document.documentElement.dataset.mode==='local';
let dirty=false;
let timer;
function notice(t){$('notice').textContent=t;$('notice').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('notice').hidden=true,5500)}
function formula(value){
 const n=el('div','','prose');
 const parts=String(value||'').split(/((?<!\\)\$\$[\s\S]+?\$\$|(?<!\\)\$(?:\\\$|[^$])+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\])/g);
 for(const [i,t] of parts.entries()){
  if(i%2===0||t.length>1800){n.append(t);continue}
  const block=t.startsWith('$$')||t.startsWith('\\['),cut=block||t.startsWith('\\')?2:1,s=el('span');
  try{katex.render(t.slice(cut,-cut),s,{displayMode:block,trust:false,maxExpand:250,maxSize:12,throwOnError:true});n.append(s)}catch{n.append(t)}
 }
 return n
}
function details(label,content){
 const d=el('details');d.append(el('summary',label),content);return d
}
function graph(){
 const s=$('graph');
 function draw(tag,attrs,text){
  const e=document.createElementNS(s.namespaceURI,tag);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
  if(text)e.textContent=text;s.append(e)
 }
 const point=(i,r=145)=>[210+Math.sin(i*2*Math.PI/7)*r,195-Math.cos(i*2*Math.PI/7)*r];
 for(const r of [145,157])draw('circle',{cx:210,cy:195,r,fill:'none',stroke:'#b0c5b4','stroke-dasharray':'2 5'});
 for(let i=0;i<7;i++)for(let j=1;j<=3;j++){
  const [x,y]=point(i),[u,v]=point(i+j),angle=Math.atan2(v-y,u-x)*180/Math.PI;
  const color=j===1?'#155445':j===2?'#608d7e':'#b56b42';
  draw('line',{x1:x,y1:y,x2:u,y2:v,stroke:color,'stroke-width':j===1?2:1.4});
  draw('path',{d:'M-6 -4L5 0L-6 4Z',fill:color,transform:'translate('+(x*.19+u*.81)+' '+(y*.19+v*.81)+') rotate('+angle+')'});
 }
 for(let i=0;i<7;i++){
  const [x,y]=point(i),[a,b]=point(i,176);
  draw('circle',{cx:x,cy:y,r:8,fill:i?'#155445':'#b56239',stroke:'#fffefa','stroke-width':3});
  draw('text',{x:a,y:b+5,'font-family':'Georgia','font-size':18,'font-style':'italic',fill:'#20473b','text-anchor':'middle'},'v'+'₀₁₂₃₄₅₆'[i]);
 }
}
graph();
const states=['Interested','Working on','On hold','Partial progress','Solved'];
const problem=c=>['Problem','Question','Conjecture'].includes(c.kind);
const key=p=>String(p?.url||'').replace(/(arxiv\.org\/abs\/.+|hexagonmath\.org\/abs\/.+)v\d+$/i,'$1');
const arxiv=p=>p?.url?.match(/^https:\/\/(?:www\.)?arxiv\.org\/abs\/([\w./-]+)$/i)?.[1];
const meta=p=>p?.url?{url:p.url,title:p.title,authors:p.authors||[],source:p.source||''}:{};
const same=(a,b)=>key(a.paper)===key(b.paper)&&a.statement.trim()===b.statement.trim();
const pages=['Papers','Theorem shelf','Open problems','Starred','All cards','Research alerts'];
let imports=new Map(),verifiedForms=new Map();
function indexForms(rows,stored){
 const byId=new Map(stored.map(x=>[x.id,x.statement]));
 return new Map(rows.filter(r=>byId.has(r.card_id)).map(r=>[r.card_id,{statement:byId.get(r.card_id),family:r.family}]));
}
let inbox=[],scope='',target='';
let db,sessionUser,demo=false,library=[],cards=[],page=0,focus=null,candidates=[],editing=null,sources=[],aiReady=false,display=40;

$('guide').onclick=()=>$('info').showModal();
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
async function call(name,body){
 if(localOnly||demo)throw Error('Network disabled.');
 const {data,error}=await db.functions.invoke(name,{body});
 if(error||!data)throw Error('Connection failed. Check your sign-in and try again.');
 return data;
}
async function rows(table,col,desc){
 const result=[];
 for(let from=0;;from+=300){
  const {data,error}=await db.from(table).select('*').order(col,{ascending:!desc}).range(from,from+299);
  if(error)throw Error('Private library unavailable. Refresh or sign in again.');
  result.push(...data);
  if(data.length<300)return result;
 }
}
async function load(){
 const [refs,votes,stored]=await Promise.all([rows('gd_references','added_at',true),rows('gd_preferences','paper_id'),rows('ms_cards','updated_at',true)]);
 const map=new Map();
 for(const r of refs)map.set(key(r.paper),{...cleanPaper(r.paper),reference:true});
 for(const v of votes){
  if(!v.saved&&!v.vote)continue;
  const id=key(v.paper);map.set(id,{...(map.get(id)||cleanPaper(v.paper)),vote:v.vote,saved:v.saved});
 }
 for(const c of stored)if(c.paper.url&&!map.has(key(c.paper)))map.set(key(c.paper),{...c.paper,archived:true});
 const {data:forms,error:formsError}=await db.rpc('ms_verified_forms');
 verifiedForms=indexForms(forms||[],stored);
 if(formsError)notice('Only automatic grouping is available. Refresh to load reviewed formulations.');
 const {data:jobs,error:importError}=await db.from('ms_imports').select('source,state,added,changed').order('changed',{ascending:false}).limit(1000);
 imports=new Map((jobs||[]).map(j=>[j.source,j]));
 if(importError)notice('Automatic import status unavailable.');
 const alerts=await rows('ms_alerts','created_at',true).catch(()=>{notice('Alerts unavailable. Refresh to retry.');return []});
 const pref=await db.from('ms_settings').select('mail_titles').eq('id',1).maybeSingle();
 $('mailPrefs').hidden=!!pref.error;$('showTitles').checked=pref.data?.mail_titles===true;
 library=[...map.values()];cards=stored;inbox=alerts;
}
function showDesk(){
 $('guest').hidden=true;$('desk').hidden=false;$('account').hidden=false;
 $('account').textContent=demo?'Exit sample':'Sign out';
 $('identity').textContent=demo?'Sample library':'Private library';
 $('sync').textContent=demo?'Changes disappear when you leave.':'Connected to GraphDigest';
 $('refresh').hidden=demo;$('import').hidden=demo;
 if(localOnly||demo||!openAlert())go(0);
}
$('showTitles').onchange=async e=>{
 const b=e.target;b.disabled=true;
 try{
  const {error}=await db.from('ms_settings').upsert({id:1,mail_titles:b.checked}).select('id').single();
  if(error)throw error;
  notice('Email privacy updated.');
 }catch{b.checked=!b.checked;notice('Preference not saved.')}finally{b.disabled=false}
};
async function init(){
 if(localOnly){setTimeout(startLocal,0);return}
 const config=await fetch('sync.json',{cache:'no-store'}).then(r=>r.json());
 db=supabase.createClient(config.url,config.key,{auth:{flowType:'pkce',detectSessionInUrl:false,storageKey:'gd.owner.v1'}});
 const code=new URL(location.href).searchParams.get('code');
 if(code){
  localStorage.removeItem('research.active.v1');history.replaceState({},'',location.pathname);
  const {error}=await db.auth.exchangeCodeForSession(code);
  if(error)throw Error('This sign-in link expired. Please sign in again.');
 }
 const {data:{session}}=await db.auth.getSession();
 if(!session)return;
 const {data,error}=await db.rpc('gd_is_owner');
 if(error)throw Error('Could not verify your account. Please reload.');
 if(!data){await db.auth.signOut({scope:'local'});throw Error('This library is restricted to its owner. You can explore the sample.')}
 if(!protectSession(db,()=>location.replace(location.pathname))())return;
 sessionUser=session.user.id;
 db.auth.onAuthStateChange((event,next)=>{
  if(!demo&&sessionUser&&(!next||next.user.id!==sessionUser))location.replace(location.pathname);
 });
 await load();
 if(!demo){showDesk();call('mathshelf',{action:'ready'}).then(r=>{aiReady=r.enabled;if($('editor').open&&!demo)$('explain').disabled=!aiReady}).catch(()=>{})}
}
$('demo').disabled=true;
init().catch(e=>notice(e.message)).finally(()=>{$('login').disabled=$('demo').disabled=false;$('login').textContent='Sign in with GitHub'});
$('login').onclick=async()=>{
 if(!db){location.reload();return}
 if(/^#alert-[a-f0-9-]{36}$/.test(location.hash))sessionStorage.setItem('msAlert',location.hash);
 const {error}=await db.auth.signInWithOAuth({provider:'github',options:{redirectTo:new URL('./',location.href).href}});
 if(error)notice('Unable to start sign-in.');
};
$('account').onclick=async()=>{
 if(!demo){
  if(!confirm('Sign out of both MathShelf and GraphDigest in this browser?'))return;
  const {error}=await db.auth.signOut({scope:'local'});if(error)return notice('Could not sign out. Please retry.');
 }
 location.replace(location.pathname);
};
$('refresh').onclick=async()=>{
 $('refresh').disabled=true;try{await load();go(page);notice('Library refreshed.')}catch(e){notice(e.message)}finally{$('refresh').disabled=false}
};
$('demo').onclick=()=>{
 demo=true;
 const p={title:'Tournaments and directed paths',authors:['MathShelf example'],url:'urn:example:1',source:'Sample',reference:true,abstract:'A short example of linking a theorem to a research question in a tournament.'};
 library=[p];
 cards=[
  {id:'1',kind:'Theorem',title:'Rédei’s theorem',statement:'Every finite tournament has a directed Hamiltonian path.',favorite:true,notes:'Try inserting one vertex into a shorter path.',tags:['Tournaments','Paths'],links:[],paper:meta(p)},
  {id:'2',kind:'Question',title:'Prescribed endpoints',statement:'Which conditions on a tournament $T$ guarantee a Hamiltonian path from a specified vertex $x$ to a specified vertex $y$?',status:'Working on',tags:['Tournaments'],notes:'Sample research prompt. No claim of unresolved status.',links:['1'],paper:meta(p)},
  {id:'3',kind:'Lemma',title:'Counting arcs',statement:'For every tournament $T$ of order $n$, $\\sum_{v\\in V(T)}d^+(v)=\\binom{n}{2}$.',tags:['Tournaments'],links:[],paper:meta(p)}
 ];
 inbox=[{id:'example',card_id:'2',category:'Related paper',review:'New',title:'Hamiltonian paths with fixed endpoints · sample',evidence:'We study prescribed endpoints of Hamiltonian paths in tournaments.',reason:'Shared terms · endpoints, tournament, Hamiltonian',created_at:new Date().toISOString()}];
 showDesk();go(4);
};
function group(i){return [library,cards.filter(c=>!problem(c)),cards.filter(problem),cards.filter(c=>c.favorite),cards,inbox][i]}
const problemStatus=c=>c.status==='Solved'?'Resolved':'Open';
let statusFilter='All';
const statusButtons=['All','Open','Resolved'].map(name=>{
 const b=el('button',name);b.type='button';
 b.onclick=()=>{statusFilter=name;display=40;render()};
 b.append(el('span'));
 return {name,b};
});
// Older cached pages may lack the host. Keep the controls independent of its lifetime.
function showProblemFilters(show){
 let host=$('problemFilters');
 if(!show){
  if(host)host.hidden=true;
  return;
 }
 if(!host){
  host=el('div');
  host.id='problemFilters';
  host.setAttribute('role','group');
  host.setAttribute('aria-label','Problem status');
  $('focus').before(host);
 }
 if(statusButtons.some(({b})=>b.parentNode!==host)){
  host.replaceChildren(...statusButtons.map(({b})=>b));
 }
 host.hidden=false;
}
function go(i,p=null,items=[],card='',id=''){
 statusFilter='All';
 scope=card;target=id;
 page=i;focus=p;candidates=items;display=40;$('q').value='';
 const values=page===5?['All alerts','New','Read','Dismissed']:focus?['All statements',...new Set(candidates.map(c=>c.kind))]:page===0?['All papers','References','Saved','Liked','Disliked']:page===2?['All progress',...states]:['All types',...new Set(group(page).map(c=>c.kind))];
 if(!localOnly&&(focus||[1,2,3,4].includes(page))){
  const entries=focus?candidates:group(page);
  if(entries.some(c=>c.paper?.proofURL))values.push('With proof link');
  if(entries.some(c=>c.paper?.proofHash))values.push('Read proof here');
  if(entries.some(c=>c.tags?.includes('status-unverified')))values.push('Status unverified');
  if(entries.some(c=>c.tags?.includes('resolution-reported')))values.push('Resolution reported');
 }
 opt($('filter'),values);render();window.scrollTo(0,0);
}
function matches(x,q){
 const p=x.paper||x;
 return searchKey([p.title,p.abstract,...(p.authors||[]),x.title,x.paper?.sourceLabel,x.kind,x.statement,x.notes,x.status,x.analysis,...(x.tags||[])].join(' ')).includes(q);
}
function render(){
 const families=problemGroups(group(2),verifiedForms);
 const grouped=page===2&&!focus;
 const variants=new Map(families.map(g=>[g[0],g]));
 $('tabs').replaceChildren(...pages.map((name,i)=>{
  const b=button(name,()=>go(i),page===i?'active':'');b.append(el('span',i===2?families.length:group(i).length));return b
 }));
 $('heading').textContent=focus?'Paper details':pages[page];
 $('focus').replaceChildren();
 showProblemFilters(grouped);
 if(page===5)return showAlerts();
 if(focus)paperContent($('focus'),focus,true);
 const q=searchKey($('q').value.trim()),f=$('filter').value;
 const pool=grouped?families.map(g=>g[0]):focus?candidates:group(page);
 let items=pool.filter(x=>{
  const versions=grouped?variants.get(x):[x];
  if(q&&!versions.some(v=>matches(v,q)))return false;
  if(!$('filter').selectedIndex)return true;
  if(f==='With proof link')return !!x.paper?.proofURL;
  if(f==='Read proof here')return !!x.paper?.proofHash;
  if(f==='Status unverified')return x.status!=='Solved'&&versions.some(v=>v.tags?.includes('status-unverified'));
  if(f==='Resolution reported')return versions.some(v=>v.tags?.includes('resolution-reported'));
  return focus?x.kind===f:page===0?({References:x.reference,Saved:x.saved,Liked:x.vote===1,Disliked:x.vote===-1})[f]:page===2?x.status===f:x.kind===f
 });
 if(page===2&&!focus){
  const resolved=items.filter(x=>problemStatus(x)==='Resolved').length;
  const counts={All:items.length,Open:items.length-resolved,Resolved:resolved};
  for(const {name,b} of statusButtons){
   b.setAttribute('aria-pressed',String(statusFilter===name));
   b.lastChild.textContent=counts[name];
  }
  if(statusFilter!=='All')items=items.filter(x=>problemStatus(x)===statusFilter);
 }
 $('count').textContent=items.length+' '+(focus?'statement':grouped?'problem':page===0?'paper':'card')+(items.length===1?'':'s')+(focus?' · review against the source':'');
 const list=$('list');list.replaceChildren();
 if(!items.length)list.append(el('p',q||$('filter').selectedIndex||statusFilter!=='All'?'No matches. Try another filter or search.':focus?'Extract statements, choose a .tex file or add a card manually.':page===0?'Add an arXiv paper or DOI to get started.':'Open a paper to extract statements, or create a new card.','item empty'));
 for(const x of items.slice(0,display)){
  const n=el('article','','item');list.append(n);
  if(!focus&&!page)paperContent(n,x,false);else cardContent(n,x,grouped?variants.get(x):null);
 }
 if(items.length>display)list.append(button('Show more',()=>{display+=40;render()},'outline'));
}
$('q').oninput=$('filter').onchange=()=>{display=40;render()};
function paperContent(n,p,full){
 const badges=row();
 if(p.reference)badges.append(chip('Reference'));
 if(p.saved)badges.append(chip('Saved'));
 if(p.vote)badges.append(chip(p.vote===1?'Liked':'Disliked',p.vote<0));
 if(p.archived)badges.append(chip('Card source'));
 const num=cards.filter(c=>key(c.paper)===key(p)).length;
 if(num)badges.append(chip(num+' saved cards'));
 if(!localOnly&&!demo){
  const job=imports.get(key(p)),info={queued:'Queued · hourly import',running:'Extracting…',empty:'No structured results found',unavailable:'Source unavailable · try a .tex file',duplicate:'Already imported',done:'Imported'};
  if(job&&info[job.state])badges.append(chip(info[job.state],['empty','unavailable'].includes(job.state)));
 }
 const h=el('h3');h.append(...formula(p.title).childNodes);
 n.append(badges,h,el('p',(p.authors||[]).join(', '),'sub'));
 if(p.abstract)n.append(details('Abstract',formula(p.abstract)));
 const actions=row('actions');
 if(!full)actions.append(button('Open paper',()=>openPaper(p),'outline'));
 else{
  actions.append(button('← Papers',()=>go(0)));
  if(!localOnly&&arxiv(p))actions.append(button('Extract from arXiv',b=>extract(p,b),'primary'));
  actions.append(button('Read .tex file',()=>$('localtex').click(),'outline'));
 }
 if(!localOnly&&p.url.startsWith('https://'))actions.append(external('Source',p.url));
 n.append(actions);
}
const localProofs=new WeakMap();
const localCards=p=>cards.filter(c=>key(c.paper)===key(p));
function openPaper(p){go(0,p,localCards(p))}
async function extract(p,b){
 b.textContent='Extracting…';
 try{
  const data=await call('mathshelf',{action:'extract',id:arxiv(p)});
  if(focus!==p)return;
  if(!data.cards?.length)return notice('No supported statements found. Try a .tex file or create a card manually.');
  showCandidates(p,data.cards);notice(data.cards.length+' candidates from '+data.source+'. Check before saving.');
 }finally{b.textContent='Extract from arXiv'}
}
function showCandidates(p,items){
 const saved=localCards(p);
 const fresh=[];
 for(const item of items){
  const current=saved.find(c=>same(c,{...item,paper:p}));
  const candidate=current||{...item,paper:meta(p)};
  if(item.proof&&item.proof.body.length<=32000&&item.kind===candidate.kind)localProofs.set(candidate,item.proof);
  if(!current)fresh.push(candidate);
 }
 go(0,p,[...saved,...fresh]);
}
$('localtex').onchange=async()=>{
 const file=$('localtex').files[0],p=focus;$('localtex').value='';
 if(!file||!p)return;
 if(!localOnly&&!confirm('Cloud import is for public sources only. For an unpublished manuscript, cancel and open the confidential workspace.'))return;
 if(file.size>3000000)return notice('Choose a .tex file smaller than 3 MB.');
 const items=texCards(await file.text(),'Local source');
 if(!items.length)return notice('No standard theorem environments detected.');
 if(focus===p)showCandidates(p,items);
};
$('import').onclick=()=>{$('addmsg').textContent='';$('add').showModal()};
$('addform').onsubmit=async e=>{
 e.preventDefault();$('submitpaper').disabled=true;$('addmsg').textContent='Looking up the paper…';
 try{
  const data=await call('reference-lookup',{link:$('url').value.trim()});
  if(!data.paper)throw Error('Paper not found. Try an arXiv ID or DOI.');
  const p=cleanPaper(data.paper);
  const known=library.find(x=>x.reference&&(key(x)===key(p)||searchKey(p.title)===searchKey(x.title)));
  if(!known){
   const {error}=await db.from('gd_references').insert({paper:p});
   if(error)throw Error(error.code==='23505'?'Already added. Refresh the library.':'Could not save this reference.');
   await load();
  }
  $('add').close();$('url').value='';
  const paper=known||library.find(x=>key(x)===key(p))||p;
  openPaper(paper);
  if(arxiv(paper))await extract(paper,document.createElement('button')).catch(e=>notice(e.message));
 }catch(e){$('addmsg').textContent=e.message}finally{$('submitpaper').disabled=false}
};
function linkedTo(c){return cards.filter(x=>x.id!==c.id&&(c.links?.includes(x.id)||x.links?.includes(c.id)))}
const subjectTags=x=>(x.tags||[]).filter(t=>!['keep-separate','auto-import','proof-linked','source-extract','resolution-reported','status-unverified'].includes(t));
const keywordCache=new WeakMap();
function suggest(c){
 const words=x=>{
  if(keywordCache.has(x))return keywordCache.get(x);
  const terms=new Set((searchKey([visibleTitle(x),x.statement,...subjectTags(x)].join(' ').replace(/\\[a-zA-Z]+/g,' ')).match(/[a-z]{4,}/g)||[]).filter(w=>!['theorem','then','exists','such','there','with','every','from','that','which','have','this','lemma','question','conjecture','problem','claim','begin','mathcal','mathrm','left','right'].includes(w)).map(w=>w.replace(/s$/,'')));
  keywordCache.set(x,terms);return terms;
 };
 const a=words(c),related=linkedTo(c);
 return cards.filter(x=>!same(c,x)&&!related.includes(x)&&x.id!==c.id).map(x=>[x,[...words(x)].filter(w=>a.has(w))]).filter(x=>x[1].length).sort((x,y)=>y[1].length-x[1].length).slice(0,3);
}
function sourceProof(n,actions,c){
 const url=c.paper?.proofURL;
 if(localOnly||problem(c))return;
 if(c.paper?.proofLine&&!url){
  n.append(el('small',c.paper.proofLine));
  const src=c.paper.url?.match(/^https:\/\/(arxiv\.org|hexagonmath\.org)\/abs\/([\w./-]+)$/);
  if(src)actions.append(external('TeX source','https://'+src[1]+'/src/'+src[2]));
  return;
 }
 if(/^https:\/\/(?:hal\.science|discovery\.ucl\.ac\.uk|www\.combinatorics\.org|www\.ams\.org|drops\.dagstuhl\.de|www\.numdam\.org|epubs\.siam\.org|link\.springer\.com|www\.sciencedirect\.com)\/[a-zA-Z0-9._%\/~-]+#page=\d+$/.test(url||'')){
  actions.append(external('Proof · p. '+url.split('=').pop(),url));return;
 }
 if(!/^https:\/\/(?:arxiv\.org\/(?:html|pdf)|hexagonmath\.org\/pdf|web\.math\.princeton\.edu\/~mchudnov|people\.maths\.ox\.ac\.uk\/~scott\/Papers)\/[\w./-]+#[\w.=:~-]+$/.test(url||''))return;
 const m=url.match(/^https:\/\/arxiv\.org\/html\/(\d{4}\.\d{4,5}(?:v\d+)?)#([\w:.-]+)$/);
 actions.append(external(url.includes('#page=')?'Proof · p. '+url.split('=').pop():'Original proof',url));
 if(!m||!c.paper.proofHash||demo)return;
 const content=el('div'),d=details('Read proof · arXiv',content);n.append(d);
 let pending=false,loaded=false;
 d.ontoggle=async()=>{
  if(!d.open||pending||loaded)return;
  pending=true;content.textContent='Loading the published source…';
  try{
   const {body}=await call('mathshelf',{action:'readSourceProof',id:m[1],anchor:m[2]});
   if(!body)throw Error();
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body));
   const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
   if(hash!==c.paper.proofHash)throw Error();
   content.replaceChildren(formula(body));loaded=true;
  }catch{content.textContent='The source changed or is unavailable. Use Original proof to check the paper.'}
  finally{pending=false}
 };
}
// Keep source identifiers available for lookup without using them as headlines.
function sourceLabel(c){
 const t=c.title||'';
 if(c.paper?.sourceLabel)return c.paper.sourceLabel;
 if(c.paper?.customTitle)return '';
 if(t===c.kind)return '';
 if(!c.locator&&!c.tags?.includes('source-extract'))return '';
 return /^(?:(?:open )?(?:theorem|lemma|claim|proposition|observation|corollary|problem|conjecture|question|definition)(?:$|\s+(?:\d|[A-Z](?:\.|$)|·|in Section|after Theorem|\())|\d+(?:\.\d+)+)/i.test(t)?t:'';
}
function visibleTitle(c){
 return c.title===sourceLabel(c)||c.title===c.kind?'':c.title||'';
}
function statementText(c){
 const s=c.statement||'';
 return problem(c)&&sourceLabel(c)?s.replace(/^(?:Open )?(?:Conjecture|Problem|Question)\s*[.:]\s*/i,''):s;
}
function mathCaption(c){
 const caption=el('span','','prose math-caption');
 caption.append(...formula(visibleTitle(c)||statementText(c)).childNodes);
 return caption;
}
function cardLink(c,words=[]){
 const b=button('',()=>edit(c),'card-link');
 b.append(mathCaption(c));
 if(words.length)b.append(el('small',words.join(' · ')));
 return b;
}
function otherForms(versions){
 const box=el('div','','formulations');
 const panel=details('Other formulations · '+(versions.length-1),box);
 panel.ontoggle=()=>{
  if(!panel.open||box.childElementCount)return;
  for(const other of versions.slice(1)){
   const section=el('section'),source=other.paper?.title;
   if(source)section.append(formula(source));
   section.append(formula(statementText(other)));
   const actions=row(),url=other.locator?.startsWith('https://')?other.locator:other.paper?.url;
   if(other.status!==versions[0].status)actions.append(chip(other.tags?.includes('status-unverified')?'Status unverified':other.status||'Open'));
   if(!localOnly&&url?.startsWith('https://'))actions.append(external('Source',url));
   actions.append(button('Open card',()=>edit(other),'outline'));
   section.append(actions);box.append(section);
  }
  box.append(el('small','To list a card separately, add the tag keep-separate to it.'));
 };
 return panel;
}
function cardContent(n,c,versions){
 const header=row('between'),labels=row(),p=c.paper||{};
 if(problem(c))labels.append(chip(problemStatus(c),problemStatus(c)==='Open'));
 else if(c.kind==='Definition')labels.append(chip('Definition'));
 labels.append(chip(localOnly?'Confidential':c.privacy==='public'?'Public research':'Private research'));
 if(problem(c)&&c.status&&!['Solved','Interested'].includes(c.status))labels.append(chip(c.status));
 if(focus)labels.append(chip(c.id?'Saved':'Candidate'));
 header.append(labels);
 if(!localOnly&&c.id&&problem(c)&&c.watch!==false)labels.append(chip(c.watch===false||['Solved','On hold'].includes(c.status)?'Tracking paused':c.compare_ai?'Tracking · AI':'Tracking'));
 if(c.id)header.append(button(c.favorite?'★':'☆',async()=>{
  await persist({...c,favorite:!c.favorite});
 },'star'));
 n.append(header);
 if(visibleTitle(c)){
  const heading=el('h3');heading.append(...formula(visibleTitle(c)).childNodes);n.append(heading);
 }
 const statement=formula(statementText(c));statement.classList.add('statement');n.append(statement);
 const source=sourceLabel(c);
 if(source||c.locator||p.title){
  const box=el('div','','citation');
  if(p.title)box.append(formula(p.title));
  if(source)box.append(formula(source));
  if(c.locator&&!c.locator.startsWith('https://'))box.append(el('small',c.locator));
  if(!localOnly&&p.url?.startsWith('https://'))box.append(external('Paper',p.url));
  n.append(details('Source details',box));
 }
 if(versions?.length>1)n.append(otherForms(versions));
 const tags=subjectTags(c);
 if(tags.length)n.append(el('p',tags.map(t=>'#'+t).join('   '),'sub'));
 if(c.notes)n.append(details('Private notes',formula(c.notes)));
 if(c.analysis){
  const box=el('div');
  for(const block of c.analysis.split(/\n\n/)){
   const [name,...body]=block.split('\n');
   if(!body.length||name.length>50){box.append(formula(block));continue}
   box.append(el('strong',name));
   if(name==='Proof source'&&body[0].startsWith('https://arxiv.org/html/'))box.append(el('br'),external('View original proof',body[0]));
   else if(name==='Further reading'){
    for(const line of body){
     const m=line.match(/^(.+) — (https:\/\/arxiv\.org\/abs\/\d{4}\.\d{4,5})$/);
     box.append(el('br'),m?external(m[1],m[2]):el('span',line));
    }
   }else box.append(formula(body.join('\n')));
  }
  n.append(details('AI notes · verify with the original',box));
 }
 const links=linkedTo(c);
 if(links.length){
  const line=el('div','','card-links');line.append(el('small','Linked'));
  for(const l of links)line.append(cardLink(l));
  n.append(line);
 }
 if(c.id&&cards.length>1){
  const related=suggest(c);
  if(related.length){
   const box=el('div','','card-links'),panel=details('Related by keyword',box);
   panel.ontoggle=()=>{
    if(panel.open&&!box.childElementCount)for(const [l,words] of related)box.append(cardLink(l,words));
   };
   n.append(panel);
  }
 }
 const actions=row('actions');
 actions.append(button(c.id?'Edit card':'Review & save',()=>edit(c),c.id?'outline':'primary'),button('Copy LaTeX',async()=>{await navigator.clipboard.writeText(c.statement);notice('Statement copied.')}));
 if(c.id&&problem(c)){
  actions.append(button('OpenProblem Assistant',()=>assist(c),'primary'));
  const count=inbox.filter(a=>a.card_id===c.id).length;
  if(count)actions.append(button('Alerts · '+count,()=>go(5,null,[],c.id),'outline'));
 }
 sourceProof(n,actions,c);
 if(problem(c)&&c.status!=='Solved'&&c.tags?.includes('status-unverified'))n.append(el('small','Status unverified'));
 if(problem(c)&&c.tags?.includes('resolution-reported'))n.append(el('small','A source reports a resolution. Check the linked result.'));
 const link=c.locator?.startsWith('https://')?c.locator:p.url;
 if(!localOnly&&link?.startsWith('https://'))actions.append(external('Source',link));
 n.append(actions);
}
opt($('kind'),kinds);opt($('progress'),states);
$('manual').onclick=()=>edit({paper:meta(focus),kind:page===2?'Problem':'Theorem'});
$('kind').onchange=()=>$('watchfields').hidden=$('statusfield').hidden=!problem({kind:$('kind').value});
$('statement').oninput=()=>$('preview').replaceChildren(formula($('statement').value));
function edit(c){
 editing=c;
 $('privacy').value=localOnly?'local':c.privacy||'private';
 $('editheading').textContent=c.id?'Edit card':'New card';
 $('editmsg').textContent='';$('delete').hidden=!c.id;
 for(const k of ['kind','title','statement','notes','locator','analysis'])$(k).value=c[k]||'';
 $('title').value=visibleTitle(c);
 $('watch').checked=c.watch!==false;$('compareai').checked=!!c.compare_ai;$('mailLabel').value=c.alert_label||'';
 $('favorite').checked=!!c.favorite;$('tags').value=(c.tags||[]).join(', ');
 $('progress').value=c.status||states[0];$('kind').onchange();$('statement').oninput();
 sources=[{},...library];if(c.paper?.url&&!library.some(p=>key(p)===key(c.paper)))sources.push(c.paper);
 opt($('source'),sources.map((p,i)=>[String(i),p.title||'Personal entry']));
 $('source').selectedIndex=Math.max(0,sources.findIndex(p=>key(p)===key(c.paper)));
 $('links').replaceChildren();
 const others=cards.filter(x=>x.id!==c.id);
 if(!others.length)$('links').append(el('small','Save another card first.'));
 for(const x of others){
  const lab=el('label','','inline'),box=el('input');
  box.type='checkbox';box.value=x.id;box.checked=!!c.links?.includes(x.id);lab.prepend(box);$('links').append(lab);
 }
 $('links').closest('details').ontoggle=e=>{
  if(!e.target.open)return;
  const labels=$('links').querySelectorAll('label');
  if(labels[0]?.querySelector('.math-caption'))return;
  labels.forEach((label,i)=>label.append(mathCaption(others[i])));
 };
 $('linked').textContent='· '+(c.links?.length||0);
 for(const d of $('editform').querySelectorAll('details'))d.open=false;
 $('explain').disabled=!aiReady||demo;
 $('aiinfo').textContent=aiReady&&!demo?'Up to GPT-5.4 · medium reasoning · 20 attempts per UTC day. Private notes are excluded.':demo?'Unavailable in sample mode.':'Add MATHSHELF_OPENAI_KEY to Supabase Edge Function secrets and reload to enable.';
 contextUI();relatedChoices(c);
 if(localProofs.has(c))setProof({proof:localProofs.get(c)});
 $('editor').showModal();
}
let attached=null,epoch=0;
function contextKey(){
 return JSON.stringify([$('kind').value,$('statement').value.trim(),sources[$('source').selectedIndex]?.url,$('locator').value]);
}
function paperId(){
 const url=sources[$('source').selectedIndex]?.url;
 const loc=$('locator').value;
 const id=arxiv({url}),explicit=loc.match(/^https:\/\/arxiv\.org\/html\/([\w./-]+)(?:#|$)/)?.[1];
 if(explicit&&id&&explicit.replace(/v\d+$/,'')===id.replace(/v\d+$/,''))return explicit;
 return id||explicit;
}
function contextUI(){
 epoch++;attached=null;
 const type=mode($('kind').value);
 $('proofbox').hidden=type!=='result';
 $('librarybox').hidden=type!=='problem';
 $('findproof').hidden=!paperId()||demo;
 $('proofview').replaceChildren();
 $('proofstatus').textContent=paperId()&&!demo?'Generate notes checks arXiv for a matching proof first.':'Select an original .tex file to include a matching proof.';
 $('aiabout').textContent=type==='result'?'Proof strategy and sketch require a matched proof. You can review the numbered passages here.':type==='problem'?'Explore motivation, known results, tentative approaches, obstacles and related results. A research question is not assumed to be open.':'Explain the conditions, meaning and boundary cases of this definition.';
 $('explain').textContent=type==='problem'?'Generate research notes':'Generate notes';
 $('explain').disabled=!aiReady||demo;
 $('findproof').disabled=false;privacyUI();
}
function relatedChoices(c){
 const box=$('relatedchoices');box.replaceChildren();
 const options=cards.filter(x=>x.privacy==='public'&&x.id!==c.id&&mode(x.kind)==='result'&&x.statement.length<=3500);
 const picks=[...new Set([...linkedTo(c),...suggest(c).map(([x])=>x),...options])].filter(x=>options.includes(x));
 if(!picks.length)box.append(el('small','No eligible result cards yet.'));
 for(const x of picks){
  const label=el('label','','inline'),input=el('input');label.append(mathCaption(x));input.type='checkbox';input.value=x.id;label.prepend(input);
  const wrap=el('div');wrap.append(label,details('Review statement',formula(x.statement)));box.append(wrap);
 }
}
function setProof(result){
 const p=result?.proof;
 attached={key:contextKey(),proof:p||null};
 const box=$('proofview');box.replaceChildren();
 $('proofstatus').textContent=p?'Matched proof · '+p.body.length.toLocaleString()+' characters':result?.reason||'No match. Proof sections will be omitted.';
 if(!p)return;
 const content=el('div');
 content.append(p.source.startsWith('https://arxiv.org/')?external('View original proof',p.source):el('small',p.source));
 for(const line of paragraphs(p.body)){
  const para=el('div');para.append(chip(line.id),formula(line.text));content.append(para);
 }
 box.append(details('Review proof passages',content),button('Use statement only',()=>setProof({reason:'Proof excluded from this request.'})));
}
async function searchProof(){
 const id=paperId(),now=epoch;
 if(!id||demo||!publicEditor()||mode($('kind').value)!=='result')return;
 const statement=$('statement').value.trim();
 if(privacyFlags(statement).some(f=>['email','personal path','secret or identifier','confidential marking'].includes(f))){$('aiinfo').textContent='Private identifiers detected. Edit your statement first.';return}
 if(!statement||statement.length>7000){$('aiinfo').textContent='Use a statement of 1–7,000 characters.';return}
 $('proofstatus').textContent='Looking for an exact statement and a matching proof…';
 $('findproof').disabled=true;$('explain').disabled=true;
 try{
  const data=await call('mathshelf',{action:'proof',ids:[editing.id],approved:true,privacy:'public',id,kind:$('kind').value,statement,locator:$('locator').value});
  if(epoch===now)setProof(data);
 }catch{if(epoch===now)setProof({reason:'arXiv lookup failed. Retry or choose an original .tex file.'})}
 finally{if(epoch===now){$('findproof').disabled=false;$('explain').disabled=!aiReady||demo}}
}
$('findproof').onclick=searchProof;
$('prooftex').onchange=async()=>{
 const file=$('prooftex').files[0],now=++epoch;$('prooftex').value='';
 if(!file||!publicEditor()||!confirm('Only use an already public proof. A matched passage can be sent to AI after preview.'))return;
 $('explain').disabled=!aiReady||demo;$('findproof').disabled=false;attached=null;
 if(file.size>3000000)return setProof({reason:'Choose a .tex file smaller than 3 MB.'});
 try{
  const rows=texCards(await file.text(),'Local source');
  if(now===epoch)setProof(findProof(rows,$('kind').value,$('statement').value,$('locator').value));
 }catch{if(now===epoch)setProof({reason:'Could not read source.'})}
};
for(const k of ['statement','kind','source','locator'])$(k).addEventListener('input',contextUI);
$('editor').addEventListener('close',()=>{if($('editor').open)return;epoch++;attached=null;$('proofview').replaceChildren()});
$('explain').onclick=async()=>{
 if(!publicEditor())return;
 const now=epoch,kind=$('kind').value,statement=$('statement').value.trim(),type=mode(kind);
 if(privacyFlags(statement).some(f=>['email','personal path','secret or identifier','confidential marking'].includes(f))){$('aiinfo').textContent='Private identifiers detected. Edit your statement first.';return}
 if(!statement||statement.length>7000){$('aiinfo').textContent='Use a statement of 1–7,000 characters.';return}
 if(type==='result'&&paperId()&&attached?.key!==contextKey())await searchProof();
 if(epoch!==now||!$('editor').open)return;
 const proof=type==='result'&&attached?.key===contextKey()?attached.proof:null;
 const related=type==='problem'?[...$('relatedchoices').querySelectorAll('input:checked')].map(n=>cards.find(x=>x.id===n.value)).filter(Boolean).map(({title,statement})=>({title,statement})):[];
 if(related.length>4){$('aiinfo').textContent='Choose up to four library results.';return}
 const ids=[editing.id,...(type==='problem'?[...$('relatedchoices').querySelectorAll('input:checked')].map(n=>n.value):[])];
 if(!publicEditor())return;
 $('explain').disabled=true;$('findproof').disabled=true;$('aiinfo').textContent='Checking the statement and preparing notes…';
 const old=$('analysis').value;
 try{
  const result=await approvedRequest({action:'explain',kind,statement,proof,related,ids},()=>epoch===now&&publicEditor());
  if(!result){$('aiinfo').textContent='No AI request sent.';return}
  if(now!==epoch)return;
  if(!result.answer)throw Error(result.error==='limit'?'Daily limit reached.':'Could not generate notes. Check the connection, API key and credits.');
  if(old!==$('analysis').value){$('aiinfo').textContent='Draft changed during generation. Your edits were kept.';return}
  $('analysis').value=result.answer;
  $('aiinfo').textContent='Review the sanity check and verify the mathematical context before saving. '+(proof?'Compare [P…] citations with the proof passages.':'');
 }catch(e){if(epoch===now)$('aiinfo').textContent=e.message}
 finally{if(epoch===now){$('explain').disabled=false;$('findproof').disabled=false}}
};
function hasCurrentProof(c){return $('editor').open&&mode(c.kind)==='result'&&attached?.proof&&attached.key===contextKey()}
async function persist(c,remove=false){
 const id=c.id,stamp=c.updated_at;
 let stored={...c,updated_at:new Date().toISOString()};
 if(!demo&&!localOnly){
  const table=db.from('ms_cards');
  const op=!id?table.insert(stored):(remove?table.delete():table.update(stored)).eq('id',id).eq('updated_at',stamp);
  const {data,error}=await op.select().single();
  if(error)throw Error('Change not saved. Refresh the library and check for other edits.');
  stored=data;
 }else {stored.id=id||crypto.randomUUID();if(localOnly){stored.privacy='local';dirty=true}}
 if(remove)inbox=inbox.filter(a=>a.card_id!==id);
 cards=cards.filter(x=>x.id!==id);
 if(!remove){
  if(hasCurrentProof(c))localProofs.set(stored,attached.proof);
  cards.unshift(stored);
 }
 if(focus){
  const pending=candidates.filter(x=>!x.id&&!same(x,c));
  candidates=[...localCards(focus),...pending];
 }
 render();
}
$('editform').onsubmit=async e=>{
 e.preventDefault();
 const c={...editing};
 for(const k of ['kind','title','statement','notes','locator','analysis'])c[k]=$(k).value.trim();
 if(!c.statement){$('editmsg').textContent='Enter a statement.';return}
 const customTitle=!!c.title;
 if(!customTitle)c.title=sourceLabel(editing)||c.kind;
 c.tags=[...new Set($('tags').value.split(',').map(s=>s.trim()).filter(Boolean))];
 c.privacy=localOnly?'local':$('privacy').value;
 if(c.privacy==='public'&&editing.privacy!=='public'&&!confirm('Confirm this material is public and eligible for AI analysis. This does not publish your card.'))return;
 if(!localOnly&&c.privacy==='public'&&problem(c)&&privacyFlags($('mailLabel').value).length){$('editmsg').textContent='Use a neutral email label.';return}
 if(!localOnly&&$('compareai').checked&&c.privacy==='public'&&problem(c)&&$('watch').checked){
  const flags=privacyFlags(c.statement);
  if(flags.length){$('editmsg').textContent='Automatic comparison blocked. Remove '+flags.join(', ')+' or turn it off.';return}
  if((!editing.compare_ai||c.statement!==editing.statement)&&!confirm('Allow automatic AI comparison with future public papers? The following statement will be sent without another preview.\n\n'+c.statement))return;
 }
 c.watch=!localOnly&&problem(c)&&$('watch').checked;c.compare_ai=c.privacy==="public"&&c.watch&&$('compareai').checked;c.alert_label=c.privacy==='public'?$('mailLabel').value.trim():'';
 c.favorite=$('favorite').checked;c.status=$('progress').value;c.paper=meta(sources[$('source').selectedIndex]);
 if(customTitle)c.paper.customTitle=true;
 if(sourceLabel(editing)&&key(c.paper)===key(editing.paper))c.paper.sourceLabel=sourceLabel(editing);
 if((editing.paper?.proofURL||editing.paper?.proofLine)&&key(editing.paper)===key(c.paper)&&c.statement===editing.statement&&c.kind===editing.kind&&c.locator===editing.locator){
  if(editing.paper.proofURL)c.paper.proofURL=editing.paper.proofURL;
  if(editing.paper.proofLine)c.paper.proofLine=editing.paper.proofLine;
  if(editing.paper.proofHash)c.paper.proofHash=editing.paper.proofHash;
 }
 c.links=[...$('links').querySelectorAll('input:checked')].map(b=>b.value);
 if(cards.some(x=>x.id!==c.id&&same(c,x))){$('editmsg').textContent='This statement is already saved.';return}
 if(c.analysis&&(c.statement!==editing.statement||c.kind!==editing.kind||key(c.paper)!==key(editing.paper))&&editing.analysis===c.analysis&&!confirm('Statement, type or source changed. Keep the previous AI notes?'))return;
 $('save').disabled=true;
 try{
  await persist(c);$('editor').close();
  if(!focus&&!group(page).some(x=>same(x,c)))go(problem(c)?2:1);
  notice(localOnly?'Saved in this tab. Download an encrypted copy before leaving.':demo?'Saved in this sample session.':'Card saved privately.');
 }catch(e){$('editmsg').textContent=e.message}finally{$('save').disabled=false}
};
$('delete').onclick=async()=>{
 if(!editing.id||!confirm('Delete this card and its private notes? The source paper will stay in GraphDigest.'))return;
 $('delete').disabled=true;
 try{await persist(editing,true);$('editor').close();notice('Card deleted.')}catch(e){$('editmsg').textContent=e.message}finally{$('delete').disabled=false}
};

function openAlert(){
 const hash=location.hash||sessionStorage.getItem('msAlert')||'';
 sessionStorage.removeItem('msAlert');
 if(!/^#alert-[a-f0-9-]{36}$/.test(hash))return false;
 history.replaceState({},'',location.pathname);
 go(5,null,[],'',hash.slice(7));return true;
}
window.addEventListener('hashchange',async()=>{
 if(!localOnly&&!demo&&!$('desk').hidden&&location.hash.startsWith('#alert-')){
  try{await load();openAlert()}catch{notice('Refresh to load this alert.')}
 }
});
function showAlerts(){
 const list=$('list'),q=searchKey($('q').value.trim()),f=$('filter').value;
 list.replaceChildren();
 const map=new Map(cards.map(c=>[c.id,c]));
 const items=inbox.filter(a=>(!scope||a.card_id===scope)&&(!target||a.id===target)&&
  (!$('filter').selectedIndex||a.review===f)&&searchKey([a.title,a.evidence,a.category,a.reason,map.get(a.card_id)?.title].join(' ')).includes(q));
 $('count').textContent=items.length+' alert'+(items.length===1?'':'s');
 if(scope||target)$('focus').append(button('Show all alerts',()=>go(5),'outline'));
 $('focus').append(el('p','Matches are suggestions. Verify the paper before changing a problem’s status.','sub'));
 if(!items.length)list.append(el('p',scope||target||q||$('filter').selectedIndex?'No matching alerts.':'No alerts yet. Save a problem, question or conjecture with tracking on to check future digests.','item empty'));
 for(const a of items.slice(0,display)){
  const c=map.get(a.card_id),n=el('article','','item'),header=row(),actions=row('actions');
  header.append(chip(a.category,true),chip(a.review),el('small',new Date(a.created_at).toLocaleDateString('en-GB')));
  const title=el('h3');title.append(formula(a.title));
  n.append(header,title);
  if(c)n.append(cardLink(c),details('Current problem statement',formula(c.statement)));
  n.append(el('p',a.reason,'sub'),formula('“'+a.evidence+'”'));
  if(a.comparison)n.append(el('strong','AI comparison at matching time · verify'),formula(a.comparison));
  if(a.abstract)n.append(details('Full abstract',formula(a.abstract)));
  if(a.url)actions.append(external('Open paper',a.url));
  for(const review of a.review==='Dismissed'?['New']:a.review==='Read'?['New','Dismissed']:['Read','Dismissed']){
   actions.append(button(review==='Dismissed'?'Dismiss':review==='New'?'Restore to new':'Mark read',async()=>{
    if(!demo){
     const {error}=await db.from('ms_alerts').update({review}).eq('id',a.id).select('id').single();
     if(error)throw Error('Could not update this alert.');
    }
    a.review=review;render();
   }));
  }
  n.append(actions);list.append(n);
 }
 if(items.length>display)list.append(button('Show more',()=>{display+=40;render()}));
}

function recommend(c){
 const terms=x=>new Set((searchKey([visibleTitle(x),x.statement,...subjectTags(x)].join(' ')).replace(/\bdirected graphs?\b/g,'digraph').replace(/hamiltonian/g,'hamilton').match(/[a-z]{4,}/g)||[]).map(w=>w.replace(/s$/,'')).filter(w=>!['theorem','lemma','conjecture','question','problem','claim','section','every','each','have','contain','that','then','with','from','some','there','such','exist','which','begin','mathcal','mathrm','left','right','least','most','vertex','vertice','graph'].includes(w)));
 const source=terms(c),linked=linkedTo(c);
 const results=cards.filter(x=>mode(x.kind)==='result'&&x.id!==c.id).map(x=>({x,t:terms(x)}));
 const frequency=new Map();
 for(const {t} of results)for(const w of t)frequency.set(w,(frequency.get(w)||0)+1);
 return results.map(({x,t})=>{
  const overlap=[...t].filter(w=>source.has(w)).sort((a,b)=>frequency.get(a)-frequency.get(b));
  const tags=(x.tags||[]).filter(tag=>(c.tags||[]).some(s=>searchKey(s)===searchKey(tag)));
  const reasons=[...(linked.includes(x)?['Linked card']:[]),...tags.map(s=>'#'+s),...overlap.slice(0,5)];
  const score=(linked.includes(x)?10:0)+tags.length*2+overlap.reduce((sum,w)=>sum+1+Math.log(results.length/frequency.get(w)),0);
  return {x,reasons,score};
 }).sort((a,b)=>b.score-a.score);
}
function assist(c){
 const root=$('assistbody'),dlg=$('assistant'),options=recommend(c);
 root.replaceChildren(el('h3',visibleTitle(c)||'Question'),formula(statementText(c)),el('h3','Results from your library'));
 const canCompare=!localOnly&&!demo&&c.privacy==='public'&&c.statement.length<=7000;
 const eligible=x=>canCompare&&x.privacy==='public'&&x.statement.length<=7000;
 const search=el('input'),list=el('div'),chosen=new Set(),out=el('div'),msg=el('p'),actions=row('actions');
 search.placeholder='Search all result cards';search.type='search';
 const run=button('Compare with AI',async()=>{
  const picks=[...chosen];
  if(!picks.length||c.statement.length>7000||localOnly||[c,...picks].some(x=>x.privacy!=='public'))return;
  if(!confirm('Send only the problem statement and '+picks.length+' selected result statement(s) via Supabase to OpenAI using API credits?\n\n'+picks.map(x=>x.title).join('\n')+'\n\nPrivate notes, source files and tags are excluded.'))return;
  out.replaceChildren();msg.textContent='Comparing assumptions and conclusions…';
  try{
   const data=await approvedRequest({action:'compare',problem:c.statement,results:picks.map(x=>x.statement),ids:[c,...picks].map(x=>x.id)},()=>dlg.open);
   if(!data){msg.textContent='No AI request sent.';return}
   if(!data.rows)throw Error(data.error==='limit'?'Daily AI limit reached.':'Comparison unavailable. Check sign-in and API credits.');
   msg.textContent='AI comparison · verify against the originals. These suggestions do not change your cards.';
   let copy=c.title+'\n';
   for(const r of data.rows){
    const x=picks[r.index],n=el('article','','item');
    n.append(chip(r.fit,true),el('h3',visibleTitle(x)||'Result'),formula('“'+r.quote+'”'),details('Full result',formula(x.statement)));
    copy+='\n'+x.title+' — '+r.fit+'\n'+r.quote+'\n';
    if(x.paper?.url?.startsWith('https://'))n.append(external('Source',x.paper.url));
    for(const [label,value] of [['Hypotheses',r.hypotheses],['Conclusions',r.conclusions],['Remaining gap',r.gap],['Next check',r.next]]){
     n.append(el('strong',label),formula(value));copy+=label+' — '+value+'\n';
    }
    out.append(n);
   }
   out.prepend(button('Copy comparison',async b=>{await navigator.clipboard.writeText(copy);b.textContent='Copied'}));
   out.scrollIntoView({block:'start'});
  }catch(e){msg.textContent=e.message}
 },'primary');
 const count=el('span');
 function update(){
  run.disabled=localOnly||c.privacy!=="public"||demo||!chosen.size||c.statement.length>7000;
  count.textContent=chosen.size+' / 4 selected';
 }
 function draw(max=10){
  list.replaceChildren();
  const shown=options.filter(({x})=>matches(x,searchKey(search.value.trim())));
  for(const {x,reasons} of shown.slice(0,max)){
   const label=el('label',visibleTitle(x)||'Select result','inline'),box=el('input'),n=el('article','','item');
   box.type='checkbox';box.checked=chosen.has(x);box.disabled=!eligible(x);
   box.onchange=()=>{
    if(box.checked&&chosen.size>=4){box.checked=false;msg.textContent='Select at most four results.';return}
    if(box.checked)chosen.add(x);else chosen.delete(x);
    update();
   };
   if(!box.disabled){label.prepend(box);n.append(label)}
   else if(visibleTitle(x))n.append(formula(visibleTitle(x)));
   n.append(el('small',reasons.join(' · ')||'Other library result'),formula(x.statement));
   if(x.paper?.title)n.append(el('small',x.paper.title));
   list.append(n);
  }
  if(shown.length>max)list.append(button('Show more',()=>draw(max+10)));
  if(!shown.length)list.append(el('p',options.length?'No matches.':'Save a theorem or lemma first.'));
 }
 search.oninput=()=>draw();
 const selectable=options.some(({x})=>eligible(x));
 root.append(el('p','Ranked locally by links, shared tags and distinctive terms.'+(selectable?' Choose up to four results to compare.':''),'sub'));
 root.append(search,list);
 if(selectable){actions.append(run,count);root.append(actions)}
 if(options.length&&options.some(({x})=>!eligible(x))){
  const reason=localOnly?'This workspace stays offline.':demo?'AI is disabled in the sample library.':
   'Only public research cards can be compared with AI. The limit is 7,000 characters per statement. Private cards stay available for local reading.';
  root.append(details('AI comparison requirements',el('p',reason,'sub')));
 }
 root.append(msg,out);draw();update();dlg.showModal();dlg.scrollTop=0;
}

function publicEditor(){
 return !localOnly&&!demo&&editing?.id&&editing.privacy==='public'&&$('privacy').value==='public'&&editing.statement===$('statement').value.trim()&&editing.kind===$('kind').value;
}
function privacyUI(){
 const pub=!localOnly&&$('privacy').value==='public';
 $('aidetails').hidden=!publicEditor();
 $('watchfields').hidden=localOnly||!problem({kind:$('kind').value});
 for(const id of ['compareai','mailLabel'])$(id).disabled=!pub;
 if(!pub)$('compareai').checked=false;
 $('privacyInfo').textContent=localOnly?'Local only. No cloud storage or AI.':pub?(publicEditor()?'AI is available after preview. This card stays in the owner library.':'Save and reopen this public card to use AI.'):'Stored in Supabase. AI blocked. Use the confidential workspace for device-only storage.';
}
$('privacy').onchange=contextUI;
$('kind').onchange=()=>{$('statusfield').hidden=!problem({kind:$('kind').value});privacyUI()};
async function approvedRequest(payload,valid){
 if(localOnly||demo||!valid())return;
 const before=privacyFlags([payload.statement,payload.proof?.body,payload.problem,...(payload.results||[]),...(payload.related||[]).flatMap(x=>[x.title,x.statement])].join('\n'));
 if(before.some(f=>['email','personal path','secret or identifier','confidential marking'].includes(f)))throw Error('Blocked before preview. Remove '+before.join(', ')+'.');
 const body={...payload,approved:true,privacy:'public'};
 const data=await call('mathshelf',{...body,preview:true});
 if(!valid())return;
 if(!data.input)throw Error('Only current, saved public statements can be reviewed. Refresh and retry.');
 const input=JSON.parse(data.input),all=[];
 JSON.stringify(input,(k,v)=>{if(typeof v==='string')all.push(v);return v});
 const flags=privacyFlags(all.join('\n'));
 const dlg=$('outgoing');
 $('outData').textContent=JSON.stringify(input,null,2);
 $('flags').textContent=flags.length?'Check for sensitive content — '+flags.join(', ')+'. Cancel and edit to remove it.':'Check for names, unpublished results and identifying details. Detection is incomplete.';
 $('approve').disabled=flags.some(f=>['email','personal path','secret or identifier','confidential marking'].includes(f));
 if($('approve').disabled)$('flags').textContent+=' Sending is blocked.';
 dlg.returnValue='';
 const ok=await new Promise(resolve=>{
  const finish=approved=>{
   dlg.oncancel=null;dlg.querySelector('form').onsubmit=null;
   dlg.close();resolve(approved);
  };
  dlg.oncancel=e=>{e.preventDefault();finish(false)};
  dlg.querySelector('form').onsubmit=e=>{e.preventDefault();finish(e.submitter===$('approve')&&!$('approve').disabled)};
  dlg.showModal();dlg.scrollTop=0;
 });
 $('outData').textContent='';
 if(!ok||!valid())return;
 return call('mathshelf',{...body,confirmedInput:data.input});
}
function startLocal(){
 pages.pop();
 opt($('privacy'),[['local','Confidential manuscript · local only']]);
 $('privacy').disabled=true;
 $('vault').hidden=false;$('desk').prepend($('vault'));
 $('guest').hidden=true;$('desk').hidden=false;
 for(const id of ['account','refresh','import','idle'])$(id).hidden=true;
 $('identity').textContent='Local workspace';$('sync').textContent='Network disabled';
 const localPaper={title:'Local manuscript',authors:[],url:'urn:local',source:'Local',abstract:''};
 library=[localPaper];
 $('readTex').onclick=()=>{openPaper(localPaper);$('localtex').click()};
 let file=null;
 function promptKey(f){
  file=f;$('repeatLabel').hidden=!!f;$('keyError').textContent='';
  $('purpose').textContent=f?'Open encrypted cards':'Encrypt all saved cards';
  $('unlock').showModal();
 }
 $('unlock').onclose=()=>{$('keyForm').reset();file=null};
 $('saveFile').onclick=()=>promptKey(null);
 $('openFile').onclick=()=>$('cipher').click();
 $('cipher').onchange=()=>{const f=$('cipher').files[0];$('cipher').value='';if(f)promptKey(f)};
 $('keyForm').onsubmit=async e=>{
  e.preventDefault();
  const pass=$('pass').value,source=file;
  if(!source&&pass!==$('repeatPass').value){$('keyError').textContent='Passphrases differ.';return}
  $('keySubmit').disabled=true;
  try{
   if(source){
    const rows=await readVault(source,pass);
    if(!$('unlock').open||file!==source)return;
    if(cards.length&&!confirm('Replace the cards in this tab? Download your current cards first if needed.'))return;
    cards=rows;go(4);dirty=false;
   }else{
    const blob=await sealVault(cards,pass);
    if(!$('unlock').open)return;
    const a=el('a');a.href=URL.createObjectURL(blob);a.download='MathShelf.msvault';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    notice('Check that your encrypted download was saved before leaving.');
    dirty=false;
   }
   $('unlock').close();
  }catch{$('keyError').textContent='Could not open or save. Check your passphrase, file and browser.'}
  finally{$('keySubmit').disabled=false}
 };
 addEventListener('beforeunload',e=>{if(dirty||$('editor').open){e.preventDefault();e.returnValue=''}});
 go(4);
}

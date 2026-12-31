import {kinds,texCards,findProof} from './extract.mjs?v=2';
import {mode,paragraphs} from './notes.mjs?v=2';
const $=id=>document.getElementById(id),el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n};
const row=(cls='')=>el('div','','row '+cls),chip=(txt,hot=false)=>el('span',txt,'chip'+(hot?' warm':''));
const button=(t,cb,css='')=>{const b=el('button',t,css);b.type='button';b.onclick=async()=>{b.disabled=true;try{await cb(b)}catch(e){notice(e.message)}finally{b.disabled=false}};return b};
const external=(t,url)=>{const a=el('a',t+' ↗');if(/^https:\/\/[^\s]+$/.test(url)){a.href=url;a.target='_blank';a.rel='noopener noreferrer'}return a};
const opt=(n,items)=>n.replaceChildren(...items.map(x=>Array.isArray(x)?new Option(x[1],x[0]):new Option(x,x)));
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
const pages=['Papers','Theorem shelf','Open problems','Starred','All cards'];
let db,sessionUser,demo=false,library=[],cards=[],page=0,focus=null,candidates=[],editing=null,sources=[],aiReady=false,display=40;

$('guide').onclick=()=>$('info').showModal();
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
async function call(name,body){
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
 library=[...map.values()];cards=stored;
}
function showDesk(){
 $('guest').hidden=true;$('desk').hidden=false;$('account').hidden=false;
 $('account').textContent=demo?'Exit sample':'Sign out';
 $('identity').textContent=demo?'Sample library':'Private library';
 $('sync').textContent=demo?'Changes disappear when you leave.':'Connected to GraphDigest';
 $('refresh').hidden=demo;$('import').hidden=demo;
 go(0);
}
async function init(){
 const config=await fetch('sync.json',{cache:'no-store'}).then(r=>r.json());
 db=supabase.createClient(config.url,config.key,{auth:{flowType:'pkce',detectSessionInUrl:false,storageKey:'gd.owner.v1'}});
 const code=new URL(location.href).searchParams.get('code');
 if(code){
  history.replaceState({},'',location.pathname);
  const {error}=await db.auth.exchangeCodeForSession(code);
  if(error)throw Error('This sign-in link expired. Please sign in again.');
 }
 const {data:{session}}=await db.auth.getSession();
 if(!session)return;
 const {data,error}=await db.rpc('gd_is_owner');
 if(error)throw Error('Could not verify your account. Please reload.');
 if(!data){await db.auth.signOut({scope:'local'});throw Error('This library is restricted to its owner. You can explore the sample.')}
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
 showDesk();go(4);
};
function group(i){return [library,cards.filter(c=>!problem(c)),cards.filter(problem),cards.filter(c=>c.favorite),cards][i]}
function go(i,p=null,items=[]){
 page=i;focus=p;candidates=items;display=40;$('q').value='';
 const values=focus?['All statements',...new Set(candidates.map(c=>c.kind))]:page===0?['All papers','References','Saved','Liked','Disliked']:page===2?['All progress',...states]:['All types',...new Set(group(page).map(c=>c.kind))];
 opt($('filter'),values);render();window.scrollTo(0,0);
}
function matches(x,q){
 const p=x.paper||x;
 return searchKey([p.title,p.abstract,...(p.authors||[]),x.title,x.kind,x.statement,x.notes,x.status,x.analysis,...(x.tags||[])].join(' ')).includes(q);
}
function render(){
 $('tabs').replaceChildren(...pages.map((name,i)=>{
  const b=button(name,()=>go(i),page===i?'active':'');b.append(el('span',group(i).length));return b
 }));
 $('heading').textContent=focus?'Paper details':pages[page];
 $('focus').replaceChildren();
 if(focus)paperContent($('focus'),focus,true);
 const q=searchKey($('q').value.trim()),f=$('filter').value;
 const items=(focus?candidates:group(page)).filter(x=>{
  if(q&&!matches(x,q))return false;
  if(!$('filter').selectedIndex)return true;
  return focus?x.kind===f:page===0?({References:x.reference,Saved:x.saved,Liked:x.vote===1,Disliked:x.vote===-1})[f]:page===2?x.status===f:x.kind===f
 });
 $('count').textContent=items.length+' '+(focus?'statement':page===0?'paper':'card')+(items.length===1?'':'s')+(focus?' · review against the source':'');
 const list=$('list');list.replaceChildren();
 if(!items.length)list.append(el('p',q||$('filter').selectedIndex?'No matches. Try another search.':focus?'Extract statements, choose a .tex file or add a card manually.':page===0?'Add an arXiv paper or DOI to get started.':'Open a paper to extract statements, or create a new card.','item empty'));
 for(const x of items.slice(0,display)){
  const n=el('article','','item');list.append(n);
  if(!focus&&!page)paperContent(n,x,false);else cardContent(n,x);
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
 const h=el('h3');h.append(...formula(p.title).childNodes);
 n.append(badges,h,el('p',(p.authors||[]).join(', '),'sub'));
 if(p.abstract)n.append(details('Abstract',formula(p.abstract)));
 const actions=row('actions');
 if(!full)actions.append(button('Open paper',()=>openPaper(p),'outline'));
 else{
  actions.append(button('← Papers',()=>go(0)));
  if(arxiv(p))actions.append(button('Extract from arXiv',b=>extract(p,b),'primary'));
  actions.append(button('Read .tex file',()=>$('localtex').click(),'outline'));
 }
 if(p.url.startsWith('https://'))actions.append(external('Source',p.url));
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
function suggest(c){
 const words=x=>new Set((searchKey([x.title,x.statement,...(x.tags||[])].join(' ')).match(/[a-z]{4,}/g)||[]).filter(w=>!['theorem','then','exists','such','there','with','every','from','that','which','have','this','lemma','question','conjecture','problem','claim','begin','mathcal','mathrm','left','right'].includes(w)).map(w=>w.replace(/s$/,'')));
 const a=words(c),related=linkedTo(c);
 return cards.filter(x=>!same(c,x)&&!related.includes(x)&&x.id!==c.id).map(x=>[x,[...words(x)].filter(w=>a.has(w))]).filter(x=>x[1].length).sort((x,y)=>y[1].length-x[1].length).slice(0,3);
}
function cardContent(n,c){
 const header=row('between'),labels=row(),p=c.paper||{};
 labels.append(chip(c.kind,problem(c)));
 if(problem(c)&&c.status)labels.append(chip(c.status));
 if(focus)labels.append(chip(c.id?'Saved':'Candidate'));
 header.append(labels);
 if(c.id)header.append(button(c.favorite?'★':'☆',async()=>{
  await persist({...c,favorite:!c.favorite});
 },'star'));
 const title=el('h3');title.append(...formula(c.title).childNodes);n.append(header,title,formula(c.statement));
 if(p.title&&!focus)n.append(el('p',p.title,'sub'));
 if(c.locator&&!c.locator.startsWith('https://'))n.append(el('small',c.locator));
 if(c.tags?.length)n.append(el('p',c.tags.map(t=>'#'+t).join('   '),'sub'));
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
  const line=row();line.append(el('small','Linked'));
  for(const l of links)line.append(button(l.title,()=>edit(l),'outline'));
  n.append(line);
 }
 if(c.id&&cards.length>1){
  const related=suggest(c);
  if(related.length){
   const box=el('div');for(const [l,words] of related)box.append(button(l.title+' · '+words.join(', '),()=>edit(l)));
   n.append(details('Related by keyword',box));
  }
 }
 const actions=row('actions');
 actions.append(button(c.id?'Edit card':'Review & save',()=>edit(c),c.id?'outline':'primary'),button('Copy LaTeX',async()=>{await navigator.clipboard.writeText(c.statement);notice('Statement copied.')}));
 const link=c.locator?.startsWith('https://')?c.locator:p.url;
 if(link?.startsWith('https://'))actions.append(external('Source',link));
 n.append(actions);
}
opt($('kind'),kinds);opt($('progress'),states);
$('manual').onclick=()=>edit({paper:meta(focus),kind:page===2?'Problem':'Theorem'});
$('kind').onchange=()=>$('statusfield').hidden=!problem({kind:$('kind').value});
$('statement').oninput=()=>$('preview').replaceChildren(formula($('statement').value));
function edit(c){
 editing=c;
 $('editheading').textContent=c.id?'Edit card':'New card';
 $('editmsg').textContent='';$('delete').hidden=!c.id;
 for(const k of ['kind','title','statement','notes','locator','analysis'])$(k).value=c[k]||'';
 $('favorite').checked=!!c.favorite;$('tags').value=(c.tags||[]).join(', ');
 $('progress').value=c.status||states[0];$('kind').onchange();$('statement').oninput();
 sources=[{},...library];if(c.paper?.url&&!library.some(p=>key(p)===key(c.paper)))sources.push(c.paper);
 opt($('source'),sources.map((p,i)=>[String(i),p.title||'Personal entry']));
 $('source').selectedIndex=Math.max(0,sources.findIndex(p=>key(p)===key(c.paper)));
 $('links').replaceChildren();
 const others=cards.filter(x=>x.id!==c.id);
 if(!others.length)$('links').append(el('small','Save another card first.'));
 for(const x of others){
  const lab=el('label',x.kind+' · '+x.title,'inline'),box=el('input');
  box.type='checkbox';box.value=x.id;box.checked=!!c.links?.includes(x.id);lab.prepend(box);$('links').append(lab);
 }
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
 $('findproof').disabled=false;
}
function relatedChoices(c){
 const box=$('relatedchoices');box.replaceChildren();
 const options=cards.filter(x=>x.id!==c.id&&mode(x.kind)==='result'&&x.statement.length<=3500);
 const picks=[...new Set([...linkedTo(c),...suggest(c).map(([x])=>x),...options])].filter(x=>options.includes(x));
 if(!picks.length)box.append(el('small','No eligible result cards yet.'));
 for(const x of picks){
  const label=el('label',x.title,'inline'),input=el('input');input.type='checkbox';input.value=x.id;label.prepend(input);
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
 if(!id||demo||mode($('kind').value)!=='result')return;
 const statement=$('statement').value.trim();
 if(!statement||statement.length>7000){$('aiinfo').textContent='Use a statement of 1–7,000 characters.';return}
 $('proofstatus').textContent='Looking for an exact statement and a matching proof…';
 $('findproof').disabled=true;$('explain').disabled=true;
 try{
  const data=await call('mathshelf',{action:'proof',id,kind:$('kind').value,statement,locator:$('locator').value});
  if(epoch===now)setProof(data);
 }catch{if(epoch===now)setProof({reason:'arXiv lookup failed. Retry or choose an original .tex file.'})}
 finally{if(epoch===now){$('findproof').disabled=false;$('explain').disabled=!aiReady||demo}}
}
$('findproof').onclick=searchProof;
$('prooftex').onchange=async()=>{
 const file=$('prooftex').files[0],now=++epoch;$('prooftex').value='';
 if(!file)return;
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
 const now=epoch,kind=$('kind').value,statement=$('statement').value.trim(),type=mode(kind);
 if(!statement||statement.length>7000){$('aiinfo').textContent='Use a statement of 1–7,000 characters.';return}
 if(type==='result'&&paperId()&&attached?.key!==contextKey())await searchProof();
 if(epoch!==now||!$('editor').open)return;
 const proof=type==='result'&&attached?.key===contextKey()?attached.proof:null;
 const related=type==='problem'?[...$('relatedchoices').querySelectorAll('input:checked')].map(n=>cards.find(x=>x.id===n.value)).filter(Boolean).map(({title,statement})=>({title,statement})):[];
 if(related.length>4){$('aiinfo').textContent='Choose up to four library results.';return}
 const summary=proof?' and the matched proof ('+proof.source+', '+proof.body.length+' characters)':related.length?' and these library titles and statements: '+related.map(r=>r.title).join(', '):' only';
 if(!confirm('Send the card type and statement'+summary+' to OpenAI using API credits?'+(type==='result'&&!proof?'\nNo original proof included. Proof sections will be omitted.':'')+'\nNew notes will replace this draft. Your private notes are excluded.'))return;
 $('explain').disabled=true;$('findproof').disabled=true;$('aiinfo').textContent='Checking the statement and preparing notes…';
 const old=$('analysis').value;
 try{
  const result=await call('mathshelf',{action:'explain',kind,statement,proof,related});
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
 if(!demo){
  const table=db.from('ms_cards');
  const op=!id?table.insert(stored):(remove?table.delete():table.update(stored)).eq('id',id).eq('updated_at',stamp);
  const {data,error}=await op.select().single();
  if(error)throw Error('Change not saved. Refresh the library and check for other edits.');
  stored=data;
 }else stored.id=id||crypto.randomUUID();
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
 if(!c.title||!c.statement){$('editmsg').textContent='Enter a title and statement.';return}
 c.tags=[...new Set($('tags').value.split(',').map(s=>s.trim()).filter(Boolean))];
 c.favorite=$('favorite').checked;c.status=$('progress').value;c.paper=meta(sources[$('source').selectedIndex]);
 c.links=[...$('links').querySelectorAll('input:checked')].map(b=>b.value);
 if(cards.some(x=>x.id!==c.id&&same(c,x))){$('editmsg').textContent='This statement is already saved.';return}
 if(c.analysis&&(c.statement!==editing.statement||c.kind!==editing.kind||key(c.paper)!==key(editing.paper))&&editing.analysis===c.analysis&&!confirm('Statement, type or source changed. Keep the previous AI notes?'))return;
 $('save').disabled=true;
 try{
  await persist(c);$('editor').close();
  if(!focus&&!group(page).some(x=>same(x,c)))go(problem(c)?2:1);
  notice(demo?'Saved in this sample session.':'Card saved privately.');
 }catch(e){$('editmsg').textContent=e.message}finally{$('save').disabled=false}
};
$('delete').onclick=async()=>{
 if(!editing.id||!confirm('Delete this card and its private notes? The source paper will stay in GraphDigest.'))return;
 $('delete').disabled=true;
 try{await persist(editing,true);$('editor').close();notice('Card deleted.')}catch(e){$('editmsg').textContent=e.message}finally{$('delete').disabled=false}
};

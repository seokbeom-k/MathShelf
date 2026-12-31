'use strict';
// Keep text accents in sync with formulas.tex_text. Math belongs to KaTeX.
function texText(text){
 if(!text || !text.includes('\\'))return text;
 const marks={"'": "\u0301", "~": "\u0303", "^": "\u0302", "\"": "\u0308", "H": "\u030b", "c": "\u0327", "k": "\u0328", "u": "\u0306", "v": "\u030c", "r": "\u030a", "=": "\u0304", ".": "\u0307", "b": "\u0331", "d": "\u0323", "`": "\u0300"};
 return text.split(/((?<!\\)\$\$[\s\S]+?\$\$|(?<!\\)\$(?:\\\$|[^$])+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\])/g).map((part,i)=>i%2?part:
  part.replace(/\{(\\([Hckuvrbd](?![a-zA-Z])|['~^"=.`]) *(?:\{([A-Za-z]|\\[ij])\}|([A-Za-z]|\\[ij](?![a-zA-Z]))))\}|\\([Hckuvrbd](?![a-zA-Z])|['~^"=.`]) *(?:\{([A-Za-z]|\\[ij])\}|([A-Za-z]|\\[ij](?![a-zA-Z])))/g,(_,group,a,b,c,d,e,f)=>
   ((b||c||e||f).slice(-1)+marks[a||d]).normalize('NFC'))).join('');
}
function cleanPaper(p){
 p.title=texText(p.title);
 p.abstract=texText(p.abstract);
 if(Array.isArray(p.authors))p.authors=p.authors.map(texText);
 return p;
}
// Fold accents for search only. Keep the original spelling for display.
const latinSearchForms={ł:'l',ø:'o',đ:'d',ð:'d',þ:'th',æ:'ae',œ:'oe',ß:'ss',ı:'i',ħ:'h',ŋ:'n',ŧ:'t'};
function searchKey(text){
 return texText(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  .replace(/[łøđðþæœßıħŋŧ]/gu,ch=>latinSearchForms[ch]);
}
function matchesPaper(p,term){
 return !term || searchKey([p.title,p.abstract,...p.authors].join(' ')).includes(term);
}
// Same deterministic model in the browser and in the private mail job.
function graphPreferences(papers,feedback){
 const key=p=>p.url.replace(/v\d+$/,'');
 const votes=new Map(feedback.filter(r=>r.vote===1||r.vote===-1).map(r=>[key(r.paper),r]));
 const n=votes.size,weight=!n?0:n<=10?.1:n<=30?.25:n<=100?.4:.5;
 const refs=new Map(feedback.filter(r=>r.reference===true&&!votes.has(key(r.paper))).map(r=>[key(r.paper),r]));
 const refWeight=refs.size?.20:0;
 if(!n&&!refs.size)return {weight,order:ids=>ids.slice()};
 const stop=new Set('the and for let graph graphs from with are this that then can any which have has show prove there every each theorem number result where such some given these two one all more most paper also our than vertex vertices edge edges set problem using only'.split(' '));
 function features(p){
  const f=new Map();
  for(const [text,w] of [[p.title,4],[p.abstract||'',1]]){
   const words=(texText(text).toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').match(/[a-z]{3,}/g)||[])
    .filter(t=>!stop.has(t)).map(t=>t.replace('colour','color').replace(/([^s])s$/,'$1'));
   const add=(t,a)=>f.set(t,(f.get(t)||0)+a);
   words.forEach((t,i)=>{
    add(t,w);
    if(i)add(words[i-1]+' '+t,1.5*w);
   });
   for(const [tag,rx] of [
    ['color',/dichromatic|dicolou?r|acyclic vertex colou?r|directed clique number/i],
    ['domination',/domination|dominating set|dominating pair/i],
    ['embedding',/unavoidab|outbranching|oriented ramsey|inbranching/i],
    ['hamilton',/hamilton|spanning cycle/i],
    ['width',/clique.width|rank.width|treewidth|pathwidth|cycle rank/i],
    ['pls',/proof.label|local certification|distributed verification/i],
    ['heroes',/heroes|heroic|rebels|hero tournament/i]
   ])if(rx.test(text))add('@'+tag,6*w);
  }
  return f
 }
 const docs=new Map([...papers,...Array.from(votes.values(),v=>v.paper),...Array.from(refs.values(),r=>r.paper)].map(p=>[key(p),features(p)]));
 const counts=new Map();
 for(const d of docs.values())for(const t of d.keys())counts.set(t,(counts.get(t)||0)+1);
 for(const d of docs.values()){
  let len=0;
  for(const [t,v] of d){
   const x=Math.sqrt(v)*(t.startsWith('@')?3:1+Math.log((1+docs.size)/(1+counts.get(t))));
   len+=x*x;d.set(t,x);
  }
  for(const [t,v] of d)d.set(t,v/Math.sqrt(len))
 }
 function similarity(p,id){
  let dot=0;const ref=docs.get(id);
  for(const [t,v] of docs.get(key(p)))dot+=v*(ref.get(t)||0);
  return Math.min(1,dot)
 }
 const affinity=p=>{
  if(votes.has(key(p)))return votes.get(key(p)).vote;
  let up=0,down=0;
  for(const [id,r] of votes){
   const dot=similarity(p,id);
   if(r.vote===1)up=Math.max(up,dot);else down=Math.max(down,dot)
  }
  return Math.tanh(3*(up-down));
 };
 const values=papers.map(affinity);
 const related=papers.map(p=>{
  if(votes.get(key(p))?.vote===-1)return 0;
  let best=0;
  for(const id of refs.keys()){
   if(id!==key(p))best=Math.max(best,similarity(p,id));
  }
  return Math.tanh(3*best);
 });
 return {weight,order(ids){
  return ids.map((id,i)=>({id,score:(1-weight-refWeight)*(1-i/Math.max(1,ids.length-1))+weight*(values[id]+1)/2+refWeight*related[id]}))
   .sort((a,b)=>b.score-a.score).map(x=>x.id);
 }};
}
if(typeof module!=='undefined'&&module.exports){
 module.exports=graphPreferences;
 if(require.main===module){
  const {papers,feedback}=JSON.parse(require('fs').readFileSync(0,'utf8'));
  process.stdout.write(JSON.stringify(graphPreferences(papers,feedback).order(papers.map((_,i)=>i))));
 }
}

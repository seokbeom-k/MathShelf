export const kinds=['Theorem','Lemma','Proposition','Corollary','Definition','Claim','Observation','Conjecture','Question','Problem'];
const aliases={thm:'Theorem',lem:'Lemma',prop:'Proposition',cor:'Corollary',defn:'Definition',def:'Definition',obs:'Observation',conj:'Conjecture',ques:'Question',prob:'Problem',openproblem:'Problem'};
function kindOf(text){
 const k=text.toLowerCase().replace(/[\s_*.-]/g,'');
 return kinds.find(x=>k===x.toLowerCase())||aliases[k];
}
export function texCards(src,file='LaTeX'){
 const t=src.replace(/\\begin\{(verbatim|comment|lstlisting)\}[\s\S]*?\\end\{\1\}|(?<!\\)%[^\n]*/g,s=>s.replace(/[^\n]/g,' '));
 const custom=new Map(),out=[],marks=[];
 for(const m of t.matchAll(/\\newtheorem\*?\s*\{([\w*.-]+)\}\s*(?:\[[^\]]+\]\s*)?\{([^{}]*)\}/g))custom.set(m[1],kindOf(m[2]));
 for(const m of t.matchAll(/\\begin\{([\w*.-]+)\}\s*(?:\[([^\]]+)\])?/g)){
  const kind=custom.get(m[1])||kindOf(m[1]);if(!kind)continue;
  const start=m.index+m[0].length,end=t.indexOf('\\end{'+m[1]+'}',start);
  if(end<0||end-start>30000)continue;
  const body=t.slice(start,end),label=body.match(/\\label\{([^{}]+)\}/)?.[1];
  const statement=body.replace(/\\label\{[^{}]+\}/g,'').trim();
  if(statement)marks.push({label,end:end+m[1].length+6,index:out.length});
  if(statement)out.push({kind,title:(kind+(m[2]?' · '+m[2]:label?' · '+label:'')).slice(0,500),statement,locator:file+' · line '+t.slice(0,m.index).split('\n').length});
  if(out.length===300)break;
 }
 for(const m of t.matchAll(/\\begin\{proof\*?\}\s*(?:\[([^\]]*)\])?/g)){
  const mid=m.index+m[0].length,end=t.indexOf('\\end{'+(m[0].includes('proof*')?'proof*':'proof')+'}',mid);
  if(end<0||t.slice(mid,end).includes('\\begin{proof'))continue;
  const head=(m[1]||'').trim();
  const refs=[...head.matchAll(/\\(?:auto|c|C)?ref\{([^{}]+)\}/g)];
  let hits=[];
  if(refs.length===1&&/^proof\s+of\b/i.test(head))hits=marks.filter(x=>x.label===refs[0][1]);
  else if(!head||/^proof\.?$/i.test(head)){
   const last=marks.filter(x=>x.end<=m.index).at(-1);
   if(last&&!t.slice(last.end,m.index).trim())hits=[last];
  }
  if(hits.length===1)bind(out[hits[0].index],t.slice(mid,end).trim(),file+' · proof at line '+t.slice(0,m.index).split('\n').length);
 }
 return out;
}
// Proofs are transient. Do not include them in list responses or Supabase rows.
function bind(card,body,source){
 if(!card||!body||['Conjecture','Question','Problem','Definition'].includes(card.kind))return;
 const value=Object.hasOwn(card,'proof')?null:{body,source};
 Object.defineProperty(card,'proof',{value,configurable:true});
}
export function findProof(cards,kind,statement,locator=''){
 const flat=s=>s.replace(/\s+/g,' ').trim();
 let matches=cards.filter(c=>c.kind===kind&&flat(c.statement)===flat(statement));
 if(matches.length>1)matches=matches.filter(x=>x.locator===locator);
 const proof=matches.length===1&&matches[0].proof;
 if(!proof)return {reason:'No unique, complete proof was matched to this exact statement.'};
 if(proof.body.length>32000)return {reason:'Proof exceeds 32,000 characters. It was not truncated or sent.'};
 return {proof};
}
function text(html){
 return html.replace(/<math\b([^>]*)>[\s\S]*?<\/math>/gi,(whole,a)=>{
  const tex=a.match(/alttext="([^"]*)"/)?.[1]||whole.match(/<annotation[^>]*>([\s\S]*?)<\/annotation>/)?.[1];
  return tex?' $'+tex+'$ ':whole
 }).replace(/<\/(?:p|tr|li)>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&(amp|quot|lt|gt|apos|nbsp|#x[\da-f]+|#\d+);/gi,(_,s)=>{
  if(s[0]!=='#')return {amp:'&',quot:'"',lt:'<',gt:'>',apos:"'",nbsp:' '}[s]||_;
  const n=s[1]==='x'?parseInt(s.slice(2),16):Number(s.slice(1));return n>=0&&n<=1114111?String.fromCodePoint(n):_;
 }).replace(/[ \t\u00a0]+/g,' ').replace(/ +([.,;:])/g,'$1').replace(/\n\s*\n/g,'\n').trim();
}
export function htmlCards(source,id){
 let depth=0,card;const out=[],blocks=[];
 for(const tag of source.matchAll(/<\/?div\b[^>]*>/gi)){
  if(tag[0][1]!=='/'){
   depth++;
   if(!card&&/\bltx_theorem\b/.test(tag[0]))card={depth,start:tag.index+tag[0].length,kind:tag[0].match(/ltx_theorem_([\w-]+)/)?.[1],anchor:tag[0].match(/\bid="([\w:.-]+)"/)?.[1]};
  }else{
   if(card&&card.depth===depth){
    const body=source.slice(card.start,tag.index),h=body.match(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/i)?.[0]||'';
    const title=text(h).replace(/\.$/,'');
    const kind=kindOf(title.match(/^(?:Open Problem|[a-z]+)/i)?.[0]||'')||kindOf(card.kind||'');
    const statement=text(body.replace(h,'').split(/<div[^>]+class="ltx_proof/)[0]);
    if(kind&&statement&&statement.length<=30000)out.push({kind,title:(title||kind).slice(0,500),statement,locator:'https://arxiv.org/html/'+id+(card.anchor?'#'+card.anchor:'')});
    if(kind&&statement&&statement.length<=30000)blocks.push({...card,end:tag.index+tag[0].length,item:out.at(-1)});
    card=null;
   }
   depth--;
  }
  if(out.length>=300)break;
 }
 const target=anchor=>{const a=blocks.filter(b=>b.anchor===anchor);return a.length===1?a[0].item:null};
 let level=0,proof;
 for(const tag of source.matchAll(/<\/?div\b[^>]*>/gi)){
  if(tag[0][1]!=='/'){
   level++;
   if(!proof&&/\bltx_proof\b/.test(tag[0]))proof={level,at:tag.index,start:tag.index+tag[0].length,id:tag[0].match(/\bid="([\w:.-]+)"/)?.[1]};
  }else{
   if(proof&&proof.level===level){
    const raw=source.slice(proof.start,tag.index);
    const head=raw.match(/^\s*(<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>)/i)?.[1]||'';
    const title=text(head).replace(/\.$/,'').trim();
    const anchors=[...head.matchAll(/href="#([\w:.-]+)"/g)];
    let hit;
    if(/^proof of\b/i.test(title)&&anchors.length===1)hit=target(anchors[0][1]);
    else if(/^proof of\b/i.test(title)&&!anchors.length){
     const matches=out.filter(c=>c.title.toLowerCase()===title.slice(9).trim().toLowerCase());
     if(matches.length===1)hit=matches[0];
    }else if(/^proof$/i.test(title)){
     const last=blocks.filter(b=>b.end<=proof.at).at(-1);
     if(last&&!source.slice(last.end,proof.at).trim())hit=last.item;
     const prev=source.slice(Math.max(0,proof.at-2500),proof.at).match(/(<p\b[^>]*>(?:(?!<p\b)[\s\S])*?<\/p>)\s*<\/div>\s*$/i)?.[1];
     if(!hit&&prev&&/^See (?:(?:Theorem|Lemma|Proposition|Corollary|Claim|Observation) )?[\w.]+\.?$/i.test(text(prev))){
      const ref=[...prev.matchAll(/href="#([\w:.-]+)"/g)];
      if(ref.length===1)hit=target(ref[0][1]);
     }
    }
    bind(hit,text(raw.replace(head,'')),'https://arxiv.org/html/'+id+(proof.id?'#'+proof.id:''));
    proof=null;
   }
   level--;
  }
 }
 return out;
}

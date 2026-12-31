export const kinds=['Theorem','Lemma','Proposition','Corollary','Definition','Claim','Observation','Conjecture','Question','Problem'];
const aliases={thm:'Theorem',lem:'Lemma',prop:'Proposition',cor:'Corollary',defn:'Definition',def:'Definition',obs:'Observation',conj:'Conjecture',ques:'Question',prob:'Problem',openproblem:'Problem'};
function kindOf(text){
 const k=text.toLowerCase().replace(/[\s_*.-]/g,'');
 return kinds.find(x=>k===x.toLowerCase())||aliases[k];
}
export function texCards(src,file='LaTeX'){
 const t=src.replace(/\\begin\{(verbatim|comment|lstlisting)\}[\s\S]*?\\end\{\1\}|(?<!\\)%[^\n]*/g,s=>s.replace(/[^\n]/g,' '));
 const custom=new Map(),out=[];
 for(const m of t.matchAll(/\\newtheorem\*?\s*\{([\w*.-]+)\}\s*(?:\[[^\]]+\]\s*)?\{([^{}]*)\}/g))custom.set(m[1],kindOf(m[2]));
 for(const m of t.matchAll(/\\begin\{([\w*.-]+)\}\s*(?:\[([^\]]+)\])?/g)){
  const kind=custom.get(m[1])||kindOf(m[1]);if(!kind)continue;
  const start=m.index+m[0].length,end=t.indexOf('\\end{'+m[1]+'}',start);
  if(end<0||end-start>30000)continue;
  const body=t.slice(start,end),label=body.match(/\\label\{([^{}]+)\}/)?.[1];
  const statement=body.replace(/\\label\{[^{}]+\}/g,'').trim();
  if(statement)out.push({kind,title:(kind+(m[2]?' · '+m[2]:label?' · '+label:'')).slice(0,500),statement,locator:file+' · line '+t.slice(0,m.index).split('\n').length});
  if(out.length===300)break;
 }
 return out;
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
 let depth=0,card;const out=[];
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
    card=null;
   }
   depth--;
  }
  if(out.length>=300)break;
 }
 return out;
}

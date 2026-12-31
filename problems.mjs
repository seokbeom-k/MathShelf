// Preserve quantifiers, negation, numerical thresholds and case in math.
export function problemKey(statement){
 const s=statement.normalize('NFC')
  .replace(/^\s*(?:(?:open )?(?:problem|question|conjecture)\s*[:.]\s*|is (?:it|the following) true (?:that )?)/i,'')
  .replace(/\\(?:\(|\)|\[|\])|\$/g,'')
  .replace(/\\(?:left|right|displaystyle)\b/g,'')
  .replace(/\\(?:,|;|!|quad\b|qquad\b)/g,' ')
  .replace(/\\(geqslant|geq|ge)(?![a-zA-Z])/g,'≥')
  .replace(/\\(leqslant|leq|le)(?![a-zA-Z])/g,'≤')
  .replace(/\\chi(?![a-zA-Z])/g,'χ')
  .replace(/\\(?:overrightarrow|vec)\s*(?:\{χ\}|χ)/g,'χ⃗')
  .replace(/\\(?:mathrm|operatorname|text)\{Forb\}/g,'Forb')
  .replace(/\s+/g,' ').trim().replace(/[.?]$/,'').trim()
  .replace(/\s*([≤≥=<>^_(){}.,])\s*/g,'$1')
  .replace(/\s*[-–‑]\s*(bound(?:ed|ing)|free)\b/g,'-$1')
  .replace(/\b(?:For all|For any|For every)\b/g,'For every')
  .replace(/\bthere (?:exists|is) an?\b/g,'there exists a');
 const forest=s.replace(/^(?:For every|Every) /,'')
  .replace(/Forb(?:_\{ind\}|_ind|ind)/g,'Forbind')
  .replace(/\\(?:vec|overrightarrow)\s*\{?([A-Z])\}?/g,'$1')
  .replace(/\s+/g,'');
 if(/^(For every|Every) /.test(s)){
  if(/^(?:forest(?:[A-Z])?isχ-bounding|forest([A-Z]),?Forbind\(\1\)isχ-bounded)$/.test(forest))return 'family:forest-chi';
  if(/^(?:orientedforest(?:[A-Z])?isχ⃗-bounding|orientedforest([A-Z]),?Forbind\(\1\)isχ⃗-bounded)$/.test(forest))return 'family:oriented-forest-dichi';
 }
 return 'text:'+s;
}

export function problemGroups(entries,verified){
 const indexed=entries.map(c=>[c,problemKey(c.statement)]);
 const aliases=new Map(),groups=new Map();
 for(const [c,key] of indexed){
  const match=verified.get(c.id);
  if(match&&match.statement===c.statement)aliases.set(key,match.family);
 }
 for(const [c,key] of indexed){
  const id=c.tags?.includes('keep-separate')?c:aliases.get(key)||key;
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(c);
 }
 // Prefer a recorded resolution, then a starred or actively studied source.
 const score=c=>8*(c.status==='Solved')+4*!!c.favorite+2*['Working on','Partial progress'].includes(c.status)+Number(!c.tags?.includes('status-unverified'));
 return [...groups.values()].map(rows=>rows.sort((a,b)=>score(b)-score(a)));
}

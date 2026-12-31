export function mode(kind){
 return ['Conjecture','Problem','Question'].includes(kind)?'problem':kind==='Definition'?'definition':'result';
}
export function paragraphs(body){
 return body.split(/\n+/).map(s=>s.trim()).filter(s=>s&&s!=='∎').map((s,i)=>({id:'P'+(i+1),text:s}));
}

async function vaultKey(pass,salt){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function sealVault(data,pass){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},await vaultKey(pass,salt),new TextEncoder().encode(JSON.stringify(data)));
 return new Blob(['MS01',salt,iv,bytes]);
}
async function readVault(file,pass){
 if(file.size>50000000)throw Error();
 const b=new Uint8Array(await file.arrayBuffer());
 if(new TextDecoder().decode(b.slice(0,4))!=='MS01')throw Error();
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(20,32)},await vaultKey(pass,b.slice(4,20)),b.slice(32));
 const data=JSON.parse(new TextDecoder().decode(bytes));
 if(!Array.isArray(data)||!data.every(c=>c.privacy==='local'&&typeof c.statement==='string'&&typeof c.title==='string'))throw Error();
 return data;
}

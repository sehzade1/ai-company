const fs=require('fs');
for(const t of ['T2']){
  const b=fs.readFileSync('logs/gemini-draft-v2-'+t+'.txt');
  let s=b[0]===0xFF?b.toString('utf16le'):b.toString('utf8');
  s=s.replace(/^﻿/,'');
  const m=s.match(/```js\r?\n([\s\S]*?)```/);
  const tail=s.slice(-300).replace(/\r?\n/g,' | ');
  if(m){fs.writeFileSync('drafts/gemini2-'+t+'.js',m[1]);console.log(t,'ok',m[1].length);}
  else{console.log(t,'NO BLOCK',s.slice(0,200));}
  console.log(tail);
}

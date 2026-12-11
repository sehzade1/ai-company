const fs=require('fs');
for(const n of [1,2,3])for(const t of ['T1','T2','T3','T4']){
  const f=`logs/gemini-draft-d${n}-${t}.txt`;
  const b=fs.readFileSync(f);let s=b[0]===0xFF?b.toString('utf16le'):b.toString('utf8');
  const m=s.match(/```(?:js|javascript)\r?\n([\s\S]*?)```/);
  if(m)fs.writeFileSync(`drafts/gemini-d${n}-${t}.js`,m[1]);else console.log('NOBLOCK',f,s.slice(0,150));
}

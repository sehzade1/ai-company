function parseCsv(text, opts){
  if(typeof text!=='string') throw new TypeError('text');
  if(opts!==undefined&&(opts===null||typeof opts!=='object'||Array.isArray(opts))) throw new TypeError('opts');
  const delimiter=(opts&&opts.delimiter!==undefined)?opts.delimiter:',';
  if(typeof delimiter!=='string'||delimiter.length!==1||delimiter==='"'||delimiter==='\r'||delimiter==='\n') throw new RangeError('delimiter');
  if(text.charCodeAt(0)===0xFEFF) text=text.slice(1);
  const rows=[]; if(text==='') return rows;
  let row=[], i=0; const n=text.length;
  for(;;){
    let field='';
    if(text[i]==='"'){
      i++; let closed=false;
      while(i<n){
        if(text[i]==='"'){ if(text[i+1]==='"'){field+='"';i+=2;} else {i++;closed=true;break;} }
        else field+=text[i++];
      }
      if(!closed) throw new SyntaxError('unterminated');
      if(i<n&&text[i]!==delimiter&&text[i]!=='\n'&&!(text[i]==='\r'&&text[i+1]==='\n')) throw new SyntaxError('after quote');
    } else {
      while(i<n&&text[i]!==delimiter&&text[i]!=='\n'&&!(text[i]==='\r'&&text[i+1]==='\n')) field+=text[i++];
    }
    row.push(field);
    if(i>=n){rows.push(row);break;}
    if(text[i]===delimiter){i++; continue;}
    i+= text[i]==='\r'?2:1;
    rows.push(row); row=[];
    if(i>=n) break;
  }
  return rows;
}
module.exports={parseCsv};

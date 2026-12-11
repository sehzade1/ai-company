function isPlain(o){return o!==null&&typeof o==='object'&&!Array.isArray(o);}
function mergeRanges(ranges, opts){
  if(!Array.isArray(ranges)) throw new TypeError('ranges');
  if(opts!==undefined && !isPlain(opts)) throw new TypeError('opts');
  const {endInclusive=true, mergeAdjacent=false}=opts||{};
  if(typeof endInclusive!=='boolean'||typeof mergeAdjacent!=='boolean') throw new TypeError('opts values');
  for(const r of ranges){
    if(!Array.isArray(r)||r.length!==2||typeof r[0]!=='number'||typeof r[1]!=='number'||!Number.isFinite(r[0])||!Number.isFinite(r[1])) throw new TypeError('range');
  }
  for(const r of ranges) if(r[0]>r[1]) throw new RangeError('start>end');
  if(mergeAdjacent&&endInclusive) for(const r of ranges) if(!Number.isInteger(r[0])||!Number.isInteger(r[1])) throw new RangeError('int');
  let list=ranges.map(r=>[r[0],r[1]]);
  if(!endInclusive) list=list.filter(r=>r[0]!==r[1]);
  list.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const slack=(endInclusive&&mergeAdjacent)?1:0;
  const out=[];
  for(const r of list){
    const last=out[out.length-1];
    if(last&&r[0]<=last[1]+slack){ if(r[1]>last[1]) last[1]=r[1]; }
    else out.push(r);
  }
  return out;
}
module.exports={mergeRanges};

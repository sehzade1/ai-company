const posInt=v=>typeof v==='number'&&Number.isInteger(v)&&v>0;
class Inventory{
  constructor(cfg){
    if(cfg===null||typeof cfg!=='object') throw new TypeError('cfg');
    const {slots,stackLimits={},defaultStack=1}=cfg;
    if(!posInt(slots)) throw new RangeError('slots');
    if(!posInt(defaultStack)) throw new RangeError('defaultStack');
    if(stackLimits===null||typeof stackLimits!=='object'||Array.isArray(stackLimits)) throw new TypeError('stackLimits');
    for(const k of Object.keys(stackLimits)) if(!posInt(stackLimits[k])) throw new RangeError('limit');
    this._limits=Object.assign({},stackLimits); this._def=defaultStack;
    this._slots=new Array(slots).fill(null);
  }
  _lim(item){return Object.prototype.hasOwnProperty.call(this._limits,item)?this._limits[item]:this._def;}
  _chk(item,qty){
    if(typeof item!=='string'||item==='') throw new TypeError('item');
    if(typeof qty!=='number') throw new TypeError('qty');
    if(!posInt(qty)) throw new RangeError('qty');
  }
  add(item,qty){
    this._chk(item,qty); const lim=this._lim(item); let left=qty;
    for(const s of this._slots){ if(left&&s&&s.item===item&&s.qty<lim){const t=Math.min(lim-s.qty,left);s.qty+=t;left-=t;} }
    for(let i=0;i<this._slots.length&&left;i++){ if(!this._slots[i]){const t=Math.min(lim,left);this._slots[i]={item,qty:t};left-=t;} }
    return qty-left;
  }
  count(item){let c=0;for(const s of this._slots) if(s&&s.item===item) c+=s.qty;return c;}
  remove(item,qty){
    this._chk(item,qty);
    if(this.count(item)<qty) throw new Error('insufficient');
    let left=qty;
    for(let i=this._slots.length-1;i>=0&&left;i--){ const s=this._slots[i]; if(s&&s.item===item){const t=Math.min(s.qty,left);s.qty-=t;left-=t;if(!s.qty)this._slots[i]=null;} }
    return qty;
  }
  snapshot(){return this._slots.map(s=>s?{item:s.item,qty:s.qty}:null);}
  capacityFor(item){
    if(typeof item!=='string'||item==='') throw new TypeError('item');
    const lim=this._lim(item); let c=0;
    for(const s of this._slots){ if(!s) c+=lim; else if(s.item===item) c+=Math.max(0,lim-s.qty); }
    return c;
  }
  batch(ops){
    if(!Array.isArray(ops)) throw new TypeError('ops');
    const saved=this.snapshot(); let n=0;
    try{
      for(const o of ops){
        if(o===null||typeof o!=='object'||(o.op!=='add'&&o.op!=='remove')) throw new Error('bad op');
        if(o.op==='add'){ if(this.add(o.item,o.qty)<o.qty) throw new Error('no space'); }
        else this.remove(o.item,o.qty);
        n++;
      }
    }catch(e){ this._slots=saved; throw e; }
    return n;
  }
  static transfer(src,dst,item,qty,opts){
    if(!(src instanceof Inventory)||!(dst instanceof Inventory)) throw new TypeError('inv');
    if(src===dst) throw new Error('same inventory');
    if(opts!==undefined&&(opts===null||typeof opts!=='object')) throw new TypeError('opts');
    const partial=!!(opts&&opts.partial);
    src._chk(item,qty);
    if(src.count(item)<qty) throw new Error('insufficient');
    const cap=dst.capacityFor(item);
    if(cap<qty&&!partial) throw new Error('no space');
    const m=Math.min(qty,cap);
    if(m===0) return 0;
    src.remove(item,m); dst.add(item,m); return m;
  }
}
module.exports={Inventory};

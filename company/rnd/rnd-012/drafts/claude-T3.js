'use strict';

function isPlainObject(o) {
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return false;
  const p = Object.getPrototypeOf(o);
  return p === Object.prototype || p === null;
}
const isPosInt = (n) => typeof n === 'number' && Number.isInteger(n) && n > 0;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function checkItem(item) {
  if (typeof item !== 'string' || item.length === 0) throw new TypeError('item must be a non-empty string');
}
function checkQty(qty) {
  if (typeof qty !== 'number') throw new TypeError('qty must be a number');
  if (!isPosInt(qty)) throw new RangeError('qty must be a positive integer');
}

class Inventory {
  constructor(config) {
    if (!isPlainObject(config)) throw new TypeError('config must be an object');
    const { slots } = config;
    const stackLimits = config.stackLimits === undefined ? {} : config.stackLimits;
    const defaultStack = config.defaultStack === undefined ? 1 : config.defaultStack;
    if (!isPosInt(slots)) throw new RangeError('slots must be a positive integer');
    if (!isPosInt(defaultStack)) throw new RangeError('defaultStack must be a positive integer');
    if (!isPlainObject(stackLimits)) throw new TypeError('stackLimits must be an object');
    const limits = new Map();
    for (const k of Object.keys(stackLimits)) {
      if (!isPosInt(stackLimits[k])) throw new RangeError('invalid stack limit for ' + k);
      limits.set(k, stackLimits[k]);
    }
    this._limits = limits;
    this._default = defaultStack;
    this._slots = new Array(slots).fill(null);
  }

  _limit(item) {
    return this._limits.has(item) ? this._limits.get(item) : this._default;
  }

  add(item, qty) {
    checkItem(item); checkQty(qty);
    const limit = this._limit(item);
    let left = qty;
    for (let i = 0; i < this._slots.length && left > 0; i++) {
      const s = this._slots[i];
      if (s && s.item === item && s.qty < limit) {
        const t = Math.min(left, limit - s.qty);
        s.qty += t; left -= t;
      }
    }
    for (let i = 0; i < this._slots.length && left > 0; i++) {
      if (this._slots[i] === null) {
        const t = Math.min(left, limit);
        this._slots[i] = { item, qty: t }; left -= t;
      }
    }
    return qty - left;
  }

  remove(item, qty) {
    checkItem(item); checkQty(qty);
    if (this.count(item) < qty) throw new Error('insufficient');
    let left = qty;
    for (let i = this._slots.length - 1; i >= 0 && left > 0; i--) {
      const s = this._slots[i];
      if (s && s.item === item) {
        const t = Math.min(left, s.qty);
        s.qty -= t; left -= t;
        if (s.qty === 0) this._slots[i] = null;
      }
    }
    return qty;
  }

  count(item) {
    checkItem(item);
    let c = 0;
    for (const s of this._slots) if (s && s.item === item) c += s.qty;
    return c;
  }

  snapshot() {
    return this._slots.map(s => (s ? { item: s.item, qty: s.qty } : null));
  }

  capacityFor(item) {
    checkItem(item);
    const limit = this._limit(item);
    let c = 0;
    for (const s of this._slots) {
      if (s === null) c += limit;
      else if (s.item === item) c += Math.max(0, limit - s.qty);
    }
    return c;
  }

  batch(ops) {
    if (!Array.isArray(ops)) throw new TypeError('ops must be an array');
    const saved = this.snapshot();
    try {
      let applied = 0;
      for (const o of ops) {
        if (o === null || typeof o !== 'object') throw new Error('bad op');
        if (o.op === 'add') {
          checkItem(o.item); checkQty(o.qty);
          const got = this.add(o.item, o.qty);
          if (got < o.qty) throw new Error('no space');
        } else if (o.op === 'remove') {
          this.remove(o.item, o.qty);
        } else {
          throw new Error('bad op');
        }
        applied++;
      }
      return applied;
    } catch (e) {
      this._slots = saved;
      throw e;
    }
  }

  static transfer(src, dst, item, qty, opts) {
    if (!(src instanceof Inventory) || !(dst instanceof Inventory)) throw new TypeError('src and dst must be Inventory');
    if (src === dst) throw new Error('same inventory');
    checkItem(item); checkQty(qty);
    let partial = false;
    if (opts !== undefined) {
      if (!isPlainObject(opts)) throw new TypeError('opts must be an object');
      if (opts.partial !== undefined) {
        if (typeof opts.partial !== 'boolean') throw new TypeError('partial must be boolean');
        partial = opts.partial;
      }
    }
    if (src.count(item) < qty) throw new Error('insufficient');
    const cap = dst.capacityFor(item);
    let n = qty;
    if (cap < qty) {
      if (!partial) throw new Error('no space');
      n = cap;
    }
    if (n === 0) return 0;
    src.remove(item, n);
    dst.add(item, n);
    return n;
  }
}

module.exports = { Inventory };

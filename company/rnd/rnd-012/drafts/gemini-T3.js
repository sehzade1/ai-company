'use strict';

function isPositiveInt(value) {
  return Number.isInteger(value) && value > 0;
}

function isPlainObject(value) {
  return Object.prototype.toString.call(value) === '[object Object]';
}

function validateItem(item) {
  if (typeof item !== 'string' || item.length === 0) {
    throw new TypeError('item must be a non-empty string');
  }
}

function validateQty(qty) {
  if (typeof qty !== 'number') {
    throw new TypeError('qty must be a number');
  }
  if (!isPositiveInt(qty)) {
    throw new RangeError('qty must be a positive integer');
  }
}

class Inventory {
  #slots;
  #limits;
  #defaultStack;

  constructor(options) {
    if (!isPlainObject(options)) {
      throw new TypeError('options must be a plain object');
    }

    const { slots, stackLimits = {}, defaultStack = 1 } = options;

    if (!isPositiveInt(slots)) {
      throw new RangeError('slots must be a positive integer');
    }
    if (!isPositiveInt(defaultStack)) {
      throw new RangeError('defaultStack must be a positive integer');
    }
    if (!isPlainObject(stackLimits)) {
      throw new TypeError('stackLimits must be a plain object');
    }

    const limits = new Map();
    for (const key of Object.keys(stackLimits)) {
      validateItem(key);
      const limit = stackLimits[key];
      if (!isPositiveInt(limit)) {
        throw new RangeError(`stack limit for "${key}" must be a positive integer`);
      }
      limits.set(key, limit);
    }

    this.#slots = new Array(slots).fill(null);
    this.#limits = limits;
    this.#defaultStack = defaultStack;
  }

  #limitFor(item) {
    return this.#limits.has(item) ? this.#limits.get(item) : this.#defaultStack;
  }

  #restore(snap) {
    this.#slots = snap;
  }

  add(item, qty) {
    validateItem(item);
    validateQty(qty);

    const limit = this.#limitFor(item);
    let remaining = qty;

    for (let i = 0; i < this.#slots.length && remaining > 0; i++) {
      const slot = this.#slots[i];
      if (slot !== null && slot.item === item && slot.qty < limit) {
        const space = limit - slot.qty;
        const added = Math.min(space, remaining);
        slot.qty += added;
        remaining -= added;
      }
    }

    for (let i = 0; i < this.#slots.length && remaining > 0; i++) {
      if (this.#slots[i] === null) {
        const added = Math.min(limit, remaining);
        this.#slots[i] = { item, qty: added };
        remaining -= added;
      }
    }

    return qty - remaining;
  }

  remove(item, qty) {
    validateItem(item);
    validateQty(qty);

    if (this.count(item) < qty) {
      throw new Error('insufficient');
    }

    let remaining = qty;
    for (let i = this.#slots.length - 1; i >= 0 && remaining > 0; i--) {
      const slot = this.#slots[i];
      if (slot !== null && slot.item === item) {
        const taken = Math.min(slot.qty, remaining);
        slot.qty -= taken;
        remaining -= taken;
        if (slot.qty === 0) {
          this.#slots[i] = null;
        }
      }
    }

    return qty;
  }

  count(item) {
    validateItem(item);

    let total = 0;
    for (let i = 0; i < this.#slots.length; i++) {
      const slot = this.#slots[i];
      if (slot !== null && slot.item === item) {
        total += slot.qty;
      }
    }
    return total;
  }

  snapshot() {
    return this.#slots.map((slot) => (slot === null ? null : { item: slot.item, qty: slot.qty }));
  }

  capacityFor(item) {
    validateItem(item);

    const limit = this.#limitFor(item);
    let capacity = 0;

    for (let i = 0; i < this.#slots.length; i++) {
      const slot = this.#slots[i];
      if (slot === null) {
        capacity += limit;
      } else if (slot.item === item && slot.qty < limit) {
        capacity += limit - slot.qty;
      }
    }

    return capacity;
  }

  batch(ops) {
    if (!Array.isArray(ops)) {
      throw new TypeError('ops must be an array');
    }

    const saved = this.snapshot();
    try {
      for (const entry of ops) {
        if (!isPlainObject(entry)) {
          throw new TypeError('each op must be a plain object');
        }
        const { op, item, qty } = entry;
        if (op === 'add') {
          const added = this.add(item, qty);
          if (added < qty) {
            throw new Error('no space');
          }
        } else if (op === 'remove') {
          this.remove(item, qty);
        } else {
          throw new Error('bad op');
        }
      }
      return ops.length;
    } catch (err) {
      this.#restore(saved);
      throw err;
    }
  }

  static transfer(src, dst, item, qty, opts = {}) {
    if (!(src instanceof Inventory) || !(dst instanceof Inventory)) {
      throw new TypeError('src and dst must be Inventory instances');
    }
    if (src === dst) {
      throw new Error('same inventory');
    }
    validateItem(item);
    validateQty(qty);
    if (!isPlainObject(opts)) {
      throw new TypeError('opts must be a plain object');
    }

    const { partial = false } = opts;

    if (src.count(item) < qty) {
      throw new Error('insufficient');
    }

    const cap = dst.capacityFor(item);
    if (!partial && cap < qty) {
      throw new Error('no space');
    }

    const toMove = partial ? Math.min(qty, cap) : qty;
    if (toMove === 0) {
      return 0;
    }

    const srcSaved = src.snapshot();
    const dstSaved = dst.snapshot();
    try {
      const removed = src.remove(item, toMove);
      const added = dst.add(item, removed);
      if (added !== removed) {
        throw new Error('no space');
      }
      return added;
    } catch (err) {
      src.#restore(srcSaved);
      dst.#restore(dstSaved);
      throw err;
    }
  }
}

module.exports = { Inventory };

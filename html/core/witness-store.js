// core/witness-store.js — AICU-SS 番茄灯小程序 · S1 见证链本地落档（2026-10-20）
//
// 定位：归因事件的本地持久化层。设计文档 §9 —— 归因事件「先封印（append-only 见证链）
// → 本地落档 → 前端只读」。本文件实现这条链。
//
// 契约中立：本文件不引用 wx.* / localStorage / fs 任何具体存储；存储后端由调用方注入
// （{ getItem(key), setItem(key, value) }），因此小程序(wx.storage) / Web(localStorage) /
// 测试(内存) 同一份逻辑，不双轨。
//
// 封印语义（务必看清边界，对齐 AICU-SS 红线）：
//   链上每条记录带 seq + prev_hash + hash。hash = FNV-1a(canonical(seq, prev_hash, record))。
//   链式哈希提供「防篡改」能力——任一历史记录被改动，其自身 hash 或其后续 prev_hash 必断裂，
//   verify() 可检出（append-only 不可删/改）。这是**本地防篡改**，不是密码学防伪造，
//   更不是防劫持（设备被控另说）。对外只讲「防伪造 + 防篡改」，绝不宣称「防劫持」。
//   真硬件锚点(MRAM/FRAM)的强防伪造是另一层，本软件链不越位。
//
// 注意：MVP 仅做链式哈希篡改检测。若日后要抗更强对抗，把 hash 换成注入的 SHA-256 即可
// （createWitnessStore 接受 hash 函数参数），链式结构不变。

'use strict';

const KEY_CHAIN = 'aicu-witness-chain-v1';
const GENESIS = '00000000'; // prev_hash 初值（genesis 条目前无前驱）

// ===== 规范化 + 哈希（默认 FNV-1a 32 位，可注入替换） =====

function canonicalize(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalize(value[k])).join(',') + '}';
}

function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

// ===== 工厂 =====

function createWitnessStore(opts) {
  if (!opts || !opts.storage) {
    throw new Error('createWitnessStore: 必须注入 storage 后端 { getItem, setItem }');
  }
  const storage = opts.storage;
  const hash = opts.hash || fnv1a32;

  function _load() {
    const raw = storage.getItem(KEY_CHAIN);
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function _save(chain) {
    storage.setItem(KEY_CHAIN, JSON.stringify(chain));
  }

  function _entryHash(entry) {
    return hash(canonicalize({ seq: entry.seq, prev_hash: entry.prev_hash, record: entry.record }));
  }

  const store = {
    // 封印一条记录：算出 prev_hash（前一条 hash，首条为 GENESIS），追加进链并落档。
    // 返回封印后的条目（含 seq/prev_hash/hash）。
    seal(record) {
      const chain = _load();
      const seq = chain.length;
      const prev_hash = chain.length ? chain[chain.length - 1].hash : GENESIS;
      const entry = { seq, prev_hash, record: clone(record) };
      entry.hash = _entryHash(entry);
      chain.push(entry);
      _save(chain);
      return clone(entry);
    },

    // 重写链尾（同一条会话在归档后被补打产出标记等）。prev_hash 不变 → 链仍连续。
    // 链空时退化为 seal。
    updateTail(record) {
      const chain = _load();
      if (!chain.length) return store.seal(record);
      const last = chain[chain.length - 1];
      last.record = clone(record);
      last.hash = _entryHash(last);
      chain[chain.length - 1] = last;
      _save(chain);
      return clone(last);
    },

    // 返回所有已封印记录（副本）。不做篡改判定——校验请用 verify()。
    all() {
      return _load().map(e => clone(e.record));
    },

    // 篡改检测：逐条重算 hash 并核对 prev_hash 链。
    // 返回 { ok:true } 或 { ok:false, brokenAt:<首个断裂索引> }。
    verify() {
      const chain = _load();
      let prev = GENESIS;
      for (let i = 0; i < chain.length; i++) {
        const e = chain[i];
        if (e.prev_hash !== prev) return { ok: false, brokenAt: i };
        if (e.hash !== _entryHash(e)) return { ok: false, brokenAt: i };
        prev = e.hash;
      }
      return { ok: true };
    },

    // 清空整条链（测试 / 显式清历史用）。
    reset() {
      _save([]);
    }
  };

  return store;
}

module.exports = { createWitnessStore, canonicalize, fnv1a32 };

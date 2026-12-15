// tests/test_witness_store.js — S1 见证链本地落档（2026-10-20）
//
// 验证目标（设计文档 §9：先封印 append-only → 本地落档 → 前端只读）：
//   A 链连续 + seq 递增 + prev_hash 链式衔接
//   B 篡改检测（改首条 / 改末条 → verify 在正确索引断裂）
//   C 运行时刻：runtime.finish 封印进链 → detach → 再 attach（模拟重启）→ bootstrap 重载
//   D reset 清空链
//   E markOutput 命中已归档 last → updateTail 重写链尾仍连续，重载后 output_mark 在
//   F 无存储后端时 finish 不抛错（向后兼容纯内存）
//
// 零依赖；末尾 process.exit。存储用内存后端，不触 wx/localStorage。

'use strict';

const schema = require('../core/schema');
const { SessionModel } = require('../core/session-model');
const { runtime } = require('../core/session-runtime');
const { createWitnessStore } = require('../core/witness-store');

let pass = 0, fail = 0;
function ok(name) { pass++; console.log('ok - ' + name); }
function notOk(name, err) { fail++; console.log('not ok - ' + name + (err ? ' (' + err + ')' : '')); }

// 内存存储后端（与 wx.storage / localStorage 同契约：getItem→string|null, setItem(key,string)）
function memBackend() {
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); }
  };
}
const CHAIN_KEY = 'aicu-witness-chain-v1'; // 与 witness-store.js KEY_CHAIN 一致（契约常量）

let clock = 1700000000000;
const now = () => clock;

// ===== A 链连续 + seq + prev_hash =====
(function () {
  const store = createWitnessStore({ storage: memBackend() });
  const a = store.seal({ id: 'a' });
  const b = store.seal({ id: 'b' });
  const c = store.seal({ id: 'c' });
  if (store.all().length !== 3) return notOk('A 链长度=3', 'got ' + store.all().length);
  if (!(a.seq === 0 && b.seq === 1 && c.seq === 2)) return notOk('A seq 递增 0/1/2');
  if (a.prev_hash !== '00000000') return notOk('A 首条 prev_hash=GENESIS');
  if (b.prev_hash !== a.hash || c.prev_hash !== b.hash) return notOk('A prev_hash 链式衔接');
  if (!store.verify().ok) return notOk('A verify 通过');
  ok('A 链连续 + seq 递增 + prev_hash 衔接');
})();

// ===== B 篡改检测 =====
(function () {
  // 改首条（独立干净链）
  const b1 = memBackend();
  const s1 = createWitnessStore({ storage: b1 });
  s1.seal({ id: 'a' });
  s1.seal({ id: 'b' });
  const raw1 = JSON.parse(b1.getItem(CHAIN_KEY));
  raw1[0].record.id = 'TAMPERED_HEAD';
  b1.setItem(CHAIN_KEY, JSON.stringify(raw1));
  const v1 = createWitnessStore({ storage: b1 }).verify();
  if (v1.ok || v1.brokenAt !== 0) return notOk('B 改首条→brokenAt=0', JSON.stringify(v1));
  // 改末条（独立干净链，避免上一步残留篡改干扰）
  const b2 = memBackend();
  const s2 = createWitnessStore({ storage: b2 });
  s2.seal({ id: 'a' });
  s2.seal({ id: 'b' });
  const raw2 = JSON.parse(b2.getItem(CHAIN_KEY));
  raw2[1].record.id = 'TAMPERED_TAIL';
  b2.setItem(CHAIN_KEY, JSON.stringify(raw2));
  const v2 = createWitnessStore({ storage: b2 }).verify();
  if (v2.ok || v2.brokenAt !== 1) return notOk('B 改末条→brokenAt=1', JSON.stringify(v2));
  ok('B 篡改检测（首/末条分别在正确索引断裂）');
})();

// ===== C runtime.finish → 封印 → 重启 bootstrap 重载 =====
(function () {
  const backend = memBackend();
  runtime.attachStorage(backend);
  runtime.clearHistory();
  const m = new SessionModel({ now });
  m.beginSession({ id: 'persist_c' });
  m.enterBreak();                       // focus → break（enterIdle 前置）
  const sess = m.enterIdle();           // break → idle，返回归档记录
  runtime.finish(sess);
  if (runtime.sessions().length !== 1) { runtime.detachStorage(); return notOk('C finish 后内存 1 条'); }
  // 模拟应用重启：卸载再挂载同一后端 → bootstrap 从链重载
  runtime.detachStorage();
  runtime.attachStorage(backend);
  const reload = runtime.sessions();
  if (reload.length !== 1 || reload[0].id !== 'persist_c') {
    runtime.detachStorage();
    return notOk('C 重启后 bootstrap 重载', JSON.stringify(reload));
  }
  if (!createWitnessStore({ storage: backend }).verify().ok) { runtime.detachStorage(); return notOk('C 重载后链完整'); }
  runtime.detachStorage();
  ok('C finish 封印 → 重启 bootstrap 重载');
})();

// ===== D reset 清空链 =====
(function () {
  const store = createWitnessStore({ storage: memBackend() });
  store.seal({ id: 'x' });
  store.seal({ id: 'y' });
  store.reset();
  if (store.all().length !== 0) return notOk('D reset 后链空');
  if (!store.verify().ok) return notOk('D 空链 verify 通过');
  ok('D reset 清空链');
})();

// ===== E markOutput 已归档 last → 链尾重写仍连续 + 重载后 output_mark 在 =====
(function () {
  const backend = memBackend();
  runtime.attachStorage(backend);
  runtime.clearHistory();
  const m = new SessionModel({ now });
  m.beginSession({ id: 'persist_e' });
  m.enterBreak();
  const sess = m.enterIdle();
  runtime.finish(sess);
  const mark = schema.createOutputMark({ todo_items: [{ id: 't1', text: '整理', done: true }], knowledge: [] });
  const ret = runtime.markOutput(mark);
  if (!ret || ret.id !== 'persist_e') { runtime.detachStorage(); return notOk('E markOutput 命中已归档 last'); }
  // 卸载再挂载（重启）→ output_mark 应仍在链尾记录中
  runtime.detachStorage();
  runtime.attachStorage(backend);
  const reloaded = runtime.sessions();
  if (reloaded.length !== 1 || !reloaded[0].output_mark) { runtime.detachStorage(); return notOk('E 重载后 output_mark 丢失', JSON.stringify(reloaded)); }
  if (!createWitnessStore({ storage: backend }).verify().ok) { runtime.detachStorage(); return notOk('E 重写链尾后仍连续'); }
  runtime.detachStorage();
  ok('E markOutput 链尾重写仍连续 + 重载后 output_mark 在');
})();

// ===== F 无存储后端时 finish 不抛错（向后兼容纯内存） =====
(function () {
  runtime.detachStorage();
  if (runtime._store !== null) return notOk('F detachStorage 后 _store=null');
  const before = runtime.sessions().length;
  const m = new SessionModel({ now });
  m.beginSession({ id: 'nomem' });
  m.enterBreak();
  runtime.finish(m.enterIdle());
  if (runtime.sessions().length !== before + 1) { return notOk('F 无后端 finish 仍入内存'); }
  runtime.clearHistory(); // 清内存（无链可清）
  ok('F 无存储后端 finish 不抛错（向后兼容）');
})();

console.log('# pass ' + pass + ' / ' + (pass + fail));
process.exit(fail > 0 ? 1 : 0);

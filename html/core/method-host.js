// core/method-host.js — 番茄工作法母体 · 宿主接口（P10：计时驱动 + 持久化）
//
// 定位：母体八模块之一。给「独立运营的宿主」（手机 APP / 浏览器 / 桌面）提供两件必须由宿主接上的能力：
//   1) 计时驱动：宿主注入 schedule(fn, delayMs) / cancel(handle)，本模块负责在阶段到时调用
//      mother.tick(now)、按需调用 mother.sweep(now)；不依赖任何具体定时器实现（无环境全局、无自动取时）。
//   2) 持久化：storage 只需实现 getItem / setItem / removeItem（同步字符串键值）；
//      本模块把母体导出状态序列化存取（JSON），恢复进新的 mother。
//
// 纪律：本模块不认识灯 / 协议 / 设备；六个执行子体端口与宿主接口分开——
//   clock / storage 是宿主能力（`method-host`），不是执行子体端口（`method-ports`）。
//
// 单独使用（不启动番茄灯）时的最小宿主：
//   const m = createMethodMother({ now: () => Date.now(), policy });
//   const driver = createClockDriver({ mother: m, now: () => Date.now(),
//     schedule: (fn, ms) => setTimeout(fn, ms), cancel: (h) => clearTimeout(h) });
//   const persist = createPersistence({ mother: m, storage: myStorage });
//   driver.start(); persist.load(); ... persist.save();

'use strict';

const PERSIST_FORMAT = 'pomodoro-method';
const PERSIST_VERSION = 1;
const DEFAULT_STORAGE_KEY = 'pomodoro-method:v1';
const STORAGE_METHODS = Object.freeze(['getItem', 'setItem', 'removeItem']);

// ===== 存储接口 =====

function validateStorage(storage) {
  if (!storage || typeof storage !== 'object') {
    return { ok: false, missing: STORAGE_METHODS.slice() };
  }
  const missing = STORAGE_METHODS.filter(m => typeof storage[m] !== 'function');
  return { ok: missing.length === 0, missing: missing };
}

function assertStorage(storage) {
  const r = validateStorage(storage);
  if (!r.ok) throw new Error('method-host: 存储需要实现方法: ' + r.missing.join(', '));
  return storage;
}

// 内存存储（测试 / 无持久化宿主的默认）：与 Web Storage 同形（字符串键值）
function createMemoryStorage(initial) {
  const map = {};
  if (initial && typeof initial === 'object') {
    for (const k of Object.keys(initial)) map[k] = String(initial[k]);
  }
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); return true; },
    removeItem: (k) => { delete map[k]; return true; },
    keys: () => Object.keys(map)
  };
}

// ===== 计时驱动 =====

// createClockDriver({ mother, now?, schedule?, cancel?, sweepEveryMs? })
//   - 传入 schedule/cancel：start() 后在阶段到时自动 pump()；pump() 后自动续排下一阶段；
//   - 不传 schedule/cancel：手动模式，start()/stop() 只记状态，宿主自行调用 pump(at)；
//   - sweepEveryMs > 0：自动模式同时周期扫描投递超时（mother.sweep）。
function createClockDriver(opts) {
  const o = opts || {};
  const mother = o.mother;
  if (!mother || typeof mother.tick !== 'function' || typeof mother.sweep !== 'function' || !mother.stateMachine) {
    throw new Error('method-host: createClockDriver 需要 mother（含 tick / sweep / stateMachine）');
  }
  const nowFn = o.now || (() => Date.now());
  const schedule = o.schedule || null;
  const cancel = o.cancel || null;
  const auto = typeof schedule === 'function';
  if (auto && typeof cancel !== 'function') {
    throw new Error('method-host: 提供 schedule 时必须同时提供 cancel');
  }
  if (o.sweepEveryMs !== undefined && !(Number(o.sweepEveryMs) > 0)) {
    throw new Error('method-host: sweepEveryMs 必须 > 0');
  }
  const sweepEveryMs = o.sweepEveryMs === undefined ? 0 : Number(o.sweepEveryMs);

  let running = false;
  let tickHandle = null;
  let sweepHandle = null;
  let timerArmed = false;

  function safeCancel(h) {
    if (h !== null && h !== undefined && cancel) {
      try { cancel(h); } catch (e) { /* 取消失败不阻断驱动链 */ }
    }
  }

  function armTick() {
    if (!running || !auto) return;
    if (timerArmed) {
      safeCancel(tickHandle);
      tickHandle = null;
      timerArmed = false;
    }
    const t = nowFn();
    const snap = mother.stateMachine.snapshot(t);
    let delay = null;
    if (snap.stageEndsAt !== null && snap.stageEndsAt !== undefined) {
      delay = snap.stageEndsAt <= t ? 0 : (snap.stageEndsAt - t);
    } else if (mother.stateMachine.due(t)) {
      delay = 0;
    }
    if (delay === null) return; // ready / pause / done 等无运行中的到时
    timerArmed = true;
    tickHandle = schedule(() => {
      timerArmed = false;
      tickHandle = null;
      pump();
    }, delay);
  }

  function armSweep() {
    if (!running || !auto || !(sweepEveryMs > 0)) return;
    if (sweepHandle !== null) {
      safeCancel(sweepHandle);
      sweepHandle = null;
    }
    sweepHandle = schedule(() => {
      sweepHandle = null;
      if (!running) return;
      try { mother.sweep(nowFn()); } catch (e) { /* 扫描失败不阻断定时链 */ }
      armSweep();
    }, sweepEveryMs);
  }

  function armAll() { armTick(); armSweep(); }

  // 手动/自动通用的一次推进：到点则 tick，并 sweep 一次
  function pump(at) {
    const t = at === undefined ? nowFn() : at;
    let tickRes = null;
    if (mother.stateMachine.due(t)) tickRes = mother.tick(t);
    let sweptCount = 0;
    try { sweptCount = (mother.sweep(t) || []).length; } catch (e) { sweptCount = 0; }
    if (running && auto) armAll();
    return { ok: true, at: t, tick: tickRes, swept: sweptCount };
  }

  function start() {
    if (running) return { ok: true, already: true, running: true, auto: auto };
    running = true;
    if (auto) armAll();
    return { ok: true, running: true, auto: auto };
  }

  function stop() {
    running = false;
    if (tickHandle !== null) { safeCancel(tickHandle); tickHandle = null; }
    timerArmed = false;
    if (sweepHandle !== null) { safeCancel(sweepHandle); sweepHandle = null; }
    return { ok: true, running: false };
  }

  function reschedule() {
    if (running && auto) armAll();
    return { ok: true };
  }

  function status() {
    const snap = mother.stateMachine.snapshot(nowFn());
    return {
      running: running,
      auto: auto,
      sweepEveryMs: sweepEveryMs,
      timerArmed: timerArmed,
      stage: snap.stage,
      stageEndsAt: snap.stageEndsAt
    };
  }

  return {
    start: start,
    stop: stop,
    pump: pump,
    reschedule: reschedule,
    status: status
  };
}

// ===== 持久化（母体状态导出 / 恢复）=====

function serializeMother(mother) {
  if (!mother || typeof mother.exportState !== 'function') {
    throw new Error('method-host: mother 需要 exportState()');
  }
  return {
    format: PERSIST_FORMAT,
    version: PERSIST_VERSION,
    data: mother.exportState()
  };
}

function restoreMother(mother, payload) {
  if (!mother || typeof mother.importState !== 'function') {
    return { ok: false, error: 'MOTHER_NOT_RESTORABLE' };
  }
  if (!payload || typeof payload !== 'object') return { ok: false, error: 'BAD_PAYLOAD' };
  if (payload.format !== PERSIST_FORMAT) return { ok: false, error: 'BAD_FORMAT' };
  if (payload.version !== PERSIST_VERSION) return { ok: false, error: 'BAD_VERSION' };
  const res = mother.importState(payload.data);
  if (!res || res.ok === false) return { ok: false, error: (res && res.error) || 'IMPORT_FAILED' };
  return { ok: true };
}

// createPersistence({ mother, storage, key? }) → { save, load, clear, has, key }
//   只存领域数据（阶段/进度/习惯记录/专注力档位）；投递/设备/错误等调度态为易失，不落盘。
function createPersistence(opts) {
  const o = opts || {};
  const mother = o.mother;
  const storage = assertStorage(o.storage);
  const key = o.key || DEFAULT_STORAGE_KEY;
  if (!mother || typeof mother.exportState !== 'function' || typeof mother.importState !== 'function') {
    throw new Error('method-host: createPersistence 需要可导出/恢复的 mother');
  }

  function save() {
    let payload;
    try { payload = serializeMother(mother); }
    catch (e) { return { ok: false, error: 'EXPORT_FAILED', message: e && e.message ? e.message : String(e) }; }
    let raw;
    try { raw = JSON.stringify(payload); }
    catch (e) { return { ok: false, error: 'SERIALIZE_FAILED', message: e && e.message ? e.message : String(e) }; }
    try { storage.setItem(key, raw); }
    catch (e) { return { ok: false, error: 'STORAGE_WRITE_FAILED', message: e && e.message ? e.message : String(e) }; }
    return { ok: true, key: key, length: raw.length };
  }

  function load() {
    let raw;
    try { raw = storage.getItem(key); }
    catch (e) { return { ok: false, error: 'STORAGE_READ_FAILED', message: e && e.message ? e.message : String(e) }; }
    if (raw === null || raw === undefined || raw === '') return { ok: false, error: 'EMPTY' };
    let payload;
    try { payload = JSON.parse(raw); }
    catch (e) { return { ok: false, error: 'BAD_JSON' }; }
    const res = restoreMother(mother, payload);
    if (res.ok) return { ok: true, key: key };
    return res;
  }

  function clear() {
    try { storage.removeItem(key); }
    catch (e) { return { ok: false, error: 'STORAGE_REMOVE_FAILED', message: e && e.message ? e.message : String(e) }; }
    return { ok: true, key: key };
  }

  function has() {
    try {
      const raw = storage.getItem(key);
      return raw !== null && raw !== undefined && raw !== '';
    } catch (e) { return false; }
  }

  return { save: save, load: load, clear: clear, has: has, key: key };
}

module.exports = {
  PERSIST_FORMAT,
  PERSIST_VERSION,
  DEFAULT_STORAGE_KEY,
  STORAGE_METHODS,
  validateStorage,
  assertStorage,
  createMemoryStorage,
  createClockDriver,
  serializeMother,
  restoreMother,
  createPersistence
};
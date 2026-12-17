// core/method-mock.js — 番茄工作法母体 · 本地模拟子体（P3，H37 §10 P3）
//
// 定位：没有硬件时，让母体跑通整条流程的「假子体」：
//   createMockLightPort        模拟灯光子体（记录 applyScene / clear，可模拟离线与失败）
//   createMockSoundPort        模拟声音子体（记录 playCue / stop / setVolume）
//   createMockNotificationPort 模拟通知子体（发送 → 回执 → ACK 三段可手动推进）
//   createMemoryDeviceRegistry 内存版设备登记（DeviceRegistry 契约）
//
// 纪律：只在 core/ 内做本地实现；不读真实串口 / 网络 / DOM。

'use strict';

const ports = require('./method-ports');

// ===== 模拟灯光子体 =====

function createMockLightPort(opts) {
  const o = opts || {};
  const now = o.now || (() => Date.now());
  const deviceId = o.deviceId || 'mock-light';
  let online = o.online !== false;
  let pendingFail = null;
  const calls = [];
  let lastScene = null;
  let lastAppliedAt = null;
  let lastError = null;
  let state = 'idle';

  function capabilities() {
    return {
      port: 'LightPort',
      deviceId: deviceId,
      online: online,
      kinds: Object.keys(ports.SCENE_DEFAULTS)
    };
  }

  function applyScene(scene) {
    const at = now();
    calls.push({ method: 'applyScene', at: at, kind: scene && scene.kind });
    if (!online) {
      lastError = 'OFFLINE';
      state = 'failed';
      return { ok: false, error: 'OFFLINE' };
    }
    if (pendingFail) {
      const err = pendingFail;
      pendingFail = null;
      lastError = err;
      state = 'failed';
      return { ok: false, error: err };
    }
    const v = ports.validateScene(scene);
    if (!v.ok) {
      lastError = 'INVALID_SCENE';
      state = 'failed';
      return { ok: false, error: 'INVALID_SCENE', details: v.errors };
    }
    lastScene = scene;
    lastAppliedAt = at;
    lastError = null;
    state = 'applied';
    return { ok: true, deviceId: deviceId, appliedAt: at, kind: scene.kind, ack: true };
  }

  function clear() {
    calls.push({ method: 'clear', at: now() });
    if (!online) {
      lastError = 'OFFLINE';
      state = 'failed';
      return { ok: false, error: 'OFFLINE' };
    }
    lastScene = null;
    lastError = null;
    state = 'idle';
    return { ok: true, deviceId: deviceId, ack: true };
  }

  function getStatus() {
    return {
      port: 'LightPort',
      deviceId: deviceId,
      online: online,
      state: state,
      lastScene: lastScene,
      lastAppliedAt: lastAppliedAt,
      lastError: lastError,
      calls: calls.length
    };
  }

  // 测试/调试钩子
  function setOnline(v) { online = !!v; return { online: online }; }
  function failNext(code) { pendingFail = code || 'LIGHT_FAILED'; return { pending: pendingFail }; }

  return {
    capabilities: capabilities,
    applyScene: applyScene,
    clear: clear,
    getStatus: getStatus,
    calls: calls,
    setOnline: setOnline,
    failNext: failNext
  };
}

// ===== 模拟声音子体 =====

function createMockSoundPort(opts) {
  const o = opts || {};
  const now = o.now || (() => Date.now());
  const deviceId = o.deviceId || 'mock-sound';
  const cues = [];
  let volume = o.volume === undefined ? 1 : o.volume;
  let stopped = false;

  function capabilities() {
    return {
      port: 'SoundPort',
      deviceId: deviceId,
      cues: Object.keys(ports.CUES).map(k => ports.CUES[k]),
      volume: volume
    };
  }

  function playCue(cue) {
    if (!cue || typeof cue.kind !== 'string') {
      return { ok: false, error: 'INVALID_CUE' };
    }
    const at = now();
    const rec = {
      kind: cue.kind,
      at: at,
      volumeScale: cue.volumeScale === undefined ? 1 : cue.volumeScale,
      effectiveVolume: Math.max(0, Math.min(1, volume * (cue.volumeScale === undefined ? 1 : cue.volumeScale)))
    };
    cues.push(rec);
    stopped = false;
    return { ok: true, deviceId: deviceId, playedAt: at, kind: cue.kind, ack: true };
  }

  function stop() {
    stopped = true;
    return { ok: true, deviceId: deviceId, ack: true };
  }

  function setVolume(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return { ok: false, error: 'INVALID_VOLUME' };
    volume = Math.max(0, Math.min(1, n));
    return { ok: true, volume: volume };
  }

  function getState() { return { volume: volume, stopped: stopped, cues: cues.length }; }

  return {
    capabilities: capabilities,
    playCue: playCue,
    stop: stop,
    setVolume: setVolume,
    getState: getState,
    cues: cues
  };
}

// ===== 模拟通知子体（发送 → 回执 → ACK） =====

function createMockNotificationPort(opts) {
  const o = opts || {};
  const now = o.now || (() => Date.now());
  const receipts = [];
  let counter = 0;

  function find(id) { return receipts.find(r => r.id === id) || null; }

  function send(notice) {
    if (!notice || typeof notice.kind !== 'string') return { ok: false, error: 'INVALID_NOTICE' };
    counter += 1;
    const id = 'notice-' + counter;
    receipts.push({
      id: id,
      notice: notice,
      sentAt: now(),
      state: 'pending',   // pending → receipted → acked；或 failed
      receipt: null,
      receiptAt: null,
      ackedAt: null,
      error: null
    });
    return { ok: true, id: id, sentAt: now() };
  }

  function queryReceipt(id) {
    const r = find(id);
    if (!r) return { ok: false, error: 'NOT_FOUND' };
    return { ok: true, id: id, state: r.state, receipt: r.receipt, sentAt: r.sentAt, receiptAt: r.receiptAt, ackedAt: r.ackedAt, error: r.error };
  }

  function acknowledge(id) {
    const r = find(id);
    if (!r) return { ok: false, error: 'NOT_FOUND' };
    if (r.state === 'failed') return { ok: false, error: 'ALREADY_FAILED' };
    if (r.state === 'acked') return { ok: true, id: id, already: true };
    r.state = 'acked';
    r.ackedAt = now();
    return { ok: true, id: id, ackedAt: r.ackedAt };
  }

  // 测试/调试钩子：回执到达 / 失败
  function deliver(id, receipt) {
    const r = find(id);
    if (!r) return { ok: false, error: 'NOT_FOUND' };
    r.state = 'receipted';
    r.receipt = receipt || { delivered: true };
    r.receiptAt = now();
    return { ok: true, id: id };
  }

  function fail(id, code) {
    const r = find(id);
    if (!r) return { ok: false, error: 'NOT_FOUND' };
    r.state = 'failed';
    r.error = code || 'SEND_FAILED';
    return { ok: true, id: id };
  }

  function list() { return receipts.map(r => Object.assign({}, r)); }

  return {
    send: send,
    queryReceipt: queryReceipt,
    acknowledge: acknowledge,
    deliver: deliver,
    fail: fail,
    list: list
  };
}

// ===== 内存版设备登记（DeviceRegistry 契约） =====

function createMemoryDeviceRegistry(opts) {
  const o = opts || {};
  const now = o.now || (() => Date.now());
  const devices = [];

  function list() { return devices.map(d => Object.assign({}, d)); }

  function bind(deviceId, role) {
    if (typeof deviceId !== 'string' || !deviceId) return { ok: false, error: 'INVALID_DEVICE_ID' };
    if (typeof role !== 'string' || !role) return { ok: false, error: 'INVALID_ROLE' };
    const hit = devices.find(d => d.deviceId === deviceId);
    if (hit) { hit.role = role; hit.boundAt = now(); return { ok: true, device: Object.assign({}, hit) }; }
    const d = { deviceId: deviceId, role: role, boundAt: now() };
    devices.push(d);
    return { ok: true, device: Object.assign({}, d) };
  }

  function unbind(deviceId) {
    const idx = devices.findIndex(d => d.deviceId === deviceId);
    if (idx < 0) return { ok: false, error: 'NOT_FOUND' };
    const removed = devices.splice(idx, 1)[0];
    return { ok: true, removed: Object.assign({}, removed) };
  }

  return { list: list, bind: bind, unbind: unbind };
}

module.exports = {
  createMockLightPort,
  createMockSoundPort,
  createMockNotificationPort,
  createMemoryDeviceRegistry
};
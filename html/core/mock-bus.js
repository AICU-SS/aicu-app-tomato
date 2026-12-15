// core/mock-bus.js — AICU-SS 通用物理事件总线 · 协议级模拟器（2026-12-14）
//
// ⚡ 定位：不是"假的番茄钟"，是"假的 ESP32 固件"。
// 产出格式与 aicu_bus_protocol.h 的 aicu_evt_record_t 1:1 对齐：
//   { event, source, intensity, device_ts, sealed, hash }
//
// 三条铁律：
//   1. 固件（本模块）不解释 mode 值 — 只存 NVS + 计时 + GPIO 输出
//   2. 断网时独立运行 — NVS 封印事件不丢
//   3. HTML 只读 device_ts — 不允许用本地时间覆盖
//
// 调试开关（通过 opts 注入，也可在 web UI 里设）：
//   --offline   : 模拟断网（事件继续产，但不实时推，存 NVS）
//   --inject N  : 立即产生 N 个 DISTURBANCE 事件（注入断网场景）
//   --clock Nx  : 加速时钟 N 倍（25 分钟 = 1500s / N）

'use strict';

// ===== 协议枚举（与 aicu_bus_protocol.h 对齐）=====
const CMD = { SET_MODE: 0x01, SET_THRESHOLD: 0x02, ARM: 0x03, DISARM: 0x04, PING: 0x05 };
const EVT = { DISTURBANCE: 0x10, STATE_CHANGE: 0x11, HEARTBEAT: 0x12, SENSOR_READING: 0x13 };
const SRC = { TOUCH: 0x01, MIC: 0x02, PIR: 0x03, BUTTON: 0x04, GPIO_N: 0x10 };

// ===== 简易 SHA-256 哈希（真实固件用硬件 SHA，mock 用 crypto-js 或内置 hash）=====
function hash32(input) {
  // 确定性 hash：连续事件链的锚点。真实固件用 SHA-256。
  // mock 用字符串 hashCode 凑 32 字节占位，够用就行。
  const s = String(input);
  let h1 = 0xdeadbeef, h2 = 0xcafebabe;
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 2654435761);
    h2 = Math.imul(h2 ^ s.charCodeAt(i), 1597334677);
  }
  const buf = Buffer.alloc(32);
  for (let i = 0; i < 4; i++) {
    buf.writeUInt32BE(h1 >>> (i * 8), i * 4);
    buf.writeUInt32BE(h2 >>> (i * 8), i * 4 + 4);
  }
  return buf.toString('hex');
}

/**
 * createMockBus(opts)
 *   opts.setInterval / opts.clearInterval  定时器注入
 *   opts.now()                             时钟注入（默认 Date.now，但可加速）
 *   opts.onEvent(evt)                      事件出口（HTML 侧订阅）
 *   opts.heartbeatIntervalMs               HEARTBEAT 周期（默认 1000）
 *   opts.disturbanceRateHz                 DISTURBANCE 产生率（默认 0.01Hz = 每 100s 一个）
 *   opts.clockScale                        时钟加速（默认 1）
 * 返回 bus 实例（下行指令 + 对账接口 + 调试开关）
 */
function createMockBus(opts) {
  const o = opts || {};
  const setIntervalFn = o.setInterval || ((fn, ms) => setInterval(fn, ms));
  const clearIntervalFn = o.clearInterval || ((id) => clearInterval(id));
  const realNow = o.now || (() => Date.now());
  const onEvent = o.onEvent || (() => {});
  const heartbeatMs = o.heartbeatIntervalMs || 1000;
  const disturbanceRateHz = o.disturbanceRateHz || 0.01;
  const clockScale = o.clockScale || 1;

  // ===== NVS 模拟（事件封印区，断网时写入）=====
  const nvs = [];          // {event, source, intensity, device_ts, sealed: true, hash}
  let lastHash = '0'.repeat(64);  // 链式哈希锚点

  // ===== 配置区（固件侧，mode 值不解释）=====
  let config = { mode: 0, duration_sec: 0, threshold: 0.8, armed: false };

  // ===== 设备时钟（独立于 HTML 时钟）=====
  let device_ts_offset = 0;     // device_ts = realNow() - offset（固件启动时刻）
  let device_ts_start = realNow();

  // ===== 状态（STATE_CHANGE 跟踪）=====
  let state = 'IDLE';

  // ===== 断网标志 =====
  let offline = false;

  // ===== 定时器句柄 =====
  let hbHandle = null;
  let distHandle = null;

  // ===== helpers =====
  function device_ts() {
    // 固件时钟：独立启动时刻 + 加速
    const elapsedSec = (realNow() - device_ts_start) / 1000;
    return Math.floor(elapsedSec * clockScale);
  }

  function sealEvent(evt) {
    // 就地封印：加 hash 链 + 写 NVS
    evt.sealed = true;
    const prev = lastHash;
    evt.hash = hash32(JSON.stringify({ prev, ...evt }));
    lastHash = evt.hash;
    nvs.push(evt);
    return evt;
  }

  function emit(evt) {
    const sealed = sealEvent(evt);
    if (!offline) onEvent(sealed);   // 在线时实时推
    // 断网时只存 NVS，等 reconcile
  }

  // ===== 下行指令（HTML → 固件）=====
  function setMode(mode, duration_sec, threshold) {
    config = { mode, duration_sec, threshold, armed: config.armed };
    emit({ event: EVT.STATE_CHANGE, source: 0, intensity: 0, device_ts: device_ts(),
           from: state, to: 'MODE_' + mode, sealed: false, hash: '' });
    state = 'MODE_' + mode;
    return { ok: true, device_ts: device_ts() };
  }

  function setThreshold(source_id, threshold) {
    config.threshold = threshold;
    return { ok: true, device_ts: device_ts() };
  }

  function arm() {
    config.armed = true;
    state = 'ARMED';
    return { ok: true, device_ts: device_ts() };
  }

  function disarm() {
    config.armed = false;
    state = 'DISARMED';
    return { ok: true, device_ts: device_ts() };
  }

  function ping() {
    return { ok: true, device_ts: device_ts() };
  }

  // ===== 事件产生（内部定时器）=====
  function tickHeartbeat() {
    emit({ event: EVT.HEARTBEAT, source: 0, intensity: 0, device_ts: device_ts(),
           from: 0, to: 0, sealed: false, hash: '' });
  }

  function tickDisturbance() {
    if (!config.armed) return;
    // 随机 source + intensity
    const sources = [SRC.TOUCH, SRC.MIC, SRC.PIR, SRC.BUTTON];
    const source = sources[Math.floor(Math.random() * sources.length)];
    const intensity = Math.round((0.5 + Math.random() * 0.5) * 100) / 100;
    emit({ event: EVT.DISTURBANCE, source, intensity, device_ts: device_ts(),
           from: state, to: state, sealed: false, hash: '' });
  }

  // ===== 对账接口（reconcile 用）=====
  function reconcile(since_device_ts) {
    // 返回 NVS 里 device_ts >= since 的事件
    const events = nvs.filter(e => e.device_ts >= since_device_ts);
    return { events, sealed_count: nvs.length, device_ts: device_ts() };
  }

  // ===== 调试开关 =====
  function setOffline(val) { offline = !!val; return { offline }; }
  function inject(n) {
    const count = Math.max(0, Math.floor(n));
    for (let i = 0; i < count; i++) {
      tickDisturbance();   // 触发 DISTURBANCE（自动封印到 NVS）
    }
    return { injected: count, in_nvs: nvs.length };
  }
  function setClockScale(n) { clockScale = Math.max(1, Math.floor(n)); return { clockScale }; }

  // ===== 生命周期 =====
  function start() {
    hbHandle = setIntervalFn(tickHeartbeat, heartbeatMs);
    // DISTURBANCE 定时器：rate Hz → interval ms（加上随机抖动）
    const distMs = Math.max(100, Math.floor(1000 / disturbanceRateHz));
    distHandle = setIntervalFn(tickDisturbance, distMs);
    return { device_ts: device_ts() };
  }

  function stop() {
    if (hbHandle) { clearIntervalFn(hbHandle); hbHandle = null; }
    if (distHandle) { clearIntervalFn(distHandle); distHandle = null; }
    return { nvs_count: nvs.length };
  }

  function status() {
    return {
      state, config, armed: config.armed,
      offline, device_ts: device_ts(),
      nvs_count: nvs.length, clockScale
    };
  }

  return {
    // 下行指令（HTML 业务层调）
    setMode, setThreshold, arm, disarm, ping,
    // 对账（reconcile.js 调）
    reconcile,
    // 调试开关
    setOffline, inject, setClockScale,
    // 生命周期
    start, stop, status
  };
}

// ===== 导出 =====
module.exports = { createMockBus, CMD, EVT, SRC };

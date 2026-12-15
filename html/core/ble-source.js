// core/ble-source.js — AICU-SS 番茄灯小程序 · C6 蓝牙事件源 + 双通道切换骨架（M5 接 C6）
//
// 定位：M5「接 C6」的**软件骨架**。把"真实硬件蓝牙读取"抽象为契约，解除 M5 阻塞
// （依赖番茄灯固件蓝牙链路 + 归因事件协议；thetomatolight 硬件侧本地无仓、需硬件 bench）：
//   - decode(frame) 把 C6 固件下发的传感帧翻译成与 mock 同 schema 的打断事件
//     { source, t, duration_s, recover_s }；真解码（C6 IO→proc 真实传感）在硬件侧 thetomatolight，
//     本仓只定义契约 + 一个默认映射（供测试/自检），真帧解析留作接线点。
//   - reader 是硬件链路（蓝牙 GATT 通知）→ 占位 reader 在未布置时 start() 报
//     'hardware_not_provisioned'；已布置时（测试注入）按契约吐帧。
// 双通道切换（createChannelSwitch）：mock（默认）/ ble 两通道互斥，ble 不可用时**回落 mock**，
// 页面只接一个 start/stop（与 runtime.setMockController 同签名），前端不感知来源差异（设计 §4）。
//
// 铁律：本文件零微信专有 API / 零网络调用；真蓝牙通信在 pages/ 适配层（硬件就绪后接线）。
//   mock-source / ble-source 两个源 emit 的事件同 schema，recordBreak 不感知通道差异。

'use strict';

const schema = require('./schema');

// 双通道枚举（互斥：任一时刻只跑一路）
const BleChannel = Object.freeze({
  MOCK: 'mock',   // 软件模拟（默认；无硬件全链路可跑）
  BLE: 'ble'      // C6 硬件蓝牙（需固件链路，未布置时回落 mock）
});

// ===== 帧解码契约（默认映射；真 C6 帧解析在硬件侧，本仓只定义形态） =====
//
// 帧形状（wire 形态，来自 C6 固件 GATT 通知）：
//   { sensor: 'PIR'|'MIC'|'TOUCH'|'BUTTON',
//     event:  'enter'|'leave'|'voice'|'noise'|'tap',
//     at?:    相对 session.start 的 ms（可选；缺省由喂帧方给）,
//     duration_s?, recover_s? }
// 解码失败（未知 sensor/event 组合）返回 null ⇒ 该帧丢弃（不污染归因统计），
// 与 schema.createBreak 的防御式校验形成双重保险。

const FRAME_MAP = Object.freeze({
  'PIR:enter':  schema.BREAK_SOURCES.PIR_ENTER,
  'PIR:leave':  schema.BREAK_SOURCES.PIR_LEAVE,
  'MIC:voice':  schema.BREAK_SOURCES.MIC_VOICE,
  'MIC:noise':  schema.BREAK_SOURCES.MIC_NOISE,
  'TOUCH:tap':  schema.BREAK_SOURCES.TOUCH,
  'BUTTON:tap': schema.BREAK_SOURCES.BUTTON
});

function defaultDecodeFrame(frame) {
  if (!frame) return null;
  // 已带合法 source（直通，便于自检/回放）⇒ 直接采用
  if (Object.values(schema.BREAK_SOURCES).indexOf(frame.source) >= 0) {
    return { source: frame.source, duration_s: frame.duration_s || 0,
             recover_s: (frame.recover_s === undefined ? null : frame.recover_s) };
  }
  const key = (frame.sensor || '') + ':' + (frame.event || '');
  const source = FRAME_MAP[key];
  if (!source) return null; // 未知帧：丢弃（不抛，避免硬件抖动拖垮主流程）
  return { source: source, duration_s: frame.duration_s || 0,
           recover_s: (frame.recover_s === undefined ? null : frame.recover_s) };
}

// 占位 reader：本地无 thetomatolight 硬件 → start 报未布置（双通道回落触发点）
function createPendingReader() {
  return {
    start() { return { ready: false, reason: 'hardware_not_provisioned' }; },
    stop() {}
  };
}

// ===== BLE 事件源（与 mock-source 同 emit 形态） =====
//
// createBleSource(opts)
//   opts.now      () => ms（默认 Date.now；测试注入虚拟时钟）
//   opts.emit     (event) => void（event: {source, t, duration_s, recover_s}）
//   opts.decode   (frame) => {source, duration_s, recover_s} | null（默认 defaultDecodeFrame）
//   opts.reader   BLE 链路 reader（默认 createPendingReader；测试注入 provisioned reader）
//                 reader.start(onFrame) 接收帧回调，返回 { ready, reason? }；
//                 ready=false 时返回 { ok:false, reason }（双通道回落触发点）
// 返回 { start, stop, feedFrame, isRunning, decode, _reader }
function createBleSource(opts) {
  const o = opts || {};
  const now = o.now || (() => Date.now());
  const emit = o.emit || (() => {});
  const decode = o.decode || defaultDecodeFrame;
  const reader = o.reader || createPendingReader();
  let running = false;

  // 喂一帧：解码 → emit（t 由帧内 at 或显式 at 给，缺省 0）
  // 返回解码后的事件或 null（解码失败）
  function feedFrame(frame, at) {
    const ev = decode(frame);
    if (!ev) return null;
    const t = (at !== undefined) ? at : (frame && frame.at !== undefined ? frame.at : 0);
    emit({
      source: ev.source,
      t: t,
      duration_s: ev.duration_s || 0,
      recover_s: (ev.recover_s === undefined ? null : ev.recover_s)
    });
    return ev;
  }

  // 启动：拉起硬件 reader；未布置 → 返回 {ok:false}（不进入运行态，供 switch 回落）
  function start() {
    if (running) return { ok: false, reason: 'already_running' };
    const ready = reader.start((frame) => feedFrame(frame));
    if (!ready || ready.ready === false) {
      return { ok: false, reason: (ready && ready.reason) || 'hardware_not_provisioned' };
    }
    running = true;
    return { ok: true };
  }

  function stop() {
    if (!running) return false;
    if (reader.stop) reader.stop();
    running = false;
    return true;
  }

  return {
    start: start,
    stop: stop,
    feedFrame: feedFrame,
    isRunning: () => running,
    decode: decode,
    _reader: reader
  };
}

// ===== 双通道切换骨架（mock / ble 互斥；ble 不可用回落 mock） =====
//
// createChannelSwitch(opts)
//   opts.now         () => ms
//   opts.emit        (event) => void（同 schema；mock 与 ble 共用，前端不感知通道）
//   opts.mockFactory (emit) => source（默认 createMockSource 包装）
//   opts.bleFactory  (emit) => source（默认 createBleSource 包装）
// 返回 { start, stop, getChannel, bleState, isRunning }
//   start(channel?)  channel 缺省 MOCK；返回 { started, channel, requested, fellBack, reason }
//   stop()           停当前源（互斥：切通道前先停旧源）
function createChannelSwitch(opts) {
  const o = opts || {};
  const now = o.now || (() => Date.now());
  const emit = o.emit || (() => {});
  const mockFactory = o.mockFactory ||
    ((e) => require('./mock-source').createMockSource({ now: now, emit: e }));
  const bleFactory = o.bleFactory ||
    ((e) => createBleSource({ now: now, emit: e }));

  let active = null;                 // 当前运行源实例
  let activeChannel = null;          // 名义通道（MOCK/BLE），未启动为 null
  let bleState = 'unknown';          // 'ready' | 'unavailable' | 'unknown'

  function stopAll() {
    if (active) { try { active.stop(); } catch (e) {} active = null; }
  }

  // 启动指定通道；ble 不可用时回落 mock（互斥：只跑一路）
  function start(channel) {
    const want = (channel === BleChannel.BLE) ? BleChannel.BLE : BleChannel.MOCK;
    stopAll();

    if (want === BleChannel.BLE) {
      const ble = bleFactory(emit);
      const r = ble.start();
      if (!r || !r.ok) {
        // 硬件未布置 ⇒ 回落 mock（双通道互斥：只跑 mock）
        bleState = 'unavailable';
        active = mockFactory(emit);
        activeChannel = BleChannel.MOCK;
        const started = !!active.start();
        return { started: started, channel: BleChannel.MOCK, requested: BleChannel.BLE,
                 fellBack: true, reason: (r && r.reason) || 'ble_unavailable' };
      }
      bleState = 'ready';
      active = ble;
      activeChannel = BleChannel.BLE;
      return { started: true, channel: BleChannel.BLE, requested: BleChannel.BLE, fellBack: false };
    }

    // mock 通道
    active = mockFactory(emit);
    activeChannel = BleChannel.MOCK;
    const started = !!active.start();
    return { started: started, channel: BleChannel.MOCK, requested: BleChannel.MOCK, fellBack: false };
  }

  function stop() {
    stopAll();
    activeChannel = null;
  }

  return {
    start: start,
    stop: stop,
    getChannel: () => activeChannel,
    bleState: () => bleState,
    isRunning: () => !!active,
    _active: () => active
  };
}

module.exports = {
  BleChannel,
  FRAME_MAP,
  defaultDecodeFrame,
  createPendingReader,
  createBleSource,
  createChannelSwitch
};

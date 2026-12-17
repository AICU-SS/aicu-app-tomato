// core/method-ports.js — 番茄工作法母体 · 抽象端口契约与场景对象（P2，H37 §6）
//
// 定位：母体与执行子体之间的「交界处」。这里只定义**契约**（方法名与语义），
// 不定义任何协议帧、设备型号、引脚、PWM 占空比或 RGB 数值——那些归适配器。
//
// 六个端口（H37 §6）：
//   LightPort        灯光：capabilities / applyScene / clear / getStatus
//   SoundPort        声音：capabilities / playCue / stop / setVolume
//   NotificationPort 通知：send / queryReceipt / acknowledge
//   HabitRecordPort  习惯记录：add / query / confirm
//   ProgressViewPort 进度视图：queryTasks / querySessions / buildGantt
//   DeviceRegistry   设备登记：list / bind / unbind
//
// 场景对象（WorkFocusScene / BreakScene / PauseScene / CompleteScene / AlertScene）：
//   只描述语义与必要参数（label / colorRole / intensity / pulse / priority / meta），
//   不描述 RGB、PWM、帧格式或引脚；具体映射由灯光适配器完成（method-light-adapter.js）。

'use strict';

// ===== 端口契约 =====

const PORTS = Object.freeze({
  light: {
    label: 'LightPort',
    methods: ['capabilities', 'applyScene', 'clear', 'getStatus']
  },
  sound: {
    label: 'SoundPort',
    methods: ['capabilities', 'playCue', 'stop', 'setVolume']
  },
  notification: {
    label: 'NotificationPort',
    methods: ['send', 'queryReceipt', 'acknowledge']
  },
  habitRecord: {
    label: 'HabitRecordPort',
    methods: ['add', 'query', 'confirm']
  },
  progressView: {
    label: 'ProgressViewPort',
    methods: ['queryTasks', 'querySessions', 'buildGantt']
  },
  deviceRegistry: {
    label: 'DeviceRegistry',
    methods: ['list', 'bind', 'unbind']
  }
});

const PORT_KEYS = Object.freeze(Object.keys(PORTS));

function validatePort(key, port) {
  const contract = PORTS[key];
  if (!contract) return { ok: false, key: key, label: null, missing: ['(未知端口)'] };
  if (!port || (typeof port !== 'object' && typeof port !== 'function')) {
    return { ok: false, key: key, label: contract.label, missing: contract.methods.slice() };
  }
  const missing = contract.methods.filter(m => typeof port[m] !== 'function');
  return { ok: missing.length === 0, key: key, label: contract.label, missing: missing };
}

function assertPort(key, port) {
  const r = validatePort(key, port);
  if (!r.ok) {
    throw new Error('method-ports: ' + (r.label || key) + ' 缺少方法: ' + r.missing.join(', '));
  }
  return port;
}

// 已有端口集合体检（未提供的端口返回 missing 列表，不抛错——由调用方决定是否必须）
function validatePorts(ports) {
  const p = ports || {};
  const report = {};
  let ok = true;
  for (const key of PORT_KEYS) {
    const r = validatePort(key, p[key]);
    report[key] = r;
    if (p[key] !== undefined && !r.ok) ok = false;
  }
  return { ok: ok, report: report };
}

// ===== 场景语义 =====

const SCENE_KINDS = Object.freeze({
  WORK_FOCUS: 'workFocus',
  BREAK: 'break',
  PAUSE: 'pause',
  COMPLETE: 'complete',
  ALERT: 'alert'
});

const SCENE_DEFAULTS = Object.freeze({
  workFocus: { label: '工作中', colorRole: 'focus', intensity: 80, pulse: 'breathe-slow', priority: 'active' },
  break: { label: '休息中', colorRole: 'rest', intensity: 30, pulse: 'breathe-slow', priority: 'active' },
  pause: { label: '已暂停', colorRole: 'pause', intensity: 20, pulse: 'none', priority: 'notice' },
  complete: { label: '完成', colorRole: 'complete', intensity: 70, pulse: 'none', priority: 'notice' },
  alert: { label: '告警', colorRole: 'alert', intensity: 100, pulse: 'blink', priority: 'alarm' }
});

// 场景只描述语义：这些是硬件/协议字段，出现在场景入参里直接拒绝。
const SCENE_FORBIDDEN_KEYS = Object.freeze([
  'rgb', 'hex', 'colorHex', 'colorValue', 'pwm', 'duty', 'dutyCycle',
  'pin', 'gpio', 'frame', 'bytes', 'level', 'freqHz', 'bits'
]);

function clampIntensity(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

// createScene(kind, opts) → { kind, label, colorRole, intensity, pulse, priority, meta }
function createScene(kind, opts) {
  const def = SCENE_DEFAULTS[kind];
  if (!def) throw new Error('method-ports: 未知场景 kind: ' + kind);
  const o = opts || {};
  for (const k of SCENE_FORBIDDEN_KEYS) {
    if (Object.prototype.hasOwnProperty.call(o, k)) {
      throw new Error('method-ports: 场景只描述语义，不接受硬件字段: ' + k);
    }
  }
  return {
    kind: kind,
    label: o.label || def.label,
    colorRole: o.colorRole || def.colorRole,
    intensity: o.intensity === undefined ? def.intensity : clampIntensity(o.intensity),
    pulse: o.pulse || def.pulse,
    priority: o.priority || def.priority,
    meta: o.meta ? Object.assign({}, o.meta) : null
  };
}

// 场景体检：返回 { ok, errors }
function validateScene(scene) {
  const errors = [];
  if (!scene || typeof scene !== 'object') return { ok: false, errors: ['场景不是对象'] };
  if (!SCENE_DEFAULTS[scene.kind]) errors.push('未知场景 kind: ' + scene.kind);
  if (typeof scene.label !== 'string' || !scene.label) errors.push('缺少 label');
  if (typeof scene.colorRole !== 'string' || !scene.colorRole) errors.push('缺少 colorRole');
  const n = Number(scene.intensity);
  if (!Number.isFinite(n) || n < 0 || n > 100) errors.push('intensity 必须在 0–100');
  if (typeof scene.pulse !== 'string') errors.push('缺少 pulse');
  if (typeof scene.priority !== 'string') errors.push('缺少 priority');
  for (const k of SCENE_FORBIDDEN_KEYS) {
    if (Object.prototype.hasOwnProperty.call(scene, k)) errors.push('场景含硬件字段: ' + k);
  }
  return { ok: errors.length === 0, errors: errors };
}

// ===== 语义提示（声音 cue / 通知 notice）=====

const CUES = Object.freeze({
  FOCUS_START: 'focus-start',
  PAUSE: 'pause',
  RESUME: 'resume',
  BREAK_START: 'break-start',
  BREAK_END: 'break-end',
  COMPLETE: 'complete',
  ABORT: 'abort',
  ALERT: 'alert',
  RECOVER: 'recover'
});

const NOTICE_KINDS = Object.freeze({
  FOCUS_STARTED: 'focus-started',
  FOCUS_DONE: 'focus-done',
  BREAK_DONE: 'break-done',
  PLAN_DONE: 'plan-done',
  ALERT: 'alert'
});

function createCue(kind, opts) {
  const o = opts || {};
  return {
    kind: kind,
    label: o.label || kind,
    volumeScale: o.volumeScale === undefined ? 1 : o.volumeScale,
    meta: o.meta ? Object.assign({}, o.meta) : null
  };
}

function createNotice(kind, opts) {
  const o = opts || {};
  return {
    id: o.id || null,
    kind: kind,
    title: o.title || kind,
    body: o.body || '',
    at: o.at === undefined ? null : o.at,
    meta: o.meta ? Object.assign({}, o.meta) : null
  };
}

module.exports = {
  PORTS,
  PORT_KEYS,
  validatePort,
  assertPort,
  validatePorts,
  SCENE_KINDS,
  SCENE_DEFAULTS,
  SCENE_FORBIDDEN_KEYS,
  createScene,
  validateScene,
  CUES,
  NOTICE_KINDS,
  createCue,
  createNotice
};
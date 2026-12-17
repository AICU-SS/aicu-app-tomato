// core/tomato-light-adapter.js — 番茄灯侧 · 灯光场景适配器（P8，H37 §6 LightPort 适配器）
//
// 定位：**番茄灯边界外**的适配器（不属于可跳出的母体八模块 method-*）：
//   母体八模块零外部依赖；需要接番茄灯时才由宿主把本适配器作为 LightPort 子体注入。
//   本模块是唯一允许把「语义场景」翻译成「光原语 / 协议形状」的地方：
//   母体与场景对象（method-ports）不碰 RGB / PWM / 帧；本适配器把
//   WorkFocusScene 等 → light.js 的 Light 对象（感知亮度曲线）→ toCommand 协议形状，
//   再经注入的 transport（真机 / 模拟）下发。
//
// 对账、离线、回执丢失由母体（method-coordinator）负责，本适配器只做「场景 → 指令」与最后一跳下发。
// colorByRole / priorityMap / periodMs 为草案默认值（H37 §11 未决项），可由调用方覆盖。

'use strict';

const lightMod = require('./light');
const portsMod = require('./method-ports');

const PRIORITY_NUMBER = Object.freeze({
  background: 10,
  notice: 40,
  active: 60,
  alarm: 100
});

// 草案默认色板（colorRole → 颜色串，仅为适配器默认值）
const DEFAULT_COLOR_BY_ROLE = Object.freeze({
  focus: '#ffffff',
  rest: '#ff9d4d',
  pause: '#9aa0a6',
  complete: '#7ddc7d',
  alert: '#ff3b30'
});

const PULSE_TO_CURVE = Object.freeze({
  none: lightMod.CURVE.HOLD,
  hold: lightMod.CURVE.HOLD,
  ramp: lightMod.CURVE.RAMP,
  sine: lightMod.CURVE.SINE,
  'breathe-slow': lightMod.CURVE.BREATHE,
  blink: lightMod.CURVE.BLINK,
  step: lightMod.CURVE.STEP
});

function priorityToNumber(p, map) {
  const m = map || PRIORITY_NUMBER;
  if (m[p] !== undefined) return m[p];
  const n = Number(p);
  return Number.isFinite(n) ? n : 0;
}

// sceneToLightSpec(scene, opts) → light.js 的 Light 对象（curve 用感知亮度 0–100）
//   opts: { at?, durationMs?, colorByRole?, priorityMap?, periodMs?, id? }
function sceneToLightSpec(scene, opts) {
  const o = opts || {};
  const v = portsMod.validateScene(scene);
  if (!v.ok) throw new Error('tomato-light-adapter: 场景不合法: ' + v.errors.join('; '));

  const curveType = PULSE_TO_CURVE[scene.pulse] || lightMod.CURVE.HOLD;
  const intensity = Math.max(0, Math.min(100, Number(scene.intensity)));
  let curve;
  if (curveType === lightMod.CURVE.BREATHE || curveType === lightMod.CURVE.SINE) {
    curve = { type: curveType, from: Math.round(intensity * 0.55), to: intensity, period: o.periodMs || 4000 };
  } else if (curveType === lightMod.CURVE.BLINK) {
    curve = { type: curveType, from: 0, to: intensity, period: o.periodMs || 800, onRatio: 0.5 };
  } else if (curveType === lightMod.CURVE.RAMP) {
    curve = { type: curveType, from: 0, to: intensity };
  } else {
    curve = { type: curveType, from: intensity, to: intensity };
  }

  const colorMap = Object.assign({}, DEFAULT_COLOR_BY_ROLE, o.colorByRole || {});
  const color = colorMap[scene.colorRole] || '#ffffff';

  return lightMod.createLight({
    id: o.id || ('method:' + scene.kind),
    priority: priorityToNumber(scene.priority, o.priorityMap),
    curve: curve,
    duration: o.durationMs === undefined ? 0 : o.durationMs,
    color: color,
    startedAt: o.at === undefined ? 0 : o.at,
    meta: { sceneKind: scene.kind, label: scene.label, colorRole: scene.colorRole, priority: scene.priority }
  });
}

// sceneToCommand(scene, opts) → light.js toCommand 的协议形状（本模块是唯一调用 toCommand 的地方）
function sceneToCommand(scene, opts) {
  const o = opts || {};
  const at = o.at === undefined ? 0 : o.at;
  const light = sceneToLightSpec(scene, Object.assign({}, o, { at: at }));
  return { light: light, command: lightMod.toCommand(light, at) };
}

// 模拟 / 真机 transport 均可注入：transport.send(command) → { ok, error? }
function createAdapterLightPort(opts) {
  const o = opts || {};
  const nowFn = o.now || (() => Date.now());
  const transport = o.transport || { send: () => ({ ok: true }) };
  const deviceId = o.deviceId || 'adapter-light';
  const calls = [];
  let online = o.online !== false;
  let lastSceneKind = null;
  let lastCommand = null;
  let lastAppliedAt = null;
  let lastError = null;
  let pendingFailCode = null;

  function send(cmd, meta) {
    if (!online) {
      lastError = 'OFFLINE';
      calls.push({ at: nowFn(), meta: meta, ok: false, error: 'OFFLINE' });
      return { ok: false, error: 'OFFLINE' };
    }
    if (pendingFailCode) {
      lastError = pendingFailCode;
      pendingFailCode = null;
      calls.push({ at: nowFn(), meta: meta, ok: false, error: lastError });
      return { ok: false, error: lastError };
    }
    let res;
    try {
      res = transport.send(cmd);
    } catch (e) {
      res = { ok: false, error: (e && e.message) ? e.message : String(e) };
    }
    if (!res || res.ok === false) {
      lastError = (res && res.error) || 'TRANSPORT_FAILED';
      calls.push({ at: nowFn(), meta: meta, ok: false, error: lastError });
      return { ok: false, error: lastError };
    }
    lastError = null;
    calls.push({ at: nowFn(), meta: meta, ok: true, cmd: cmd });
    return { ok: true, cmd: cmd };
  }

  return {
    capabilities: () => ({
      port: 'light',
      deviceId: deviceId,
      sceneKinds: Object.keys(portsMod.SCENE_DEFAULTS),
      pulses: Object.keys(PULSE_TO_CURVE),
      colorRoles: Object.keys(DEFAULT_COLOR_BY_ROLE)
    }),
    applyScene: (scene) => {
      const at = nowFn();
      const out = sceneToCommand(scene, {
        at: at,
        durationMs: o.durationMs,
        colorByRole: o.colorByRole,
        priorityMap: o.priorityMap,
        periodMs: o.periodMs
      });
      const res = send(out.command, 'applyScene');
      if (!res.ok) return res;
      lastSceneKind = scene.kind;
      lastCommand = out.command;
      lastAppliedAt = at;
      return { ok: true, command: out.command };
    },
    clear: () => {
      const at = nowFn();
      const zero = lightMod.createLight({ id: 'method:clear', perceptual: 0, duration: 1, startedAt: at });
      const res = send(lightMod.toCommand(zero, at), 'clear');
      if (!res.ok) return res;
      lastSceneKind = null;
      lastCommand = null;
      lastAppliedAt = at;
      return { ok: true };
    },
    getStatus: () => ({
      port: 'light',
      deviceId: deviceId,
      online: online,
      sceneKind: lastSceneKind,
      lastCommand: lastCommand,
      lastAppliedAt: lastAppliedAt,
      lastError: lastError,
      calls: calls.length
    }),
    // 测试辅助
    setOnline: (v) => { online = !!v; },
    failNext: (code) => { pendingFailCode = code || 'TRANSPORT_FAILED'; },
    calls: calls
  };
}

module.exports = {
  PRIORITY_NUMBER,
  DEFAULT_COLOR_BY_ROLE,
  PULSE_TO_CURVE,
  sceneToLightSpec,
  sceneToCommand,
  createAdapterLightPort
};
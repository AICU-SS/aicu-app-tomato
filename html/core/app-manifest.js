// core/app-manifest.js — 用户自制 App 的声明校验器（改造台的闸门）
//
// 定位：把 apps/CUSTOM-SPEC.md §12–§16 的边界变成可执行判定。
//   一份 manifest 要么全量通过，要么整份拒收——不存在"导进去一半"的中间态（§18）。
//
// 纪律：
//   1. 只校验形状与语义边界，不猜作者意图。不认识的值一律拒，不静默降级。
//   2. L3 字段（gpio/pwm/freq…）是"格式上不存在"，不是"暂不开放"——递归扫键名，命中即整份拒收。
//   3. 用户 App 的 priority 封顶 active：告警档是产品语义，不是样式（§1 线三）。
//
// 依据：apps/CUSTOM-SPEC.md §12（包结构）§13（字段表）§14（capability）§15（协议）§16（覆盖层）
// 对偶：core/palette.js（role 是唯一合法的颜色键）· core/light.js（curve 类型是固件的语法）

'use strict';

const knobApi = require('./knob');

const light = require('./light');
const palette = require('./palette');

// ── ABI ──────────────────────────────────────────────────────────────
// manifest 的 schemaVersion，同时是页面↔内核消息的 v。改它就是 ABI 变更，不许静默兼容。
const ABI = 1;

// ── 优先级 ───────────────────────────────────────────────────────────
const PRIO = {
  AMBIENT: 10,
  NOTICE: 20,
  ACTIVE: 50,
  ALARM: 100 // 只发给签名 App，用户 App 声明即拒
};
const USER_PRIO_MAX = PRIO.ACTIVE;

// ── kind ────────────────────────────────────────────────────────────
const KINDS = ['preset', 'page', 'hybrid'];
const NEEDS_ENTRY = ['page', 'hybrid'];

// ── capability 白名单（§14）─────────────────────────────────────────
const CAP = {
  'light.intent': { level: 'green', desc: '发灯意图' },
  'ui.theme': { level: 'green', desc: '设自己的界面主题' },
  'sensor.declare': { level: 'green', desc: '知道设备声明支持哪些传感器（不含数值）' },
  'consent.state': { level: 'green', desc: '读同意状态' },
  'config.snapshot': { level: 'yellow', desc: '读配置快照' },
  'sensor.read': { level: 'yellow', desc: '读传感器数值（声明即得非红档全部类型）' }
};
const CAP_LIST = Object.keys(CAP);

// ── 生理数据红档（§14.2，2026-12-16 定）──────────────────────────────
// 默认给不等于全给：这四个类型只有签名 App 能读，**基名 sensor.read 一律不覆盖**。
// 理由不是"更安全"，是责任：这些数值一旦流出，出事时说不清它被拿去做了什么。
const VITAL_TYPES = ['hr', 'spo2', 'bp', 'ecg'];

// 信任级别：缺省 user。signed 由签名流程写入，页面不可自证。
const TRUST = { USER: 'user', SIGNED: 'signed' };

// 格式上不存在的三类：出现即整份拒收，不是 E_CAP
const FORBIDDEN_CAP_PREFIX = ['record.', 'gpio.', 'firmware.', 'flash.', 'bus.'];
// L3 语法：manifest 任何层级出现这些键即 E_L3
const L3_KEYS = ['gpio', 'pin', 'pins', 'pwm', 'freq', 'frequency', 'duty_raw', 'flash', 'baud', 'i2c', 'spi', 'adc'];

// ── 页面协议（§15）──────────────────────────────────────────────────
const OPS = ['light.intent', 'sensor.list', 'sensor.subscribe', 'sensor.unsubscribe', 'consent.get', 'config.get', 'knob.set', 'knob.release', 'log'];

const ERR = {
  CAP: 'E_CAP',
  RATE: 'E_RATE',
  ARG: 'E_ARG',
  TIMEOUT: 'E_TIMEOUT',
  BUSY: 'E_BUSY',
  VERSION: 'E_VERSION'
};
// 校验器自己的码（不进页面协议，只进 check-app 报告）
const MERR = {
  ABI: 'E_ABI',
  ID: 'E_ID',
  ENTRY: 'E_ENTRY',
  PRIO: 'E_PRIO',
  PHASE: 'E_PHASE',
  ABORT: 'E_ABORT',
  SOUND: 'E_SOUND',
  L3: 'E_L3',
  ARG: 'E_ARG',
  REQUIRED: 'E_REQUIRED',
  FORBIDDEN: 'E_FORBIDDEN',
  TYPE: 'E_TYPE',
  // 校验期也需要 E_CAP：白名单外声明与红档越权都归这一码。
  // 早先只把它定义在运行期 ERR 表里，导致 checkCaps 产出的 code 是 undefined。
  CAP: 'E_CAP'
};

// 限流上限（条/秒）。页面只能把 limits 改得更严，不能更宽。
const RATE = { maxIntentPerSec: 1, maxSubs: 2, maxReqPerSec: 5, timeoutMs: 1500 };

// iframe 沙箱属性：无 allow-same-origin（断掉读取 cookie/本地存储的路），无 top-navigation
const SANDBOX_ATTRS = ['allow-scripts'];

// 时长边界（毫秒）
const DUR = { min: 1000, max: 4 * 60 * 60 * 1000 };
// abort 的时间域上限：超过这个周期就不算"闪"，算"渐变"
const ABORT_MAX_PERIOD = 500;

const ID_RE = /^user\.[a-z0-9][a-z0-9-]*\.[a-z0-9][a-z0-9-]*@([1-9]\d*)$/;
const VER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

// ── 小工具 ───────────────────────────────────────────────────────────
function isPlainObj(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function err(code, path, msg) {
  return { code: code, path: path, msg: msg };
}

// 递归扫键名，找 L3 语法
function scanL3(node, path, hits) {
  if (Array.isArray(node)) {
    node.forEach((v, i) => scanL3(v, path + '[' + i + ']', hits));
    return hits;
  }
  if (!isPlainObj(node)) return hits;
  for (const k of Object.keys(node)) {
    const low = k.toLowerCase();
    const p = path ? path + '.' + k : k;
    if (L3_KEYS.indexOf(low) >= 0) hits.push(err(MERR.L3, p, 'L3 字段出现在 manifest 里：' + k + '（固件语法，用户层不可写）'));
    scanL3(node[k], p, hits);
  }
  return hits;
}

// ── 单段校验 ─────────────────────────────────────────────────────────
function checkId(m, errors) {
  if (typeof m.id !== 'string' || !m.id) {
    errors.push(err(MERR.REQUIRED, 'id', 'id 必需'));
    return;
  }
  const hit = ID_RE.exec(m.id);
  if (!hit) {
    errors.push(err(MERR.ID, 'id', 'id 必须是 user.<作者>.<名字>@<major>，如 user.lin.focus@1'));
    return;
  }
  const major = hit[1];
  if (typeof m.version === 'string') {
    const v = VER_RE.exec(m.version);
    if (v && v[1] !== major) {
      errors.push(err(MERR.ID, 'version', 'version 的主版本(' + v[1] + ')必须与 id 的 @' + major + ' 一致'));
    }
  }
}

function checkVersion(m, errors) {
  if (typeof m.version !== 'string' || !VER_RE.test(m.version)) {
    errors.push(err(MERR.REQUIRED, 'version', 'version 必需且形如 1.0.0'));
  }
}

function checkKind(m, errors) {
  if (KINDS.indexOf(m.kind) < 0) {
    errors.push(err(MERR.TYPE, 'kind', 'kind 必须是 ' + KINDS.join(' / ')));
    return;
  }
  if (NEEDS_ENTRY.indexOf(m.kind) >= 0) {
    const e = m.entry;
    if (typeof e !== 'string' || !e) {
      errors.push(err(MERR.ENTRY, 'entry', 'kind=' + m.kind + ' 必须有 entry'));
    } else if (/^[a-z]+:/i.test(e) || e.indexOf('..') >= 0 || /^[\/\\]/.test(e)) {
      errors.push(err(MERR.ENTRY, 'entry', 'entry 只能是包内相对路径'));
    }
  } else if (m.entry !== undefined) {
    errors.push(err(MERR.ENTRY, 'entry', 'kind=preset 不应带 entry'));
  }
}

function checkPriority(m, errors) {
  let p = m.priority;
  if (typeof p === 'string' && PRIO[p.toUpperCase()] !== undefined) p = PRIO[p.toUpperCase()];
  if (typeof p !== 'number' || ![PRIO.AMBIENT, PRIO.NOTICE, PRIO.ACTIVE, PRIO.ALARM].includes(p)) {
    errors.push(err(MERR.PRIO, 'priority', 'priority 必须是 ambient(10)/notice(20)/active(50)'));
    return;
  }
  if (p > USER_PRIO_MAX) {
    errors.push(err(MERR.PRIO, 'priority', '用户 App 不能声明告警档(' + PRIO.ALARM + ')：告警档只发给签名 App'));
  }
}

function checkPhases(m, errors) {
  const ph = m.phases;
  if (!isPlainObj(ph)) {
    if (m.kind === 'preset') errors.push(err(MERR.REQUIRED, 'phases', 'kind=preset 至少需要一个 phase'));
    return;
  }
  const names = Object.keys(ph);
  if (!names.length) {
    errors.push(err(MERR.REQUIRED, 'phases', 'phases 为空'));
    return;
  }
  const curveTypes = Object.keys(light.CURVE).map((k) => light.CURVE[k]);
  for (const name of names) {
    const p = name;
    if (!palette.isRole(name)) {
      errors.push(err(MERR.PHASE, 'phases.' + p, 'phase 名必须是 role（见 core/palette.js 的 20 个），不能自造'));
      continue;
    }
    const spec = ph[name];
    if (!isPlainObj(spec)) {
      errors.push(err(MERR.TYPE, 'phases.' + p, 'phase 必须是对象'));
      continue;
    }
    const c = spec.curve;
    if (!isPlainObj(c) || curveTypes.indexOf(c.type) < 0) {
      errors.push(err(MERR.PHASE, 'phases.' + p + '.curve.type', 'curve.type 必须是 ' + curveTypes.join('/')));
    }
    const d = spec.duration;
    if (typeof d !== 'number' || !(d >= DUR.min && d <= DUR.max)) {
      errors.push(err(MERR.PHASE, 'phases.' + p + '.duration', 'duration 必须在 ' + DUR.min + '~' + DUR.max + ' ms'));
    }
    if (spec.color !== undefined && !palette.isRole(spec.color) && !/^#[0-9a-f]{6}$/i.test(String(spec.color))) {
      errors.push(err(MERR.PHASE, 'phases.' + p + '.color', 'color 必须是 role 名或 #rrggbb'));
    }
    // abort：必须是时间域标记
    if (name === 'abort') {
      if (!isPlainObj(c) || c.type !== light.CURVE.BLINK) {
        errors.push(err(MERR.ABORT, 'phases.abort.curve.type', 'abort 必须是 blink（柔和淡出会让人以为还在跑）'));
      } else if (!(Number(c.period) <= ABORT_MAX_PERIOD)) {
        errors.push(err(MERR.ABORT, 'phases.abort.curve.period', 'abort 的 period 必须 ≤ ' + ABORT_MAX_PERIOD + ' ms'));
      }
    }
  }
}

function checkSound(m, errors) {
  const s = m.sound;
  if (s === undefined) return;
  if (!isPlainObj(s)) {
    errors.push(err(MERR.TYPE, 'sound', 'sound 必须是对象'));
    return;
  }
  const patterns = ['beep', 'chime', 'silence'];
  if (s.pattern !== undefined && patterns.indexOf(s.pattern) < 0) {
    errors.push(err(MERR.SOUND, 'sound.pattern', 'pattern 必须是 ' + patterns.join('/')));
  }
  if (s.gain !== undefined && !(typeof s.gain === 'number' && s.gain >= 0 && s.gain <= 1)) {
    errors.push(err(MERR.SOUND, 'sound.gain', 'gain 是 0..1 相对值，不是 dB'));
  }
  // abort 不许静音 / 不许只响一次
  if (s.abort !== undefined) {
    const a = s.abort;
    if (!isPlainObj(a)) {
      errors.push(err(MERR.TYPE, 'sound.abort', 'sound.abort 必须是对象'));
    } else {
      if (a.pattern === 'silence') errors.push(err(MERR.SOUND, 'sound.abort.pattern', 'abort 不许静音'));
      if (a.repeat === 0) errors.push(err(MERR.SOUND, 'sound.abort.repeat', 'abort 的 repeat 不许为 0'));
    }
  }
  if (s.pattern === 'silence' && m.phases && m.phases.abort) {
    errors.push(err(MERR.SOUND, 'sound.pattern', '有 abort 段时全局不许 silence'));
  }
}

function checkCaps(m, errors, warnings) {
  const caps = m.capabilities;
  if (caps === undefined) {
    if (NEEDS_ENTRY.indexOf(m.kind) >= 0) errors.push(err(MERR.REQUIRED, 'capabilities', 'kind=' + m.kind + ' 必须声明 capabilities（可为空数组）'));
    return;
  }
  if (!Array.isArray(caps)) {
    errors.push(err(MERR.TYPE, 'capabilities', 'capabilities 必须是数组'));
    return;
  }
  caps.forEach((c, i) => {
    const p = 'capabilities[' + i + ']';
    if (typeof c !== 'string') {
      errors.push(err(MERR.TYPE, p, 'capability 必须是字符串'));
      return;
    }
    if (FORBIDDEN_CAP_PREFIX.some((pre) => c.indexOf(pre) === 0)) {
      errors.push(err(MERR.FORBIDDEN, p, c + ' 在格式上不存在（记录域/GPIO/固件不可由页面触达）'));
      return;
    }
    const base = c.indexOf('sensor.read.') === 0 ? 'sensor.read' : c;
    if (CAP_LIST.indexOf(base) < 0) errors.push(err(MERR.CAP, p, c + ' 不在白名单，缺声明即无权'));
  });

  // trust 只认两个字面量，且页面不能自封 signed（写入权在签名流程，不在 manifest 作者）
  if (m.trust !== undefined && m.trust !== TRUST.USER && m.trust !== TRUST.SIGNED) {
    errors.push(err(MERR.ARG, 'trust', '只能是 user / signed，收到 ' + JSON.stringify(m.trust)));
  }
  // 校验器只判"这个值写得对不对"，判不了"这个包真签没签"——后者要验签，属于安装期。
  // 所以自称 signed 一律带一条提示，免得作者以为写了就生效。
  if (m.trust === TRUST.SIGNED) {
    warnings.push(err(MERR.ARG, 'trust', 'trust:"signed" 只是自称；实际授权以安装器的验签结论为准，未验过一律按 user'));
  }
  const trust = m.trust === TRUST.SIGNED ? TRUST.SIGNED : TRUST.USER;

  // 红档：非签名 App 只要点名要就整份拒收，不给"装了才发现读不到"的假界面
  const asked = caps.filter((c) => typeof c === 'string' && c.indexOf('sensor.read.') === 0 &&
    VITAL_TYPES.indexOf(c.slice('sensor.read.'.length)) >= 0);
  if (asked.length && trust !== TRUST.SIGNED) {
    errors.push(err(MERR.CAP, 'capabilities', asked.join(',') + ' 属生理数据红档（' + VITAL_TYPES.join('/') + '），只有签名 App 可读；声明 sensor.read 也不覆盖'));
  }
}

function checkLimits(m, errors) {
  const l = m.limits;
  if (l === undefined) return;
  if (!isPlainObj(l)) {
    errors.push(err(MERR.TYPE, 'limits', 'limits 必须是对象'));
    return;
  }
  if (l.maxIntentPerSec !== undefined && !(l.maxIntentPerSec > 0 && l.maxIntentPerSec <= RATE.maxIntentPerSec)) {
    errors.push(err(MERR.ARG, 'limits.maxIntentPerSec', '只能比默认(' + RATE.maxIntentPerSec + ')更严'));
  }
  if (l.maxSubs !== undefined && !(l.maxSubs > 0 && l.maxSubs <= RATE.maxSubs)) {
    errors.push(err(MERR.ARG, 'limits.maxSubs', '只能比默认(' + RATE.maxSubs + ')更严'));
  }
}

// 旋钮档位表（可选字段）。表空 = 无极；表满 = 分段。
// 这里只验"表本身合不合法"，不验"这个 App 配不配拥有旋钮"——那是宿主的事。
function checkKnob(m, errors) {
  const k = m.knob;
  if (k === undefined) return;
  if (!isPlainObj(k)) {
    errors.push(err(MERR.TYPE, 'knob', 'knob 必须是对象'));
    return;
  }
  if (k.detents !== undefined) {
    const v = knobApi.validateTable(k.detents);
    if (!v.ok) errors.push(err(MERR.ARG, 'knob.detents', '档位表非法：' + v.reason));
  }
  if (k.hysteresis !== undefined && !(k.hysteresis >= 0 && k.hysteresis <= 1)) {
    errors.push(err(MERR.ARG, 'knob.hysteresis', '滞回比例必须在 0..1'));
  }
  if (k.defaultT !== undefined && !(k.defaultT >= 0 && k.defaultT <= 1)) {
    errors.push(err(MERR.ARG, 'knob.defaultT', 'defaultT 必须在 0..1'));
  }
}

// ── 主入口 ───────────────────────────────────────────────────────────
// 返回 { ok, errors[], warnings[] }；errors 非空即整份拒收（§18 原子替换）
function validate(manifest) {
  const errors = [];
  const warnings = [];

  if (!isPlainObj(manifest)) {
    return { ok: false, errors: [err(MERR.TYPE, '$', 'manifest 必须是一个对象')], warnings: warnings };
  }

  if (manifest.schemaVersion !== ABI) {
    errors.push(err(MERR.ABI, 'schemaVersion', 'schemaVersion 必须等于当前 ABI ' + ABI + '，不猜不兼容'));
  }
  if (typeof manifest.name !== 'string' || !manifest.name) {
    errors.push(err(MERR.REQUIRED, 'name', 'name 必需'));
  } else if (manifest.name.length > 40) {
    errors.push(err(MERR.TYPE, 'name', 'name ≤ 40 字'));
  }

  checkId(manifest, errors);
  checkVersion(manifest, errors);
  checkKind(manifest, errors);
  checkPriority(manifest, errors);
  checkPhases(manifest, errors);
  checkSound(manifest, errors);
  checkCaps(manifest, errors, warnings);
  checkLimits(manifest, errors);
  checkKnob(manifest, errors);

  // L3 语法残留：放在最后，命中就是硬错
  const l3 = scanL3(manifest, '', []);
  for (const h of l3) errors.push(h);

  // 软提示：声明了硬件能力但没写 requires 之类
  if (Array.isArray(manifest.capabilities) && manifest.capabilities.indexOf('sensor.read') >= 0 &&
      (!Array.isArray(manifest.requires) || !manifest.requires.length)) {
    warnings.push(err(MERR.ARG, 'requires', '声明了 sensor.read 但没写 requires：运行期按空集处理'));
  }
  if (manifest.trust !== TRUST.SIGNED && Array.isArray(manifest.requires)) {
    const wanted = manifest.requires.filter((t) => VITAL_TYPES.indexOf(t) >= 0);
    if (wanted.length) warnings.push(err(MERR.ARG, 'requires', wanted.join(',') + ' 属红档，非签名 App 运行期永远拿不到值'));
  }

  return { ok: errors.length === 0, errors: errors, warnings: warnings };
}

// ── 派生查询 ─────────────────────────────────────────────────────────
// sensor.declare 不蕴含 sensor.read（§14）：这两件事是两个授权。
// 2026-12-16 起默认给：声明 sensor.read 即可读**非红档**的全部类型，不再逐类申请；
// 精确声明 sensor.read.<type> 仍然有效（写出来便于审计）。
// 红档是唯一硬例外：生理数据即使声明了基名也不放行，必须 trust=signed。
function canRead(capabilities, type, trust) {
  const caps = capabilities || [];
  const vital = VITAL_TYPES.indexOf(type) >= 0;
  if (vital && (trust || TRUST.USER) !== TRUST.SIGNED) return false;
  if (caps.indexOf('sensor.read') >= 0) return true;
  return caps.indexOf('sensor.read.' + type) >= 0;
}

function isDeclared(capabilities, cap) {
  return (capabilities || []).indexOf(cap) >= 0;
}

// 页面能用哪些 op：op → 需要的 capability
const OP_CAP = {
  'light.intent': 'light.intent',
  'ui.theme': 'ui.theme',
  'sensor.list': 'sensor.declare',
  'sensor.subscribe': 'sensor.read',
  'sensor.unsubscribe': 'sensor.read',
  'consent.get': 'consent.state',
  'config.get': 'config.snapshot',
  // 调档和"下发光意图"是同一个权限域：都是在改这盏灯现在多亮。
  // 不新开 capability，免得白名单里多一个几乎同义的名字。
  'knob.set': 'light.intent',
  'knob.release': 'light.intent',
  'log': null
};

function opAllowed(capabilities, op) {
  if (OPS.indexOf(op) < 0) return false;
  const need = OP_CAP[op];
  return need === null || isDeclared(capabilities, need);
}

// 消息形状（§15）：成功/失败两种，形状固定
function okMsg(id, data) {
  return { v: ABI, id: id, ok: true, data: data === undefined ? {} : data };
}
function errMsg(id, code, msg) {
  if (Object.keys(ERR).every((k) => ERR[k] !== code)) throw new Error('未知错误码：' + code);
  return { v: ABI, id: id, ok: false, error: { code: code, msg: msg || '' } };
}

// 限流：超限丢弃，不排队（排队会顶死 C6 的单核 loop，§10）
function rateCheck(kind, countInWindow, limits) {
  const l = limits || {};
  const cap = kind === 'intent'
    ? Math.min(l.maxIntentPerSec || RATE.maxIntentPerSec, RATE.maxIntentPerSec)
    : kind === 'subscribe'
      ? Math.min(l.maxSubs || RATE.maxSubs, RATE.maxSubs)
      : RATE.maxReqPerSec;
  return { allowed: countInWindow < cap, dropped: countInWindow >= cap, cap: cap };
}

// iframe 属性串（§15）：一条断言盯着它不含 allow-same-origin
function sandboxAttr() {
  return 'sandbox="' + SANDBOX_ATTRS.join(' ') + '"';
}

// ── 覆盖层（§16）─────────────────────────────────────────────────────
const LAYERS = ['factory', 'palette', 'l0', 'l1', 'session'];

// 冲突判定：数值取更严者，priority 封顶 active，其余后写覆盖先写
function mergeLayer(path, a, b) {
  const last = path.split('.').pop();
  if (last === 'duration' || last === 'interval') return Math.min(a, b);
  if (last === 'priority') return Math.min(Math.max(a, b), USER_PRIO_MAX);
  return b;
}

// 从若干层里解析一个路径的最终值，并回报它来自哪一层
function resolveLayers(path, stack) {
  let value;
  let source = null;
  for (const layer of stack) {
    if (LAYERS.indexOf(layer.layer) < 0) throw new Error('未知覆盖层：' + layer.layer);
    const has = layer.values && Object.prototype.hasOwnProperty.call(layer.values, path);
    if (!has) continue;
    const v = layer.values[path];
    value = source === null ? v : mergeLayer(path, value, v);
    source = layer.layer;
  }
  return { value: value, source: source };
}

// ── 样例（同时是 apps/user/example-night-focus/manifest.json 的内容）──
function sample() {
  return {
    schemaVersion: ABI,
    id: 'user.example.night-focus@1',
    name: '夜间专注（弱光）',
    version: '1.0.0',
    kind: 'preset',
    priority: 'active',
    requires: [],
    capabilities: ['light.intent'],
    phases: {
      focus: { curve: { type: light.CURVE.RAMP, from: 40, to: 0 }, duration: 25 * 60 * 1000, color: 'focus' },
      abort: { curve: { type: light.CURVE.BLINK, from: 0, to: 60, period: 240 }, duration: 1200, color: 'abort' }
    },
    sound: { pattern: 'beep', onMs: 120, offMs: 880, repeat: 3, gain: 0.4 }
  };
}

module.exports = {
  ABI,
  PRIO,
  USER_PRIO_MAX,
  KINDS,
  CAP,
  CAP_LIST,
  VITAL_TYPES,
  TRUST,
  FORBIDDEN_CAP_PREFIX,
  L3_KEYS,
  OPS,
  OP_CAP,
  ERR,
  MERR,
  RATE,
  DUR,
  ABORT_MAX_PERIOD,
  LAYERS,
  validate,
  canRead,
  isDeclared,
  opAllowed,
  okMsg,
  errMsg,
  rateCheck,
  sandboxAttr,
  mergeLayer,
  resolveLayers,
  sample
};
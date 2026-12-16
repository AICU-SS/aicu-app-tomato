// core/light.js — 一路可编程光输出（光原语层）
//
// 定位：把"番茄灯的灯"降级成"任意业务都能驱动的一路光"。
//   上层（App）只说"我要多亮"（感知亮度 p ∈ [0,100]）；
//   本层负责 p → 占空比 D → 10 bit 电平，做 gamma 反变换与量化死区处理。
//
// 依据：
//   apps/README.md §4（两个数值口径，不许混用）
//   aicu-ss/knowledge/B-电子工程/B11-方波与占空比.md §3.1（LED 50% 占空比到底多亮）
//
// 中立性：纯逻辑，无 wx.* / 无 DOM / 无定时器 —— 与 core/ 其余模块同规则。
//
// 铁律：本层不决定"谁该亮"（那是 light-mixer 的事），只决定"这个 p 对应多少占空比"。

'use strict';

// ===== 常量：ESP32-C6 LEDC 的落地口径 =====

const PWM = {
  FREQ_HZ: 1000,   // 1 kHz：远高于人眼临界闪烁频率（60–90 Hz），不会看到抖
  BITS: 10,        // 10 bit 分辨率
  MAX_LEVEL: 1023  // 2^10 - 1
};

const GAMMA = 2.2;       // 感知 → 物理的指数（B11 §3.1 用 1/2.2 与 0.45，本文取其倒数侧）
const MIN_LEVEL = 1;     // 低于 1 级一律归 0：否则出现"调了没反应"的死区

const CURVE = {
  HOLD: 'hold',
  RAMP: 'ramp',
  SINE: 'sine',
  BREATHE: 'breathe',
  BLINK: 'blink',
  STEP: 'step'
};

// ===== 小工具 =====

function num(v, dflt) {
  const n = Number(v);
  return Number.isFinite(n) ? n : dflt;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function clampP(p) {
  return clamp(num(p, 0), 0, 100);
}

function clamp01(u) {
  return clamp(num(u, 0), 0, 1);
}

function lerp(a, b, k) {
  return a + (b - a) * k;
}

// ===== 数值口径换算（App 只该碰这一段） =====

// 感知亮度 [0,100] → 占空比 [0,100]
// p=50 → 0.5^2.2 ≈ 21.8（"看起来一半亮"只需要两成占空比）
function perceptualToDuty(p) {
  const v = clampP(p) / 100;
  return clamp(Math.pow(v, GAMMA) * 100, 0, 100);
}

// 占空比 [0,100] → 感知亮度 [0,100]
// D=50 → 0.5^0.45 ≈ 73.2（"调一半"看起来有七成亮）
function dutyToPerceptual(d) {
  const v = clamp(num(d, 0), 0, 100) / 100;
  return clamp(Math.pow(v, 1 / GAMMA) * 100, 0, 100);
}

// 占空比 [0,100] → 10 bit 电平 [0,1023]，含死区处理
function dutyToLevel(d) {
  const duty = clamp(num(d, 0), 0, 100);
  if (duty <= 0) return 0;
  const lv = Math.round(duty / 100 * PWM.MAX_LEVEL);
  return lv < MIN_LEVEL ? 0 : lv;
}

// 电平 → 占空比（回读用，便于实测标定后回填）
function levelToDuty(level) {
  const lv = clamp(Math.round(num(level, 0)), 0, PWM.MAX_LEVEL);
  return lv / PWM.MAX_LEVEL * 100;
}

// 感知亮度一步到位拿到电平（App 层最常用的那一个）
function perceptualToLevel(p) {
  return dutyToLevel(perceptualToDuty(p));
}

// ===== 光对象 =====

// 造一路光诉求。
//   id         App 标识（合流时按 id 去重，同 id 再 set 即替换）
//   curve      {type, from, to, period, phase, onRatio, steps}，from/to 都是【感知亮度】
//   duration   持续毫秒；0 / 缺省 = 无限期（hold 类常亮）
//   priority   合流优先级，数字越大越优先
//   color      颜色串（'#rrggbb' 或色名），原样透传给设备层
//   startedAt  起始时刻（毫秒）；缺省由调用方注入，本层不自取时钟
function createLight(spec) {
  const s = spec || {};
  const c = s.curve || {};
  const from = clampP(c.from !== undefined ? c.from : (s.perceptual !== undefined ? s.perceptual : 0));
  const curve = {
    type: c.type || CURVE.HOLD,
    from: from,
    to: clampP(c.to !== undefined ? c.to : from),
    period: num(c.period, 4000),
    phase: num(c.phase, 0),
    onRatio: clamp01(c.onRatio !== undefined ? c.onRatio : 0.5),
    steps: Array.isArray(c.steps) ? c.steps : null
  };
  return {
    id: s.id || 'light',
    priority: num(s.priority, 0),
    curve: curve,
    duration: num(s.duration, 0),
    color: s.color || '#ffffff',
    startedAt: num(s.startedAt, 0),
    // 元信息原样带过（谁提的诉求、属于哪个 App），不参与计算
    meta: s.meta || null
  };
}

// 已过期？（只有有限时长的光会过期；过期的诉求被合流层剔除）
function isExpired(light, t) {
  if (!light || !(light.duration > 0)) return false;
  return (t - light.startedAt) >= light.duration;
}

// 生命周期进度 u ∈ [0,1]；无限期光恒为 0
function progressAt(light, t) {
  if (!(light.duration > 0)) return 0;
  return clamp01((t - light.startedAt) / light.duration);
}

// ===== 曲线求值（全部返回感知亮度 0–100） =====

function evalStep(light, u) {
  const steps = light.curve.steps;
  if (!steps || steps.length === 0) return light.curve.from;
  // steps: [{at:0, value:100}, {at:0.5, value:0}]，at 是生命周期比例
  let cur = steps[0];
  for (const s of steps) {
    if (u + 1e-9 >= num(s.at, 0)) cur = s;
    else break;
  }
  return clampP(cur.value);
}

function evaluateAt(light, t) {
  if (!light) return 0;
  const c = light.curve;
  const el = Math.max(0, t - light.startedAt);   // 相对起点已过毫秒
  const u = progressAt(light, t);

  switch (c.type) {
    case CURVE.HOLD:
      return clampP(c.from);

    case CURVE.RAMP:
      return clampP(lerp(c.from, c.to, u));

    case CURVE.SINE: {
      // 正弦往复：中值 + 振幅·sin(2π·el/period + phase)
      const mid = (c.from + c.to) / 2;
      const amp = Math.abs(c.to - c.from) / 2;
      return clampP(mid + amp * Math.sin(2 * Math.PI * (el / c.period) + c.phase));
    }

    case CURVE.BREATHE: {
      // 缓入缓出：对正弦做 smoothstep 化，避免端点"停一下"的顿感
      const mid = (c.from + c.to) / 2;
      const amp = Math.abs(c.to - c.from) / 2;
      const raw = 0.5 - 0.5 * Math.cos(2 * Math.PI * (el / c.period) + c.phase);
      const eased = raw * raw * (3 - 2 * raw);
      return clampP(mid + amp * (eased * 2 - 1));
    }

    case CURVE.BLINK: {
      // 方波：周期内前 onRatio 段亮
      const q = (el % c.period) / c.period;
      return q < c.onRatio ? clampP(Math.max(c.from, c.to)) : 0;
    }

    case CURVE.STEP:
      return evalStep(light, u);

    default:
      return clampP(c.from);
  }
}

// ===== 下发给设备的指令（协议形状冻结在这里） =====

// 返回一条可直接塞进 HTTP/WS 的指令。
// 灯端只需实现"按 curve 自己走"，不需要手机每秒喂值 —— 断连也不影响。
//   modifiers 第三参：整体包络（mul / ceil），见 RECORD-SPEC.md §6。
//   灯端自己也要会把 modifiers 套上去——否则断连之后包络就丢了。
function toCommand(light, t, modifiers) {
  const p = evaluateAt(light, t);
  const duty = perceptualToDuty(p);
  return {
    cmd: 'light',
    id: light.id,
    curve: {
      type: light.curve.type,
      from: Math.round(perceptualToDuty(light.curve.from) * 100) / 100,
      to: Math.round(perceptualToDuty(light.curve.to) * 100) / 100,
      period: light.curve.period,
      phase: light.curve.phase,
      onRatio: light.curve.onRatio,
      steps: light.curve.steps
    },
    duration: light.duration,
    color: light.color,
    modifiers: Array.isArray(modifiers) ? modifiers : [],
    // 本帧快照，便于灯端做首帧对齐与断连回读
    now: { perceptual: Math.round(p * 10) / 10, duty: Math.round(duty * 10) / 10, level: dutyToLevel(duty) },
    freqHz: PWM.FREQ_HZ,
    bits: PWM.BITS
  };
}

module.exports = {
  PWM,
  GAMMA,
  MIN_LEVEL,
  CURVE,
  perceptualToDuty,
  dutyToPerceptual,
  dutyToLevel,
  levelToDuty,
  perceptualToLevel,
  createLight,
  isExpired,
  progressAt,
  evaluateAt,
  toCommand
};
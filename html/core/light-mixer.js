// core/light-mixer.js — 合流层：N 个 App 的诉求 → 1 路光
//
// 定位：一盏灯同一时刻只有一个亮度，但可以同时是多个 App 诉求的函数。
//   本层不做"谁有权写设备"（那是 write-arbiter），也不做"这个 p 是多少占空比"（那是 light）。
//   它只回答一个问题：**此刻这一路光，该取谁的、和谁叠加、怎么过渡。**
//
// 依据：
//   apps/README.md §2（灯是可合成信道，不是排他引脚）· §5（合流规则）
//   aicu-ss/knowledge/H-架构与组织/H21-N请求1执行器的合流与仲裁.md
//   doc/🔵-physical/03-资源占用与共享模型.md §5.5 纪律 3（被覆盖必须能被发现）
//
// 铁律：虚拟时钟注入，零真实定时器；trace() 必须能说清"这一刻是谁贡献的"。

'use strict';

const light = require('./light');

function num(v, dflt) {
  const n = Number(v);
  return Number.isFinite(n) ? n : dflt;
}

function clamp01(u) {
  const n = num(u, 0);
  return n < 0 ? 0 : (n > 1 ? 1 : n);
}

function lerp(a, b, k) {
  return a + (b - a) * k;
}

// 待机光：没有 App 提诉求时不要黑着（黑着像坏了），用 8% 的慢呼吸
const DEFAULT_IDLE = {
  id: '__idle',
  priority: -1000,
  curve: { type: light.CURVE.BREATHE, from: 0, to: 8, period: 4000 },
  color: '#ffffff'
};

function createMixer(opts) {
  const o = opts || {};
  const now = o.now || (() => Date.now());
  const crossfadeMs = num(o.crossfadeMs, 300);
  const idle = light.createLight(Object.assign({}, DEFAULT_IDLE, o.idle || {}));

  const lights = new Map();   // id -> light（同 id 再 set 即替换，不叠加）
  let last = null;            // {sourceId, at, value} 上一帧的输出
  let fade = null;            // {fromValue, at, toSourceId} 换手时的交叉淡入锚点

  // 提交/替换一路诉求。startedAt 一律取提交时刻——诉求从提交起算。
  function set(spec, t) {
    const at = num(t, now());
    const l = Object.assign({}, spec, { startedAt: at });
    if (!l.curve || !l.curve.type) throw new Error('set 需要 curve: ' + JSON.stringify(spec));
    lights.set(l.id, l);
    return l;
  }

  function clear(id) {
    const had = lights.delete(id);
    if (had && lights.size === 0) { last = null; fade = null; }
    return had;
  }

  function clearAll() {
    lights.clear();
    last = null;
    fade = null;
  }

  // 惰性清理过期的诉求（不靠定时器）
  function activeAt(t) {
    const out = [];
    for (const l of Array.from(lights.values())) {
      if (light.isExpired(l, t)) { lights.delete(l.id); continue; }
      out.push(l);
    }
    return out;
  }

  // 高优先级胜出；同优先级并列（按 raw 值取最亮的一个，不相加）
  function rawAt(t) {
    const list = activeAt(t);
    if (list.length === 0) {
      return { value: light.evaluateAt(idle, t), color: idle.color, sourceId: idle.id, tied: [] };
    }
    let top = -Infinity;
    for (const l of list) if (l.priority > top) top = l.priority;
    const tied = list.filter(l => l.priority === top);

    let best = tied[0];
    let bestV = light.evaluateAt(best, t);
    for (let i = 1; i < tied.length; i++) {
      const v = light.evaluateAt(tied[i], t);
      // 同优先级取最亮：避免两路各 60% 相加烧成 100%
      if (v > bestV) { best = tied[i]; bestV = v; }
    }
    return { value: bestV, color: best.color, sourceId: best.id, tied: tied.map(l => l.id) };
  }

  // 求此刻的最终输出。换手时按 crossfadeMs 线性过渡，避免硬切"闪一下"。
  function evaluate(t) {
    const raw = rawAt(t);

    // 换手：以上一帧的实际输出为起点，向新持有者过渡
    if (last && last.sourceId !== raw.sourceId) {
      fade = { fromValue: last.value, at: t, toSourceId: raw.sourceId };
    }

    let value = raw.value;
    let blended = false;
    if (fade && fade.toSourceId === raw.sourceId && crossfadeMs > 0) {
      const k = clamp01((t - fade.at) / crossfadeMs);
      if (k < 1) { value = lerp(fade.fromValue, raw.value, k); blended = true; }
      else { fade = null; }
    }

    last = { sourceId: raw.sourceId, at: t, value: value };

    const duty = light.perceptualToDuty(value);
    return {
      perceptual: value,
      duty: duty,
      level: light.dutyToLevel(duty),
      color: raw.color,
      sourceId: raw.sourceId,
      blended: blended,
      tied: raw.tied
    };
  }

  // 可追溯：每一路诉求此刻各自想要什么、谁赢了。
  // 纪律：被压制的 App 不许静默消失，调用方必须能问出"为什么不是我"。
  function trace(t) {
    const list = Array.from(lights.values());
    const raw = rawAt(t);
    return list.map(l => {
      const expired = light.isExpired(l, t);
      const topId = raw.sourceId;
      const sameTier = l.priority === Math.max.apply(null, list.map(x => x.priority).concat([-Infinity]));
      return {
        id: l.id,
        priority: l.priority,
        raw: expired ? null : light.evaluateAt(l, t),
        expired: expired,
        winning: !expired && (l.id === topId),
        tier: sameTier ? 'top' : 'lower',
        color: l.color
      };
    });
  }

  function ids() {
    return Array.from(lights.keys());
  }

  return { set, clear, clearAll, evaluate, trace, ids, crossfadeMs: crossfadeMs, idle: idle };
}

module.exports = { createMixer, DEFAULT_IDLE };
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
  const mods = new Map();     // id -> {id, type:'mul'|'ceil', value, ttl, startedAt}
  let last = null;            // {sourceId, at, value} 上一帧的输出
  let fade = null;            // {fromValue, at, toSourceId} 换手时的交叉淡入锚点

  // ===== modifier：整体乘系数 / 整体钳上限 =====
  // 依据 RECORD-SPEC.md §6：先 mul 后 ceil。
  //   ceil 是"最终值不许超过多少"，必须先做完所有缩放再钳；
  //   反过来先钳再乘，等于允许任意值通过乘系数越过上限。
  // warm 不参与亮度求值，只透传给灯端调色温——但它必须是同一套 modifier 机制里的一等公民，
  // 否则色温就只能走另一条通道，断连之后必然和亮度对不上（一个 0.3 的包络、一个 0.7 的色温，谁也没记住谁）。
  const MOD_TYPE = { MUL: 'mul', CEIL: 'ceil', WARM: 'warm' };

  function setModifier(id, spec, t) {
    const s = spec || {};
    if (s.type !== MOD_TYPE.MUL && s.type !== MOD_TYPE.CEIL && s.type !== MOD_TYPE.WARM) {
      throw new Error('setModifier: type 只能是 mul / ceil / warm，实际 ' + JSON.stringify(s.type));
    }
    const v = Number(s.value);
    if (!Number.isFinite(v)) throw new Error('setModifier: value 必须是有限数');
    const m = {
      id: id,
      type: s.type,
      value: v,
      ttl: num(s.ttl, 0),
      startedAt: num(t, now())
    };
    mods.set(id, m);
    return m;
  }

  function clearModifier(id) {
    return mods.delete(id);
  }

  // 活跃且未过期的 modifier 列表（applied=false 的也返回，便于灯端看见"包络挂了"）
  function modifierList(t) {
    const out = [];
    for (const m of Array.from(mods.values())) {
      const expired = m.ttl > 0 && (t - m.startedAt) >= m.ttl;
      out.push({ id: m.id, type: m.type, value: m.value, applied: !expired });
    }
    return out;
  }

  // 对已合流的感知亮度施加包络。idle 同样生效——包络描述的是环境，不是某个 App 的诉求。
  function modulate(value, t) {
    const list = modifierList(t);
    let v = value;
    for (const m of list) {
      if (m.applied && m.type === MOD_TYPE.MUL) v = v * m.value;
    }
    for (const m of list) {
      if (m.applied && m.type === MOD_TYPE.CEIL) v = Math.min(v, m.value);
    }
    // warm 不钳值：它是颜色，不是亮度。硬塞进亮度链会让"夜里偏暖"变成"夜里变暗"。
    return clamp01(v / 100) * 100;
  }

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
    mods.clear();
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

    // 合流之后再套包络：raw（谁赢）→ crossfade（过渡）→ modulate（环境缩放）
    const preModifier = value;
    value = modulate(value, t);
    const modulated = Math.abs(value - preModifier) > 1e-9;

    last = { sourceId: raw.sourceId, at: t, value: value };

    const duty = light.perceptualToDuty(value);
    return {
      perceptual: value,
      preModifier: preModifier,
      modulated: modulated,
      modifiers: modifierList(t),
      duty: duty,
      level: light.dutyToLevel(duty),
      color: raw.color,
      sourceId: raw.sourceId,
      blended: blended,
      tied: raw.tied
    };
  }

  // 下发给设备的一条指令（把当前赢家与包络一起打包）
  function toCommand(t) {
    const snap = evaluate(t);
    const list = activeAt(t);
    const winner = list.filter(l => l.id === snap.sourceId)[0];
    const base = winner || idle;
    return light.toCommand(base, t, snap.modifiers);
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

  return { set, clear, clearAll, evaluate, trace, ids, toCommand, crossfadeMs: crossfadeMs, idle: idle, setModifier, clearModifier, modifiersAt: modifierList };
}

module.exports = { createMixer, DEFAULT_IDLE };
// core/method-state.js — 番茄工作法母体 · 阶段状态机与事件表（P1，H37 §5/§7）
//
// 定位：番茄工作法**领域母体**的核心状态机。纯逻辑：无 DOM、无定时器、无协议、无 wx.*；
// 时间一律经 now() 或事件 meta.at 注入（测试用虚拟时钟）。
//
// 阶段（H37 §5 ①）：
//   init（初始）→ ready（准备）→ focus（工作中）⇄ pause（暂停）
//   focus --阶段到时--> shortBreak / longBreak（短休 / 长休）→ ready（下一轮）或 done（完成）
//   任意活跃阶段可 abort（中止）/ fault（异常）；exception --recover--> ready；任意阶段 --reset--> init。
//
// 硬要求（H37 §5）：每次迁移都记录 { seq, at, event, from, to, actor, reason }——
//   原因、时间、操作者三者缺一不可，不能只存「当前是不是工作态」。
//
// 纪律：本模块不认识灯 / 声音 / 通知 / 总线帧——它只产出状态迁移事实。

'use strict';

// ===== 阶段 =====

const STAGES = Object.freeze({
  INIT: 'init',            // 初始
  READY: 'ready',          // 准备
  FOCUS: 'focus',          // 工作中
  PAUSE: 'pause',          // 暂停
  SHORT_BREAK: 'shortBreak', // 短休
  LONG_BREAK: 'longBreak',   // 长休
  DONE: 'done',            // 完成
  ABORTED: 'aborted',      // 中止
  EXCEPTION: 'exception'   // 异常
});

const STAGE_LABELS = Object.freeze({
  init: '初始',
  ready: '准备',
  focus: '工作中',
  pause: '暂停',
  shortBreak: '短休',
  longBreak: '长休',
  done: '完成',
  aborted: '中止',
  exception: '异常'
});

// ===== 事件 =====

const EVENTS = Object.freeze({
  PREPARE: 'prepare',
  START: 'start',
  PAUSE: 'pause',
  RESUME: 'resume',
  SKIP: 'skip',
  FINISH: 'finish',
  ABORT: 'abort',
  STAGE_TIMEOUT: 'stage-timeout',
  FAULT: 'fault',
  RECOVER: 'recover',
  RESET: 'reset'
});

const EVENT_LIST = Object.freeze(Object.keys(EVENTS).map(k => EVENTS[k]));

// 操作者（H37「每次迁移记录原因、时间与操作者」）
const ACTORS = Object.freeze({
  USER: 'user',       // 用户手动
  CLOCK: 'clock',     // 阶段到点（时钟）
  SYSTEM: 'system',   // 系统 / 序列化恢复
  DEVICE: 'device',   // 设备事件触发
  RULE: 'rule'        // 规则引擎
});

const ACTOR_LIST = Object.freeze(Object.keys(ACTORS).map(k => ACTORS[k]));

// 事件表（静态部分；带动态目标的迁移由 resolve() 计算）
const EVENT_TABLE = Object.freeze([
  { events: [EVENTS.PREPARE], from: [STAGES.INIT, STAGES.DONE, STAGES.ABORTED], to: STAGES.READY, note: '准备新计划' },
  { events: [EVENTS.START], from: [STAGES.READY], to: STAGES.FOCUS, note: '开始一个番茄（可带 payload.taskId）' },
  { events: [EVENTS.PAUSE], from: [STAGES.FOCUS], to: STAGES.PAUSE, note: '暂停（记下剩余时长）' },
  { events: [EVENTS.RESUME], from: [STAGES.PAUSE], to: STAGES.FOCUS, note: '恢复（从剩余时长续跑）' },
  { events: [EVENTS.SKIP], from: [STAGES.FOCUS, STAGES.PAUSE, STAGES.SHORT_BREAK, STAGES.LONG_BREAK], to: '(dynamic)', note: '跳过当前阶段（focus 跳过不计番茄）' },
  { events: [EVENTS.FINISH], from: [STAGES.READY, STAGES.SHORT_BREAK, STAGES.LONG_BREAK], to: STAGES.DONE, note: '结束计划（完成）' },
  { events: [EVENTS.ABORT], from: [STAGES.READY, STAGES.FOCUS, STAGES.PAUSE, STAGES.SHORT_BREAK, STAGES.LONG_BREAK], to: STAGES.ABORTED, note: '中止' },
  { events: [EVENTS.STAGE_TIMEOUT], from: [STAGES.FOCUS, STAGES.SHORT_BREAK, STAGES.LONG_BREAK], to: '(dynamic)', note: '阶段到时（由 clock 驱动）' },
  { events: [EVENTS.FAULT], from: [STAGES.INIT, STAGES.READY, STAGES.FOCUS, STAGES.PAUSE, STAGES.SHORT_BREAK, STAGES.LONG_BREAK], to: STAGES.EXCEPTION, note: '系统级异常' },
  { events: [EVENTS.RECOVER], from: [STAGES.EXCEPTION], to: STAGES.READY, note: '从异常恢复' },
  { events: [EVENTS.RESET], from: ['*'], to: STAGES.INIT, note: '硬重置（清番茄计数）' }
]);

// ===== 策略（时长 / 长休间隔 / 计划番茄数）=====
// 说明：25/5/15/每 4 个一次长休 = 番茄工作法的经典默认值；「拍板」未定项
// （权威计时位置等）不在本模块里写死——本模块只认注入的 policy。

const MIN = 60 * 1000;

const DEFAULT_POLICY = Object.freeze({
  focusMs: 25 * MIN,
  shortBreakMs: 5 * MIN,
  longBreakMs: 15 * MIN,
  longBreakEvery: 4,       // 每完成 N 个番茄进入长休
  plannedTomatoes: 0       // 0 = 不设上限
});

function normalizePolicy(input) {
  const p = Object.assign({}, DEFAULT_POLICY, input || {});
  if (!(p.focusMs > 0) || !(p.shortBreakMs > 0) || !(p.longBreakMs > 0)) {
    throw new Error('method-state: focusMs / shortBreakMs / longBreakMs 必须为正数');
  }
  if (!(p.longBreakEvery >= 1)) throw new Error('method-state: longBreakEvery 必须 >= 1');
  if (!(p.plannedTomatoes >= 0)) throw new Error('method-state: plannedTomatoes 必须 >= 0');
  return p;
}

function normalizePlanned(v) {
  const n = Number(v);
  return (Number.isFinite(n) && n >= 0) ? Math.floor(n) : 0;
}

// ===== 迁移解析：返回 { to, durationMs?, incrementTomato? } 或 null =====

function breakDoneTarget(ctx) {
  return (ctx.plannedTomatoes > 0 && ctx.tomatoCount >= ctx.plannedTomatoes) ? STAGES.DONE : STAGES.READY;
}

function resolve(stage, event, ctx) {
  switch (event) {
    case EVENTS.PREPARE:
      if (stage === STAGES.INIT || stage === STAGES.DONE || stage === STAGES.ABORTED) return { to: STAGES.READY };
      return null;

    case EVENTS.START:
      if (stage === STAGES.READY) return { to: STAGES.FOCUS, durationMs: ctx.policy.focusMs };
      return null;

    case EVENTS.PAUSE:
      if (stage === STAGES.FOCUS) return { to: STAGES.PAUSE };
      return null;

    case EVENTS.RESUME:
      if (stage === STAGES.PAUSE) return { to: STAGES.FOCUS };
      return null;

    case EVENTS.SKIP:
      if (stage === STAGES.FOCUS || stage === STAGES.PAUSE) return { to: STAGES.READY };
      if (stage === STAGES.SHORT_BREAK || stage === STAGES.LONG_BREAK) return { to: breakDoneTarget(ctx) };
      return null;

    case EVENTS.FINISH:
      if (stage === STAGES.READY || stage === STAGES.SHORT_BREAK || stage === STAGES.LONG_BREAK) return { to: STAGES.DONE };
      return null;

    case EVENTS.ABORT:
      if (stage === STAGES.READY || stage === STAGES.FOCUS || stage === STAGES.PAUSE ||
          stage === STAGES.SHORT_BREAK || stage === STAGES.LONG_BREAK) return { to: STAGES.ABORTED };
      return null;

    case EVENTS.STAGE_TIMEOUT: {
      if (stage === STAGES.FOCUS) {
        const nextCount = ctx.tomatoCount + 1;
        const isLong = (nextCount % ctx.policy.longBreakEvery) === 0;
        return {
          to: isLong ? STAGES.LONG_BREAK : STAGES.SHORT_BREAK,
          durationMs: isLong ? ctx.policy.longBreakMs : ctx.policy.shortBreakMs,
          incrementTomato: true
        };
      }
      if (stage === STAGES.SHORT_BREAK || stage === STAGES.LONG_BREAK) {
        return { to: breakDoneTarget(ctx) };
      }
      return null;
    }

    case EVENTS.FAULT:
      if (stage === STAGES.INIT || stage === STAGES.READY || stage === STAGES.FOCUS || stage === STAGES.PAUSE ||
          stage === STAGES.SHORT_BREAK || stage === STAGES.LONG_BREAK) return { to: STAGES.EXCEPTION };
      return null;

    case EVENTS.RECOVER:
      if (stage === STAGES.EXCEPTION) return { to: STAGES.READY };
      return null;

    case EVENTS.RESET:
      return { to: STAGES.INIT };

    default:
      return null;
  }
}

function defaultActor(event) {
  if (event === EVENTS.STAGE_TIMEOUT) return ACTORS.CLOCK;
  if (event === EVENTS.FAULT || event === EVENTS.RECOVER) return ACTORS.SYSTEM;
  return ACTORS.USER;
}

// ===== 状态机 =====

function createMethodState(opts) {
  const o = opts || {};
  const nowFn = o.now || (() => Date.now());
  let policy = normalizePolicy(o.policy);

  let stage = STAGES.INIT;
  let seq = 0;
  let stageStartedAt = null;
  let stageEndsAt = null;       // 运行中阶段的绝对结束时刻（pause 时为 null）
  let pausedRemainingMs = null; // pause 时冻结的剩余毫秒
  let tomatoCount = 0;
  let plannedTomatoes = normalizePlanned(o.plannedTomatoes !== undefined ? o.plannedTomatoes : policy.plannedTomatoes);
  let activeTaskId = null;
  const hist = [];

  function ctx() {
    return { tomatoCount, plannedTomatoes, policy };
  }

  function can(event) {
    return resolve(stage, event, ctx()) !== null;
  }

  function allowedEvents() {
    return EVENT_LIST.filter(ev => can(ev));
  }

  // dispatch(event, meta) — meta: { at?, actor?, reason?, payload?, taskId?, plannedTomatoes? }
  //   返回 { ok: true, transition } 或 { ok: false, error: 'INVALID_TRANSITION', from, event }
  function dispatch(event, meta) {
    const m = meta || {};
    const c = ctx();
    if (m.plannedTomatoes !== undefined) plannedTomatoes = normalizePlanned(m.plannedTomatoes);
    const r = resolve(stage, event, c);
    if (!r) return { ok: false, error: 'INVALID_TRANSITION', from: stage, event: event };

    const at = (m.at === undefined ? nowFn() : m.at);
    const actor = m.actor || defaultActor(event);
    if (ACTOR_LIST.indexOf(actor) < 0) throw new Error('method-state: 未知 actor: ' + actor);

    const from = stage;
    const to = r.to;
    seq += 1;

    // —— 迁移的簿记（原因 / 时间 / 操作者）——
    stage = to;

    if (r.incrementTomato) tomatoCount += 1;

    if (to === STAGES.FOCUS && from === STAGES.READY) {
      stageStartedAt = at;
      stageEndsAt = at + r.durationMs;
      pausedRemainingMs = null;
      if (m.taskId !== undefined) activeTaskId = m.taskId;
      if (m.payload && m.payload.taskId !== undefined) activeTaskId = m.payload.taskId;
    } else if (to === STAGES.PAUSE && from === STAGES.FOCUS) {
      pausedRemainingMs = stageEndsAt === null ? 0 : Math.max(0, stageEndsAt - at);
      stageEndsAt = null;
    } else if (to === STAGES.FOCUS && from === STAGES.PAUSE) {
      stageEndsAt = at + (pausedRemainingMs === null ? policy.focusMs : pausedRemainingMs);
      pausedRemainingMs = null;
    } else if (to === STAGES.SHORT_BREAK || to === STAGES.LONG_BREAK) {
      stageStartedAt = at;
      stageEndsAt = at + r.durationMs;
      pausedRemainingMs = null;
    } else if (to === STAGES.INIT) {
      tomatoCount = 0;
      activeTaskId = null;
      stageStartedAt = null;
      stageEndsAt = null;
      pausedRemainingMs = null;
    } else if (to === STAGES.READY) {
      stageEndsAt = null;
      pausedRemainingMs = null;
    } else {
      stageEndsAt = null;
      pausedRemainingMs = null;
      if (to === STAGES.DONE || to === STAGES.ABORTED) activeTaskId = null;
    }

    const transition = {
      seq: seq,
      at: at,
      event: event,
      from: from,
      to: to,
      actor: actor,
      reason: m.reason || (actor + ':' + event),
      tomatoCount: tomatoCount,
      plannedTomatoes: plannedTomatoes,
      stageEndsAt: stageEndsAt,
      pausedRemainingMs: pausedRemainingMs,
      activeTaskId: activeTaskId,
      payload: m.payload !== undefined ? m.payload : null
    };
    hist.push(transition);
    return { ok: true, transition: transition };
  }

  function remainingMs(now) {
    const t = (now === undefined ? nowFn() : now);
    if (stage === STAGES.PAUSE) return pausedRemainingMs === null ? 0 : Math.max(0, pausedRemainingMs);
    if (stage === STAGES.FOCUS || stage === STAGES.SHORT_BREAK || stage === STAGES.LONG_BREAK) {
      if (stageEndsAt === null) return 0;
      return Math.max(0, stageEndsAt - t);
    }
    return 0;
  }

  function due(now) {
    const t = (now === undefined ? nowFn() : now);
    if (stage !== STAGES.FOCUS && stage !== STAGES.SHORT_BREAK && stage !== STAGES.LONG_BREAK) return false;
    return stageEndsAt !== null && t >= stageEndsAt;
  }

  function snapshot(now) {
    return {
      stage: stage,
      stageLabel: STAGE_LABELS[stage] || stage,
      stageStartedAt: stageStartedAt,
      stageEndsAt: stageEndsAt,
      pausedRemainingMs: pausedRemainingMs,
      remainingMs: remainingMs(now),
      tomatoCount: tomatoCount,
      plannedTomatoes: plannedTomatoes,
      longBreakEvery: policy.longBreakEvery,
      activeTaskId: activeTaskId,
      seq: seq,
      policy: Object.assign({}, policy)
    };
  }

  function history() { return hist.slice(); }

  // 运行期更新策略（扩展规则槽位 / 宿主重配置）：只影响之后的迁移，不改当前阶段已定的 stageEndsAt。
  function setPolicy(input) {
    policy = normalizePolicy(input && typeof input === 'object' ? Object.assign({}, policy, input) : policy);
    return Object.assign({}, policy);
  }

  // ===== 宿主持久化：导出 / 恢复领域状态（纯数据，无宿主依赖）=====

  function cloneTransition(t) {
    const c = Object.assign({}, t);
    c.payload = t.payload === null || t.payload === undefined ? null : JSON.parse(JSON.stringify(t.payload));
    return c;
  }

  function exportState() {
    return {
      version: 1,
      stage: stage,
      seq: seq,
      stageStartedAt: stageStartedAt,
      stageEndsAt: stageEndsAt,
      pausedRemainingMs: pausedRemainingMs,
      tomatoCount: tomatoCount,
      plannedTomatoes: plannedTomatoes,
      activeTaskId: activeTaskId,
      policy: Object.assign({}, policy),
      history: hist.map(cloneTransition)
    };
  }

  function importState(snap) {
    if (!snap || typeof snap !== 'object') return { ok: false, error: 'BAD_STATE' };
    if (!STAGE_LABELS[snap.stage]) return { ok: false, error: 'BAD_STAGE' };
    let p;
    try { p = normalizePolicy(snap.policy || policy); }
    catch (e) { return { ok: false, error: 'BAD_POLICY' }; }
    const numOrNull = (v) => (v === null || v === undefined || !Number.isFinite(Number(v))) ? null : Number(v);
    stage = snap.stage;
    seq = Number.isFinite(Number(snap.seq)) ? Number(snap.seq) : 0;
    stageStartedAt = numOrNull(snap.stageStartedAt);
    stageEndsAt = numOrNull(snap.stageEndsAt);
    pausedRemainingMs = numOrNull(snap.pausedRemainingMs);
    tomatoCount = Number.isFinite(Number(snap.tomatoCount)) ? Number(snap.tomatoCount) : 0;
    plannedTomatoes = normalizePlanned(snap.plannedTomatoes);
    activeTaskId = snap.activeTaskId === undefined ? null : snap.activeTaskId;
    policy = p;
    hist.length = 0;
    if (Array.isArray(snap.history)) {
      for (const t of snap.history) {
        if (t && typeof t === 'object') hist.push(cloneTransition(t));
      }
    }
    return { ok: true };
  }

  return {
    dispatch: dispatch,
    can: can,
    allowedEvents: allowedEvents,
    remainingMs: remainingMs,
    due: due,
    snapshot: snapshot,
    history: history,
    setPolicy: setPolicy,
    exportState: exportState,
    importState: importState,
    getStage: () => stage,
    getTomatoCount: () => tomatoCount,
    setPlannedTomatoes: (n) => { plannedTomatoes = normalizePlanned(n); return plannedTomatoes; }
  };
}

module.exports = {
  STAGES,
  STAGE_LABELS,
  EVENTS,
  EVENT_LIST,
  EVENT_TABLE,
  ACTORS,
  ACTOR_LIST,
  DEFAULT_POLICY,
  normalizePolicy,
  resolve,
  createMethodState
};
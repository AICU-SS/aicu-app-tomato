// core/proc-model.js — AICU-SS 番茄灯 · proc 契约层：版本化注册表 + 事件封套 + proc 生命周期（M8 S-A）
//
// 定位：PC 与 ESP32「双方认可同一套 proc」的契约层。设计依据：
//   doc/AICU-SS-番茄灯PC侧proc进程与双proc架构-2026-10-21.md §5（软硬关系抽象）/ §6（PC 侧设计与封套）
//   proc = IO 端口/硬件通道对应的进程（任务）——非传感器型号、非 OS 进程号
//   （2026-10-21 术语裁定：原称 PID，因与 OS 进程号 / PID 控制器双冲突改名；
//     逻辑 proc 一律 proc_xxx，OS 进程号一律显式 os_pid，禁裸 pid）。
//
// 铁律：零 wx.* / 零浏览器 / 零网络；定时器与时钟全部注入，测试传虚拟时钟。
//
// 提供：
//   - PROC_REGISTRY（版本化逻辑 proc 注册表：proc_pir/proc_mic/proc_touch/proc_button/proc_led）
//   - TRUST（时间可信度章枚举；判定三判据在设备侧，本层只校验字段——对齐 cane C4 口径）
//   - normalizeProcEvent(ev)：封套归一化（白名单防御：proc_id/source/trust/seq）
//   - wrapEvent(ev, opts)：legacy 事件 → 封套（proc_id 由 source 经注册表派生，兼容旧 schema）
//   - createAtScheduler(opts)：一次性定时调度（对标 Linux at / cron 单发）
//   - createProc(opts)：proc 实例（start/stop/at 预约/emit 自动编号）
//
// 封套（唯一 wire 契约，设计文档 §6.2）：
//   { proc_id, seq, source, t, duration_s, recover_s, ts_device, trust }
//     seq       设备侧单调递增——PC 侧查丢包/乱序（同源对拍的传输层抓手）；null = 未编号
//     trust     trusted | stale | unknown（unknown = 未校时/未声明，保守口径）
//     t         相对 session.start 的 ms（对齐 M7 schema 语义）
//     ts_device 设备时钟（对齐 C4 时钟可信度）

'use strict';

const schema = require('./schema');

// ===== 版本化 proc 注册表 =====
// 改表 = 契约升版（走「草案→三域≥两域→升 specs」同款纪律），禁任一侧静默编辑。
// ESP32 固件与 PC daemon 各持一份实现，必须同版本。

const PROC_REGISTRY_VERSION = 1;

const PROCS = Object.freeze({
  proc_pir: Object.freeze({
    id: 'proc_pir',
    kind: 'sensor',
    sources: Object.freeze([schema.BREAK_SOURCES.PIR_ENTER, schema.BREAK_SOURCES.PIR_LEAVE]),
    desc: 'PIR 人体感应（进/离座沿）'
  }),
  proc_mic: Object.freeze({
    id: 'proc_mic',
    kind: 'sensor',
    sources: Object.freeze([schema.BREAK_SOURCES.MIC_VOICE, schema.BREAK_SOURCES.MIC_NOISE]),
    desc: '麦克风（人声/噪声）'
  }),
  proc_touch: Object.freeze({
    id: 'proc_touch',
    kind: 'sensor',
    sources: Object.freeze([schema.BREAK_SOURCES.TOUCH]),
    desc: '触摸屏（自打断）'
  }),
  proc_button: Object.freeze({
    id: 'proc_button',
    kind: 'sensor',
    sources: Object.freeze([schema.BREAK_SOURCES.BUTTON]),
    desc: '物理按钮'
  }),
  proc_led: Object.freeze({
    id: 'proc_led',
    kind: 'actuator',
    sources: Object.freeze([]),
    desc: '勿扰灯（执行端点，无传感来源；PC 侧 proc_led@pc 经下行契约控制）'
  })
});

// 时间可信度章（字段校验在本层；三判据——未校时/偏差超阈/距校时超窗——在设备侧盖）
const TRUST = Object.freeze({ TRUSTED: 'trusted', STALE: 'stale', UNKNOWN: 'unknown' });
const TRUST_STATES = Object.freeze(Object.values(TRUST));

function isKnownProc(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(PROCS, id);
}

function getProc(id) {
  if (!isKnownProc(id)) {
    throw new Error('未知 proc_id: ' + id + '（不在 PROC_REGISTRY v' + PROC_REGISTRY_VERSION + '）');
  }
  return PROCS[id];
}

function listProcs() { return Object.keys(PROCS); }

// 反向查表：source → proc_id（注册表内唯一归属；未收录返回 null——防串台第一道闸）
function procForSource(source) {
  for (const id of Object.keys(PROCS)) {
    if (PROCS[id].sources.indexOf(source) >= 0) return id;
  }
  return null;
}

// ===== 封套归一化（防御：proc_id/source/trust/seq 全部白名单校验） =====

function normalizeProcEvent(ev) {
  if (!ev || typeof ev !== 'object') throw new Error('proc 事件必须是对象');
  if (!isKnownProc(ev.proc_id)) {
    throw new Error('proc_id 必须属于 PROC_REGISTRY v' + PROC_REGISTRY_VERSION + '，收到: ' + ev.proc_id);
  }
  if (!Object.values(schema.BREAK_SOURCES).includes(ev.source)) {
    throw new Error('source 必须属于 BREAK_SOURCES，收到: ' + ev.source);
  }
  // 防串台：proc 与 source 必须匹配注册表（proc_led 收 PIR 事件即拒）
  if (PROCS[ev.proc_id].sources.indexOf(ev.source) < 0) {
    throw new Error('proc_id 与 source 不匹配注册表: ' + ev.proc_id + ' ↔ ' + ev.source);
  }
  if (ev.seq !== undefined && ev.seq !== null && (!Number.isInteger(ev.seq) || ev.seq < 0)) {
    throw new Error('seq 必须是非负整数或 null，收到: ' + ev.seq);
  }
  const trust = (ev.trust === undefined ? TRUST.UNKNOWN : ev.trust);
  if (!TRUST_STATES.includes(trust)) {
    throw new Error('trust 必须属于 ' + TRUST_STATES.join('/') + '，收到: ' + trust);
  }
  return {
    proc_id: ev.proc_id,
    seq: (ev.seq === undefined ? null : ev.seq),
    source: ev.source,
    t: (ev.t === undefined ? 0 : ev.t),
    duration_s: (ev.duration_s || 0),
    recover_s: (ev.recover_s === undefined ? null : ev.recover_s),
    ts_device: (ev.ts_device === undefined ? null : ev.ts_device),
    trust: trust
  };
}

// legacy 事件 → 封套：proc_id 缺省由 source 派生（兼容旧 schema；不可派生即拒）
//   opts.seq / opts.ts_device：调用方提供的序号源与设备时钟（缺省 null，不编造）
function wrapEvent(ev, opts) {
  const o = opts || {};
  if (!ev || typeof ev !== 'object') throw new Error('wrapEvent: 事件必须是对象');
  const proc_id = (ev.proc_id !== undefined ? ev.proc_id : procForSource(ev.source));
  if (!isKnownProc(proc_id)) {
    throw new Error('无法为 source 派生 proc_id: ' + ev.source + '（不在注册表；亦可显式传 proc_id）');
  }
  return normalizeProcEvent(Object.assign({}, ev, {
    proc_id: proc_id,
    seq: (ev.seq !== undefined ? ev.seq : (o.seq !== undefined ? o.seq : null)),
    ts_device: (ev.ts_device !== undefined ? ev.ts_device : (o.ts_device !== undefined ? o.ts_device : null))
  }));
}

// ===== at 一次性预约调度（对标 Linux at / cron 单发） =====
//
// 语义（预约到目标执行体，到点触发一次即焚）：
//   运行态 at()    立即挂定时器（delay 从预约时刻起算）
//   停止态 at()    仅入队（预约期），start() 时统一补挂
//   cancelAt(id)   取消未触发任务（解武装 + 出队）
//   disarmAll()    解武装全部定时器（任务记录保留；已触发的不补挂）
// 定时器全注入（o.setTimeout / o.clearTimeout），测试传 fake timers 手动 tick。

function createAtScheduler(opts) {
  const o = opts || {};
  const setT = o.setTimeout || ((fn, ms) => setTimeout(fn, ms));
  const clearT = o.clearTimeout || ((id) => clearTimeout(id));
  const onFire = o.onFire || (() => {});

  const jobs = new Map();
  let nextId = 1;

  function fire(job) {
    if (job.cancelled || job.fired) return;
    job.fired = true;
    job.handle = null;
    onFire(job);
  }

  function at(delayMs, fn, meta) {
    if (typeof fn !== 'function') throw new Error('at 预约任务必须带回调 fn');
    const delay = Math.max(0, Number(delayMs) || 0);
    const job = {
      id: nextId++,
      delay_ms: delay,
      fn: fn,
      meta: (meta === undefined ? null : meta),
      handle: null,
      cancelled: false,
      fired: false
    };
    jobs.set(job.id, job);
    return job.id;
  }

  function arm(jobId) {
    const job = jobs.get(jobId);
    if (!job) return false;
    if (job.cancelled || job.fired || job.handle !== null) return false;
    job.handle = setT(() => fire(job), job.delay_ms);
    return true;
  }

  function armAll() { jobs.forEach((job, id) => arm(id)); }

  function disarmAll() {
    jobs.forEach((job) => {
      if (job.handle !== null) { clearT(job.handle); job.handle = null; }
    });
  }

  function cancelAt(jobId) {
    const job = jobs.get(jobId);
    if (!job) return false;
    job.cancelled = true;
    if (job.handle !== null) { clearT(job.handle); job.handle = null; }
    jobs.delete(jobId);
    return true;
  }

  function pendingJobs() {
    return Array.from(jobs.values())
      .filter(j => !j.cancelled && !j.fired)
      .map(j => ({ id: j.id, delay_ms: j.delay_ms, meta: j.meta }));
  }

  return { at: at, arm: arm, armAll: armAll, disarmAll: disarmAll, cancelAt: cancelAt, pendingJobs: pendingJobs };
}

// ===== proc 实例（生命周期 + 自动编号 emit + at 预约） =====
//
// createProc(opts):
//   opts.id        必填，必须属于注册表（白名单防御，未知 id 抛错）
//   opts.emit      (envelope) => void   封套出口（接线层：daemon 转发 / recorder 落档）
//   opts.now       () => ms（默认 Date.now；测试注入虚拟时钟）
//   opts.seqStart  序号起始（默认 0，首件 seq=1；多 proc 共享设备序号源时由外部传入）
//   opts.setTimeout / opts.clearTimeout   定时器注入（测试传 fake timers）
// 返回 { id, meta, start, stop, isRunning, emit, at, cancelAt, pendingJobs, seq }
//   emit(event)  proc_id 强制为本 proc；seq/ts_device 缺省自动补；其余过 normalizeProcEvent
//   at(delay, fn, meta)  预约一次性任务到本 proc（见 createAtScheduler 语义）

function createProc(opts) {
  const o = opts || {};
  const meta = getProc(o.id);   // 白名单防御：未知 id 直接抛错
  const now = o.now || (() => Date.now());
  const emit = o.emit || (() => {});
  let seqCounter = (o.seqStart === undefined ? 0 : o.seqStart);
  let running = false;

  const sched = createAtScheduler({
    setTimeout: o.setTimeout,
    clearTimeout: o.clearTimeout,
    onFire: (job) => job.fn({ proc_id: meta.id, job_id: job.id, meta: job.meta })
  });

  function nextSeq() { seqCounter += 1; return seqCounter; }

  function emitEvent(event) {
    const ev = event || {};
    const env = normalizeProcEvent(Object.assign({}, ev, {
      proc_id: meta.id,
      seq: (ev.seq !== undefined ? ev.seq : nextSeq()),
      ts_device: (ev.ts_device !== undefined ? ev.ts_device : now())
    }));
    emit(env);
    return env;
  }

  function start() {
    if (running) return false;
    running = true;
    sched.armAll();   // 预约期入队的任务在此补挂
    return true;
  }

  function stop() {
    if (!running) return false;
    running = false;
    sched.disarmAll();
    return true;
  }

  function at(delayMs, fn, meta) {
    const jobId = sched.at(delayMs, fn, meta);
    if (running) sched.arm(jobId);   // 运行态预约立即挂；停止态入队待 start 补挂
    return jobId;
  }

  return {
    id: meta.id,
    meta: meta,
    start: start,
    stop: stop,
    isRunning: () => running,
    emit: emitEvent,
    at: at,
    cancelAt: sched.cancelAt,
    pendingJobs: sched.pendingJobs,
    seq: () => seqCounter
  };
}

module.exports = {
  PROC_REGISTRY_VERSION,
  PROCS,
  TRUST,
  TRUST_STATES,
  isKnownProc,
  getProc,
  listProcs,
  procForSource,
  normalizeProcEvent,
  wrapEvent,
  createAtScheduler,
  createProc
};

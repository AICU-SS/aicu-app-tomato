// tests/test_method_host.js — 番茄工作法母体 · 宿主接口测试（P10，零依赖，node 直接跑）
//
// 覆盖：
//   H1 领域状态导出/恢复（method-state）：阶段/计时/番茄数/历史；非法输入拒绝；恢复后 seq 续接
//   H2 习惯记录与进度导出/恢复（method-records / method-progress）：记录、任务、会话、当前指针、甘特同源
//   H3 母体导出/恢复 + 持久化（method-host）：save/load/clear/has、JSON 损坏/版本不符/存储抛错
//   H4 计时驱动（method-host）：自动 schedule/cancel 到点 tick + 周期 sweep + 停止取消；手动模式 pump
//   H5 计时驱动接入迁移：prepare/start 后由驱动自动推进到短休/完成，通知超时经驱动扫描触发重试

'use strict';

const stateMod = require('../core/method-state');
const recordsMod = require('../core/method-records');
const progressMod = require('../core/method-progress');
const hostMod = require('../core/method-host');
const { createMethodMother } = require('../core/method-coordinator');

const STAGES = stateMod.STAGES;
const EVENTS = stateMod.EVENTS;
const FAST_POLICY = { focusMs: 1000, shortBreakMs: 200, longBreakMs: 500, longBreakEvery: 2 };

function eq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || '断言失败'}: 期望 ${expected}, 实际 ${actual}`);
  }
}

function ok(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败: 期望为真');
}

function throws(fn, msg) {
  try { fn(); } catch (e) { return e; }
  throw new Error(msg || '断言失败: 期望抛错');
}

const tests = [];
function t(name, fn) { tests.push([name, fn]); }

// ===== 可控时钟 + 假调度器 =====

function createFakeScheduler() {
  let seq = 1;
  const timers = new Map();
  return {
    schedule: (fn, delay) => {
      const id = seq++;
      timers.set(id, { id: id, fn: fn, delay: delay });
      return id;
    },
    cancel: (id) => { timers.delete(id); },
    pending: () => Array.from(timers.values()).map(x => ({ id: x.id, delay: x.delay })),
    fire: (id) => {
      const t = timers.get(id);
      if (!t) return false;
      timers.delete(id);
      t.fn();
      return true;
    },
    fireByDelay: (delay) => {
      const hit = Array.from(timers.values()).find(x => x.delay === delay);
      if (!hit) return false;
      timers.delete(hit.id);
      hit.fn();
      return true;
    }
  };
}

// ---------- H1 ----------

t('H1 领域状态导出/恢复：阶段/计时/历史一致，seq 续接，非法输入拒绝', () => {
  let now = 0;
  const sm = stateMod.createMethodState({ policy: FAST_POLICY, plannedTomatoes: 2, now: () => now });
  sm.dispatch(EVENTS.PREPARE, { at: 0 });
  sm.dispatch(EVENTS.START, { at: 0, taskId: 'task-1' });
  now = 400;
  sm.dispatch(EVENTS.PAUSE, { at: 400 });

  const snap = sm.exportState();
  eq(snap.version, 1, '导出带版本');
  eq(snap.stage, STAGES.PAUSE, '导出阶段 pause');
  eq(snap.pausedRemainingMs, 600, '导出冻结剩余 600ms');
  eq(snap.history.length, 3, '导出历史 3 条');

  const sm2 = stateMod.createMethodState({ policy: FAST_POLICY, plannedTomatoes: 2, now: () => now });
  eq(sm2.importState(snap).ok, true, '恢复成功');
  eq(sm2.getStage(), STAGES.PAUSE, '恢复后阶段 pause');
  eq(sm2.remainingMs(99999), 600, '恢复后暂停剩余不变');
  eq(sm2.history().length, 3, '恢复后历史条数一致');
  eq(sm2.history()[1].event, EVENTS.START, '恢复后历史内容一致');

  now = 1000;
  const r = sm2.dispatch(EVENTS.RESUME, { at: 1000 });
  eq(r.ok, true, '恢复后可继续迁移');
  eq(r.transition.seq, 4, 'seq 从 4 续接');
  eq(r.transition.stageEndsAt, 1600, '恢复后从剩余 600ms 续跑');

  eq(sm2.importState(null).ok, false, 'null 拒绝');
  eq(sm2.importState({ stage: 'bogus' }).error, 'BAD_STAGE', '非法阶段拒绝');
  eq(sm2.importState({ stage: 'ready', policy: { focusMs: -1 } }).error, 'BAD_POLICY', '非法 policy 拒绝');
  eq(sm2.getStage(), STAGES.FOCUS, '失败导入不改动原状态');
  eq(sm2.remainingMs(1000), 600, '失败导入不改动计时');
  eq(sm2.history().length, 4, '失败导入不改动历史');
});

// ---------- H2 ----------

t('H2 习惯记录与进度导出/恢复：记录 / 任务 / 会话 / 当前指针 / 甘特一致', () => {
  let now = 1000;
  const rs = recordsMod.createRecordStore({ now: () => now });
  const r1 = rs.add({ kind: 'manual_note', source: 'manual', at: 100 });
  const r2 = rs.add({ kind: 'device_touch', source: 'device', at: 200, deviceId: 'lamp-1' });
  rs.confirm(r2.id, 'user', '确认');
  const rsSnap = rs.exportState();
  const rs2 = recordsMod.createRecordStore({ now: () => now });
  eq(rs2.importState(rsSnap).ok, true, '记录恢复成功');
  eq(rs2.stats().valid, 2, '恢复后有效记录 2');
  eq(rs2.query({ source: 'device' }).length, 1, '恢复后来源过滤一致');
  eq(rs2.importState({ records: [{ source: 'bogus' }] }).error, 'BAD_SOURCE', '非法来源拒绝');
  eq(rs2.stats().valid, 2, '失败导入不改动原记录');

  const ps = progressMod.createProgressStore({ now: () => now });
  ps.addTask({ id: 'task-1', title: '写文档', plannedTomatoes: 2 });
  ps.startSession({ taskId: 'task-1', plannedMs: 30000, at: 1000 });
  ps.pauseSession(11000);
  ps.resumeSession(21000);
  ps.recordInterruption({ at: 25000, kind: 'phone', note: '来电' });
  const pSnap = ps.exportState();
  eq(pSnap.currentSessionId, 'pomo-1', '导出带当前会话指针');

  const ps2 = progressMod.createProgressStore({ now: () => now });
  eq(ps2.importState(pSnap).ok, true, '进度恢复成功');
  eq(ps2.current().id, 'pomo-1', '恢复当前会话');
  eq(ps2.current().status, 'running', '恢复当前会话状态');
  eq(ps2.current().interruptions.length, 1, '恢复中断记录');
  const closed = ps2.closeSession({ at: 41000, status: 'completed' });
  eq(closed.session.actualMs, 30000, '恢复后关闭会话 actualMs 仍正确');
  eq(ps2.taskProgress('task-1').completedTomatoes, 1, '恢复后任务进度派生正确');
  const g1 = progressMod.buildGantt(ps, { taskId: 'task-1' });
  const g2 = progressMod.buildGantt(ps2, { taskId: 'task-1' });
  eq(g2.rows.length, 1, '恢复后甘特 1 行');
  eq(g2.rows[0].bars.length, g1.rows[0].bars.length, '恢复后甘特柱数与源一致');

  eq(ps2.importState({ tasks: 'x', sessions: [] }).error, 'BAD_COLLECTIONS', '非法集合拒绝');
  eq(ps2.importState({ tasks: [], sessions: [], currentSessionId: 'nope' }).error, 'BAD_CURRENT_SESSION', '坏当前指针拒绝');
});

// ---------- H3 ----------

t('H3 母体导出/恢复 + 持久化：save/load/clear/has 与错误路径', () => {
  let now = 0;
  const m = createMethodMother({ now: () => now, policy: FAST_POLICY, plannedTomatoes: 1, focusLevel: 1 });
  m.progressStore.addTask({ id: 'task-1', title: '架构', plannedTomatoes: 1 });
  m.prepare({ at: 0 });
  m.start({ at: 0, taskId: 'task-1' });
  now = 1000;
  m.tick(now);           // → shortBreak
  now = 1200;
  m.tick(now);           // → done

  const data = m.exportState();
  eq(data.version, 1, '母体导出带版本');
  ok(data.domain && data.records && data.progress, '导出含领域/记录/进度');
  eq(data.focusLevel, 1, '导出专注力档位');

  const m2 = createMethodMother({ now: () => now, policy: FAST_POLICY, plannedTomatoes: 1 });
  eq(m2.importState(data).ok, true, '母体恢复成功');
  eq(m2.snapshot(now).stage, STAGES.DONE, '恢复后阶段 done');
  eq(m2.snapshot(now).tomatoCount, 1, '恢复后番茄数 1');
  eq(m2.snapshot(now).focusLevel, 1, '恢复后专注力档位 1');
  eq(m2.progressStore.listTasks().length, 1, '恢复后任务 1');
  eq(m2.ports.habitRecord.stats().valid, m.ports.habitRecord.stats().valid, '恢复后记录有效数一致');
  eq(m2.history().length, m.history().length, '恢复后迁移历史一致');
  eq(m2.importState({ version: 2, domain: data.domain }).error, 'BAD_VERSION', '版本不符拒绝');
  eq(m2.importState({ version: 1, domain: { stage: 'bogus' } }).error, 'DOMAIN_BAD_STAGE', '领域数据非法拒绝');

  const storage = hostMod.createMemoryStorage();
  const p1 = hostMod.createPersistence({ mother: m, storage: storage, key: 'test:v1' });
  eq(p1.has(), false, '初始无数据');
  eq(p1.load().error, 'EMPTY', '空存储 load 返回 EMPTY');
  eq(p1.save().ok, true, '保存成功');
  eq(p1.has(), true, '保存后 has=true');

  const m3 = createMethodMother({ now: () => now, policy: FAST_POLICY, plannedTomatoes: 1 });
  const p3 = hostMod.createPersistence({ mother: m3, storage: storage, key: 'test:v1' });
  eq(p3.load().ok, true, '载入成功');
  eq(m3.snapshot(now).stage, STAGES.DONE, '载入后阶段一致');
  eq(m3.snapshot(now).tomatoCount, 1, '载入后番茄数一致');

  // 损坏 / 版本不符 / 格式不符
  storage.setItem('bad-json', '{not-json');
  const pBadJson = hostMod.createPersistence({ mother: m3, storage: storage, key: 'bad-json' });
  eq(pBadJson.load().error, 'BAD_JSON', '坏 JSON 返回 BAD_JSON');
  storage.setItem('bad-format', JSON.stringify({ format: 'other', version: 1 }));
  eq(hostMod.createPersistence({ mother: m3, storage: storage, key: 'bad-format' }).load().error, 'BAD_FORMAT', '格式不符');
  storage.setItem('bad-ver', JSON.stringify({ format: hostMod.PERSIST_FORMAT, version: 99 }));
  eq(hostMod.createPersistence({ mother: m3, storage: storage, key: 'bad-ver' }).load().error, 'BAD_VERSION', '版本不符');

  // 存储读写抛错
  const brokenStorage = {
    getItem: () => { throw new Error('READ_DENIED'); },
    setItem: () => { throw new Error('QUOTA_FULL'); },
    removeItem: () => { throw new Error('REMOVE_DENIED'); }
  };
  const pBroken = hostMod.createPersistence({ mother: m, storage: brokenStorage, key: 'x' });
  eq(pBroken.save().error, 'STORAGE_WRITE_FAILED', '写失败包装');
  eq(pBroken.load().error, 'STORAGE_READ_FAILED', '读失败包装');
  eq(pBroken.has(), false, '坏存储 has=false');

  eq(p1.clear().ok, true, 'clear 成功');
  eq(p1.has(), false, 'clear 后 has=false');

  const bad = hostMod.validateStorage({ getItem() {} });
  eq(bad.ok, false, '缺方法校验失败');
  ok(bad.missing.indexOf('setItem') >= 0 && bad.missing.indexOf('removeItem') >= 0, '列出缺失方法');
  throws(() => hostMod.createPersistence({ mother: m, storage: {} }), '缺方法存储应抛错');
  throws(() => hostMod.serializeMother({}), '不可导出的 mother 应抛错');
  eq(hostMod.restoreMother({}, {}).error, 'MOTHER_NOT_RESTORABLE', '不可恢复的 mother');
});

// ---------- H4 ----------

t('H4 计时驱动：自动到点 tick / 周期 sweep / stop 取消 / 手动 pump', () => {
  let now = 0;
  const m = createMethodMother({ now: () => now, policy: FAST_POLICY });
  m.prepare({ at: 0 });
  m.start({ at: 0 });
  const sched = createFakeScheduler();
  const driver = hostMod.createClockDriver({
    mother: m, now: () => now, schedule: sched.schedule, cancel: sched.cancel, sweepEveryMs: 500
  });
  eq(driver.status().auto, true, '自动模式');
  eq(driver.status().running, false, '初始未运行');
  eq(driver.start().running, true, 'start 后 running');
  driver.reschedule();
  const pending0 = sched.pending();
  ok(pending0.some(x => x.delay === 1000), '按阶段到时排了 1000ms tick');
  ok(pending0.some(x => x.delay === 500), '按 sweepEveryMs 排了 500ms sweep');

  now = 1000;
  eq(sched.fireByDelay(1000), true, '触发 1000ms tick');
  eq(m.snapshot(now).stage, STAGES.SHORT_BREAK, '驱动自动推进到短休');
  const pending1 = sched.pending();
  ok(pending1.some(x => x.delay === 200), '短休 200ms 已续排');
  ok(pending1.some(x => x.delay === 500), 'sweep 仍在排');

  now = 1200;
  eq(sched.fireByDelay(200), true, '触发短休到点');
  eq(m.snapshot(now).stage, STAGES.READY, '驱动自动推进到 ready');
  const pending2 = sched.pending();
  ok(pending2.every(x => x.delay !== 200 && x.delay !== 1000), 'ready 无到点 tick');
  ok(pending2.some(x => x.delay === 500), 'ready 仍保留 sweep');

  // 周期 sweep 触发母亲 sweep（未超时无变化）
  now = 1700;
  eq(sched.fireByDelay(500), true, '触发 sweep');
  ok(sched.pending().some(x => x.delay === 500), 'sweep 自动续排');

  driver.stop();
  eq(driver.status().running, false, 'stop 后停止');
  eq(sched.pending().length, 0, 'stop 取消全部定时');

  // 手动模式：无 schedule/cancel，仅由宿主 pump(at)
  let t2 = 0;
  const m2 = createMethodMother({ now: () => t2, policy: FAST_POLICY });
  m2.prepare({ at: 0 }); m2.start({ at: 0 });
  const manual = hostMod.createClockDriver({ mother: m2, now: () => t2 });
  eq(manual.start().auto, false, '手动模式 auto=false');
  const early = manual.pump(500);
  eq(early.tick, null, '未到点不 tick');
  t2 = 1000;
  const due = manual.pump(1000);
  eq(due.tick && due.tick.ok, true, '到点 pump 触发 tick');
  eq(m2.snapshot(1000).stage, STAGES.SHORT_BREAK, '手动 pump 推进到短休');
  manual.stop();
  eq(manual.status().timerArmed, false, '手动模式不排定时');

  throws(() => hostMod.createClockDriver({ mother: {} }), '非法 mother 抛错');
  throws(() => hostMod.createClockDriver({ mother: m, schedule: () => 1 }), '有 schedule 必须有 cancel');
  throws(() => hostMod.createClockDriver({ mother: m, sweepEveryMs: 0 }), 'sweepEveryMs 必须 > 0');
});

// ---------- H5 ----------

t('H5 驱动接入全流程：自动推进完成计划；通知超时由驱动 sweep 触发重试', () => {
  let now = 0;
  const m = createMethodMother({
    now: () => now,
    policy: { focusMs: 1000, shortBreakMs: 200, longBreakMs: 500, longBreakEvery: 2 },
    plannedTomatoes: 1,
    retries: { maxAttempts: 2, timeoutMs: 1000 }
  });
  m.progressStore.addTask({ id: 'task-1', title: '写代码', plannedTomatoes: 1 });
  m.prepare({ at: 0 });
  m.start({ at: 0, taskId: 'task-1' });
  const sched = createFakeScheduler();
  const driver = hostMod.createClockDriver({
    mother: m, now: () => now, schedule: sched.schedule, cancel: sched.cancel, sweepEveryMs: 500
  });
  driver.start();
  driver.reschedule();

  // sweep：通知 dispatch 超时（timeoutMs=1000）→ 重试生成新通知
  now = 1000;
  eq(sched.fireByDelay(500), true, '首次 sweep 触发');
  eq(sched.fireByDelay(500), true, '第二次 sweep（累计 1000ms）触发');
  const noteDeliveries = m.getDeliveries({ kind: 'notification' });
  ok(noteDeliveries[0].attempts >= 2, '超时扫描触发通知重试');
  ok(m.getErrors().some(e => e.code === 'NOTIFY_TIMEOUT'), '错误通道记 NOTIFY_TIMEOUT');

  // 到点 tick（focus 1000 已在 now=1000 到点）→ 进短休；再 200ms → done
  eq(sched.fireByDelay(1000), true, '触发 focus 到点 tick');
  // focus 到点 → shortBreak；短休 200ms 到点 → done
  eq(m.snapshot(1000).stage, STAGES.SHORT_BREAK, 'focus 到点 → shortBreak');
  now = 1200;
  eq(sched.fireByDelay(200), true, '触发短休到点');
  eq(m.snapshot(1200).stage, STAGES.DONE, '计划完成 → done');
  eq(m.progressStore.listSessions()[0].status, 'completed', '会话 completed');
  eq(m.ports.progressView.buildGantt().rows[0].completedTomatoes, 1, '甘特 1 个完成番茄');
  driver.stop();
});

// ===== 汇总 =====

let pass = 0;
let fail = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (e) {
    fail++;
    console.log(`not ok - ${name}`);
    console.log(`  ${e.message}`);
  }
}
console.log(`\n# pass ${pass} / ${pass + fail}`);
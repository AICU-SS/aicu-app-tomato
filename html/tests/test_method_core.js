// tests/test_method_core.js — 番茄工作法母体（P1–P9）单元测试（零依赖，node 直接跑）
//
// 覆盖：
//   P1 状态机 method-state：事件表 / 迁移簿记（seq,at,event,from,to,actor,reason）/ 长休节拍 / 计划完成 / 非法迁移 / skip 不计番茄 / reset
//   P2 端口契约 method-ports：六端口体检 / 场景对象拒绝硬件字段 / 场景默认值 / cue 与 notice
//   P3 模拟子体 method-mock：灯光离线与失败 / 声音音量缩放 / 通知三段回执 / 内存设备登记
//   P4 母体编排 method-coordinator：准备→专注→暂停→恢复→到点→短休→到点→完成 全流程（动作投递 / 进度会话 / 习惯记录）
//   P5 习惯记录 method-records：四来源 / 候选与确认 / 拒绝 / 统计 valid 只算 confirmed / 规则可注入 / 查询过滤
//   P6 任务进度 method-progress：任务进度派生 / 会话暂停与中断 / 区间重叠查询 / 甘特读同一份会话数据
//   P7 通知回执链：发送→回执→ACK / 未回执不许 ACK / 超时重试 / 重试耗尽进错误通道
//   P8 真机灯光接入与对账：离线不回滚业务 / 场景冲突对账重发 / 设备事件去重成候选 / 适配器场景→协议形状
//   P9 专注力缩放：三档只缩放表达与反馈，不改计时、记录、进度

'use strict';

const stateMod = require('../core/method-state');
const portsMod = require('../core/method-ports');
const focusMod = require('../core/method-focus');
const mockMod = require('../core/method-mock');
const recordsMod = require('../core/method-records');
const progressMod = require('../core/method-progress');
const adapterMod = require('../core/method-light-adapter');
const { createMethodMother } = require('../core/method-coordinator');

const STAGES = stateMod.STAGES;
const EVENTS = stateMod.EVENTS;

// ===== 可控时钟 =====

let NOW = 1700000000000;
function nowFn() { return NOW; }

// ===== 迷你断言 =====

function eq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || '断言失败'}: 期望 ${expected}, 实际 ${actual}`);
  }
}

function ok(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败: 期望为真');
}

function throws(fn, msg) {
  try { fn(); } catch (e) { return; }
  throw new Error(msg || '断言失败: 期望抛错');
}

// ===== 用例 =====

const tests = [];
function t(name, fn) { tests.push([name, fn]); }

const FAST_POLICY = { focusMs: 1000, shortBreakMs: 200, longBreakMs: 500, longBreakEvery: 2 };

function lastOf(arr) { return arr[arr.length - 1]; }

// ---------- P1 ----------

t('P1a 状态机全流程：准备→专注→暂停→恢复→到点→短休→到点→专注→到点→长休→到点→完成', () => {
  NOW = 0;
  const sm = stateMod.createMethodState({ policy: FAST_POLICY, plannedTomatoes: 2, now: nowFn });
  eq(sm.getStage(), STAGES.INIT, '初态 init');

  let r = sm.dispatch(EVENTS.START, { at: 0 });
  eq(r.ok, false, 'init 不能直接 start');
  eq(r.error, 'INVALID_TRANSITION', '非法迁移错误码');

  r = sm.dispatch(EVENTS.PREPARE, { at: 0 });
  eq(r.ok, true, 'prepare 成功');
  eq(r.transition.to, STAGES.READY, '进入 ready');

  r = sm.dispatch(EVENTS.START, { at: 0, taskId: 'task-1' });
  eq(r.transition.to, STAGES.FOCUS, '进入 focus');
  eq(r.transition.stageEndsAt, 1000, 'focus 到时 = at + focusMs');
  eq(r.transition.activeTaskId, 'task-1', 'activeTaskId 记录');

  r = sm.dispatch(EVENTS.PAUSE, { at: 400 });
  eq(r.transition.to, STAGES.PAUSE, '进入 pause');
  eq(r.transition.pausedRemainingMs, 600, '暂停冻结剩余 600ms');
  eq(sm.remainingMs(99999), 600, '暂停期间剩余不随时间走');

  r = sm.dispatch(EVENTS.RESUME, { at: 1000 });
  eq(r.transition.to, STAGES.FOCUS, '恢复 focus');
  eq(r.transition.stageEndsAt, 1600, '恢复后从剩余时长续跑 = 1000+600');

  r = sm.dispatch(EVENTS.STAGE_TIMEOUT, { at: 1600 });
  eq(r.transition.to, STAGES.SHORT_BREAK, '第 1 个番茄到点 → 短休');
  eq(r.transition.tomatoCount, 1, '番茄计数 +1');
  eq(r.transition.actor, stateMod.ACTORS.CLOCK, 'clock 驱动');
  eq(r.transition.stageEndsAt, 1800, '短休 200ms');

  r = sm.dispatch(EVENTS.STAGE_TIMEOUT, { at: 1800 });
  eq(r.transition.to, STAGES.READY, '短休到点 → ready');

  r = sm.dispatch(EVENTS.START, { at: 2000 });
  eq(r.transition.to, STAGES.FOCUS, '第二轮 focus（沿用 activeTaskId）');
  eq(r.transition.activeTaskId, 'task-1', '未传 taskId 沿用上次');
  eq(r.transition.stageEndsAt, 3000, '第二轮到时');

  r = sm.dispatch(EVENTS.STAGE_TIMEOUT, { at: 3000 });
  eq(r.transition.to, STAGES.LONG_BREAK, '第 2 个番茄（longBreakEvery=2）→ 长休');
  eq(r.transition.tomatoCount, 2, '番茄计数 2');
  eq(r.transition.stageEndsAt, 3500, '长休 500ms');

  r = sm.dispatch(EVENTS.STAGE_TIMEOUT, { at: 3500 });
  eq(r.transition.to, STAGES.DONE, '计划番茄数已满 → done');
  eq(r.transition.activeTaskId, null, 'done 清 activeTaskId');

  const h = sm.history();
  eq(h.length, 9, '9 次迁移全部留痕');
  for (const tr of h) {
    ok(Number.isFinite(tr.seq) && Number.isFinite(tr.at) && typeof tr.event === 'string' &&
      typeof tr.from === 'string' && typeof tr.to === 'string' && typeof tr.actor === 'string' &&
      typeof tr.reason === 'string' && tr.reason.length > 0, '每次迁移带 seq/at/event/from/to/actor/reason');
  }
});

t('P1b skip 不计番茄；abort / finish / reset 边界', () => {
  NOW = 0;
  const sm = stateMod.createMethodState({ policy: FAST_POLICY, now: nowFn });
  sm.dispatch(EVENTS.PREPARE, { at: 0 });
  sm.dispatch(EVENTS.START, { at: 0 });
  const r = sm.dispatch(EVENTS.SKIP, { at: 100 });
  eq(r.transition.to, STAGES.READY, 'focus skip → ready');
  eq(r.transition.tomatoCount, 0, 'skip 不计番茄');

  sm.dispatch(EVENTS.ABORT, { at: 200 });
  eq(sm.getStage(), STAGES.ABORTED, 'abort → aborted');
  eq(sm.dispatch(EVENTS.PREPARE, { at: 300 }).ok, true, 'aborted 可 prepare 重来');
  eq(sm.dispatch(EVENTS.FINISH, { at: 400 }).transition.to, STAGES.DONE, 'ready finish → done');
  sm.dispatch(EVENTS.RESET, { at: 500 });
  eq(sm.getStage(), STAGES.INIT, 'reset → init');
  eq(sm.getTomatoCount(), 0, 'reset 清计数');
});

t('P1c fault / recover 与 due()', () => {
  NOW = 0;
  const sm = stateMod.createMethodState({ policy: FAST_POLICY, now: nowFn });
  sm.dispatch(EVENTS.PREPARE, { at: 0 });
  sm.dispatch(EVENTS.START, { at: 0 });
  eq(sm.due(999), false, '未到点 due=false');
  eq(sm.due(1000), true, '到点 due=true');
  sm.dispatch(EVENTS.FAULT, { at: 500, reason: 'test:fault' });
  eq(sm.getStage(), STAGES.EXCEPTION, 'fault → exception');
  eq(sm.dispatch(EVENTS.RECOVER, { at: 600 }).transition.to, STAGES.READY, 'recover → ready');
  eq(sm.remainingMs(600), 0, 'ready 阶段 remaining=0');
});

// ---------- P2 ----------

t('P2a 六端口契约体检', () => {
  const ports = {
    light: mockMod.createMockLightPort(),
    sound: mockMod.createMockSoundPort(),
    notification: mockMod.createMockNotificationPort(),
    habitRecord: recordsMod.createRecordStore(),
    progressView: progressMod.createProgressView(progressMod.createProgressStore()),
    deviceRegistry: mockMod.createMemoryDeviceRegistry()
  };
  eq(portsMod.PORT_KEYS.length, 6, '六个端口');
  eq(portsMod.validatePorts(ports).ok, true, '默认模拟端口全部合规');
  const bad = portsMod.validatePort('light', { capabilities() {} });
  eq(bad.ok, false, '缺方法判不 ok');
  ok(bad.missing.indexOf('applyScene') >= 0, '列出缺失方法 applyScene');
  throws(() => portsMod.assertPort('sound', {}), 'assertPort 缺方法应抛错');
});

t('P2b 场景对象只描述语义，拒绝硬件字段', () => {
  const s = portsMod.createScene(portsMod.SCENE_KINDS.WORK_FOCUS);
  eq(s.kind, 'workFocus', 'kind');
  eq(s.intensity, 80, '默认强度 80');
  eq(s.pulse, 'breathe-slow', '默认呼吸');
  eq(portsMod.validateScene(s).ok, true, '默认场景合法');
  eq(portsMod.createScene('workFocus', { intensity: 500 }).intensity, 100, 'intensity 夹到 100');
  throws(() => portsMod.createScene('workFocus', { rgb: '#ffffff' }), '场景入参含 rgb 直接拒绝');
  throws(() => portsMod.createScene('workFocus', { duty: 50 }), '场景入参含 duty 直接拒绝');
  const rules = portsMod.SCENE_FORBIDDEN_KEYS;
  ok(rules.indexOf('pwm') >= 0 && rules.indexOf('gpio') >= 0 && rules.indexOf('frame') >= 0, '禁用字段清单含 pwm/gpio/frame');
  const cue = portsMod.createCue(portsMod.CUES.FOCUS_START, { meta: { a: 1 } });
  eq(cue.kind, 'focus-start', 'cue kind');
  eq(cue.volumeScale, 1, 'cue 默认音量');
  const notice = portsMod.createNotice(portsMod.NOTICE_KINDS.FOCUS_DONE, { title: '番茄完成' });
  eq(notice.kind, 'focus-done', 'notice kind');
  eq(notice.title, '番茄完成', 'notice title');
});

// ---------- P3 ----------

t('P3a 模拟灯光子体：离线 / 失败 / 状态回读', () => {
  NOW = 0;
  const light = mockMod.createMockLightPort({ now: nowFn, deviceId: 'mock-light' });
  eq(light.capabilities().deviceId, 'mock-light', 'capabilities 带 deviceId');
  const scene = portsMod.createScene('workFocus');
  eq(light.applyScene(scene).ok, true, '在线 applyScene 成功');
  eq(light.getStatus().state, 'applied', '状态 applied');
  eq(light.getStatus().lastScene.kind, 'workFocus', '记录最后场景');
  light.failNext('BOOM');
  const r = light.applyScene(scene);
  eq(r.ok, false, 'failNext 失败');
  eq(r.error, 'BOOM', '失败码透传');
  light.setOnline(false);
  eq(light.applyScene(scene).error, 'OFFLINE', '离线 OFFLINE');
  eq(light.clear().ok, false, '离线 clear 也失败');
  eq(light.getStatus().calls, 4, '调用计数 4');
});

t('P3b 模拟声音子体与通知三段推进', () => {
  const sound = mockMod.createMockSoundPort({ volume: 0.8 });
  const cue = portsMod.createCue(portsMod.CUES.FOCUS_START);
  cue.volumeScale = 0.5;
  eq(sound.playCue(cue).ok, true, 'playCue 成功');
  eq(sound.cues[0].effectiveVolume, 0.4, '0.8 × 0.5 = 0.4');
  eq(sound.setVolume(0.5).volume, 0.5, 'setVolume');

  const noticePort = mockMod.createMockNotificationPort();
  const sent = noticePort.send(portsMod.createNotice('focus-done', { title: 't' }));
  eq(sent.ok, true, 'send 成功');
  eq(sent.id, 'notice-1', '通知 id 递增');
  eq(noticePort.queryReceipt(sent.id).state, 'pending', '发送后 pending');
  noticePort.deliver(sent.id);
  eq(noticePort.queryReceipt(sent.id).state, 'receipted', '回执后 receipted');
  eq(noticePort.acknowledge(sent.id).ok, true, 'ACK 成功');
  eq(noticePort.queryReceipt(sent.id).state, 'acked', 'ACK 后 acked');
});

t('P3c 内存设备登记：绑定 / 列表 / 解绑', () => {
  const reg = mockMod.createMemoryDeviceRegistry();
  eq(reg.bind('lamp-1', 'light').ok, true, '绑定成功');
  eq(reg.list().length, 1, '列表 1 条');
  eq(reg.bind('lamp-1', 'sound').device.role, 'sound', '重复绑定更新角色');
  eq(reg.unbind('lamp-1').ok, true, '解绑成功');
  eq(reg.unbind('lamp-1').error, 'NOT_FOUND', '重复解绑 NOT_FOUND');
});

// ---------- P4 ----------

t('P4 母体全流程：动作投递 / 会话进度 / 习惯记录 / 三层状态', () => {
  NOW = 0;
  const m = createMethodMother({ now: nowFn, policy: FAST_POLICY, plannedTomatoes: 2 });
  m.progressStore.addTask({ id: 'task-1', title: '写架构文档', plannedTomatoes: 2 });

  eq(m.prepare({ at: 0 }).ok, true, 'prepare');
  eq(m.snapshot(0).stage, 'ready', '进入 ready');

  const r = m.start({ at: 0, taskId: 'task-1' });
  eq(r.ok, true, 'start');
  eq(m.snapshot(0).stage, 'focus', '进入 focus');
  eq(m.snapshot(0).remainingMs, 1000, '剩余 1000ms');

  // start 这一迁移（seq=2）的四个子体动作
  const ds = m.getDeliveries({ seq: 2 });
  const lightD = ds.find(d => d.kind === 'light');
  const soundD = ds.find(d => d.kind === 'sound');
  const noticeD = ds.find(d => d.kind === 'notification');
  const habitD = ds.find(d => d.kind === 'habit');
  ok(lightD && soundD && noticeD && habitD, '灯光/声音/通知/习惯四个动作都生成');
  eq(lightD.scene.kind, 'workFocus', '灯光场景 workFocus');
  eq(lightD.state, 'acked', '灯光 acked');
  eq(soundD.cue.kind, 'focus-start', '声音 cue focus-start');
  eq(noticeD.notice.kind, 'focus-started', '通知 focus-started');
  eq(noticeD.state, 'dispatched', '通知待人回执');
  eq(habitD.record.kind, 'focus_start', '习惯 focus_start');
  eq(habitD.state, 'acked', '习惯写入 acked');

  eq(m.progressStore.current().taskId, 'task-1', '会话绑定 task-1');
  eq(m.progressStore.current().status, 'running', '会话 running');

  // 暂停 / 恢复
  eq(m.pause({ at: 400 }).ok, true, 'pause');
  eq(m.progressStore.current().status, 'paused', '会话 paused');
  eq(m.pause({ at: 450 }).ok, false, 'pause 非法重复');
  eq(m.resume({ at: 1000 }).ok, true, 'resume');
  eq(m.progressStore.current().status, 'running', '会话恢复 running');
  eq(m.snapshot(1000).remainingMs, 600, '恢复后剩余 600ms');

  // 到点：tick 驱动 focus → shortBreak
  eq(m.tick(1599).ok, false, '未到点 tick 无效');
  eq(m.tick(1600).ok, true, '到点 tick');
  eq(m.snapshot(1600).stage, 'shortBreak', '进入 shortBreak');
  eq(m.snapshot(1600).tomatoCount, 1, '番茄计数 1');
  eq(m.progressStore.current(), null, '会话已关闭');
  const sess = m.progressStore.listSessions()[0];
  eq(sess.status, 'completed', '会话 completed');
  eq(sess.actualMs, 1000, 'actualMs = 1600-0-600 暂停 = 1000');
  eq(sess.pauses.length, 1, '暂停区间 1 段');
  eq(sess.pauses[0].to, 1000, '暂停闭合于 resume 时刻');

  const brkDeliveries = m.getDeliveries({ seq: 5 });
  ok(brkDeliveries.some(d => d.kind === 'light' && d.scene.kind === 'break'), '到点灯光切 break');
  ok(brkDeliveries.some(d => d.kind === 'notification' && d.notice.kind === 'focus-done'), '到点通知 focus-done');
  ok(brkDeliveries.some(d => d.kind === 'habit' && d.record.kind === 'tomato_complete'), '到点写习惯 tomato_complete');

  // 短休到点 → ready
  eq(m.tick(1800).ok, true, '短休到点');
  eq(m.snapshot(1800).stage, 'ready', '回到 ready');
  eq(lastOf(m.getDeliveries({ kind: 'light' })).method, 'clear', 'ready 清灯');

  // 第二轮：到点进长休 → 到点 done
  eq(m.start({ at: 2000 }).ok, true, '第二轮 start');
  eq(m.tick(3000).ok, true, '第二轮到点');
  eq(m.snapshot(3000).stage, 'longBreak', '第 2 个番茄进长休');
  eq(m.snapshot(3000).tomatoCount, 2, '番茄计数 2');
  eq(m.tick(3500).ok, true, '长休到点');
  eq(m.snapshot(3500).stage, 'done', '计划完成 done');

  const allHabits = m.ports.habitRecord.all();
  ok(allHabits.some(h => h.kind === 'plan_complete'), '写完计划记录 plan_complete');
  ok(allHabits.some(h => h.kind === 'break_complete'), '写完休息记录 break_complete');
  eq(allHabits.every(h => h.confirmed === true), true, '状态机来源记录默认全部自动确认');

  const snap = m.snapshot(3500);
  ok(snap.domain && snap.dispatch && snap.device, '三层状态分开记：domain / dispatch / device');
  eq(snap.dispatch.acked + snap.dispatch.dispatched + snap.dispatch.receipted + snap.dispatch.failed + snap.dispatch.suppressed + snap.dispatch.timeout, snap.dispatch.total, '投递状态计数守恒');
  eq(snap.device['mock-light'].lastSceneKind, 'complete', '设备状态记录最后场景 complete');

  // 进度与甘特读同一份会话数据
  const g = m.ports.progressView.buildGantt();
  eq(g.rows.length, 1, '甘特 1 行任务');
  eq(g.rows[0].taskId, 'task-1', '任务 id');
  eq(g.rows[0].bars.length, 2, '2 条番茄柱');
  eq(g.rows[0].completedTomatoes, 2, '完成 2 个番茄');
  eq(m.ports.progressView.querySessions({ taskId: 'task-1' }).length, m.progressStore.listSessions({ taskId: 'task-1' }).length, '甘特与查询同源');
});

// ---------- P5 ----------

t('P5 习惯记录：四来源 / 候选确认 / 拒绝 / 统计 / 规则注入 / 查询过滤', () => {
  let n = 1000;
  const store = recordsMod.createRecordStore({ now: () => n });
  const a = store.add({ kind: 'manual_note', source: recordsMod.SOURCES.MANUAL, at: 100 });
  eq(a.status, 'confirmed', 'manual 默认自动确认');
  const b = store.add({ kind: 'auto_focus', source: recordsMod.SOURCES.STATE_MACHINE, at: 200 });
  eq(b.status, 'confirmed', 'state_machine 默认自动确认');
  const c = store.add({ kind: 'device_touch', source: recordsMod.SOURCES.DEVICE, at: 300, deviceId: 'lamp-1' });
  eq(c.status, 'candidate', 'device 默认仅候选');
  eq(c.confirmed, false, '候选不确认');
  const d = store.add({ kind: 'imported', source: recordsMod.SOURCES.EXTERNAL, at: 400 });
  eq(d.status, 'candidate', 'external 默认仅候选');

  let conf = store.confirm(c.id, 'user', '确认有效');
  eq(conf.ok, true, '确认候选');
  eq(conf.record.status, 'confirmed', '确认后 confirmed');
  eq(conf.record.confirmedBy, 'user', '记录确认人');
  eq(store.confirm(c.id).already, true, '重复确认幂等');

  const rej = store.reject(d.id, 'user', '不是有效记录');
  eq(rej.ok, true, '拒绝候选');
  eq(store.confirm(d.id).ok, false, '已拒绝不可再确认');

  const st = store.stats();
  eq(st.total, 4, '总记录 4');
  eq(st.confirmed, 3, 'confirmed 3');
  eq(st.valid, 3, 'valid 只算 confirmed');
  eq(st.candidate, 0, 'candidate 0');
  eq(st.rejected, 1, 'rejected 1');
  eq(st.bySource.manual, 1, 'bySource 只统计有效');
  eq(st.bySource.device, 1, '确认后的 device 计入有效');

  eq(store.query({ source: 'device' }).length, 1, '按来源过滤');
  eq(store.query({ status: 'rejected' }).length, 1, '按状态过滤');
  eq(store.query({ from: 200, to: 300 }).length, 2, '按时间区间过滤（含端点）');
  eq(store.query().length, 4, '无条件返回全部');
  const sorted = store.query();
  eq(sorted[0].at, 100, '按 at 升序');
  eq(sorted[3].at, 400, '按 at 升序末位');

  // 规则不写死：可注入
  const deviceFirst = recordsMod.createRecordStore({ rules: { confirmSources: ['device'] } });
  eq(deviceFirst.add({ kind: 'x', source: 'device', at: 1 }).status, 'confirmed', '规则改为 device 自动确认');
  eq(deviceFirst.add({ kind: 'y', source: 'manual', at: 2 }).status, 'candidate', 'manual 变成候选');
  throws(() => recordsMod.createRecordStore({ rules: { confirmSources: ['bogus'] } }), '非法规则来源抛错');
  throws(() => store.add({ kind: 'x', source: 'bogus' }), '非法来源抛错');
});

// ---------- P6 ----------

t('P6 任务 / 会话 / 查询 / 甘特：同一份数据', () => {
  NOW = 0;
  const store = progressMod.createProgressStore({ now: nowFn });
  const t1 = store.addTask({ id: 'task-1', title: '写文档', plannedTomatoes: 2, estimatedMs: 60000 });
  const t2 = store.addTask({ title: '复习', plannedTomatoes: 0 });
  eq(t1.id, 'task-1', '指定 id');
  eq(t2.id, 'task-2', '自动 id');

  store.startSession({ taskId: 'task-1', plannedMs: 30000, at: 1000 });
  throws(() => store.startSession({ taskId: 'task-1', at: 2000 }), '已有进行中会话不能再开');
  eq(store.pauseSession(11000).ok, true, 'pauseSession');
  eq(store.pauseSession(12000).error, 'NOT_RUNNING', '重复 pause 拒绝');
  eq(store.resumeSession(21000).ok, true, 'resumeSession');
  const c1 = store.closeSession({ at: 41000, status: 'completed' });
  eq(c1.ok, true, 'closeSession 1');
  eq(c1.session.actualMs, 30000, 'actualMs = 41000-1000-10000 暂停 = 30000');

  store.startSession({ taskId: 'task-1', plannedMs: 30000, at: 50000 });
  eq(store.recordInterruption({ at: 55000, kind: 'phone', note: '来电' }).ok, true, '记录中断');
  const c2 = store.closeSession({ at: 70000, status: 'completed' });
  eq(c2.session.actualMs, 20000, '第二条会话 actualMs 20000');

  const p = store.taskProgress('task-1');
  eq(p.completedTomatoes, 2, '完成 2 个番茄');
  eq(p.remainingTomatoes, 0, '剩余 0');
  eq(p.progress, 1, '进度 1');
  eq(p.actualMs, 50000, '累计 50000ms');

  eq(store.listTasks({ status: 'todo' }).length, 2, '按状态列任务');
  eq(store.listTasks({ taskId: 'task-2' })[0].progress, null, '不限番茄数 progress=null');
  eq(store.updateTask('task-1', { status: 'done' }).task.status, 'done', '更新任务状态');
  eq(store.updateTask('nope', { status: 'done' }).ok, false, '未知任务更新失败');

  const overlap = store.listSessions({ from: 30000, to: 45000 });
  eq(overlap.length, 1, '区间重叠查询只命中跨区间的第 1 条');
  eq(overlap[0].id, 'pomo-1', '命中 pomo-1');
  eq(store.listSessions({ status: 'completed' }).length, 2, '按状态查会话');

  const g = progressMod.buildGantt(store);
  eq(g.range.from, 1000, '甘特范围 from');
  eq(g.range.to, 70000, '甘特范围 to');
  eq(g.rows.length, 2, '2 行任务');
  const row1 = g.rows.find(r => r.taskId === 'task-1');
  eq(row1.bars.length, 2, '2 条柱');
  eq(row1.bars[0].pauses.length, 1, '第 1 条柱含暂停区间');
  eq(row1.bars[0].pauses[0].to, 21000, '暂停闭合 21000');
  eq(row1.bars[0].pausedMs, 10000, '暂停 10000ms');
  eq(row1.bars[1].interruptions.length, 1, '第 2 条柱含中断记录');
  eq(row1.bars[1].interruptions[0].kind, 'phone', '中断 kind');

  const view = progressMod.createProgressView(store);
  eq(view.buildGantt().rows.length, 2, 'ProgressViewPort 直接可读');
  eq(view.queryTasks().length, store.listTasks().length, 'queryTasks 与 store 同源');
  eq(view.querySessions().length, store.listSessions().length, 'querySessions 与 store 同源');
  eq(view.buildGantt({ taskId: 'task-1' }).rows.length, 1, '甘特按 taskId 过滤');
});

// ---------- P7 ----------

t('P7 通知回执链：发送 → 回执 → ACK；未回执不许 ACK', () => {
  NOW = 0;
  const m = createMethodMother({ now: nowFn, policy: FAST_POLICY });
  m.prepare({ at: 0 });
  m.start({ at: 0 });
  const d0 = m.getDeliveries({ kind: 'notification' })[0];
  eq(d0.state, 'dispatched', '发送后 dispatched');
  ok(/^notice-/.test(d0.noticeId), '拿到通知 id');

  const early = m.acknowledgeNotification(d0.noticeId);
  eq(early.ok, false, '未回执不能 ACK');
  eq(early.error, 'NOT_RECEIPTED', '错误码 NOT_RECEIPTED');

  m.ports.notification.deliver(d0.noticeId);
  const rc = m.onNotificationReceipt(d0.noticeId);
  eq(rc.ok, true, '回执入链');
  eq(rc.delivery.state, 'receipted', '状态 receipted');
  const ack = m.acknowledgeNotification(d0.noticeId);
  eq(ack.ok, true, 'ACK 成功');
  eq(ack.delivery.state, 'acked', '状态 acked');
  eq(m.ports.notification.queryReceipt(d0.noticeId).state, 'acked', '通知子体侧也 acked');
  eq(m.getDeliveries({ kind: 'notification' })[0].state, 'acked', '投递记录同步 acked');
  eq(m.onNotificationReceipt('notice-unknown').ok, false, '未知通知 NOT_FOUND');
});

t('P7b 回执超时：重试 → 重试耗尽进错误通道', () => {
  NOW = 0;
  const m = createMethodMother({ now: nowFn, policy: FAST_POLICY, retries: { maxAttempts: 2, timeoutMs: 1000 } });
  m.prepare({ at: 0 });
  m.start({ at: 0 });
  const d0 = m.getDeliveries({ kind: 'notification' })[0];
  eq(d0.attempts, 1, '首次发送 attempts=1');

  eq(m.sweep(999).length, 0, '未超时不动');
  const ch = m.sweep(1000);
  ok(ch.length >= 1, '超时触发重试');
  const d1 = m.getDeliveries({ kind: 'notification' })[0];
  eq(d1.attempts, 2, '重试后 attempts=2');
  eq(d1.state, 'dispatched', '重试后重新待回执');
  ok(d1.noticeId !== d0.noticeId, '重试生成新通知 id');
  ok(m.getErrors().some(e => e.code === 'NOTIFY_TIMEOUT'), '记 NOTIFY_TIMEOUT');

  // 旧通知的迟到回执也能认（noticeIds 里含旧 id）
  m.ports.notification.deliver(d1.noticeId);
  const rc = m.onNotificationReceipt(d1.noticeId);
  eq(rc.ok, true, '新通知回执可入链');

  // 另一条路径：再次超时（不回执）→ 重试耗尽
  NOW = 0;
  const m2 = createMethodMother({ now: nowFn, policy: FAST_POLICY, retries: { maxAttempts: 1, timeoutMs: 1000 } });
  m2.prepare({ at: 0 });
  m2.start({ at: 0 });
  m2.sweep(1000);
  const d2 = m2.getDeliveries({ kind: 'notification' })[0];
  eq(d2.state, 'failed', '重试耗尽 failed');
  ok(m2.getErrors().some(e => e.code === 'NOTIFY_TIMEOUT'), '记超时');
  ok(m2.getErrors().some(e => e.code === 'DELIVERY_FAILED'), '记 DELIVERY_FAILED');
});

// ---------- P8 ----------

t('P8a 灯光离线：业务不回滚，只记错误与设备状态', () => {
  NOW = 0;
  const m = createMethodMother({ now: nowFn, policy: FAST_POLICY });
  m.prepare({ at: 0 });
  m.start({ at: 0 });
  eq(m.getDeviceState('mock-light').status, 'applied', '开始时设备 applied');
  eq(m.getDeviceState('mock-light').lastSceneKind, 'workFocus', '最后场景 workFocus');

  m.ports.light.setOnline(false);
  m.tick(1000);
  eq(m.snapshot(1000).stage, 'shortBreak', '灯离线不影响阶段推进');
  eq(m.progressStore.listSessions()[0].status, 'completed', '会话照常完成');
  const lightDs = m.getDeliveries({ kind: 'light' }).filter(d => d.seq === 3);
  ok(lightDs.some(d => d.state === 'failed' && d.lastError === 'OFFLINE'), '灯光投递记 failed/OFFLINE');
  eq(m.getDeviceState('mock-light').status, 'offline', '设备状态 offline');
  eq(m.getDeviceState('mock-light').online, false, '设备 online=false');
  ok(m.getErrors().some(e => e.code === 'LIGHT_FAILED'), '错误通道记 LIGHT_FAILED');
});

t('P8b 场景冲突对账：冲突重派当前场景，离线只记 DEVICE_OFFLINE，领域状态不动', () => {
  NOW = 0;
  const m = createMethodMother({ now: nowFn, policy: FAST_POLICY });
  m.prepare({ at: 0 });
  m.start({ at: 0 });
  m.tick(1000); // → shortBreak

  const off = m.reconcileDevice({ reportedSceneKind: 'pause', online: false });
  eq(off.conflict, true, '离线冲突也判冲突');
  eq(off.reapplied, false, '离线不重派');
  eq(off.error, 'DEVICE_OFFLINE', 'DEVICE_OFFLINE');
  eq(m.snapshot(1000).stage, 'shortBreak', '对账不改领域状态（不回滚）');
  ok(m.getErrors().some(e => e.code === 'DEVICE_CONFLICT'), '记 DEVICE_CONFLICT');
  ok(m.getErrors().some(e => e.code === 'DEVICE_OFFLINE'), '记 DEVICE_OFFLINE');

  m.ports.light.setOnline(true);
  const on = m.reconcileDevice({ reportedSceneKind: 'pause', online: true });
  eq(on.conflict, true, '在线冲突');
  eq(on.reapplied, true, '在线重派当前场景');
  eq(on.expected, 'break', '预期场景 break');
  eq(on.delivery.state, 'acked', '重派成功 acked');
  eq(m.getDeviceState('mock-light').lastSceneKind, 'break', '设备状态修复为 break');
  eq(m.snapshot(1000).stage, 'shortBreak', '领域状态仍不动');

  const same = m.reconcileDevice({ reportedSceneKind: 'break' });
  eq(same.conflict, false, '一致无冲突');
});

t('P8c 设备事件：重复投递去重；设备侧记录只成候选，确认权在母体规则', () => {
  NOW = 0;
  const m = createMethodMother({ now: nowFn, policy: FAST_POLICY });
  m.prepare({ at: 0 });
  m.start({ at: 0 });

  const evt = { deviceId: 'mock-light', seq: 1, kind: 'habit', habitKind: 'device_light_touch', at: 500 };
  const r1 = m.ingestDeviceEvent(evt);
  eq(r1.ok, true, '接收设备事件');
  eq(r1.duplicate, false, '首次不重复');
  eq(r1.record.status, 'candidate', '设备来源仅候选');
  eq(r1.record.confirmed, false, '候选不确认');

  const r2 = m.ingestDeviceEvent(evt);
  eq(r2.duplicate, true, '同 seq 重复事件被去重');
  eq(m.ports.habitRecord.query({ source: 'device' }).length, 1, '只入档 1 条');

  const recId = r1.record.id;
  eq(m.ports.habitRecord.confirm(recId, 'user', '经用户确认').ok, true, '母体确认候选');
  eq(m.ports.habitRecord.stats().valid >= 1, true, '确认后计入有效记录');
  eq(m.ingestDeviceEvent(null).ok, false, '非法事件拒绝');
});

t('P8d 灯光适配器：场景 → light.js 光对象 → 协议形状', () => {
  NOW = 0;
  const scene = portsMod.createScene('workFocus');
  const spec = adapterMod.sceneToLightSpec(scene, { at: 0, durationMs: 5000 });
  eq(spec.meta.sceneKind, 'workFocus', 'meta 带场景语义');
  eq(spec.curve.type, 'breathe', 'breathe-slow → 呼吸曲线');
  eq(spec.duration, 5000, 'duration 透传');
  ok(spec.priority > 0, '优先级映射为数字');

  const out = adapterMod.sceneToCommand(scene, { at: 0 });
  eq(out.command.cmd, 'light', '协议形状 cmd=light');
  ok(typeof out.command.freqHz === 'number' && typeof out.command.bits === 'number', '协议字段只在适配器层出现');

  const alertSpec = adapterMod.sceneToLightSpec(portsMod.createScene('alert'));
  eq(alertSpec.curve.type, 'blink', 'alert → blink');
  throws(() => adapterMod.sceneToLightSpec({ kind: 'bogus' }), '非法场景拒绝');

  const transportCalls = [];
  const port = adapterMod.createAdapterLightPort({
    now: nowFn, deviceId: 'lamp-1',
    transport: { send: (cmd) => { transportCalls.push(cmd); return { ok: true }; } }
  });
  eq(port.applyScene(scene).ok, true, '适配端口 applyScene 成功');
  eq(transportCalls.length, 1, '走了注入的 transport');
  eq(port.getStatus().sceneKind, 'workFocus', '状态记录 sceneKind');
  eq(port.clear().ok, true, 'clear 成功');
  eq(port.getStatus().sceneKind, null, 'clear 后 sceneKind=null');
  port.failNext('TRANSPORT_FAILED');
  eq(port.applyScene(scene).error, 'TRANSPORT_FAILED', '传输失败透传');
  port.setOnline(false);
  eq(port.applyScene(scene).error, 'OFFLINE', '离线 OFFLINE');
});

// ---------- P9 ----------

t('P9a 专注力三档只缩放表达：灯光/声音/通知被压低或抑制，计时与记录照常', () => {
  NOW = 0;
  const full = createMethodMother({ now: nowFn, policy: FAST_POLICY, focusLevel: 0 });
  const min = createMethodMother({ now: nowFn, policy: FAST_POLICY, focusLevel: 2 });
  full.prepare({ at: 0 }); full.start({ at: 0 });
  min.prepare({ at: 0 }); min.start({ at: 0 });

  const fullLight = full.getDeliveries({ seq: 2 }).find(d => d.kind === 'light');
  const minLight = min.getDeliveries({ seq: 2 }).find(d => d.kind === 'light');
  eq(fullLight.scene.intensity, 80, '完整表达强度 80');
  eq(fullLight.scene.pulse, 'breathe-slow', '完整表达保留呼吸');
  eq(minLight.scene.intensity, 28, '极简表达强度 80×0.35=28');
  eq(minLight.scene.pulse, 'none', '极简表达不呼吸');

  const minSound = min.getDeliveries({ seq: 2 }).find(d => d.kind === 'sound');
  const minNotice = min.getDeliveries({ seq: 2 }).find(d => d.kind === 'notification');
  eq(minSound.state, 'suppressed', '极简表达声音被抑制');
  eq(minNotice.state, 'suppressed', '极简表达通知被抑制');
  eq(min.ports.sound.cues.length, 0, '被抑制时声音端口没被调用');
  eq(min.ports.notification.list().length, 0, '被抑制时通知端口没被调用');

  const minHabit = min.getDeliveries({ seq: 2 }).find(d => d.kind === 'habit');
  eq(minHabit.state, 'acked', '极简表达习惯记录照常写入');
  eq(min.ports.habitRecord.all().some(h => h.kind === 'focus_start' && h.confirmed), true, '记录仍是有效记录');

  eq(min.snapshot(0).remainingMs, full.snapshot(0).remainingMs, '计时完全一致');
  eq(min.stateMachine.snapshot(0).stageEndsAt, full.stateMachine.snapshot(0).stageEndsAt, '阶段到时一致');

  // 同一时间线跑到会话关闭：进度与历史一致
  full.tick(1000); min.tick(1000);
  eq(min.progressStore.listSessions()[0].actualMs, full.progressStore.listSessions()[0].actualMs, '会话 actualMs 一致');
  eq(min.progressStore.listSessions()[0].status, 'completed', '极简表达也正常完成');
  eq(min.history().length, full.history().length, '迁移历史条数一致');
  eq(min.snapshot(1000).tomatoCount, full.snapshot(1000).tomatoCount, '番茄数一致');
  eq(min.ports.habitRecord.all().some(h => h.kind === 'tomato_complete' && h.confirmed), true, '极简表达照样写完成记录');
});

t('P9b 档位切换与展示粒度：focused 收窄 / viewOptions 只改展示', () => {
  const p = focusMod.getFocusProfile('focused');
  eq(p.level, 1, 'focused level=1');
  eq(p.light.intensityScale, 0.6, '灯光 0.6');
  eq(p.sound.volumeScale, 0.5, '声音 0.5');
  eq(p.notification.allow, false, '通知关闭');
  eq(focusMod.recordViewOptions(p).detail, 'compact', '记录展示 compact');

  const scene = portsMod.createScene('workFocus');
  const out = focusMod.applyToScene(p, scene);
  eq(out.intensity, 48, '80×0.6=48');
  eq(out.pulse, 'none', 'focused 不许呼吸');
  eq(scene.intensity, 80, '原场景不被改（纯函数）');

  NOW = 0;
  const m = createMethodMother({ now: nowFn, policy: FAST_POLICY });
  eq(m.viewOptions().detail, 'full', '默认 full');
  m.setFocusLevel('focused');
  eq(m.viewOptions().detail, 'compact', '切档后 compact');
  eq(m.snapshot(0).focusLevel, 1, '快照带档位');
  m.setFocusLevel(2);
  m.prepare({ at: 0 }); m.start({ at: 0 });
  eq(m.getDeliveries({ seq: 2 }).find(d => d.kind === 'sound').state, 'suppressed', '切到极简后新动作按新档位抑制');
  throws(() => focusMod.getFocusProfile(9), '未知档位抛错');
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
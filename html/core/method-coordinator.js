// core/method-coordinator.js — 番茄工作法母体 · 调度与协调（P4 / P7 / P8 / P9，H37 §4–§7）
//
// 定位：番茄工作法的**领域母体**本体（运行在手机 / 浏览器宿主侧）：
//   状态机（method-state） + 端口契约（method-ports） + 习惯记录（method-records）
//   + 任务/会话/甘特（method-progress） + 专注力缩放（method-focus） + 模拟子体（method-mock）
//
// 三层状态**分开记**（H37 §7）：
//   领域状态 domain  — 阶段 / 番茄数 / 阶段起止（method-state 的 snapshot）
//   调度状态 dispatch — 本阶段需要触发哪些动作、是否已派发 / 回执 / ACK
//   设备状态 device   — 各设备在线、忙碌、已执行、失败、最后回执时间、错误码
//
// 阶段到时的处理顺序（H37 §7）：状态机校验并迁移 → 写入阶段事件（history） →
// 生成动作 → 各端口独立投递并保存投递状态 → 回执更新执行状态 → 超时进重试 / 错误通道。
//   —— 阶段推进**不因灯光失败而回滚**；设备上报只形成候选记录，是否计入由母体规则确认。
//
// 纪律：本模块不碰任何协议帧 / 引脚 / 设备型号；只经六个抽象端口调用子体。

'use strict';

const stateMod = require('./method-state');
const portsMod = require('./method-ports');
const recordsMod = require('./method-records');
const progressMod = require('./method-progress');
const focusMod = require('./method-focus');
const mockMod = require('./method-mock');

const STAGES = stateMod.STAGES;
const EVENTS = stateMod.EVENTS;

const LIGHT_SCENE_STAGES = Object.freeze([
  STAGES.FOCUS, STAGES.SHORT_BREAK, STAGES.LONG_BREAK, STAGES.PAUSE, STAGES.DONE, STAGES.EXCEPTION
]);

const ERROR_CODES = Object.freeze({
  LIGHT_FAILED: 'LIGHT_FAILED',
  SOUND_FAILED: 'SOUND_FAILED',
  NOTIFY_FAILED: 'NOTIFY_FAILED',
  NOTIFY_TIMEOUT: 'NOTIFY_TIMEOUT',
  NOTIFY_ACK_FAILED: 'NOTIFY_ACK_FAILED',
  HABIT_WRITE_FAILED: 'HABIT_WRITE_FAILED',
  DELIVERY_TIMEOUT: 'DELIVERY_TIMEOUT',
  DELIVERY_FAILED: 'DELIVERY_FAILED',
  DEVICE_OFFLINE: 'DEVICE_OFFLINE',
  DEVICE_CONFLICT: 'DEVICE_CONFLICT',
  PROGRESS_ERROR: 'PROGRESS_ERROR'
});

const DEFAULT_RETRY = Object.freeze({
  maxAttempts: 3,
  timeoutMs: 5000
});

function createMethodMother(opts) {
  const o = opts || {};
  const nowFn = o.now || (() => Date.now());
  const retries = Object.assign({}, DEFAULT_RETRY, o.retries || {});
  if (!(retries.maxAttempts >= 1)) throw new Error('method-coordinator: maxAttempts 必须 >= 1');
  if (!(retries.timeoutMs > 0)) throw new Error('method-coordinator: timeoutMs 必须 > 0');

  // ===== 端口（缺省用本地模拟子体，无硬件也能跑）=====
  const progressStore = o.progressStore || progressMod.createProgressStore({ now: nowFn });
  const defaults = {
    light: mockMod.createMockLightPort({ now: nowFn }),
    sound: mockMod.createMockSoundPort({ now: nowFn }),
    notification: mockMod.createMockNotificationPort({ now: nowFn }),
    habitRecord: recordsMod.createRecordStore({ now: nowFn, rules: o.rules }),
    progressView: progressMod.createProgressView(progressStore),
    deviceRegistry: mockMod.createMemoryDeviceRegistry({ now: nowFn })
  };
  const ports = Object.assign({}, defaults, o.ports || {});
  for (const key of portsMod.PORT_KEYS) portsMod.assertPort(key, ports[key]);

  // ===== 领域状态 =====
  const stateMachine = stateMod.createMethodState({
    now: nowFn,
    policy: o.policy,
    plannedTomatoes: o.plannedTomatoes
  });

  // ===== 专注力策略（只缩放表达与反馈）=====
  let focusProfile = focusMod.getFocusProfile(o.focusLevel === undefined ? 0 : o.focusLevel);

  // ===== 调度状态 / 设备状态 / 错误通道 =====
  const deliveries = [];
  let deliverySeq = 0;
  const deviceStates = {};
  const errors = [];
  let errorSeq = 0;
  const seenEvents = {};

  function recordError(e) {
    errorSeq += 1;
    const rec = {
      id: 'err-' + errorSeq,
      at: e.at === undefined ? nowFn() : e.at,
      code: e.code,
      source: e.source || null,
      message: e.message || '',
      ref: e.ref === undefined ? null : e.ref
    };
    errors.push(rec);
    return rec;
  }

  function ensureDevice(deviceId, role) {
    if (!deviceStates[deviceId]) {
      deviceStates[deviceId] = {
        deviceId: deviceId,
        role: role || 'light',
        online: true,
        status: 'idle',           // idle | applied | failed | offline
        lastSceneKind: null,
        lastReceiptAt: null,
        lastEventAt: null,
        reportedSceneKind: null,
        lastError: null
      };
    } else if (role && deviceStates[deviceId].role !== role) {
      deviceStates[deviceId].role = role;
    }
    return deviceStates[deviceId];
  }

  function lightId() {
    try {
      if (ports.light && typeof ports.light.getStatus === 'function') {
        const st = ports.light.getStatus();
        if (st && st.deviceId) return st.deviceId;
      }
    } catch (e) { /* 端口自检失败不阻断调度 */ }
    return o.deviceId || 'tomato-light';
  }

  // ===== 阶段 → 场景 / 提示 / 通知 / 习惯 =====

  function sceneForStage(stage, at) {
    const snap = stateMachine.snapshot(at);
    if (stage === STAGES.FOCUS) {
      return portsMod.createScene(portsMod.SCENE_KINDS.WORK_FOCUS, {
        meta: { stage: stage, tomatoCount: snap.tomatoCount, plannedTomatoes: snap.plannedTomatoes, remainingMs: snap.remainingMs }
      });
    }
    if (stage === STAGES.SHORT_BREAK || stage === STAGES.LONG_BREAK) {
      return portsMod.createScene(portsMod.SCENE_KINDS.BREAK, {
        meta: { stage: stage, breakKind: stage === STAGES.LONG_BREAK ? 'long' : 'short', remainingMs: snap.remainingMs }
      });
    }
    if (stage === STAGES.PAUSE) {
      return portsMod.createScene(portsMod.SCENE_KINDS.PAUSE, { meta: { stage: stage } });
    }
    if (stage === STAGES.DONE) {
      return portsMod.createScene(portsMod.SCENE_KINDS.COMPLETE, { meta: { stage: stage, tomatoCount: snap.tomatoCount } });
    }
    if (stage === STAGES.EXCEPTION) {
      return portsMod.createScene(portsMod.SCENE_KINDS.ALERT, { meta: { stage: stage } });
    }
    return null;
  }

  function cueForTransition(tr) {
    if (tr.to === STAGES.FOCUS && tr.from === STAGES.READY) return portsMod.CUES.FOCUS_START;
    if (tr.to === STAGES.PAUSE) return portsMod.CUES.PAUSE;
    if (tr.to === STAGES.FOCUS && tr.from === STAGES.PAUSE) return portsMod.CUES.RESUME;
    if (tr.to === STAGES.SHORT_BREAK || tr.to === STAGES.LONG_BREAK) return portsMod.CUES.BREAK_START;
    if (tr.event === EVENTS.STAGE_TIMEOUT && (tr.from === STAGES.SHORT_BREAK || tr.from === STAGES.LONG_BREAK)) return portsMod.CUES.BREAK_END;
    if (tr.to === STAGES.DONE) return portsMod.CUES.COMPLETE;
    if (tr.to === STAGES.ABORTED) return portsMod.CUES.ABORT;
    if (tr.to === STAGES.EXCEPTION) return portsMod.CUES.ALERT;
    if (tr.to === STAGES.READY && tr.from === STAGES.EXCEPTION) return portsMod.CUES.RECOVER;
    return null;
  }

  function noticeForTransition(tr) {
    const N = portsMod.NOTICE_KINDS;
    if (tr.to === STAGES.FOCUS && tr.from === STAGES.READY) return { kind: N.FOCUS_STARTED, title: '开始专注', body: '开始一个番茄' };
    if (tr.from === STAGES.FOCUS && (tr.to === STAGES.SHORT_BREAK || tr.to === STAGES.LONG_BREAK)) return { kind: N.FOCUS_DONE, title: '番茄完成', body: '一个番茄完成了，休息一下' };
    if (tr.event === EVENTS.STAGE_TIMEOUT && (tr.from === STAGES.SHORT_BREAK || tr.from === STAGES.LONG_BREAK) && tr.to === STAGES.READY) return { kind: N.BREAK_DONE, title: '休息结束', body: '休息结束，准备下一个番茄' };
    if (tr.to === STAGES.DONE) return { kind: N.PLAN_DONE, title: '计划完成', body: '计划中的番茄已完成' };
    if (tr.to === STAGES.EXCEPTION) return { kind: N.ALERT, title: '异常', body: '番茄工作法进入异常状态' };
    return null;
  }

  function habitRecordsForTransition(tr, closed, snap) {
    const recs = [];
    if (tr.to === STAGES.FOCUS && tr.from === STAGES.READY) {
      const cur = progressStore.current();
      recs.push({
        kind: 'focus_start', source: recordsMod.SOURCES.STATE_MACHINE, at: tr.at,
        taskId: snap.activeTaskId, sessionId: cur ? cur.id : null, note: '开始一个番茄'
      });
    }
    if (closed) {
      const mapKind = {
        completed: 'tomato_complete',
        skipped: 'tomato_skipped',
        interrupted: 'tomato_abandoned',
        abandoned: 'tomato_abandoned'
      };
      if (mapKind[closed.status]) {
        recs.push({
          kind: mapKind[closed.status], source: recordsMod.SOURCES.STATE_MACHINE, at: tr.at,
          taskId: closed.taskId, sessionId: closed.id, note: '会话状态机判定：' + closed.status
        });
      }
    }
    if (tr.event === EVENTS.STAGE_TIMEOUT && (tr.from === STAGES.SHORT_BREAK || tr.from === STAGES.LONG_BREAK)) {
      recs.push({ kind: 'break_complete', source: recordsMod.SOURCES.STATE_MACHINE, at: tr.at, taskId: tr.activeTaskId || snap.activeTaskId, sessionId: null, note: '休息结束' });
    }
    if (tr.to === STAGES.DONE) {
      recs.push({ kind: 'plan_complete', source: recordsMod.SOURCES.STATE_MACHINE, at: tr.at, taskId: tr.activeTaskId || null, sessionId: null, note: '计划完成' });
    }
    return recs;
  }

  // ===== 投递：一次动作 → 一条投递记录 =====

  function errCodeFor(kind) {
    if (kind === 'light') return ERROR_CODES.LIGHT_FAILED;
    if (kind === 'sound') return ERROR_CODES.SOUND_FAILED;
    if (kind === 'notification') return ERROR_CODES.NOTIFY_FAILED;
    if (kind === 'habit') return ERROR_CODES.HABIT_WRITE_FAILED;
    return 'DELIVERY_FAILED';
  }

  function invokePort(d) {
    if (d.kind === 'light') {
      if (d.method === 'clear') return ports.light.clear();
      return ports.light.applyScene(d.scene);
    }
    if (d.kind === 'sound') return ports.sound.playCue(d.cue);
    if (d.kind === 'notification') return ports.notification.send(d.notice);
    if (d.kind === 'habit') return ports.habitRecord.add(d.record);
    return { ok: false, error: 'UNKNOWN_DELIVERY_KIND' };
  }

  function updateDeviceOnLightAck(d, at) {
    const id = lightId();
    const ds = ensureDevice(id, 'light');
    ds.online = true;
    ds.status = (d.method === 'clear') ? 'idle' : 'applied';
    ds.lastSceneKind = (d.method === 'clear') ? null : (d.scene && d.scene.kind) || null;
    ds.lastReceiptAt = at;
    ds.lastError = null;
  }

  function updateDeviceOnLightFail(err, at) {
    const id = lightId();
    const ds = ensureDevice(id, 'light');
    ds.status = 'failed';
    ds.lastError = err;
    ds.lastReceiptAt = at;
    if (err === 'OFFLINE') { ds.online = false; ds.status = 'offline'; }
  }

  function attemptDelivery(d, at) {
    d.attempts += 1;
    d.dispatchedAt = at;
    let res;
    try {
      res = invokePort(d);
    } catch (e) {
      res = { ok: false, error: (e && e.message) ? e.message : String(e) };
    }
    if (!res || res.ok === false) {
      const err = (res && res.error) || 'UNKNOWN';
      d.lastError = err;
      d.state = 'failed';
      recordError({ at: at, code: errCodeFor(d.kind), source: d.kind, message: d.method + ' 失败: ' + err, ref: d.id });
      if (d.kind === 'light') updateDeviceOnLightFail(err, at);
      return d;
    }
    if (d.kind === 'notification') {
      d.noticeId = res.id || null;
      if (d.noticeIds) d.noticeIds.push(d.noticeId); else d.noticeIds = [d.noticeId];
      d.state = 'dispatched';
      return d;
    }
    if (d.kind === 'habit') {
      d.state = 'acked';
      d.ackedAt = at;
      d.resultId = res.id || null;
      return d;
    }
    // light / sound：同步端口视为已确认
    d.state = 'acked';
    d.ackedAt = at;
    d.lastError = null;
    if (d.kind === 'light') updateDeviceOnLightAck(d, at);
    return d;
  }

  function deliver(action, transition, at) {
    deliverySeq += 1;
    const d = {
      id: 'dl-' + deliverySeq,
      seq: transition ? transition.seq : null,
      kind: action.kind,
      method: action.method,
      reason: action.reason || null,
      state: 'pending',
      attempts: 0,
      createdAt: at,
      dispatchedAt: null,
      receiptAt: null,
      ackedAt: null,
      lastError: null,
      suppressed: !!action.suppressed,
      scene: action.scene || null,
      cue: action.cue || null,
      notice: action.notice || null,
      noticeId: null,
      noticeIds: [],
      record: action.record || null,
      resultId: null
    };
    deliveries.push(d);
    if (action.suppressed) { d.state = 'suppressed'; return d; }
    attemptDelivery(d, at);
    return d;
  }

  // ===== 迁移后的统一处理：进度 → 动作 → 各端口独立投递 =====

  function onTransition(tr) {
    const snap = stateMachine.snapshot(tr.at);

    // 1) 任务 / 会话（先记账）
    let closed = null;
    try {
      if (tr.to === STAGES.FOCUS && tr.from === STAGES.READY) {
        progressStore.startSession({ taskId: snap.activeTaskId, plannedMs: snap.policy.focusMs, at: tr.at });
      } else if (tr.to === STAGES.PAUSE && tr.from === STAGES.FOCUS) {
        progressStore.pauseSession(tr.at);
      } else if (tr.to === STAGES.FOCUS && tr.from === STAGES.PAUSE) {
        progressStore.resumeSession(tr.at);
      } else if (tr.from === STAGES.FOCUS && (tr.to === STAGES.SHORT_BREAK || tr.to === STAGES.LONG_BREAK)) {
        const r = progressStore.closeSession({ at: tr.at, status: 'completed' });
        if (r.ok) closed = r.session;
      } else if ((tr.from === STAGES.FOCUS || tr.from === STAGES.PAUSE) && tr.to === STAGES.READY) {
        const r = progressStore.closeSession({ at: tr.at, status: 'skipped' });
        if (r.ok) closed = r.session;
      } else if (tr.to === STAGES.ABORTED) {
        if (progressStore.current()) {
          const r = progressStore.closeSession({ at: tr.at, status: 'interrupted' });
          if (r.ok) closed = r.session;
        }
      } else if (tr.to === STAGES.INIT) {
        if (progressStore.current()) {
          const r = progressStore.closeSession({ at: tr.at, status: 'abandoned' });
          if (r.ok) closed = r.session;
        }
      }
    } catch (e) {
      recordError({ at: tr.at, code: ERROR_CODES.PROGRESS_ERROR, source: 'progress', message: (e && e.message) ? e.message : String(e), ref: 'seq:' + tr.seq });
    }

    // 2) 生成动作（每个子体一份，互不阻塞）
    const actions = [];

    if (LIGHT_SCENE_STAGES.indexOf(tr.to) >= 0) {
      const raw = sceneForStage(tr.to, tr.at);
      if (raw) actions.push({ kind: 'light', method: 'applyScene', scene: focusMod.applyToScene(focusProfile, raw) });
    } else if (tr.to === STAGES.READY || tr.to === STAGES.ABORTED || tr.to === STAGES.INIT) {
      actions.push({ kind: 'light', method: 'clear' });
    }

    const cueKind = cueForTransition(tr);
    if (cueKind) {
      const cue = focusMod.applyToCue(focusProfile, portsMod.createCue(cueKind, { meta: { stage: tr.to, seq: tr.seq } }));
      if (cue.allowed) actions.push({ kind: 'sound', method: 'playCue', cue: cue });
      else actions.push({ kind: 'sound', method: 'playCue', cue: cue, suppressed: true });
    }

    const noticeSpec = noticeForTransition(tr);
    if (noticeSpec) {
      const notice = focusMod.applyToNotice(focusProfile, portsMod.createNotice(noticeSpec.kind, {
        title: noticeSpec.title, body: noticeSpec.body, at: tr.at, meta: { stage: tr.to, seq: tr.seq }
      }));
      if (notice.allowed) actions.push({ kind: 'notification', method: 'send', notice: notice });
      else actions.push({ kind: 'notification', method: 'send', notice: notice, suppressed: true });
    }

    const habitRecs = habitRecordsForTransition(tr, closed, snap);
    for (const rec of habitRecs) actions.push({ kind: 'habit', method: 'add', record: rec });

    // 3) 各端口独立投递
    for (const a of actions) deliver(a, tr, tr.at);
  }

  // ===== 命令（用户 / 规则 / 时钟 → 状态机 → 迁移处理）=====

  function command(event, meta) {
    const r = stateMachine.dispatch(event, meta);
    if (r.ok) onTransition(r.transition);
    return r;
  }

  function prepare(meta) { return command(EVENTS.PREPARE, meta); }
  function start(meta) { return command(EVENTS.START, meta); }
  function pause(meta) { return command(EVENTS.PAUSE, meta); }
  function resume(meta) { return command(EVENTS.RESUME, meta); }
  function skip(meta) { return command(EVENTS.SKIP, meta); }
  function finish(meta) { return command(EVENTS.FINISH, meta); }
  function abort(meta) { return command(EVENTS.ABORT, meta); }
  function fault(meta) { return command(EVENTS.FAULT, meta); }
  function recover(meta) { return command(EVENTS.RECOVER, meta); }
  function reset(meta) { return command(EVENTS.RESET, meta); }

  // 阶段到时：由宿主定时器调用（clock actor）
  function tick(now) {
    const t = now === undefined ? nowFn() : now;
    if (!stateMachine.due(t)) return { ok: false, error: 'NOT_DUE' };
    const r = stateMachine.dispatch(EVENTS.STAGE_TIMEOUT, { at: t, actor: stateMod.ACTORS.CLOCK, reason: 'clock:stage-timeout' });
    if (r.ok) onTransition(r.transition);
    return r;
  }

  // ===== 通知回执链（P7）：发送 → 回执 → ACK =====

  function findNoticeDelivery(noticeId) {
    return deliveries.find(x => x.kind === 'notification' &&
      (x.noticeId === noticeId || (x.noticeIds && x.noticeIds.indexOf(noticeId) >= 0))) || null;
  }

  function onNotificationReceipt(noticeId, receipt) {
    const d = findNoticeDelivery(noticeId);
    if (!d) return { ok: false, error: 'NOT_FOUND' };
    if (d.state === 'acked' || d.state === 'receipted') {
      return { ok: true, already: true, delivery: Object.assign({}, d) };
    }
    if (d.state !== 'dispatched' && d.state !== 'timeout') return { ok: false, error: 'NOT_DISPATCHED' };
    d.state = 'receipted';
    d.receiptAt = nowFn();
    d.receipt = receipt || { delivered: true };
    return { ok: true, delivery: Object.assign({}, d) };
  }

  function acknowledgeNotification(noticeId) {
    const d = findNoticeDelivery(noticeId);
    if (!d) return { ok: false, error: 'NOT_FOUND' };
    if (d.state === 'acked') return { ok: true, already: true, delivery: Object.assign({}, d) };
    if (d.state !== 'receipted') return { ok: false, error: 'NOT_RECEIPTED' };
    const res = ports.notification.acknowledge(noticeId);
    if (res && res.ok) {
      d.state = 'acked';
      d.ackedAt = nowFn();
      return { ok: true, delivery: Object.assign({}, d) };
    }
    d.lastError = (res && res.error) || 'ACK_FAILED';
    recordError({ at: nowFn(), code: ERROR_CODES.NOTIFY_ACK_FAILED, source: 'notification', message: 'ACK 失败: ' + d.lastError, ref: d.id });
    return { ok: false, error: d.lastError, delivery: Object.assign({}, d) };
  }

  // 超时扫描：dispatched 超时 → 重试或失败；failed 且在重试次数内 → 再试
  function sweep(now) {
    const t = now === undefined ? nowFn() : now;
    const changed = [];
    for (const d of deliveries) {
      if (d.state === 'dispatched' && d.dispatchedAt !== null && (t - d.dispatchedAt) >= retries.timeoutMs) {
        d.state = 'timeout';
        recordError({
          at: t,
          code: d.kind === 'notification' ? ERROR_CODES.NOTIFY_TIMEOUT : ERROR_CODES.DELIVERY_TIMEOUT,
          source: d.kind, message: '投递超时（' + retries.timeoutMs + 'ms）', ref: d.id
        });
        if (d.attempts < retries.maxAttempts) {
          attemptDelivery(d, t);
        } else {
          d.state = 'failed';
          recordError({ at: t, code: ERROR_CODES.DELIVERY_FAILED, source: d.kind, message: '重试耗尽', ref: d.id });
        }
        changed.push(d);
      } else if (d.state === 'failed' && d.attempts < retries.maxAttempts) {
        attemptDelivery(d, t);
        changed.push(d);
      }
    }
    return changed.map(d => Object.assign({}, d));
  }

  // ===== 设备事件 / 对账（P8）：业务状态不回滚，只对账 =====

  function bindDevice(deviceId, role) {
    const res = ports.deviceRegistry.bind(deviceId, role || 'light');
    if (res && res.ok) ensureDevice(deviceId, role || 'light');
    return res;
  }

  function listDevices() { return ports.deviceRegistry.list(); }

  function ingestDeviceEvent(evt) {
    if (!evt || typeof evt !== 'object') return { ok: false, error: 'INVALID_EVENT' };
    const deviceId = evt.deviceId || lightId();
    const at = evt.at === undefined ? nowFn() : evt.at;
    const key = evt.eventId || (evt.seq !== undefined
      ? (deviceId + ':' + evt.seq)
      : (deviceId + ':' + at + ':' + (evt.kind || evt.type || '')));
    if (Object.prototype.hasOwnProperty.call(seenEvents, key)) {
      return { ok: true, duplicate: true, key: key };
    }
    seenEvents[key] = at;

    const ds = ensureDevice(deviceId, evt.role || 'light');
    ds.lastEventAt = at;
    if (evt.online === false) { ds.online = false; ds.status = 'offline'; }
    if (evt.sceneKind !== undefined) ds.reportedSceneKind = evt.sceneKind;

    let record = null;
    if (evt.habitKind || evt.kind === 'habit') {
      const kind = evt.habitKind || evt.habit || 'device_event';
      const added = ports.habitRecord.add({
        kind: kind, at: at, source: recordsMod.SOURCES.DEVICE,
        deviceId: deviceId, eventId: key, note: evt.note || '', taskId: evt.taskId || null
      });
      record = added ? { id: added.id, kind: added.kind, status: added.status, confirmed: added.confirmed } : null;
    }
    return { ok: true, duplicate: false, key: key, record: record };
  }

  function expectedSceneKind() {
    const st = stateMachine.getStage();
    if (st === STAGES.FOCUS) return 'workFocus';
    if (st === STAGES.PAUSE) return 'pause';
    if (st === STAGES.SHORT_BREAK || st === STAGES.LONG_BREAK) return 'break';
    if (st === STAGES.DONE) return 'complete';
    if (st === STAGES.EXCEPTION) return 'alert';
    return null;
  }

  // reconcileDevice({ deviceId?, reportedSceneKind?, online? })
  //   预期场景 vs 设备上报不一致 → 记 DEVICE_CONFLICT 并重新派发当前场景；
  //   设备离线 → 记 DEVICE_OFFLINE；**均不改领域状态**（阶段不回滚）。
  function reconcileDevice(opts2) {
    const r = opts2 || {};
    const id = r.deviceId || lightId();
    const ds = ensureDevice(id, 'light');
    const expected = expectedSceneKind();
    const reported = r.reportedSceneKind === undefined ? null : r.reportedSceneKind;
    if (reported === expected) {
      return { ok: true, conflict: false, reapplied: false, expected: expected };
    }
    const at = nowFn();
    recordError({ at: at, code: ERROR_CODES.DEVICE_CONFLICT, source: 'device', message: '设备上报场景 ' + reported + ' ≠ 母体预期 ' + expected, ref: id });
    ds.lastError = ERROR_CODES.DEVICE_CONFLICT;
    if (r.online === false) {
      ds.online = false;
      ds.status = 'offline';
      recordError({ at: at, code: ERROR_CODES.DEVICE_OFFLINE, source: 'device', message: '设备离线', ref: id });
      return { ok: true, conflict: true, reapplied: false, expected: expected, error: ERROR_CODES.DEVICE_OFFLINE };
    }
    // 重新派发当前场景（或清除），不动领域状态
    let d;
    const scene = sceneForStage(stateMachine.getStage(), at);
    if (scene) {
      d = deliver({ kind: 'light', method: 'applyScene', scene: focusMod.applyToScene(focusProfile, scene), reason: 'reconcile' }, null, at);
    } else {
      d = deliver({ kind: 'light', method: 'clear', reason: 'reconcile' }, null, at);
    }
    return { ok: true, conflict: true, reapplied: true, expected: expected, delivery: Object.assign({}, d) };
  }

  // ===== 专注力档位（P9）：只改表达，不改计时 / 记录 / 进度 =====

  function setFocusLevel(level) {
    focusProfile = focusMod.getFocusProfile(level);
    return focusProfile;
  }

  function focusProfileOf() { return focusProfile; }

  function viewOptions() { return focusMod.recordViewOptions(focusProfile); }

  // ===== 查询 =====

  function getDeliveries(filter) {
    const f = filter || {};
    return deliveries
      .filter(d => {
        if (f.kind !== undefined && d.kind !== f.kind) return false;
        if (f.state !== undefined && d.state !== f.state) return false;
        if (f.seq !== undefined && d.seq !== f.seq) return false;
        return true;
      })
      .map(d => Object.assign({}, d));
  }

  function getErrors() { return errors.map(e => Object.assign({}, e)); }

  function getDeviceState(deviceId) {
    const d = deviceStates[deviceId || lightId()];
    return d ? Object.assign({}, d) : null;
  }

  function deviceStatesCopy() {
    const out = {};
    for (const id of Object.keys(deviceStates)) out[id] = Object.assign({}, deviceStates[id]);
    return out;
  }

  function snapshot(now) {
    const t = now === undefined ? nowFn() : now;
    const dom = stateMachine.snapshot(t);
    const counts = { total: deliveries.length, pending: 0, dispatched: 0, receipted: 0, acked: 0, failed: 0, timeout: 0, suppressed: 0 };
    for (const d of deliveries) {
      if (counts[d.state] !== undefined) counts[d.state] += 1;
    }
    return {
      stage: dom.stage,
      stageLabel: dom.stageLabel,
      remainingMs: dom.remainingMs,
      tomatoCount: dom.tomatoCount,
      plannedTomatoes: dom.plannedTomatoes,
      activeTaskId: dom.activeTaskId,
      focusLevel: focusProfile.level,
      domain: dom,
      dispatch: counts,
      device: deviceStatesCopy()
    };
  }

  function history() { return stateMachine.history(); }

  // ===== 宿主持久化：导出 / 恢复母体领域数据（调度/设备状态为易失，不落盘）=====

  function exportState() {
    return {
      version: 1,
      domain: stateMachine.exportState(),
      records: (ports.habitRecord && typeof ports.habitRecord.exportState === 'function')
        ? ports.habitRecord.exportState() : null,
      progress: (progressStore && typeof progressStore.exportState === 'function')
        ? progressStore.exportState() : null,
      focusLevel: focusProfile.level
    };
  }

  function importState(data) {
    if (!data || typeof data !== 'object') return { ok: false, error: 'BAD_STATE' };
    if (data.version !== 1) return { ok: false, error: 'BAD_VERSION' };
    const sr = stateMachine.importState(data.domain);
    if (!sr || sr.ok === false) return { ok: false, error: 'DOMAIN_' + ((sr && sr.error) || 'IMPORT_FAILED') };
    if (data.records !== null && data.records !== undefined) {
      if (!ports.habitRecord || typeof ports.habitRecord.importState !== 'function') {
        return { ok: false, error: 'RECORD_PORT_NOT_RESTORABLE' };
      }
      const rr = ports.habitRecord.importState(data.records);
      if (!rr || rr.ok === false) return { ok: false, error: 'RECORDS_' + ((rr && rr.error) || 'IMPORT_FAILED') };
    }
    if (data.progress !== null && data.progress !== undefined) {
      if (!progressStore || typeof progressStore.importState !== 'function') {
        return { ok: false, error: 'PROGRESS_NOT_RESTORABLE' };
      }
      const pr = progressStore.importState(data.progress);
      if (!pr || pr.ok === false) return { ok: false, error: 'PROGRESS_' + ((pr && pr.error) || 'IMPORT_FAILED') };
    }
    if (data.focusLevel !== undefined) {
      try { focusProfile = focusMod.getFocusProfile(data.focusLevel); }
      catch (e) { return { ok: false, error: 'BAD_FOCUS_LEVEL' }; }
    }
    return { ok: true };
  }

  return {
    // 状态机与端口
    stateMachine: stateMachine,
    ports: ports,
    progressStore: progressStore,
    // 宿主持久化
    exportState: exportState,
    importState: importState,
    // 命令
    command: command,
    prepare: prepare,
    start: start,
    pause: pause,
    resume: resume,
    skip: skip,
    finish: finish,
    abort: abort,
    fault: fault,
    recover: recover,
    reset: reset,
    tick: tick,
    // 通知回执链
    onNotificationReceipt: onNotificationReceipt,
    acknowledgeNotification: acknowledgeNotification,
    sweep: sweep,
    // 设备 / 对账
    bindDevice: bindDevice,
    listDevices: listDevices,
    ingestDeviceEvent: ingestDeviceEvent,
    reconcileDevice: reconcileDevice,
    // 专注力
    setFocusLevel: setFocusLevel,
    focusProfile: focusProfileOf,
    viewOptions: viewOptions,
    // 策略（扩展规则槽位合并后由宿主调用；只影响后续迁移）
    setPolicy: (policy) => stateMachine.setPolicy(policy),
    // 查询
    getDeliveries: getDeliveries,
    getErrors: getErrors,
    getDeviceState: getDeviceState,
    snapshot: snapshot,
    history: history
  };
}

module.exports = {
  ERROR_CODES,
  DEFAULT_RETRY,
  createMethodMother
};
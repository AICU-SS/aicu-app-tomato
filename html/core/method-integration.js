// core/method-integration.js — 番茄工作法母体 · 标准接入接口 Integration API v1（P11，H37 §14）
//
// 定位：**母体边界外的平台层**（不属于 P10 可跳出的八模块 method-*）。
//   给手机/PC 前端、番茄灯/声音/通知等执行子体、第三方硬件提供一份固定契约：
//   - 只能发合法事件（stage-timeout / fault 只允许时钟/系统发，接入方不可发）
//   - 不能改规则、不能直接改领域状态
//   - 写请求用 clientId + seq 做幂等；token 可选（局域网宿主配置后强制）
//
// 纪律：本模块不碰 HTTP / 文件 / 定时器；由宿主（pc/method-daemon.js）负责传输与持久化。
//   `onChange` 回调只在成功后触发，供宿主写盘 + 广播 SSE。

'use strict';

const stateMod = require('./method-state');

const API_VERSION = 1;

const OPS = Object.freeze({
  EVENT: 'event',
  TASK_ADD: 'task.add',
  TASK_UPDATE: 'task.update',
  FOCUS_SET: 'focus.set',
  NOTICE_RECEIPT: 'notice.receipt',
  NOTICE_ACK: 'notice.ack',
  DEVICE_EVENT: 'device.event',
  DEVICE_RECONCILE: 'device.reconcile',
  DEVICE_BIND: 'device.bind'
});

const OP_LIST = Object.freeze(Object.keys(OPS).map(k => OPS[k]));

// 接入方可发的状态机事件；时钟与系统事件（stage-timeout / fault）不走外部接口
const INTEGRATION_EVENTS = Object.freeze([
  'prepare', 'start', 'pause', 'resume', 'skip', 'finish', 'abort', 'recover', 'reset'
]);

const FORBIDDEN_EVENTS = Object.freeze(['stage-timeout', 'fault']);

const ERRORS = Object.freeze({
  AUTH: 'E_AUTH',
  BAD_REQUEST: 'E_BAD_REQUEST',
  EVENT_UNKNOWN: 'E_EVENT_UNKNOWN',
  EVENT_FORBIDDEN: 'E_EVENT_FORBIDDEN',
  SEQ: 'E_SEQ',
  SEQ_STALE: 'E_SEQ_STALE',
  ARG: 'E_ARG',
  NOT_FOUND: 'E_NOT_FOUND',
  TRANSITION: 'E_TRANSITION',
  INTERNAL: 'E_INTERNAL'
});

function nowOr(fn) {
  return (typeof fn === 'function' ? fn : () => Date.now());
}

function clone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function fail(code, message, extra) {
  return Object.assign({
    ok: false,
    apiVersion: API_VERSION,
    error: { code: code, message: message || code }
  }, extra || {});
}

function ok(op, data, extra) {
  return Object.assign({
    ok: true,
    apiVersion: API_VERSION,
    op: op,
    data: data
  }, extra || {});
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function createIntegrationGateway(opts) {
  const o = opts || {};
  const mother = o.mother;
  if (!mother || typeof mother.command !== 'function') {
    throw new Error('method-integration: 需要 mother（method-coordinator）');
  }
  const nowFn = nowOr(o.now);
  const token = o.token === undefined ? null : (o.token || null);
  const onChange = typeof o.onChange === 'function' ? o.onChange : null;
  const maxCache = Number.isFinite(o.maxCache) ? Math.max(16, o.maxCache) : 512;

  const cache = new Map();       // clientId + seq → 响应快照（重试返回 duplicate:true）
  const lastSeq = new Map();     // clientId → 已接受的最大 seq
  let closed = false;

  function checkToken(value) {
    if (!token) return { ok: true };
    if (typeof value === 'string' && value === token) return { ok: true };
    return fail(ERRORS.AUTH, '缺少或错误的接入令牌');
  }

  function trimCache() {
    while (cache.size > maxCache) {
      const first = cache.keys().next().value;
      cache.delete(first);
    }
  }

  function remember(key, response) {
    cache.set(key, clone(response));
    trimCache();
  }

  function validateEnvelope(req) {
    if (!req || typeof req !== 'object') return fail(ERRORS.BAD_REQUEST, '请求体必须是对象');
    const clientId = req.clientId;
    if (!isNonEmptyString(clientId) || clientId.length > 80) {
      return fail(ERRORS.BAD_REQUEST, 'clientId 必须是非空字符串（≤80）');
    }
    const seq = Number(req.seq);
    if (!Number.isInteger(seq) || seq <= 0) {
      return fail(ERRORS.SEQ, 'seq 必须是正整数');
    }
    return { ok: true, clientId: clientId, seq: seq };
  }

  function execute(req, env) {
    const op = req.op;
    const payload = (req.payload && typeof req.payload === 'object') ? req.payload : req;
    const clientId = env.clientId;

    if (op === OPS.EVENT) {
      const event = payload.event;
      if (!isNonEmptyString(event)) return fail(ERRORS.BAD_REQUEST, 'event 必须是非空字符串');
      if (FORBIDDEN_EVENTS.indexOf(event) >= 0) {
        return fail(ERRORS.EVENT_FORBIDDEN, '事件 ' + event + ' 只能由宿主时钟/系统触发', { event: event });
      }
      if (INTEGRATION_EVENTS.indexOf(event) < 0 || stateMod.EVENT_LIST.indexOf(event) < 0) {
        return fail(ERRORS.EVENT_UNKNOWN, '未知事件: ' + event, { event: event });
      }
      const reason = isNonEmptyString(payload.reason)
        ? payload.reason.trim().slice(0, 200)
        : ('api:' + clientId + ':' + event);
      const meta = {
        at: nowFn(),
        actor: stateMod.ACTORS.USER,
        reason: reason,
        payload: { via: 'integration-api', clientId: clientId }
      };
      if (payload.taskId !== undefined && payload.taskId !== null) {
        if (!isNonEmptyString(payload.taskId)) return fail(ERRORS.ARG, 'taskId 必须是非空字符串');
        meta.taskId = payload.taskId;
      }
      if (payload.plannedTomatoes !== undefined) {
        const n = Number(payload.plannedTomatoes);
        if (!Number.isFinite(n) || n < 0) return fail(ERRORS.ARG, 'plannedTomatoes 必须是 >=0 的数');
        meta.plannedTomatoes = n;
      }
      let res;
      try {
        res = mother.command(event, meta);
      } catch (e) {
        return fail(ERRORS.INTERNAL, (e && e.message) ? e.message : String(e));
      }
      if (!res || res.ok !== true) {
        return fail(ERRORS.TRANSITION, '当前阶段不允许事件 ' + event, {
          event: event,
          from: res && res.from,
          detail: res && res.error
        });
      }
      return ok(op, {
        transition: res.transition,
        snapshot: mother.snapshot(nowFn())
      }, { event: event });
    }

    if (op === OPS.TASK_ADD) {
      const title = payload.title;
      if (!isNonEmptyString(title) || title.length > 200) {
        return fail(ERRORS.ARG, 'title 必须是非空字符串（≤200）');
      }
      const planned = payload.plannedTomatoes === undefined ? 1 : Number(payload.plannedTomatoes);
      if (!Number.isFinite(planned) || planned < 0) return fail(ERRORS.ARG, 'plannedTomatoes 必须是 >=0 的数');
      const task = mother.progressStore.addTask({ title: title.trim(), plannedTomatoes: planned });
      return ok(op, { task: task });
    }

    if (op === OPS.TASK_UPDATE) {
      const id = payload.id;
      if (!isNonEmptyString(id)) return fail(ERRORS.ARG, 'id 必须是非空字符串');
      if (!payload.patch || typeof payload.patch !== 'object') return fail(ERRORS.ARG, 'patch 必须是对象');
      const res = mother.progressStore.updateTask(id, payload.patch);
      if (!res || res.ok !== true) return fail(ERRORS.NOT_FOUND, '任务不存在: ' + id);
      return ok(op, { task: res.task });
    }

    if (op === OPS.FOCUS_SET) {
      const level = Number(payload.level);
      if (!Number.isInteger(level) || level < 0 || level > 2) {
        return fail(ERRORS.ARG, 'focus level 必须是 0 / 1 / 2');
      }
      let profile;
      try {
        profile = mother.setFocusLevel(level);
      } catch (e) {
        return fail(ERRORS.ARG, (e && e.message) ? e.message : String(e));
      }
      return ok(op, { focusProfile: profile || mother.focusProfile() });
    }

    if (op === OPS.NOTICE_RECEIPT) {
      if (!isNonEmptyString(payload.noticeId)) return fail(ERRORS.ARG, 'noticeId 必须是非空字符串');
      const res = mother.onNotificationReceipt(payload.noticeId, payload.receipt);
      if (!res || res.ok !== true) return fail(ERRORS.NOT_FOUND, '通知投递不存在: ' + payload.noticeId);
      return ok(op, res);
    }

    if (op === OPS.NOTICE_ACK) {
      if (!isNonEmptyString(payload.noticeId)) return fail(ERRORS.ARG, 'noticeId 必须是非空字符串');
      const res = mother.acknowledgeNotification(payload.noticeId);
      if (!res || res.ok !== true) return fail(ERRORS.NOT_FOUND, '通知投递不存在: ' + payload.noticeId);
      return ok(op, res);
    }

    if (op === OPS.DEVICE_EVENT) {
      const src = (payload.event && typeof payload.event === 'object') ? payload.event : payload;
      const evt = Object.assign({}, src, { at: nowFn() }); // 设备事件时间以宿主时钟为准
      const res = mother.ingestDeviceEvent(evt);
      if (!res || res.ok !== true) return fail(ERRORS.ARG, (res && res.error) || '设备事件不合法');
      return ok(op, res);
    }

    if (op === OPS.DEVICE_RECONCILE) {
      const res = mother.reconcileDevice(payload);
      if (!res || res.ok !== true) return fail(ERRORS.ARG, (res && res.error) || '对账参数不合法');
      return ok(op, res);
    }

    if (op === OPS.DEVICE_BIND) {
      if (!isNonEmptyString(payload.deviceId)) return fail(ERRORS.ARG, 'deviceId 必须是非空字符串');
      const role = isNonEmptyString(payload.role) ? payload.role : 'light';
      const res = mother.bindDevice(payload.deviceId, role);
      if (!res || res.ok !== true) return fail(ERRORS.ARG, (res && res.error) || '设备绑定失败');
      return ok(op, res);
    }

    return fail(ERRORS.BAD_REQUEST, '未知操作: ' + String(op));
  }

  // 统一写入口：鉴权 → 包络校验 → 幂等/seq → 执行 → 回调
  function handleOp(req) {
    if (closed) return fail(ERRORS.INTERNAL, 'gateway 已关闭');
    const auth = checkToken(req && req.token);
    if (!auth.ok) return auth;
    const env = validateEnvelope(req);
    if (!env.ok) return env;
    if (!req.op || OP_LIST.indexOf(req.op) < 0) {
      return fail(ERRORS.BAD_REQUEST, '未知操作: ' + String(req.op));
    }
    // 明显不合法的入参在消耗 seq 前拒绝，客户端可修正后用同一个 seq 重发
    if (req.op === OPS.EVENT) {
      const p = (req.payload && typeof req.payload === 'object') ? req.payload : req;
      const event = p.event;
      if (!isNonEmptyString(event)) return fail(ERRORS.BAD_REQUEST, 'event 必须是非空字符串');
      if (FORBIDDEN_EVENTS.indexOf(event) >= 0) {
        return fail(ERRORS.EVENT_FORBIDDEN, '事件 ' + event + ' 只能由宿主时钟/系统触发', { event: event });
      }
      if (INTEGRATION_EVENTS.indexOf(event) < 0 || stateMod.EVENT_LIST.indexOf(event) < 0) {
        return fail(ERRORS.EVENT_UNKNOWN, '未知事件: ' + event, { event: event });
      }
    }
    const key = env.clientId + '\u0000' + env.seq;
    if (cache.has(key)) {
      const prev = clone(cache.get(key));
      prev.duplicate = true;
      return prev;
    }
    const last = lastSeq.get(env.clientId);
    if (last !== undefined && env.seq <= last) {
      return fail(ERRORS.SEQ_STALE, 'seq 已过期：client ' + env.clientId + ' 已接受 seq=' + last, {
        clientId: env.clientId,
        seq: env.seq
      });
    }
    lastSeq.set(env.clientId, env.seq);

    let response;
    try {
      response = execute(req, env);
    } catch (e) {
      response = fail(ERRORS.INTERNAL, (e && e.message) ? e.message : String(e));
    }
    if (response && response.ok === true) {
      response.duplicate = false;
      response.clientId = env.clientId;
      response.seq = env.seq;
    }
    remember(key, response);

    if (response && response.ok === true && onChange) {
      try { onChange({ op: req.op, result: response, request: { clientId: env.clientId, seq: env.seq } }); }
      catch (e) { /* 监听方异常不改变已落定的领域结果 */ }
    }
    return response;
  }

  function snapshot(at) {
    const t = at === undefined ? nowFn() : at;
    const snap = mother.snapshot(t);
    return Object.assign({ apiVersion: API_VERSION, serverTime: nowFn() }, snap);
  }

  function capabilities() {
    return {
      name: 'pomodoro-method',
      apiVersion: API_VERSION,
      events: INTEGRATION_EVENTS.slice(),
      forbiddenEvents: FORBIDDEN_EVENTS.slice(),
      ops: OP_LIST.slice(),
      ports: Object.keys(mother.ports || {})
    };
  }

  return {
    apiVersion: API_VERSION,
    checkToken: checkToken,
    handleOp: handleOp,
    capabilities: capabilities,
    querySnapshot: snapshot,
    queryHistory: () => mother.history(),
    queryDeliveries: (filter) => mother.getDeliveries(filter || {}),
    queryRecords: (filter) => (mother.ports.habitRecord && typeof mother.ports.habitRecord.query === 'function')
      ? mother.ports.habitRecord.query(filter || {}) : [],
    queryGantt: (filter) => mother.ports.progressView.buildGantt(filter || {}),
    queryTasks: (filter) => mother.ports.progressView.queryTasks(filter || {}),
    querySessions: (filter) => mother.ports.progressView.querySessions(filter || {}),
    queryDevices: () => mother.getDeviceState(),
    queryErrors: () => mother.getErrors(),
    close: () => { closed = true; }
  };
}

module.exports = {
  API_VERSION,
  OPS,
  OP_LIST,
  INTEGRATION_EVENTS,
  FORBIDDEN_EVENTS,
  ERRORS,
  createIntegrationGateway
};
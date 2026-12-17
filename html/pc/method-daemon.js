// pc/method-daemon.js — 番茄工作法母体 · PC 局域网宿主（P11，H37 §14）
//
// 定位：一台常驻 PC 上的零依赖 Node 服务，进程内持有母体（method-coordinator）
//   + 宿主计时（method-host createClockDriver 真实定时器）
//   + 文件持久化（method-host createPersistence + 文件存储适配）
//   + 标准接入接口 Integration API（method-integration）
//   + 扩展开发接口 Authoring API（method-authoring）
//   + 同一服务托管 html/web 静态页与 SSE 推送。
//
// 运行：node html/pc/method-daemon.js [--port 8787] [--token 你的令牌]
//   不带 --token 时每次启动随机生成并打印；数据默认写 html/pc/data/（已 gitignore）。

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const stateMod = require('../core/method-state');
const coordMod = require('../core/method-coordinator');
const mockMod = require('../core/method-mock');
const hostMod = require('../core/method-host');
const integrationMod = require('../core/method-integration');
const authoringMod = require('../core/method-authoring');

const HTML_ROOT = path.resolve(__dirname, '..');
const WEB_ROOT = path.join(HTML_ROOT, 'web');
const DEFAULT_DATA_DIR = path.join(__dirname, 'data');

const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
});

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeFileAtomic(filePath, text) {
  ensureDir(path.dirname(filePath));
  const tmp = filePath + '.tmp-' + process.pid + '-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, filePath);
}

function createFileStorage(filePath) {
  ensureDir(path.dirname(filePath));
  return {
    getItem: () => (fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null),
    setItem: (key, value) => { writeFileAtomic(filePath, String(value)); },
    removeItem: () => { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); }
  };
}

function readJsonFile(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readJsonBody(req, limit) {
  const max = limit || 128 * 1024;
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > max) {
        done = true;
        resolve({ ok: false, code: 'BODY_TOO_LARGE' });
        try { req.destroy(); } catch (e) { /* ignore */ }
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      if (!chunks.length) return resolve({ ok: true, value: {} });
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const value = JSON.parse(text);
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          return resolve({ ok: false, code: 'BODY_NOT_OBJECT' });
        }
        resolve({ ok: true, value: value });
      } catch (e) {
        resolve({ ok: false, code: 'BAD_JSON' });
      }
    });
    req.on('error', () => {
      if (done) return;
      done = true;
      resolve({ ok: false, code: 'READ_ERROR' });
    });
  });
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function apiError(res, status, code, message, extra) {
  sendJson(res, status, Object.assign({
    ok: false,
    apiVersion: integrationMod.API_VERSION,
    error: { code: code, message: message || code }
  }, extra || {}));
}

function apiOk(res, data, extra) {
  sendJson(res, 200, Object.assign({
    ok: true,
    apiVersion: integrationMod.API_VERSION,
    data: data
  }, extra || {}));
}

function statusForErrorCode(code) {
  if (code === 'E_AUTH') return 401;
  if (code === 'E_TRANSITION') return 409;
  if (code === 'E_NOT_FOUND') return 404;
  if (code === 'E_INTERNAL') return 500;
  return 400;
}

function requestToken(req, url) {
  const x = req.headers['x-aicu-token'];
  if (typeof x === 'string' && x) return x;
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
  const q = url.searchParams.get('token');
  return q || null;
}

function createMethodHostServer(opts) {
  const o = opts || {};
  const nowFn = typeof o.now === 'function' ? o.now : () => Date.now();
  const host = o.host || '0.0.0.0';
  const requestedPort = o.port === undefined ? 8787 : Number(o.port);
  const token = o.token === undefined ? crypto.randomBytes(8).toString('hex') : (o.token || null);
  const dataDir = o.dataDir || DEFAULT_DATA_DIR;
  const dataFile = o.dataFile || path.join(dataDir, 'method-state.json');
  const extensionsFile = o.extensionsFile || path.join(dataDir, 'method-extensions.json');
  const basePolicy = stateMod.normalizePolicy(o.policy);
  const baseFocusLevel = o.focusLevel === undefined ? 0 : Number(o.focusLevel);
  const warnings = [];

  // ===== 扩展库（先加载，再建母体，保证策略/端口包装一开始就生效）=====
  const extensions = authoringMod.createExtensionHost({ now: nowFn, maxTrace: o.maxTrace });
  try {
    const store = readJsonFile(extensionsFile);
    if (store) {
      const res = extensions.importStore(store);
      if (!res.ok) warnings.push('extensions: ' + (res.errors && res.errors[0] ? res.errors[0].message : 'IMPORT_FAILED'));
    }
  } catch (e) {
    warnings.push('extensions: ' + ((e && e.message) || String(e)));
  }

  const extFocus0 = extensions.resolveFocusLevel();
  const initialPolicy = extensions.resolvePolicy(basePolicy);
  let extFocusApplied = extFocus0;

  const lightInner = o.lightPort || mockMod.createMockLightPort({ now: nowFn });
  const notifyInner = o.notificationPort || mockMod.createMockNotificationPort({ now: nowFn });
  const lightPort = authoringMod.wrapLightPort(lightInner, extensions);
  const notificationPort = authoringMod.wrapNotificationPort(notifyInner, extensions);

  const mother = coordMod.createMethodMother({
    now: nowFn,
    policy: initialPolicy,
    plannedTomatoes: o.plannedTomatoes,
    focusLevel: extFocus0 === null ? baseFocusLevel : extFocus0,
    retries: o.retries,
    ports: {
      light: lightPort,
      notification: notificationPort
    }
  });

  // ===== 持久化 =====
  const storage = createFileStorage(dataFile);
  const persistence = hostMod.createPersistence({ mother: mother, storage: storage, key: hostMod.DEFAULT_STORAGE_KEY });
  let restored = false;
  if (fs.existsSync(dataFile)) {
    let loadRes;
    try { loadRes = persistence.load(); }
    catch (e) { loadRes = { ok: false, error: 'LOAD_THROW', message: e && e.message }; }
    if (loadRes && loadRes.ok) {
      restored = true;
      // 恢复后重新套用当前生效扩展的策略/专注力（避免持久化里留下已卸载扩展的旧策略）
      mother.setPolicy(extensions.resolvePolicy(basePolicy));
      const fl = extensions.resolveFocusLevel();
      if (fl !== null) mother.setFocusLevel(fl);
      if (fl !== null) extFocusApplied = fl;
    } else if (loadRes && loadRes.error !== 'EMPTY') {
      warnings.push('state: ' + (loadRes.error || 'LOAD_FAILED'));
    }
  }

  // 扩展变化时把槽位重新套到运行中的母体
  function applyExtensions() {
    const merged = extensions.resolvePolicy(basePolicy);
    mother.setPolicy(merged);
    const fl = extensions.resolveFocusLevel();
    if (fl !== null) {
      mother.setFocusLevel(fl);
      extFocusApplied = fl;
    } else if (extFocusApplied !== null) {
      mother.setFocusLevel(baseFocusLevel);
      extFocusApplied = null;
    }
    return { policy: merged, focusLevel: mother.focusProfile().level };
  }

  // ===== 调度：持久化 + SSE 广播 + 扩展钩子 =====
  const sseClients = new Set();
  let driver = null;
  let server = null;
  let started = false;
  let stopHeartbeat = null;

  function buildStateEvent(info) {
    return {
      type: 'state',
      at: nowFn(),
      op: info && info.op ? info.op : null,
      seq: mother.snapshot(nowFn()).seq,
      snapshot: gateway ? gateway.querySnapshot() : null,
      extensions: extensions.active()
    };
  }

  function broadcast(eventName, payload) {
    if (!sseClients.size) return;
    const frame = 'event: ' + eventName + '\ndata: ' + JSON.stringify(payload) + '\n\n';
    for (const client of Array.from(sseClients)) {
      try { client.write(frame); }
      catch (e) { sseClients.delete(client); }
    }
  }

  function afterChange(info) {
    const saveRes = persistence.save();
    const tr = info && info.result && info.result.data && info.result.data.transition;
    if (tr) {
      extensions.emitHook('onTransition', tr);
      try {
        const deliveries = mother.getDeliveries({ seq: tr.seq });
        for (const d of deliveries) {
          extensions.emitHook('onDeliver', d);
          if (d.kind === 'habit' && d.record) extensions.emitHook('onRecord', d.record);
        }
      } catch (e) { /* 钩子观察失败不影响状态 */ }
    } else if (info && info.op === 'device.event') {
      extensions.emitHook('onDeviceEvent', info.result.data || {});
    }
    if (driver) {
      try { driver.reschedule(); } catch (e) { warnings.push('driver: ' + ((e && e.message) || String(e))); }
    }
    broadcast('state', Object.assign(buildStateEvent(info), {
      saved: !!(saveRes && saveRes.ok)
    }));
    return saveRes;
  }

  const gateway = integrationMod.createIntegrationGateway({
    mother: mother,
    now: nowFn,
    token: token,
    onChange: afterChange
  });

  // ===== 宿主计时驱动（真实定时器；包一层时钟 tick/sweep 以写盘+广播）=====
  const driverMother = {
    stateMachine: mother.stateMachine,
    tick: (at) => {
      const r = mother.tick(at);
      if (r && r.ok) afterChange({ op: 'clock.tick', result: { ok: true, data: { transition: r.transition } } });
      return r;
    },
    sweep: (at) => {
      const changed = mother.sweep(at);
      if (changed && changed.length) afterChange({ op: 'clock.sweep', result: { ok: true, data: changed } });
      return changed;
    }
  };
  driver = hostMod.createClockDriver({
    mother: driverMother,
    now: nowFn,
    schedule: o.schedule || ((fn, ms) => setTimeout(fn, ms)),
    cancel: o.cancel || ((h) => clearTimeout(h)),
    sweepEveryMs: o.sweepEveryMs === undefined ? 5000 : o.sweepEveryMs
  });

  function saveExtensionStore() {
    try {
      writeFileAtomic(extensionsFile, JSON.stringify(extensions.exportStore(), null, 2));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: { code: 'E_STORAGE', message: (e && e.message) || String(e) } };
    }
  }

  function withExtensionMutation(fn) {
    const prevStore = extensions.exportStore();
    const res = fn();
    if (!res || res.ok !== true) return res;
    const saved = saveExtensionStore();
    if (!saved.ok) {
      extensions.importStore(prevStore);
      return saved;
    }
    applyExtensions();
    persistence.save();
    if (driver) { try { driver.reschedule(); } catch (e) { /* ignore */ } }
    broadcast('state', buildStateEvent({ op: 'extensions' }));
    return res;
  }

  function finishOp(res, httpRes) {
    if (res && res.ok) return sendJson(httpRes, 200, res);
    return sendJson(httpRes, statusForErrorCode(res && res.error && res.error.code), res);
  }

  function runGatewayOp(body, httpReq, httpRes) {
    body.token = requestToken(httpReq, new URL(httpReq.url, 'http://localhost'));
    if (body.op === integrationMod.OPS.EVENT && typeof body.event === 'string') {
      extensions.emitHook('beforeCommand', {
        op: 'event', event: body.event, clientId: body.clientId, seq: body.seq
      });
    } else if (body.payload && body.payload.event) {
      extensions.emitHook('beforeCommand', {
        op: body.op, event: body.payload.event, clientId: body.clientId, seq: body.seq
      });
    }
    const res = gateway.handleOp(body);
    finishOp(res, httpRes);
  }

  function serveStatic(req, res, url) {
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); }
    catch (e) { res.writeHead(400); res.end('bad path'); return; }
    if (pathname === '/') pathname = '/index.html';
    let base;
    let rel;
    if (pathname.indexOf('/apps/') === 0) {
      base = path.join(HTML_ROOT, 'apps');
      rel = pathname.slice('/apps/'.length);
    } else {
      base = WEB_ROOT;
      rel = pathname.slice(1);
    }
    const filePath = path.resolve(base, rel);
    const relCheck = path.relative(base, filePath);
    if (relCheck.indexOf('..') === 0 || path.isAbsolute(relCheck)) {
      res.writeHead(403); res.end('forbidden'); return;
    }
    const ext = path.extname(filePath).toLowerCase();
    if (!MIME[ext]) { res.writeHead(404); res.end('not found'); return; }
    fs.stat(filePath, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, {
        'Content-Type': MIME[ext],
        'Content-Length': st.size,
        'Cache-Control': ext === '.html' ? 'no-store' : 'no-cache'
      });
      fs.createReadStream(filePath).pipe(res);
    });
  }

  function handleSse(req, res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write('retry: 2000\n\n');
    sseClients.add(res);
    res.write('event: state\ndata: ' + JSON.stringify(Object.assign(buildStateEvent({ op: 'stream.open' }), { saved: true })) + '\n\n');
    req.on('close', () => { sseClients.delete(res); });
  }

  async function handleApi(req, res, url) {
    const auth = gateway.checkToken(requestToken(req, url));
    if (!auth.ok) return apiError(res, 401, 'E_AUTH', '缺少或错误的接入令牌');

    const pathname = url.pathname;
    const method = req.method || 'GET';

    if (method === 'GET') {
      if (pathname === '/api/info') {
        return apiOk(res, Object.assign({}, gateway.capabilities(), {
          authoring: {
            schemaVersion: authoringMod.SCHEMA_VERSION,
            kind: authoringMod.KIND_RULES,
            hooks: authoringMod.HOOK_NAMES.slice(),
            slugs: {
              sceneKinds: Object.keys(require('../core/method-ports').SCENE_DEFAULTS),
              noticeKinds: Object.values(require('../core/method-ports').NOTICE_KINDS)
            },
            pulses: authoringMod.ALLOWED_PULSES.slice(),
            priorities: authoringMod.ALLOWED_PRIORITIES.slice()
          },
          persistence: { dataFile: dataFile, restored: restored },
          extensions: extensions.list()
        }));
      }
      if (pathname === '/api/snapshot') return apiOk(res, gateway.querySnapshot());
      if (pathname === '/api/history') return apiOk(res, gateway.queryHistory());
      if (pathname === '/api/deliveries') {
        const filter = {};
        if (url.searchParams.get('kind')) filter.kind = url.searchParams.get('kind');
        if (url.searchParams.get('state')) filter.state = url.searchParams.get('state');
        if (url.searchParams.get('seq')) filter.seq = Number(url.searchParams.get('seq'));
        return apiOk(res, gateway.queryDeliveries(filter));
      }
      if (pathname === '/api/records') {
        const filter = {};
        if (url.searchParams.get('kind')) filter.kind = url.searchParams.get('kind');
        if (url.searchParams.get('source')) filter.source = url.searchParams.get('source');
        if (url.searchParams.get('status')) filter.status = url.searchParams.get('status');
        return apiOk(res, gateway.queryRecords(filter));
      }
      if (pathname === '/api/gantt') {
        const filter = {};
        if (url.searchParams.get('taskId')) filter.taskId = url.searchParams.get('taskId');
        if (url.searchParams.get('from')) filter.from = Number(url.searchParams.get('from'));
        if (url.searchParams.get('to')) filter.to = Number(url.searchParams.get('to'));
        return apiOk(res, gateway.queryGantt(filter));
      }
      if (pathname === '/api/tasks') {
        const filter = {};
        if (url.searchParams.get('status')) filter.status = url.searchParams.get('status');
        return apiOk(res, gateway.queryTasks(filter));
      }
      if (pathname === '/api/sessions') {
        const filter = {};
        if (url.searchParams.get('taskId')) filter.taskId = url.searchParams.get('taskId');
        return apiOk(res, gateway.querySessions(filter));
      }
      if (pathname === '/api/devices') return apiOk(res, gateway.queryDevices());
      if (pathname === '/api/errors') return apiOk(res, gateway.queryErrors());
      if (pathname === '/api/extensions') {
        return apiOk(res, { extensions: extensions.list(), active: extensions.active() });
      }
      if (pathname === '/api/extensions/trace') return apiOk(res, extensions.getTrace());
      if (pathname === '/api/stream') return handleSse(req, res);
      return apiError(res, 404, 'E_NOT_FOUND', '未知接口: ' + method + ' ' + pathname);
    }

    if (method === 'POST') {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) return apiError(res, 400, 'E_BAD_REQUEST', '请求体不合法: ' + parsed.code);
      const body = parsed.value;

      if (pathname === '/api/events') {
        return runGatewayOp({
          clientId: body.clientId,
          seq: body.seq,
          op: integrationMod.OPS.EVENT,
          event: body.event,
          payload: {
            event: body.event,
            taskId: body.taskId,
            reason: body.reason,
            plannedTomatoes: body.plannedTomatoes
          }
        }, req, res);
      }
      if (pathname === '/api/ops') {
        return runGatewayOp({
          clientId: body.clientId,
          seq: body.seq,
          op: body.op,
          payload: body.payload
        }, req, res);
      }
      if (pathname === '/api/tasks') {
        if (body.id) {
          return runGatewayOp({
            clientId: body.clientId, seq: body.seq, op: integrationMod.OPS.TASK_UPDATE,
            payload: { id: body.id, patch: body.patch || {} }
          }, req, res);
        }
        return runGatewayOp({
          clientId: body.clientId, seq: body.seq, op: integrationMod.OPS.TASK_ADD,
          payload: { title: body.title, plannedTomatoes: body.plannedTomatoes }
        }, req, res);
      }
      if (pathname === '/api/focus') {
        return runGatewayOp({
          clientId: body.clientId, seq: body.seq, op: integrationMod.OPS.FOCUS_SET,
          payload: { level: body.level }
        }, req, res);
      }
      if (pathname === '/api/notifications/receipt') {
        return runGatewayOp({
          clientId: body.clientId, seq: body.seq, op: integrationMod.OPS.NOTICE_RECEIPT,
          payload: { noticeId: body.noticeId, receipt: body.receipt }
        }, req, res);
      }
      if (pathname === '/api/notifications/ack') {
        return runGatewayOp({
          clientId: body.clientId, seq: body.seq, op: integrationMod.OPS.NOTICE_ACK,
          payload: { noticeId: body.noticeId }
        }, req, res);
      }
      if (pathname === '/api/device/event') {
        return runGatewayOp({
          clientId: body.clientId, seq: body.seq, op: integrationMod.OPS.DEVICE_EVENT,
          payload: { event: body.event || body }
        }, req, res);
      }
      if (pathname === '/api/device/reconcile') {
        return runGatewayOp({
          clientId: body.clientId, seq: body.seq, op: integrationMod.OPS.DEVICE_RECONCILE,
          payload: body.params || body
        }, req, res);
      }
      if (pathname === '/api/device/bind') {
        return runGatewayOp({
          clientId: body.clientId, seq: body.seq, op: integrationMod.OPS.DEVICE_BIND,
          payload: { deviceId: body.deviceId, role: body.role }
        }, req, res);
      }

      if (pathname === '/api/extensions/validate') {
        if (!body.manifest) return apiError(res, 400, 'E_BAD_REQUEST', '缺少 manifest');
        const v = extensions.validate(body.manifest);
        return apiOk(res, v);
      }
      if (pathname === '/api/extensions/install') {
        if (!body.manifest) return apiError(res, 400, 'E_BAD_REQUEST', '缺少 manifest');
        const r = withExtensionMutation(() => extensions.install(body.manifest));
        if (!r.ok) {
          if (r.errors) return apiError(res, 400, 'E_VALIDATION', '扩展校验失败', { errors: r.errors });
          return sendJson(res, statusForErrorCode(r.error && r.error.code), Object.assign({ ok: false, apiVersion: integrationMod.API_VERSION }, r));
        }
        return apiOk(res, r);
      }
      if (pathname === '/api/extensions/enable' || pathname === '/api/extensions/disable' || pathname === '/api/extensions/uninstall') {
        if (typeof body.id !== 'string' || !body.id) return apiError(res, 400, 'E_BAD_REQUEST', '缺少扩展 id');
        let r;
        if (pathname.endsWith('/enable')) r = withExtensionMutation(() => extensions.enable(body.id));
        else if (pathname.endsWith('/disable')) r = withExtensionMutation(() => extensions.disable(body.id));
        else r = withExtensionMutation(() => extensions.uninstall(body.id));
        if (!r.ok) {
          const code = (r.error && r.error.code) || 'E_INTERNAL';
          return apiError(res, statusForErrorCode(code), code, (r.error && r.error.message) || code);
        }
        return apiOk(res, r);
      }
      return apiError(res, 404, 'E_NOT_FOUND', '未知接口: POST ' + pathname);
    }

    return apiError(res, 405, 'E_BAD_REQUEST', '不支持的方法: ' + method);
  }

  async function handleRequest(req, res) {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/ping') {
        return sendJson(res, 200, {
          ok: true,
          name: 'pomodoro-method',
          apiVersion: integrationMod.API_VERSION,
          at: nowFn()
        });
      }
      if (url.pathname.indexOf('/api/') === 0) return await handleApi(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405); res.end('method not allowed'); return;
      }
      return serveStatic(req, res, url);
    } catch (e) {
      if (!res.headersSent) return apiError(res, 500, 'E_INTERNAL', (e && e.message) || String(e));
      try { res.end(); } catch (e2) { /* ignore */ }
    }
  }

  function start() {
    if (started) {
      const addr = server && server.address();
      const actualPort = addr && typeof addr === 'object' ? addr.port : requestedPort;
      return Promise.resolve({ port: actualPort, host: host, url: 'http://127.0.0.1:' + actualPort, token: token });
    }
    return new Promise((resolve, reject) => {
      server = http.createServer(handleRequest);
      server.once('error', reject);
      server.listen(requestedPort, host, () => {
        started = true;
        if (o.autoClock !== false) driver.start();
        const addr = server.address();
        const actualPort = addr && typeof addr === 'object' ? addr.port : requestedPort;
        const hb = setInterval(() => {
          for (const c of Array.from(sseClients)) {
            try { c.write(': ping\n\n'); }
            catch (e) { sseClients.delete(c); }
          }
        }, 15000);
        if (typeof hb.unref === 'function') hb.unref();
        stopHeartbeat = () => clearInterval(hb);
        resolve({ port: actualPort, host: host, url: 'http://127.0.0.1:' + actualPort, token: token });
      });
    });
  }

  function stop() {
    return new Promise((resolve) => {
      try { driver.stop(); } catch (e) { /* ignore */ }
      if (stopHeartbeat) { stopHeartbeat(); stopHeartbeat = null; }
      for (const c of Array.from(sseClients)) {
        try { c.end(); } catch (e) { /* ignore */ }
      }
      sseClients.clear();
      if (!server) { started = false; return resolve({ ok: true }); }
      const s = server;
      server = null;
      const done = () => { started = false; resolve({ ok: true }); };
      s.close(done);
      if (typeof s.closeAllConnections === 'function') {
        try { s.closeAllConnections(); } catch (e) { /* ignore */ }
      } else {
        setTimeout(done, 50);
      }
    });
  }

  function lanUrls() {
    const urls = [];
    const actualPort = server && server.address() && typeof server.address() === 'object'
      ? server.address().port : requestedPort;
    const ifaces = os.networkInterfaces();
    for (const name of Object.keys(ifaces)) {
      for (const ni of (ifaces[name] || [])) {
        if (ni && ni.family === 'IPv4' && !ni.internal) urls.push('http://' + ni.address + ':' + actualPort);
      }
    }
    return urls;
  }

  return {
    apiVersion: integrationMod.API_VERSION,
    start: start,
    stop: stop,
    lanUrls: lanUrls,
    mother: mother,
    driver: driver,
    persistence: persistence,
    gateway: gateway,
    extensions: extensions,
    token: token,
    dataFile: dataFile,
    extensionsFile: extensionsFile,
    warnings: warnings,
    restored: () => restored,
    applyExtensions: applyExtensions,
    getStatus: () => ({
      started: started,
      tokenRequired: !!token,
      host: host,
      restored: restored,
      warnings: warnings.slice(),
      driver: driver.status(),
      extensions: extensions.list()
    })
  };
}

// ===== CLI =====

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port' && argv[i + 1]) { out.port = Number(argv[++i]); continue; }
    if (a === '--host' && argv[i + 1]) { out.host = argv[++i]; continue; }
    if (a === '--token' && argv[i + 1]) { out.token = argv[++i]; continue; }
    if (a === '--data-dir' && argv[i + 1]) { out.dataDir = path.resolve(argv[++i]); continue; }
  }
  return out;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  if (process.env.PORT && args.port === undefined) args.port = Number(process.env.PORT);
  if (process.env.AICU_TOKEN && args.token === undefined) args.token = process.env.AICU_TOKEN;
  const host = createMethodHostServer(args);
  host.start().then((info) => {
    console.log('[method-daemon] 番茄工作法母体已启动（局域网宿主）');
    console.log('  本机: ' + info.url);
    for (const u of host.lanUrls()) console.log('  局域网: ' + u);
    console.log('  接入令牌: ' + (info.token || '(未启用)'));
    console.log('  持久化: ' + host.dataFile);
    console.log('  控制台: ' + info.url + '/method-api.html?token=' + encodeURIComponent(info.token || ''));
    if (host.warnings.length) console.log('  启动告警: ' + host.warnings.join('；'));
  }).catch((e) => {
    console.error('[method-daemon] 启动失败: ' + ((e && e.message) || String(e)));
    process.exitCode = 1;
  });
  const shutdown = () => {
    host.stop().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = {
  createFileStorage: createFileStorage,
  writeFileAtomic: writeFileAtomic,
  createMethodHostServer: createMethodHostServer
};
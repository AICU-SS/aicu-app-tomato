// pc/proc-daemon.js — AICU-SS 番茄灯 PC 侧 · proc 常驻守护 + 每 proc 一个独立进程（M8 S-B）
//
// 设计依据：doc/AICU-SS-番茄灯PC侧proc进程与双proc架构-2026-10-21.md §6
//
// 组成：
//   1) transport 可插拔（mock-replay 默认零硬件；serial/wifi/ble 经注入 reader 接入，S-D 承接）
//   2) proc 进程组：每逻辑 proc 一个 child_process（崩溃指数退避重启，os_pid 落日志）
//   3) 每 proc 独立封印：收流 → normalizeProcEvent 防御校验 → 进该 proc 见证链（复用 core/witness-store）
//      + 主进程内独立「校验链（verifier）」同源对拍（双封印一致性自检）
//   4) 本地 SSE 只读推送（零外部依赖，内置 http；WS 可经 serverFactory 注入）
//
// 这是 PC 中间件（非 core/），允许使用 node 内置 child_process / http / fs，零外部依赖。
// 铁律：所有副作用（spawn / 定时器 / storage / server / 时钟）均可注入 → node 单测零真实进程、零端口。
//
// 双流水线对拍说明（对应设计 §4「双封印对拍」）：
//   每个 proc 有两条独立封印链 ——
//     A = worker 子进程封印链（真实进程形式，PC 侧落地）
//     B = 主进程 verifier 链（同源独立重封，自检 A 是否偏离）
//   两条链喂同一流、各自 append-only，crossCheck 断言两者逐条一致且均 verify ok。
//   更强一层：同一录制流喂两个独立 daemon 实例，各 proc 的 A 链应逐字节相等（测试 D 覆盖）。

'use strict';

const path = require('path');
const fs = require('fs');
const http = require('http');
const { PROCS, normalizeProcEvent } = require('../core/proc-model');
const { createWitnessStore } = require('../core/witness-store');
const { createWriteArbiter } = require('../core/write-arbiter');

const DEFAULT_BACKOFF_BASE_MS = 100;
const DEFAULT_BACKOFF_CAP_MS = 5000;
const DEFAULT_MAX_RESTART = 10;

// ===== 注入兜底 =====
function _defaultNow() { return Date.now(); }
function _defaultSetTimeout(fn, ms) { return setTimeout(fn, ms); }
function _defaultClearTimeout(id) { clearTimeout(id); }
function _noop() {}

// ===== 文件存储（真实 worker / 真实 verifier 共用，按 procId 分文件） =====
function fileStorage(p) {
  return {
    getItem() { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; } },
    setItem(_k, v) {
      try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v, 'utf8'); }
      catch (e) { /* 落盘失败不致命 */ }
    }
  };
}

// ===== 真实 child_process 拉起 worker（默认 spawnFn） =====
function realSpawn(procId, storePath, logger) {
  const workerPath = path.join(__dirname, 'proc-worker.js');
  const child = require('child_process').spawn(
    process.execPath, [workerPath, procId, storePath],
    { stdio: ['pipe', 'pipe', 'pipe', 'ipc'] }
  );
  const onSealCbs = [];
  const onExitCbs = [];
  if (child.stderr) {
    child.stderr.on('data', d => logger('[proc-worker ' + procId + '] ' + d.toString().trim()));
  }
  child.on('message', m => { if (m && m.type === 'sealed') onSealCbs.forEach(cb => cb(m.entry)); });
  child.on('exit', (code, signal) => onExitCbs.forEach(cb => cb(code, signal)));

  return {
    osPid: child.pid,
    send(env) { if (child.kill && child.connected !== false) { try { child.send(env); } catch (e) {} } },
    onSeal(cb) { onSealCbs.push(cb); },
    onExit(cb) { onExitCbs.push(cb); },
    kill() { try { child.kill(); } catch (e) {} },
    // 跨进程读链：daemon 已知 storePath，直接读文件（无需 IPC 查询）
    getChain() { return createWitnessStore({ storage: fileStorage(storePath) }).all(); },
    verify() { return createWitnessStore({ storage: fileStorage(storePath) }).verify(); }
  };
}

// ===== 默认 SSE 服务（零外部依赖，内置 http） =====
// 读：GET /status（每 proc 快照，契约不变）+ GET /events（SSE 封印广播）+ GET /writer（写权快照）
// 写：POST /claim /renew /release /write —— 多前端协商写权的唯一入口（03 §5 / 02 §10）
//     两个前端同时要写时，只有一个能拿到 token；被拒方收到明确 reason，不静默失败。
function createSSEServer(opts) {
  const o = opts || {};
  const logger = o.logger || _noop;
  const port = (o.port === undefined ? 0 : o.port);
  const statusProvider = (typeof o.statusProvider === 'function') ? o.statusProvider : null;
  const arbiter = o.arbiter || null;
  const MAX_BODY = 8192;
  let server = null;
  const clients = new Set();

  function broadcast(event) {
    const data = 'data: ' + JSON.stringify(event) + '\n\n';
    clients.forEach(res => { try { res.write(data); } catch (e) { clients.delete(res); } });
  }

  // POST 写权通道：{ client, token, ttlMs, expectedSeq } → arbiter.* 的返回值原样回吐
  // 拒绝必须有回执（reason），这是 02 §10.4 第 3 条：不许静默降级成「我以为成功了」。
  function handleWrite(req, res, cors) {
    if (!arbiter) {
      res.writeHead(503, Object.assign({ 'Content-Type': 'application/json' }, cors));
      res.end(JSON.stringify({ ok: false, reason: 'no-arbiter' }));
      return;
    }
    let body = '';
    let overflow = false;
    req.on('data', (d) => {
      if (overflow) return;
      body += d;
      if (body.length > MAX_BODY) overflow = true;   // 防大包打爆内存（本接口只收几个字段）
    });
    req.on('end', () => {
      let p = {};
      let parsed = true;
      if (overflow) parsed = false;
      else if (body.trim()) { try { p = JSON.parse(body); } catch (e) { parsed = false; } }
      let out;
      if (!parsed) out = { ok: false, reason: 'bad-body' };
      else if (req.url === '/claim') out = arbiter.claim(p.client, { ttlMs: p.ttlMs });
      else if (req.url === '/renew') out = arbiter.renew(p.token, { ttlMs: p.ttlMs });
      else if (req.url === '/release') out = arbiter.release(p.token);
      else out = arbiter.write(p.client, p.token, { expectedSeq: p.expectedSeq });
      if (out && out.ok) broadcast({ writer: arbiter.status() });   // 写权变更即广播，所有前端同步看到「现在谁能写」
      res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors));
      res.end(JSON.stringify(out));
    });
  }

  function start(p) {
    return new Promise((resolve) => {
      server = http.createServer((req, res) => {
        const cors = { 'Access-Control-Allow-Origin': '*' };
        // 预检：浏览器 fetch(JSON) 会先发 OPTIONS（跨端口时）
        if (req.method === 'OPTIONS') {
          res.writeHead(204, Object.assign({
            'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type'
          }, cors));
          res.end();
          return;
        }
        // 写权通道：唯一入口，四路线性分派
        if (req.method === 'POST' && /^\/(claim|renew|release|write)$/.test(req.url)) {
          handleWrite(req, res, cors);
          return;
        }
        if (req.url === '/status') {
          res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors));
          res.end(JSON.stringify(statusProvider ? statusProvider() : {}));
          return;
        }
        if (req.url === '/writer') {
          res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors));
          res.end(JSON.stringify(arbiter ? arbiter.status() : { mode: null, writer: null, seq: 0, writable: false }));
          return;
        }
        if (req.url === '/events' || req.url === '/stream') {
          res.writeHead(200, Object.assign({
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive'
          }, cors));
          res.write('retry: 1000\n\n');
          clients.add(res);
          req.on('close', () => clients.delete(res));
        } else {
          res.writeHead(404, cors); res.end('not found');
        }
      });
      server.listen(p, () => {
        logger('[sse] listening on ' + (server.address() ? server.address().port : p));
        resolve(server);
      });
    });
  }

  function stop() {
    if (!server) return;
    clients.forEach(r => { try { r.end(); } catch (e) {} });
    clients.clear();
    server.close();
    server = null;
  }

  return { start, stop, broadcast, clients, get port() { return server && server.address() ? server.address().port : null; } };
}

// ===== transport 工厂（可插拔） =====
function createTransport(name, opts) {
  const o = opts || {};
  if (name === 'mock-replay' || !name) {
    const queue = [];
    let cb = null;
    return {
      name: 'mock-replay',
      start(onEnv) { cb = onEnv; while (queue.length) cb(queue.shift()); },
      stop() { cb = null; },
      feed(env) { if (cb) cb(env); else queue.push(env); }
    };
  }
  // 串口/WiFi/BLE 等真实硬件接入统一走字节流解码（createStreamTransport），此处不再实现 env 级 reader
  throw new Error('transport "' + name + '" 未实现：串口/WiFi/BLE 请注入字节流 reader（transportName: serial|wifi|ble），或默认用 mock-replay');
}

// ===== 字节流传输（S-D：串口/WiFi/BLE 真实硬件接入） =====
// 线协议：NDJSON —— 每个封套一行 JSON，'\n' 分隔。固件侧 emit 即 JSON.stringify(env) + '\n'。
// reader 契约：() => Promise<Buffer|string|null>，null = 流结束（EOF）。PC 仅读不写（§8.5 铁律）。
// 解码：累积字节缓冲、按 '\n' 切分、逐行 JSON.parse → normalizeProcEvent（坏帧丢弃并记日志）。
// 真实接入：serial 用 serialport 的 'data' 回调适配器、wifi 用 socket/HTTP 流、ble 用 notify 载荷，
//   三者都只是「把字节喂给本解码器」的不同来源；与 M5 蓝牙源（core/ble-source.js decode 契约）同形。
function createStreamTransport(opts) {
  const o = opts || {};
  const name = o.name || 'stream';
  const logger = o.logger || _noop;
  const reader = (typeof o.reader === 'function') ? o.reader : null;
  if (!reader) {
    throw new Error('stream transport "' + name + '" 需注入 opts.reader（真实硬件字节流读取；默认请用 mock-replay）');
  }
  let buf = '';
  let cb = null;
  let stopped = false;

  function ingest(chunk) {
    if (chunk == null) return;
    buf += (typeof chunk === 'string') ? chunk : chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx);
      buf = buf.slice(idx + 1);
      if (!line.trim()) continue;          // 空行跳过
      let env;
      try { env = JSON.parse(line); }
      catch (e) { logger('[transport ' + name + '] 丢弃坏帧: ' + e.message); continue; }
      if (cb) cb(env);
    }
  }

  return {
    name: name,
    start(onEnv) {
      cb = onEnv;
      const loop = () => {
        if (stopped) return;
        Promise.resolve().then(reader).then(chunk => {
          if (stopped) return;
          if (chunk == null) return;        // EOF：流结束
          ingest(chunk);
          loop();
        }).catch(e => {
          logger('[transport ' + name + '] 读取异常: ' + e.message);
          if (stopped) return;
          setTimeout(loop, o.errorBackoff || 50);   // 退避后重试，容忍瞬时可恢复错误（防 tight-loop）
        });
      };
      loop();
    },
    stop() { stopped = true; },
    feed(chunk) { if (cb) ingest(chunk); },
    get leftover() { return buf; }
  };
}

// ===== 每 proc 一个进程（worker A + verifier B + 重启管控） =====
function createProcProcess(deps) {
  const { procId, logger, spawnFn, storePathFor, storageFactory, now,
    setTimeout, clearTimeout, backoffBase, backoffCap, maxRestart, onSealEntry, isRunning } = deps;

  const verifier = createWitnessStore({ storage: storageFactory(procId, 'verifier') });
  let worker = null;
  let osPid = null;
  let restartAttempts = 0;
  let restartTimer = null;
  let pendingBuffer = [];          // worker 宕机期缓冲，重启后补发（保证 A 不丢）
  let sent = 0, acked = 0, eventCount = 0, lastSeq = null;

  function doSpawn() {
    const sp = storePathFor(procId, 'worker');
    worker = spawnFn(procId, { storePath: sp, logger });
    osPid = worker.osPid;
    logger('[proc-daemon] ' + procId + '@pc spawned os_pid=' + osPid + '（第 ' + (restartAttempts + 1) + ' 次拉起）');
    worker.onSeal(entry => {
      acked += 1;
      if (entry && entry.record && entry.record.seq !== undefined) lastSeq = entry.record.seq;
      onSealEntry(procId, entry);
    });
    worker.onExit((code, signal) => {
      if (worker) { /* 旧 worker 已退出，置空以便缓冲 */ }
      worker = null;
      if (!isRunning()) return;    // 正常停止不重启
      logger('[proc-daemon] ' + procId + '@pc worker 退出 code=' + code + ' signal=' + signal +
        ' os_pid=' + osPid + ' → 计划重启');
      scheduleRestart();
    });
    // 重启后补发宕机期缓冲（先注册 onSeal 再 flush，保证 ack 计数正确）
    if (pendingBuffer.length) {
      const buf = pendingBuffer; pendingBuffer = [];
      for (const e of buf) worker.send(e);
    }
  }

  function scheduleRestart() {
    if (restartAttempts >= maxRestart) {
      logger('[proc-daemon] ' + procId + '@pc 重启次数达上限 ' + maxRestart + '，放弃');
      return;
    }
    const delay = Math.min(backoffCap, backoffBase * Math.pow(2, restartAttempts));
    restartAttempts += 1;
    logger('[proc-daemon] ' + procId + '@pc ' + delay + 'ms 后第 ' + restartAttempts + ' 次重启');
    restartTimer = setTimeout(() => { restartTimer = null; doSpawn(); }, delay);
  }

  function handle(env) {
    eventCount += 1;
    sent += 1;
    verifier.seal(env);            // B：主进程独立封印（同步）
    if (worker) {
      worker.send(env);            // A：worker 封印（异步 IPC 或注入同步）
    } else {
      pendingBuffer.push(env);     // worker 宕机期缓冲
    }
  }

  function stop() {
    if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
    if (worker) { worker.kill(); worker = null; }
    osPid = null;
  }

  return {
    procId,
    get osPid() { return osPid; },
    get eventCount() { return eventCount; },
    get sent() { return sent; },
    get acked() { return acked; },
    get lastSeq() { return lastSeq; },
    get verifier() { return verifier; },
    get pending() { return pendingBuffer.length; },
    get restartAttempts() { return restartAttempts; },
    get hasWorker() { return worker !== null; },
    spawn: doSpawn,
    handle,
    stop,
    getWorkerChain() { return worker ? worker.getChain() : []; },
    getControlChain() { return verifier.all(); },
    crossCheck() {
      const a = worker ? worker.getChain() : [];
      const b = verifier.all();
      const aOk = worker ? worker.verify().ok : false;
      const bOk = verifier.verify().ok;
      const match = JSON.stringify(a) === JSON.stringify(b);
      return { ok: aOk && bOk && match, procId, aOk, bOk, match, aLen: a.length, bLen: b.length };
    }
  };
}

// ===== daemon 主入口 =====
function createProcDaemon(opts) {
  const o = opts || {};
  const logger = o.logger || ((m) => console.log(m));
  const now = o.now || _defaultNow;
  const setT = o.setTimeout || _defaultSetTimeout;
  const clearT = o.clearTimeout || _defaultClearTimeout;
  const dataDir = o.dataDir || path.join(__dirname, '.daemon-data');
  const spawnFn = o.spawnFn || ((procId, ctx) => realSpawn(procId, ctx.storePath, logger));
  const storageFactory = o.storageFactory ||
    ((procId, role) => fileStorage(path.join(dataDir, 'proc_' + procId + (role === 'verifier' ? '_ctrl' : '') + '.json')));
  const backoffBase = (o.backoffBase === undefined ? DEFAULT_BACKOFF_BASE_MS : o.backoffBase);
  const backoffCap = (o.backoffCap === undefined ? DEFAULT_BACKOFF_CAP_MS : o.backoffCap);
  const maxRestart = (o.maxRestart === undefined ? DEFAULT_MAX_RESTART : o.maxRestart);
  const transport = o.transport
    || ((/^(serial|wifi|ble)$/.test(o.transportName || ''))
      ? createStreamTransport({ name: o.transportName, reader: o.reader, logger })
      : createTransport(o.transportName || 'mock-replay', o));
  const serverFactory = o.serverFactory;   // null = 不启用服务（测试用）
  const port = (o.port === undefined ? 0 : o.port);
  // 写权仲裁：默认 W1 单写者；opts.arbiterMode='lease' 升 W2（02 §10.3）
  const arbiter = o.arbiter || createWriteArbiter({
    mode: o.arbiterMode, now: now, defaultTtlMs: o.writeTtlMs,
    logger: (m) => logger(m)
  });

  const storePathFor = (procId, role) =>
    path.join(dataDir, 'proc_' + procId + (role === 'verifier' ? '_ctrl' : '') + '.json');

  const procs = {};
  let runningFlag = false;
  let server = null;
  const sealListeners = [];
  const procIds = Object.keys(PROCS);

  function _onSealEntry(procId, entry) {
    if (server) server.broadcast({ procId: procId, entry: entry });
    sealListeners.forEach(cb => cb(procId, entry));
  }

  function _dispatch(env) {
    let norm;
    try { norm = normalizeProcEvent(env); }
    catch (e) { logger('[proc-daemon] 丢弃非法封套: ' + e.message); return; }
    const p = procs[norm.proc_id];
    if (p) p.handle(norm);
  }

  function start() {
    if (runningFlag) return false;
    runningFlag = true;
    for (const id of procIds) {
      procs[id] = createProcProcess({
        procId: id, logger, spawnFn, storePathFor, storageFactory, now,
        setTimeout: setT, clearTimeout: clearT,
        backoffBase, backoffCap, maxRestart, onSealEntry: _onSealEntry,
        isRunning: () => runningFlag
      });
      procs[id].spawn();
    }
    transport.start(_dispatch);
    if (serverFactory) {
      server = serverFactory({ port: port, logger: logger, statusProvider: () => stats(), arbiter: arbiter });
      server.start(port);
    }
    return true;
  }

  function stop() {
    if (!runningFlag) return false;
    runningFlag = false;
    for (const id of procIds) { if (procs[id]) procs[id].stop(); }
    if (server) { server.stop(); server = null; }
    transport.stop();
    return true;
  }

  function isRunning() { return runningFlag; }

  function feed(envOrList) {
    const list = Array.isArray(envOrList) ? envOrList : [envOrList];
    for (const e of list) transport.feed(e);
  }

  // 等所有 worker 的已发 == 已确认（真实 IPC 异步；注入同步则立即）
  function awaitDrain() {
    return new Promise((resolve) => {
      const check = () => {
        let done = true;
        for (const id of procIds) {
          if (procs[id] && procs[id].sent !== procs[id].acked) { done = false; break; }
        }
        if (done) resolve(); else setImmediate(check);
      };
      check();
    });
  }

  function getChain(procId) {
    return procs[procId] ? procs[procId].getWorkerChain() : [];
  }
  function getControlChain(procId) {
    return procs[procId] ? procs[procId].getControlChain() : [];
  }
  function crossCheck(procId) {
    return procs[procId] ? procs[procId].crossCheck() : { ok: false, procId, reason: 'unknown' };
  }
  function crossCheckAll() {
    return procIds.map(id => crossCheck(id));
  }
  function stats() {
    return procIds.map(id => {
      const p = procs[id];
      if (!p) return { procId: id, running: false };
      return {
        procId: id,
        osPid: p.osPid,
        hasWorker: p.hasWorker,
        eventCount: p.eventCount,
        sent: p.sent,
        acked: p.acked,
        lastSeq: p.lastSeq,
        pending: p.pending,
        restartAttempts: p.restartAttempts,
        aLen: p.getWorkerChain().length,
        bLen: p.getControlChain().length,
        cross: p.crossCheck()
      };
    });
  }

  function onSeal(cb) { sealListeners.push(cb); }

  return {
    start, stop, isRunning, feed, awaitDrain,
    getChain, getControlChain, crossCheck, crossCheckAll, stats, onSeal,
    // 写权（W1/W2）：daemon 是唯一裁决点；前端走 HTTP /claim /renew /release /write
    arbiter: arbiter,
    claimWrite: (client, claimOpts) => arbiter.claim(client, claimOpts),
    renewWrite: (token, renewOpts) => arbiter.renew(token, renewOpts),
    releaseWrite: (token) => arbiter.release(token),
    writeCommand: (client, token, writeOpts) => arbiter.write(client, token, writeOpts),
    writerStatus: () => arbiter.status(),
    get transportName() { return transport.name; },
    get procIds() { return procIds.slice(); }
  };
}

module.exports = {
  createProcDaemon,
  createSSEServer,
  createTransport,
  createStreamTransport,
  fileStorage,
  DEFAULT_BACKOFF_BASE_MS,
  DEFAULT_BACKOFF_CAP_MS,
  DEFAULT_MAX_RESTART
};

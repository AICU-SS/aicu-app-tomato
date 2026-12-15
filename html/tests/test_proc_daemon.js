// tests/test_proc_daemon.js — M8 S-B PC 侧 proc 常驻守护：进程组 / 独立封印 / 双流水线对拍 / 无泄漏
//
// 依据：doc/AICU-SS-番茄灯PC侧proc进程与双proc架构-2026-10-21.md §6
// 零硬件、零真实进程、零端口：spawn / 定时器 / storage / server 全部注入 fake。
// 末尾 process.exit。

'use strict';

const { createProcDaemon, createSSEServer, createStreamTransport } = require('../pc/proc-daemon');
const { createWitnessStore } = require('../core/witness-store');
const { PROCS } = require('../core/proc-model');

let pass = 0, fail = 0;
function ok(name) { pass++; console.log('ok - ' + name); }
function notOk(name, err) { fail++; console.log('not ok - ' + name + (err ? ' (' + err + ')' : '')); }
function eq(actual, expect, name) {
  if (actual === expect) ok(name + ' (' + actual + ')');
  else notOk(name, '期望 ' + expect + ' 实得 ' + actual);
}

// ===== fake 定时器（一次性 + 间隔，可手动 tick） =====
function makeFakeTimers() {
  let vnow = 0, nextId = 1, timers = [];
  const setTimeout = (fn, ms) => { const id = nextId++; timers.push({ id, fireAt: vnow + (ms || 0), interval: 0, fn }); return id; };
  const setInterval = (fn, ms) => { const id = nextId++; timers.push({ id, fireAt: vnow + (ms || 0), interval: ms || 0, fn }); return id; };
  const clearTimeout = (id) => { timers = timers.filter(t => t.id !== id); };
  const clearInterval = (id) => { timers = timers.filter(t => t.id !== id); };
  function tick(ms) {
    const target = vnow + ms;
    let guard = 0;
    while (true) {
      const due = timers.filter(t => t.fireAt <= target).sort((a, b) => a.fireAt - b.fireAt);
      if (!due.length) break;
      const t = due[0];
      vnow = t.fireAt;
      if (t.interval) t.fireAt += t.interval; else timers = timers.filter(x => x.id !== t.id);
      t.fn();
      if (++guard > 1000000) throw new Error('fake timer guard');
    }
    vnow = target;
  }
  return { setTimeout, setInterval, clearTimeout, clearInterval, tick, now: () => vnow, activeCount: () => timers.length };
}

// ===== fake spawn（每 proc 独立持久内存见证链；可模拟崩溃；记录 spawn 次数） =====
function makeFakeSpawn(basePid) {
  const persistent = {};   // procId -> witness store（跨重启保留 → 链续接）
  const registry = {};     // procId -> 当前 worker（测试据此模拟崩溃）
  let pid = basePid || 5000;
  let spawnCount = 0;
  function spawnFn(procId, ctx) {
    spawnCount += 1;
    if (!persistent[procId]) {
      const mem = {};
      persistent[procId] = createWitnessStore({ storage: {
        getItem: (k) => (k in mem ? mem[k] : null),
        setItem: (k, v) => { mem[k] = v; }
      } });
    }
    const store = persistent[procId];
    const onSeal = [], onExit = [];
    const worker = {
      osPid: pid++,
      send(env) { const sealed = store.seal(env); onSeal.forEach(cb => cb(sealed)); },
      onSeal(cb) { onSeal.push(cb); },
      onExit(cb) { onExit.push(cb); },
      kill() { /* fake：仅置空由 daemon 处理 */ },
      getChain() { return store.all(); },
      verify() { return store.verify(); },
      _emitExit(code, sig) { onExit.forEach(cb => cb(code, sig)); },
      _store: store
    };
    registry[procId] = worker;
    return worker;
  }
  spawnFn._registry = registry;
  spawnFn._stores = persistent;
  spawnFn._spawnCount = () => spawnCount;
  return spawnFn;
}

// ===== fake storage 工厂（每 proc+role 独立内存） =====
function makeMemStorageFactory() {
  const stores = {};
  return (procId, role) => {
    const key = procId + ':' + role;
    if (!stores[key]) {
      const mem = {};
      stores[key] = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
    }
    return stores[key];
  };
}

// ===== fake SSE server（记录 broadcast） =====
function makeFakeServer() {
  const broadcasts = [];
  const clients = new Set();
  let started = false;
  return {
    start() { started = true; return Promise.resolve(); },
    stop() { started = false; clients.clear(); },
    broadcast(e) { broadcasts.push(e); },
    clients,
    get broadcasts() { return broadcasts; },
    get started() { return started; }
  };
}

// ===== 构造封套 =====
function makeEnv(procId, seq, source, extra) {
  const base = { proc_id: procId, seq: seq, source: source, t: 0, duration_s: 0, recover_s: null, ts_device: null, trust: 'trusted' };
  if (extra) Object.assign(base, extra);
  return base;
}
function sourceOf(procId) { return PROCS[procId].sources[0]; }
function buildStream() {
  // proc_pir x3, proc_mic x1, proc_touch x1, proc_button x1；proc_led 无上行
  return [
    makeEnv('proc_pir', 1, sourceOf('proc_pir'), { t: 1000 }),
    makeEnv('proc_pir', 2, sourceOf('proc_pir'), { t: 2000 }),
    makeEnv('proc_mic', 1, sourceOf('proc_mic'), { t: 1500 }),
    makeEnv('proc_touch', 1, sourceOf('proc_touch'), { t: 3000 }),
    makeEnv('proc_button', 1, sourceOf('proc_button'), { t: 3500 }),
    makeEnv('proc_pir', 3, sourceOf('proc_pir'), { t: 4000 })
  ];
}
function streamFor(procId) { return buildStream().filter(e => e.proc_id === procId); }

// ===== 装配 daemon =====
function makeDaemon(ft, spawnFn, storageFactory, serverFactory) {
  return createProcDaemon({
    setTimeout: ft.setTimeout,
    clearTimeout: ft.clearTimeout,
    spawnFn: spawnFn,
    storageFactory: storageFactory,
    serverFactory: serverFactory,
    backoffBase: 10,     // 测试用极小退避，tick 即触发
    backoffCap: 100,
    logger: () => {}
  });
}

function statsMap(d) {
  const m = {};
  d.stats().forEach(s => { m[s.procId] = s; });
  return m;
}

(async () => {
  // ===== A 生命周期 =====
  {
    const ft = makeFakeTimers();
    const spawnFn = makeFakeSpawn(5000);
    const d = makeDaemon(ft, spawnFn, makeMemStorageFactory(), null);
    eq(d.start(), true, 'A1 start 返回 true');
    eq(d.isRunning(), true, 'A2 isRunning true');
    eq(d.start(), false, 'A3 start 幂等（第二次 false）');
    const st = statsMap(d);
    eq(Object.keys(st).length, 5, 'A4 启动 5 个 proc 进程');
    let allHavePid = true;
    for (const id of Object.keys(st)) if (st[id].osPid === null || st[id].osPid === undefined) allHavePid = false;
    eq(allHavePid, true, 'A5 每个 proc 分配 os_pid');
    eq(d.stop(), true, 'A6 stop 返回 true');
    eq(d.isRunning(), false, 'A7 isRunning false');
    eq(d.stop(), false, 'A8 stop 幂等');
    const st2 = statsMap(d);
    let allNull = true;
    for (const id of Object.keys(st2)) if (st2[id].osPid !== null) allNull = false;
    eq(allNull, true, 'A9 停止后 os_pid 清空');
  }

  // ===== B 封印（喂流后各链 verify ok） =====
  let daemonB;
  {
    const ft = makeFakeTimers();
    const spawnFn = makeFakeSpawn(5100);
    const d = makeDaemon(ft, spawnFn, makeMemStorageFactory(), null);
    daemonB = d;
    d.start();
    d.feed(buildStream());
    await d.awaitDrain();
    const cc = d.crossCheckAll();
    if (cc.every(c => c.ok)) ok('B1 全部 proc 双封印对拍 ok'); else notOk('B1 双封印对拍', JSON.stringify(cc.find(c => !c.ok)));
    const st = statsMap(d);
    eq(st.proc_pir.eventCount, 3, 'B2 proc_pir 事件数=3');
    eq(st.proc_mic.eventCount, 1, 'B3 proc_mic 事件数=1');
    eq(st.proc_touch.eventCount, 1, 'B4 proc_touch 事件数=1');
    eq(st.proc_button.eventCount, 1, 'B5 proc_button 事件数=1');
    eq(st.proc_led.eventCount, 0, 'B6 proc_led 无上行事件');
    const total = st.proc_pir.eventCount + st.proc_mic.eventCount + st.proc_touch.eventCount + st.proc_button.eventCount;
    eq(total, 6, 'B7 总路由事件=6');
    // 各传感 proc 链 verify ok
    let allVerify = true;
    for (const id of ['proc_pir', 'proc_mic', 'proc_touch', 'proc_button']) {
      if (!d.getChain(id).length || d.crossCheck(id).aOk !== true || d.crossCheck(id).bOk !== true) allVerify = false;
    }
    eq(allVerify, true, 'B8 各传感 proc 链 verify ok');
    eq(d.getChain('proc_led').length, 0, 'B9 proc_led 链空');
  }

  // ===== C 内部 A/B 双封印逐条一致 =====
  {
    const d = daemonB;
    const c = d.crossCheck('proc_pir');
    eq(c.match, true, 'C1 proc_pir A/B 链逐条一致');
    eq(c.aOk && c.bOk, true, 'C2 A、B 均 verify ok');
    const a = JSON.stringify(d.getChain('proc_pir'));
    const b = JSON.stringify(d.getControlChain('proc_pir'));
    eq(a === b, true, 'C3 getChain 与 getControlChain 字节相等');
  }

  // ===== D 双 daemon 同源流等价（双流水线消费同一流） =====
  {
    const ft1 = makeFakeTimers(), ft2 = makeFakeTimers();
    const sp1 = makeFakeSpawn(6000), sp2 = makeFakeSpawn(7000);
    const d1 = makeDaemon(ft1, sp1, makeMemStorageFactory(), null);
    const d2 = makeDaemon(ft2, sp2, makeMemStorageFactory(), null);
    d1.start(); d2.start();
    const stream = buildStream();
    d1.feed(stream); d2.feed(stream);
    await d1.awaitDrain(); await d2.awaitDrain();
    let byteEqual = true, allOk = true;
    for (const id of d1.procIds) {
      if (JSON.stringify(d1.getChain(id)) !== JSON.stringify(d2.getChain(id))) byteEqual = false;
      if (!d1.crossCheck(id).ok || !d2.crossCheck(id).ok) allOk = false;
    }
    eq(byteEqual, true, 'D1 两 daemon 同源流各 proc 链字节相等');
    eq(allOk, true, 'D2 两 daemon 双封印均 ok');
  }

  // ===== E 崩溃重启（os_pid 变更 / 流续接 / 无数据丢失 / 缓冲补发） =====
  {
    const ft = makeFakeTimers();
    const spawnFn = makeFakeSpawn(8000);
    const d = makeDaemon(ft, spawnFn, makeMemStorageFactory(), null);
    d.start();
    d.feed([
      makeEnv('proc_pir', 1, sourceOf('proc_pir'), { t: 1000 }),
      makeEnv('proc_pir', 2, sourceOf('proc_pir'), { t: 2000 })
    ]);   // 崩溃前 2 条
    await d.awaitDrain();
    const lenBefore = d.getChain('proc_pir').length;
    eq(lenBefore, 2, 'E0 崩溃前 proc_pir 链长=2');
    const pid1 = statsMap(d).proc_pir.osPid;
    // 模拟 worker 崩溃
    spawnFn._registry['proc_pir']._emitExit(1, 'SIGSEGV');
    // 宕机期喂 1 条（缓冲）
    d.feed([makeEnv('proc_pir', 3, sourceOf('proc_pir'), { t: 5000 })]);
    eq(statsMap(d).proc_pir.hasWorker, false, 'E1 崩溃后 worker 置空（进入缓冲）');
    // 触发重启（退避 10ms，tick 即到）
    ft.tick(10);
    await d.awaitDrain();
    const pid2 = statsMap(d).proc_pir.osPid;
    eq(pid2 !== pid1, true, 'E2 重启后 os_pid 变更 (' + pid1 + '→' + pid2 + ')');
    eq(statsMap(d).proc_pir.restartAttempts >= 1, true, 'E3 记录至少 1 次重启');
    eq(d.getChain('proc_pir').length, 3, 'E4 流续接无丢失（链长=3）');
    eq(statsMap(d).proc_pir.eventCount, 3, 'E5 eventCount=3');
    eq(statsMap(d).proc_pir.pending, 0, 'E6 缓冲已补发清空');
    eq(d.crossCheck('proc_pir').ok, true, 'E7 重启后双封印仍一致');
    d.stop();
  }

  // ===== F 无泄漏无僵尸 =====
  {
    const ft = makeFakeTimers();
    const spawnFn = makeFakeSpawn(9000);
    const d = makeDaemon(ft, spawnFn, makeMemStorageFactory(), null);
    d.start();
    eq(spawnFn._spawnCount(), 5, 'F1 start 恰好 spawn 5 个 worker');
    d.feed(buildStream());
    await d.awaitDrain();
    d.stop();
    const st = statsMap(d);
    let allNull = true;
    for (const id of Object.keys(st)) if (st[id].osPid !== null) allNull = false;
    eq(allNull, true, 'F2 停止后所有 worker os_pid 清空（已 kill）');
    eq(ft.activeCount(), 0, 'F3 停止后无活跃定时器（重启计时器已清）');
    eq(spawnFn._spawnCount(), 5, 'F4 停止未触发额外 spawn');
  }

  // ===== G transport 可插拔 =====
  {
    // G1 默认 mock-replay
    const ft = makeFakeTimers();
    const d0 = makeDaemon(ft, makeFakeSpawn(9100), makeMemStorageFactory(), null);
    eq(d0.transportName, 'mock-replay', 'G1 默认 transport = mock-replay');
    // G2 注入自定义 transport
    const custom = {
      name: 'custom',
      _got: [],
      start(cb) { this._cb = cb; },
      stop() { this._cb = null; },
      feed(env) { this._got.push(env); if (this._cb) this._cb(env); }
    };
    const ft2 = makeFakeTimers();
    const d = createProcDaemon({
      setTimeout: ft2.setTimeout, clearTimeout: ft2.clearTimeout,
      spawnFn: makeFakeSpawn(9200), storageFactory: makeMemStorageFactory(),
      serverFactory: null, transport: custom, logger: () => {}
    });
    d.start();
    d.feed(streamFor('proc_mic'));
    await d.awaitDrain();
    eq(custom._got.length, 1, 'G2 自定义 transport 收到 1 条流');
    eq(d.crossCheck('proc_mic').ok, true, 'G3 自定义 transport 下双封印 ok');
  }

  // ===== H SSE 广播 =====
  {
    const ft = makeFakeTimers();
    const fakeServer = makeFakeServer();
    const d = makeDaemon(ft, makeFakeSpawn(9300), makeMemStorageFactory(), () => fakeServer);
    d.start();
    d.feed(buildStream());
    await d.awaitDrain();
    eq(fakeServer.broadcasts.length, 6, 'H1 SSE 广播条数=6（每条已封印事件一次）');
    const first = fakeServer.broadcasts[0];
    if (first && first.procId && first.entry && first.entry.hash) ok('H2 广播载荷含 procId+封印条目(hash)');
    else notOk('H2 广播载荷', JSON.stringify(first));
    d.stop();
  }

  // ===== I SSE 服务：/status 返回 stats + /events 推送 =====
  {
    const srv = createSSEServer({
      logger: () => {},
      statusProvider: () => ([{ procId: 'proc_pir', osPid: 123, hasWorker: true, eventCount: 5, aLen: 5, cross: { ok: true } }])
    });
    const server = await srv.start(0);
    const port = server.address().port;
    const r1 = await fetch('http://127.0.0.1:' + port + '/status');
    const j = await r1.json();
    eq(Array.isArray(j) && j[0].procId === 'proc_pir', true, 'I1 /status 返回 stats JSON');
    // /events SSE 推送（先建立连接，再 broadcast，最后收 buf 比对，避免先等 data: 后广播的死锁）
    const client = await new Promise((resolve, reject) => {
      const req = require('http').get('http://127.0.0.1:' + port + '/events', (res) => resolve({ req, res }));
      req.on('error', reject);
    });
    let sseBuf = '';
    client.res.on('data', (c) => { sseBuf += c.toString(); });
    srv.broadcast({ procId: 'proc_pir', entry: { seq: 1, hash: 'abc' } });
    await new Promise((res) => setTimeout(res, 50));
    client.req.destroy();
    eq(sseBuf.includes('proc_pir'), true, 'I2 SSE 推送封印事件到订阅客户端');
    srv.stop();
  }

  // ===== J 字节流传输（S-D：串口/WiFi/BLE 线协议 NDJSON 解码） =====
  function makeChunkReader(chunks) {
    let i = 0;
    return () => Promise.resolve(i < chunks.length ? chunks[i++] : null);
  }
  async function waitUntil(fn, ms) {
    const end = Date.now() + (ms || 1000);
    while (Date.now() < end) { if (fn()) return true; await new Promise(r => setTimeout(r, 5)); }
    return fn();
  }
  function streamDaemon(transportName, reader, basePid) {
    return createProcDaemon({
      setTimeout: (fn) => setTimeout(fn, 0),
      clearTimeout: (id) => clearTimeout(id),
      spawnFn: makeFakeSpawn(basePid),
      storageFactory: makeMemStorageFactory(),
      serverFactory: null,
      transportName: transportName,
      reader: reader,
      logger: () => {}
    });
  }
  function sentOf(d, id) { return d.stats().find(s => s.procId === id).sent; }
  {
    // J1 单条封套跨 3 个分片（无 '\n' 直到末片）→ 重组后恰好 1 条
    const json = JSON.stringify(makeEnv('proc_pir', 1, sourceOf('proc_pir'), { t: 1000 })) + '\n';
    const chunks = [json.slice(0, 12), json.slice(12, 30), json.slice(30)];
    const d = streamDaemon('serial', makeChunkReader(chunks), 9500);
    d.start();
    await waitUntil(() => sentOf(d, 'proc_pir') >= 1, 1000);
    await d.awaitDrain();
    eq(sentOf(d, 'proc_pir'), 1, 'J1 分片重组后恰好 1 条');
    eq(d.crossCheck('proc_pir').ok, true, 'J2 分片流下双封印 ok');
    d.stop();
  }
  {
    // J3 多封套同片 + 跨片部分 + 坏帧丢弃（不污染归因）
    const e1 = JSON.stringify(makeEnv('proc_pir', 1, sourceOf('proc_pir'), { t: 100 })) + '\n';
    const e2 = JSON.stringify(makeEnv('proc_pir', 2, sourceOf('proc_pir'), { t: 200 })) + '\n';
    const bad = '{"proc_id":"proc_pir","seq":3,NOT_JSON\n';
    const e3 = JSON.stringify(makeEnv('proc_mic', 1, sourceOf('proc_mic'), { t: 300 })) + '\n';
    const chunks = [e1 + e2.slice(0, 5), e2.slice(5) + bad + e3];
    const d = streamDaemon('serial', makeChunkReader(chunks), 9600);
    d.start();
    await waitUntil(() => sentOf(d, 'proc_mic') >= 1, 1000);
    await d.awaitDrain();
    eq(sentOf(d, 'proc_pir'), 2, 'J3 proc_pir 收到 2 条（坏帧已丢弃）');
    eq(sentOf(d, 'proc_mic'), 1, 'J3 proc_mic 收到 1 条');
    eq(d.crossCheckAll().every(c => c.ok), true, 'J4 多封套+坏帧流下双封印全 ok');
    d.stop();
  }
  {
    // J5 EOF（reader 返回 null）：EOF 前最后一个完整帧处理，不完整帧丢弃
    const e1 = JSON.stringify(makeEnv('proc_touch', 1, sourceOf('proc_touch'), { t: 100 })) + '\n';
    const partial = '{"proc_id":"proc_touch","seq":2';   // 不完整，EOF 时丢弃
    const d = streamDaemon('ble', makeChunkReader([e1, partial]), 9700);
    d.start();
    await waitUntil(() => sentOf(d, 'proc_touch') >= 1, 1000);
    await d.awaitDrain();
    eq(sentOf(d, 'proc_touch'), 1, 'J5 EOF 前完整帧=1，不完整帧丢弃');
    d.stop();
  }
  {
    // J6 reader 抛错不崩溃 daemon，退避重试后继续处理后续封套
    const e1 = JSON.stringify(makeEnv('proc_button', 1, sourceOf('proc_button'), { t: 100 })) + '\n';
    let n = 0;
    const reader = () => { n++; if (n === 1) return Promise.reject(new Error('read fail')); return Promise.resolve(n === 2 ? e1 : null); };
    const d = streamDaemon('wifi', reader, 9800);
    d.start();
    await waitUntil(() => sentOf(d, 'proc_button') >= 1, 2000);
    await d.awaitDrain();
    eq(sentOf(d, 'proc_button'), 1, 'J6 reader 抛错后退避重试并继续处理');
    d.stop();
  }
  {
    // J7 真实串口的「字节流」语义：一帧被任意切分仍正确重组（确定性）
    const frame = JSON.stringify(makeEnv('proc_pir', 7, sourceOf('proc_pir'), { t: 7000 })) + '\n';
    // 逐字节喂入，验证无 '\n' 前不丢不重
    const chunks = frame.split('').map(c => c);
    const d = streamDaemon('serial', makeChunkReader(chunks), 9900);
    d.start();
    await waitUntil(() => sentOf(d, 'proc_pir') >= 1, 2000);
    await d.awaitDrain();
    eq(sentOf(d, 'proc_pir'), 1, 'J7 逐字节喂入仍重组为 1 条');
    const cc = d.crossCheck('proc_pir');
    eq(cc.aLen, 1, 'J7 A 链长=1');
    eq(cc.ok, true, 'J7 双封印 ok');
    d.stop();
  }
  {
    // J8 缺 reader 应抛错（守住「硬件接入前需注入字节流 reader」铁律）
    let threw = false;
    try { createStreamTransport({ name: 'serial' }); } catch (e) { threw = true; }
    eq(threw, true, 'J8 缺 reader 抛错（默认请用 mock-replay）');
  }

  console.log(`\n# pass ${pass} / ${pass + fail}` + (fail ? '\n# 有失败' : '\n# 全绿'));
  process.exit(fail ? 1 : 0);
})();

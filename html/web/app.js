// web/app.js — Web 测试台逻辑（驱动 core/ 中立内核）
//
// 与小程序页面的对应关系（同一 runtime 单例、同一批 core 模块）：
//   P0 focus.js        → beginSession / onTick / registerTouch / enterBreak / enterIdle
//   P1 attribution.js  → attribution.buildArchive + mock-source
//   P2 output.js       → output.* + runtime.markOutput
//   P3 efficiency.js   → efficiency.assessSessions
// 差异仅在「外壳」：这里用 DOM + 加速时钟，小程序用 setData + 真实时钟。

'use strict';

const Core = window.Core;
const { schema, runtime, createModel, attribution, createMockSource, output, efficiency, createCloud, createBleSource, createChannelSwitch, CognitionMode, createCognition, createManualSource, createEsp32HabitSource, createEsp32HabitRecorder, createWitnessStore } = Core;

// ===== 加速时钟（时间注入的用武之地：25 分钟以秒计） =====

const clock = { now: Date.now(), speed: 60 };
let lastReal = Date.now();
setInterval(() => {
  const r = Date.now();
  clock.now += (r - lastReal) * clock.speed;
  lastReal = r;
}, 100);

// ===== S1 见证链本地落档：浏览器注入 localStorage 后端（小程序侧同理用 wx.storage 后端） =====

function makeLocalStorageBackend() {
  return {
    getItem: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    setItem: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
  };
}

// 仅在浏览器环境挂载；node（build smoke）不加载本文件，故无 localStorage 也不报错。
if (typeof localStorage !== 'undefined') {
  runtime.attachStorage(makeLocalStorageBackend());
}

// ===== 会话模型（页面自建，adopt 给 runtime——与 focus.js 同构） =====

let model = null;
let unsub = null;
let mock = null;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ===== P0 =====

function startSession() {
  if (model) return;   // 已有进行中会话：不静默覆盖（先「重置」再开）
  model = createModel(() => clock.now);
  model.beginSession({ id: 'web_' + Math.floor(clock.now / 1000) });
  runtime.adopt(model);
  runtime.realignMock();
  list = output.createOutputList();   // 新会话：清空上一会话的待保存产出（避免跨会话串扰）
  renderAll();
}

function renderP0() {
  if (!model) {
    $('p0-timer').textContent = '25:00';
    $('p0-status').textContent = 'idle';
    $('p0-count').textContent = '0';
    $('p0-sources').innerHTML = '';
    return;
  }
  $('p0-timer').textContent = schema.fmtMMSS(model.remainingMs());
  $('p0-status').textContent = model.statusText();
  $('p0-count').textContent = String(model.disturbCount);
  $('p0-sources').innerHTML = Object.keys(model.bySource)
    .map(s => `<span class="chip">${esc(schema.SOURCE_LABELS[s] || s)} × ${model.bySource[s]}</span>`)
    .join('');
}

// 状态机推进（对应 focus.js 的 updateTimer/onTick）
setInterval(() => {
  if (!model || model.state === 'idle') return;
  const action = model.onTick();
  if (action === 'toBreak') model.enterBreak();
  else if (action === 'toIdle') { runtime.finish(model.enterIdle()); model = null; }
  renderP0();
}, 200);

// ===== P1 =====

function renderP1() {
  const m = runtime.current();
  const live = (m && m.session) ? attribution.buildArchive(m.session) : null;
  const sessions = runtime.sessions();
  const selected = live || (sessions.length ? attribution.buildArchive(sessions[sessions.length - 1]) : null);

  if (!selected) {
    $('p1-title').textContent = '暂无会话';
    $('p1-stats').innerHTML = '';
    $('p1-summary').textContent = '';
    $('p1-timeline').innerHTML = '';
    return;
  }
  $('p1-title').textContent = (live ? '当前会话（进行中）' : '最近归档会话') + ` · 共 ${selected.total} 次打断`;
  $('p1-stats').innerHTML = selected.stats.map(s => `
    <div class="stat-row">
      <b>${esc(s.label)}</b> × ${s.count}
      <span class="dim">时刻 ${esc(s.times_text)} · 平均恢复 ${s.avg_recover_s === null ? '—' : s.avg_recover_s + 's'} · 同源复发 ${esc(s.recur_text)}</span>
    </div>`).join('');
  $('p1-summary').textContent = selected.total > 0
    ? `恢复总计 ${selected.total_recover_s}s · 平均 ${selected.avg_recover_s}s · 主要来源：${selected.top_source ? selected.top_source.label : '—'}`
    : '';
  $('p1-timeline').innerHTML = selected.timeline.map(t => `
    <div class="tl-row">
      <span class="tl-time">${t.t_text}</span>
      <span>${esc(t.label)}</span>
      <span class="dim">持续 ${t.duration_s}s · 恢复 ${t.recover_text}${t.same_source_recur > 0 ? ` · 第${t.same_source_recur + 1}次同源` : ''}</span>
    </div>`).join('');
}

// ===== P2 =====

let list = output.createOutputList();

function renderP2() {
  const m = runtime.current();
  const last = runtime.lastSession();
  const target = (m && m.session) ? m.session : last;
  $('p2-target').textContent = target
    ? ('目标：' + (m && m.session ? '当前会话（进行中）' : '最近归档 ' + target.id))
    : '目标：无（请先开始专注）';

  $('p2-items').innerHTML = list.items.map(it => `
    <div class="todo-row">
      <span class="cb ${it.done ? 'on' : ''}" data-id="${it.id}">${it.done ? '✓' : ''}</span>
      <span class="${it.done ? 'done' : ''}" data-id="${it.id}">${esc(it.text)}</span>
      <span class="del" data-id="${it.id}">×</span>
    </div>`).join('') || '<div class="dim">暂无待办</div>';

  $('p2-anchors').innerHTML = list.knowledge.map(k => {
    const text = output.formatAnchor(k);
    return `<div class="anchor-row">📌 ${esc(text)}<span class="del" data-text="${esc(text)}">×</span></div>`;
  }).join('');

  $('p2-done').textContent = `已完成 ${output.doneCount(list)} / ${list.items.length}`;
  $('p2-saved').textContent = (target && target.output_mark)
    ? `已保存：${(target.output_mark.todo_items || []).filter(t => t.done).length} 项产出` +
      ((target.output_mark.knowledge || []).length
        ? ` · 锚点 ${target.output_mark.knowledge.map(k => output.formatAnchor(k)).join('、')}` : '')
    : '';
}

// ===== P3 =====

function renderP3() {
  const band = efficiency.DEFAULT_LOCAL_BAND.avg_breaks_per_round;
  $('p3-band').textContent = `本地暂定带：平均每轮打断 ≤${band.a_max} 为 A，≤${band.b_max} 为 B（M4 云校准同接口替换）`;
  const rows = efficiency.assessSessions(runtime.sessions());
  const live = runtime.current();
  const liveTip = (live && live.session)
    ? '<div class="dim" style="margin-bottom:8px">☕ 当前会话进行中——跑完归档后，此处按知识点出 A/B/C</div>'
    : '';
  $('p3-rows').innerHTML = liveTip + rows.map(r => {
    const g = r.verdict.grade;
    const badge = g ? `<span class="grade g-${g}">${g}</span>` : '<span class="grade" style="background:rgba(255,255,255,.15);color:rgba(255,255,255,.5)">—</span>';
    return `
    <div class="abc-row">
      ${badge}
      <div>
        <b>📌 ${esc(r.anchor)}</b>
        <div class="dim">${r.stats.rounds} 轮 · 打断 ${r.stats.breaks} 次 · 产出打勾 ${r.stats.output_done} 项 · ${esc(r.verdict.grade_label)}</div>
        ${r.verdict.weak_points.map(w => `<div class="weak">· ${esc(w)}</div>`).join('')}
        ${r.verdict.rest_reminder ? `<div class="rest">☕ ${esc(r.verdict.rest_reminder)}</div>` : ''}
      </div>
    </div>`;
  }).join('') || liveTip + '<div class="dim">暂无数据——完成会话并打勾知识点后给出 A/B/C</div>';
}

function renderAll() { renderP0(); renderP1(); renderP2(); renderP3(); renderP4(); renderP5(); renderP6(); }

// ===== P4（M4/M5/M6 Web 面板：云 mock / 硬件占位） =====

// 认知实例（默认端侧 EDGE；云升级走 mock 对比池）
const cognition = createCognition({ mode: CognitionMode.EDGE });
// 联网对比池（mock：离线优先，真实云池留接线点）
let cloud = createCloud({ mode: 'offline' });
// 双通道切换（BLE 硬件未布置 → 回落 mock）
const BleCh = { MOCK: 'mock', BLE: 'ble' };
const bleEmit = (ev) => {
  const m = runtime.current();
  if (!m || !m.session) return;
  m.recordBreak(ev.source, { t: clock.now - m.session.start, duration_s: ev.duration_s, recover_s: ev.recover_s });
  renderP0(); renderP1();
};
const bleSwitch = createChannelSwitch({ now: () => clock.now, emit: bleEmit });
let bleChannel = BleCh.MOCK;

// 取有知识点的会话（live 优先，否则最近归档）
function _p4Session() {
  const live = runtime.current();
  if (live && live.session && live.session.output_mark && (live.session.output_mark.knowledge || []).length)
    return live.session;
  const last = runtime.lastSession();
  if (last && last.output_mark && (last.output_mark.knowledge || []).length) return last;
  return null;
}

function renderP4Cog() {
  const s = _p4Session();
  if (!s) { $('p4-cog').innerHTML = '<span class="dim">先完成一次会话并在 P2 关联知识点，再裁定</span>'; return; }
  const v = cognition.verdict(s);
  const g = v.grade;
  const badge = g ? `<span class="grade g-${g}">${g}</span>` : '<span class="grade" style="background:rgba(255,255,255,.15);color:rgba(255,255,255,.5)">—</span>';
  const flags = [];
  if (v.cloud_upgraded) flags.push('☁️ 已用云校准带升级');
  if (v.cloud_degraded) flags.push('⚠️ 请求云但无基准/未注入 → 回落本地带（离线模拟云）');
  $('p4-cog').innerHTML = `
    <div class="abc-row">${badge}
      <div><b>📌 ${esc(output.formatAnchor(s.output_mark.knowledge[0]))}</b>
        <div class="dim">模式 ${v.cognition_mode} · ${v.grade_label} · ${esc(v.reasons.join('；'))}</div>
        ${flags.map(f => `<div class="weak">· ${esc(f)}</div>`).join('')}
      </div></div>`;
}

function renderP4Cloud() {
  const s = _p4Session();
  const anchor = s ? output.formatAnchor(s.output_mark.knowledge[0]) : null;
  const pending = cloud.pendingCount();
  const parts = [`对比池：模式 ${cloud.getMode()}`];
  if (anchor) {
    const cmp = cloud.fetchCompare(anchor);
    if (cmp.available) {
      parts.push(`锚点「${esc(anchor)}」可用：同学段 ${cmp.peer_n} 人，均值 ${cmp.peer_avg_breaks_per_round.toFixed(2)} 次/轮`);
      const b = cmp.band.avg_breaks_per_round;
      parts.push(`校准带 A≤${b.a_max.toFixed(2)} < B≤${b.b_max.toFixed(2)} < C`);
    } else {
      parts.push(`锚点「${esc(anchor)}」暂无群体（available=false）——提交后并入或「注入种子」`);
    }
  } else {
    parts.push('尚无带知识点的会话');
  }
  if (pending > 0) parts.push(`断网缓存 pending=${pending}（「模拟联网对账」冲刷）`);
  $('p4-cloud').innerHTML = parts.map(p => `<div>${esc(p)}</div>`).join('');
}

function renderP4Ble() {
  const st = bleSwitch.bleState();
  const note = (bleChannel === BleCh.BLE) ? ' · （无硬件 → 已回落 mock，事件仍来自软件模拟）' : '';
  $('p4-ble').innerHTML = `当前通道：<b>${bleChannel}</b> · BLE 状态：${esc(st)}${note}`;
}

function renderP4() { renderP4Cog(); renderP4Cloud(); renderP4Ble(); }

// ===== P5（M8 S-C：PC proc 进程面板；连 daemon 显示每 proc 进程态，无 daemon 回落本地 ESP32 习惯模拟） =====
// 本地 ESP32 习惯记录器（回落用的本地模拟，照旧保留）
const esp32Rec = createEsp32HabitRecorder({ now: () => clock.now });
let esp32Src = null;
let esp32FocusId = 0;

// daemon 客户端：浏览器经 window.createDaemonClient（daemon-client.js）拿到真实客户端；
// 注入缺失（Node 测试台 / 无 daemon）时退回空客户端（永不连接 → 自动回落本地模拟）。
const DaemonClientFactory = (typeof window !== 'undefined' && window.createDaemonClient)
  ? window.createDaemonClient
  : function () { return { isConnected: () => false, on: () => {}, connect: () => false, disconnect: () => {}, status: () => null, url: null }; };
let daemonClient = null;

function renderP5Conn() {
  const connected = daemonClient && daemonClient.isConnected();
  $('p5-conn').textContent = connected
    ? ('已连接 daemon · ' + daemonClient.url)
    : '未连接 · 本地模拟模式';
}

// 每 proc 进程态表（来自 daemon /status）
function renderP5Procs(status) {
  if (!status || !status.length) {
    $('p5-procs').innerHTML = '<span class="dim">daemon 返回空状态</span>';
    return;
  }
  $('p5-procs').innerHTML = status.map(s => {
    const running = s.hasWorker ? '运行' : '停止';
    const seal = (s.cross && s.cross.ok)
      ? ('封印 ' + s.aLen + ' 条 · verify ok')
      : ('封印 ' + s.aLen + ' 条' + (s.cross ? ' · ' + (s.cross.ok ? 'ok' : '不一致') : ''));
    return '<div class="proc-row"><b>' + esc(s.procId) + '@pc</b>' +
      '<span class="chip">' + running + '</span>' +
      '<span>事件 ' + s.eventCount + '</span>' +
      '<span>' + seal + '</span>' +
      '<span class="dim">os_pid ' + (s.osPid === null ? '—' : s.osPid) + '</span>' +
      (s.pending ? '<span class="weak">缓冲 ' + s.pending + '</span>' : '') +
      '</div>';
  }).join('');
}

// 本地 ESP32 习惯日志（无 daemon 时的回落显示）
function renderP5Habits() {
  const habits = esp32Rec.getHabits();
  if (!habits.length) {
    $('p5-habits').innerHTML = '<span class="dim">尚无习惯记录——点「启动 ESP32 模拟传感器」或「手动注入」</span>';
    return;
  }
  $('p5-habits').innerHTML = habits.slice().reverse().map(h => {
    const t = new Date(h.ts).toLocaleTimeString();
    if (h.kind === 'sensor') {
      return '<div class="tl-row"><span class="tl-time">' + t + '</span>' +
        '<span>' + esc(schema.SOURCE_LABELS[h.source] || h.source) + '</span>' +
        '<span class="dim">持续 ' + h.duration_s + 's · 恢复 ' + (h.recover_s === null ? '—' : h.recover_s + 's') + '</span></div>';
    }
    return '<div class="tl-row"><span class="tl-time">' + t + '</span><span>' + esc(h.kind) + '</span></div>';
  }).join('');
}

function renderP5() {
  renderP5Conn();
  if (daemonClient && daemonClient.isConnected()) {
    renderP5Procs(daemonClient.status());
  } else {
    $('p5-procs').innerHTML = '<span class="dim">尚未连接 daemon（连上后显示每 proc 进程态）</span>';
    renderP5Habits();
  }
}

// ===== 事件接线 =====

$('btn-start').addEventListener('click', startSession);

$('btn-touch').addEventListener('click', () => {
  if (!model) return;
  model.registerTouch();   // 冷却语义在 core 内（与 registerTouch() 同一函数）
  renderP0(); renderP1();
});

$('btn-recover').addEventListener('click', () => {
  if (!model) return;
  model.recover();
  renderP1();
});

$('btn-mock').addEventListener('click', () => {
  if (runtime.mockRunning) {
    runtime.stopMock();
    $('btn-mock').textContent = '开启模拟源（脚本）';
    $('btn-mock').classList.remove('on');
    return;
  }
  mock = createMockSource({
    now: () => clock.now,
    emit: (ev) => {
      const m = runtime.current();
      if (!m || !m.session) return;
      m.recordBreak(ev.source, {
        t: clock.now - m.session.start,
        duration_s: ev.duration_s,
        recover_s: ev.recover_s
      });
      renderP0(); renderP1();
    }
  });
  runtime.setMockController(() => mock.start(), () => mock.stop());
  runtime.startMock();
  $('btn-mock').textContent = '关闭模拟源（运行中）';
  $('btn-mock').classList.add('on');
});

$('btn-reset').addEventListener('click', () => {
  runtime.reset();
  model = null;
  list = output.createOutputList();
  if ($('btn-mock').classList.contains('on')) {
    $('btn-mock').textContent = '开启模拟源（脚本）';
    $('btn-mock').classList.remove('on');
  }
  renderAll();
});

$('sel-speed').addEventListener('change', (e) => {
  clock.speed = parseInt(e.target.value, 10);
});

// P2 事件（委托）
$('btn-add-item').addEventListener('click', () => {
  const v = $('in-item').value;
  if (!output.addItem(list, v)) return;
  $('in-item').value = '';
  renderP2();
});
$('btn-add-anchor').addEventListener('click', () => {
  const ok = output.addKnowledge(list, { subject: $('in-subject').value, topic: $('in-topic').value });
  if (!ok) return;
  $('in-subject').value = ''; $('in-topic').value = '';
  renderP2();
});
$('btn-save').addEventListener('click', () => {
  const target = runtime.markOutput(output.toOutputMark(list));
  if (!target) { alert('无目标会话：请先开始一次专注'); return; }
  renderP2(); renderP3();
});
document.querySelector('#p2-items').addEventListener('click', (e) => {
  const id = e.target.dataset.id;
  if (!id) return;
  if (e.target.classList.contains('del')) output.removeItem(list, id);
  else output.toggleItem(list, id);
  renderP2();
});
document.querySelector('#p2-anchors').addEventListener('click', (e) => {
  const text = e.target.dataset.text;
  if (text) { output.removeKnowledge(list, text); renderP2(); }
});

// ===== P4 事件接线 =====
$('btn-cog-edge').addEventListener('click', () => { cognition.setMode(CognitionMode.EDGE); renderP4Cog(); });
$('btn-cog-cloud').addEventListener('click', () => { cognition.setMode(CognitionMode.CLOUD); renderP4Cog(); });
$('btn-cloud-submit').addEventListener('click', () => {
  const s = _p4Session();
  if (!s) { alert('请先完成一次会话并在 P2 关联知识点'); return; }
  const anchor = output.formatAnchor(s.output_mark.knowledge[0]);
  cloud.submitLocal(anchor, efficiency.anchorStats([s], anchor));
  renderP4Cloud();
});
$('btn-cloud-seed').addEventListener('click', () => {
  cloud = createCloud({ mode: 'offline', baseline: { '数学 · 一元二次方程求根': { peer_avg_breaks_per_round: 1.0, peer_n: 50 } } });
  renderP4Cloud();
});
$('btn-cloud-reconcile').addEventListener('click', () => { cloud.reconcile(); renderP4Cloud(); });
$('btn-ble-toggle').addEventListener('click', () => {
  bleChannel = (bleChannel === BleCh.BLE) ? BleCh.MOCK : BleCh.BLE;
  bleSwitch.start(bleChannel);
  renderP4Ble();
});
$('btn-ble-adopt').addEventListener('click', () => {
  runtime.setMockController(() => bleSwitch.start(), () => bleSwitch.stop());
  runtime.startMock();
  renderP4Ble();
});

// ===== P6 App 宿主（把 apps/user/* 真正跑起来） =====
//
// 为什么不把 manifest 内联一份进来：那会变成第二个权威源，改一处漏一处（README「断言校准」S3）。
// 所以一律 fetch 原件；file:// 下浏览器拦 JSON，改用 node web/serve.js 起 http 即可。

const APP_DIRS = ['example-night-focus', 'example-hybrid-page'];

const appHost = Core.createAppHost({
  now: () => clock.now,
  logger: (m) => { if (window.__APP_DEBUG) console.log(m); }
});

let appCatalog = [];        // [{ dir, manifest, entryUrl }]
let appBridge = null;       // 当前页面桥（只有 page/hybrid 才建）
let appFrame = null;        // 最近一帧
let appSelected = '';

async function loadApps() {
  const ok = [];
  const bad = [];
  for (const dir of APP_DIRS) {
    const url = 'apps/user/' + dir + '/manifest.json';
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const mf = await r.json();
      ok.push({ dir: dir, manifest: mf, entryUrl: 'apps/user/' + dir + '/' + (mf.entry || 'page.html') });
    } catch (e) {
      bad.push(dir + '（' + (e && e.message ? e.message : e) + '）');
    }
  }

  if (!ok.length) {
    $('p6-state').innerHTML =
      '<b>读不到 manifest.json</b>：' + esc(bad.join('、')) +
      '<br><span class="dim">多数情况是用 file:// 直接打开的——浏览器不允许读本地 JSON。' +
      '请改用 <code>node web/serve.js</code>，然后访问 <code>http://127.0.0.1:8080</code>。</span>';
    return;
  }

  appCatalog = ok;
  // 装成功的只进列表与 trace（那是它们该待的地方）；装失败的必须留在状态行，
  // 因为被拒的 App 不会出现在列表里——提示一没就等于什么都没发生。
  const rejected = [];
  for (const a of ok) {
    const r = appHost.install(a.manifest);
    if (!r.ok) rejected.push(a.manifest.name + '：被拒（' + r.errors.map((e) => e.code).join(',') + '）');
  }
  renderP6();
  const problems = rejected.concat(bad);
  if (problems.length) {
    $('p6-state').innerHTML = '<b class="warn">部分未装载</b>：' + esc(problems.join(' · '));
  }
}

function pickCatalog(id) {
  for (const a of appCatalog) if (a.manifest.id === id) return a;
  return null;
}

function renderP6() {
  const st = appHost.state();
  const apps = st.apps;

  // 下拉：App 与相位
  const sel = $('sel-app');
  const keep = appSelected || sel.value;
  sel.innerHTML = apps.length
    ? apps.map((a) => '<option value="' + esc(a.id) + '">' + esc(a.name) +
        (a.disabled ? '（已回滚）' : a.priorityName === 'active' ? '（占用档）' : '（提醒档）') + '</option>').join('')
    : '<option value="">— 未装载 —</option>';
  if (keep && apps.some((a) => a.id === keep)) sel.value = keep;
  appSelected = sel.value;
  syncPhaseOptions();

  // 已装载列表
  $('p6-list').innerHTML = apps.length
    ? apps.map((a) =>
        '<div class="app-row' + (a.disabled ? ' off' : '') + '">' +
        '<b>' + esc(a.name) + '</b> ' +
        '<span class="tag">' + esc(a.kind) + '</span> ' +
        // 信任级别必须可见：用户得能看出自己装的是不是验过签的版本。
        // 不显示的话，"自称 signed"与"真验过"在界面上长得一样。
        '<span class="tag' + (a.trust === 'signed' ? ' on' : '') + '">' +
          (a.trust === 'signed' ? '已签名' : '未签名') + '</span> ' +
        '<span class="tag">' + a.priorityName + '</span> ' +
        '<span class="tag">' + a.phases.join('/') + '</span> ' +
        (a.running ? '<span class="tag on">正在跑</span>' : '') +
        (a.disabled ? '<span class="tag warn">已回滚（失败 ' + a.failCount + ' 次）</span>' : '') +
        '</div>').join('')
    : '<span class="dim">空</span>';

  // trace：倒序取最近 10 条
  const tr = st.trace.slice(-10).reverse();
  $('p6-trace').innerHTML = tr.length
    ? tr.map((r) => {
        const d = new Date(r.t);
        const hh = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
        return '<div class="trace-row"><span class="dim">' + hh + '</span> <b>' + esc(r.kind) + '</b> ' +
          esc(r.app || '—') + ' <span class="dim">' + esc(r.detail || '') + '</span></div>';
      }).join('')
    : '<span class="dim">尚无记录</span>';

  if (st.current) {
    $('p6-state').innerHTML = '当前灯权：<b>' + esc(st.current.app) + '</b> · 相位 ' + esc(st.current.phase) +
      ' · priority ' + st.current.priority + '（进度看下面读数行，那里逐帧更新）';
  } else if (st.aborting) {
    $('p6-state').innerHTML = '<b class="warn">宿主中断中</b>（中断盖过一切，结束后原 App 自动续上）';
  } else {
    $('p6-state').innerHTML = '灯权空闲';
  }
}

function syncPhaseOptions() {
  const id = $('sel-app').value;
  const a = pickCatalog(id);
  const phases = a ? Object.keys(a.manifest.phases || {}) : [];
  const psel = $('sel-phase');
  psel.innerHTML = phases.length
    ? phases.map((p) => '<option value="' + esc(p) + '">' + esc(p) + '</option>').join('')
    : '<option value="">— 无预设相位（页面自带曲线）—</option>';
}

// 100ms 一帧：宿主只产出「该提什么诉求」，PWM 是灯端的事
function pumpApp() {
  appFrame = appHost.tick(clock.now);
  const lamp = $('p6-lamp');
  const read = $('p6-readout');
  if (!appFrame) {
    lamp.style.width = '0%';
    lamp.style.background = '';   // 不清颜色的话，下次亮起来会先闪一下上一位的颜色
    read.textContent = '灯：—（无诉求）';
    return;
  }
  const now2 = appFrame.light.now;
  lamp.style.width = Math.max(0, Math.min(100, now2.perceptual)) + '%';
  lamp.style.background = appFrame.light.color;
  const s = appFrame.sound;
  read.innerHTML = '感知亮度 <b>' + now2.perceptual + '%</b>' +
    ' · 占空比 <b>' + now2.duty + '%</b>' +
    ' · level ' + now2.level +
    ' · 进度 ' + Math.round((appFrame.progress || 0) * 100) + '%' +
    ' · ' + (appFrame.host ? '宿主中断' : esc(appFrame.app) + ' / ' + esc(appFrame.phase)) +
    (s ? ' · 声音 ' + (s.on ? '<b>响</b>' : '静') + '（第 ' + s.round + '/' + s.total + ' 声，增益 ' + s.gain + '）' : ' · 无声音') +
    // 页面到底有没有在说话——改造台上最该看得见的一项，否则「页面死了」和「页面很安静」分不清
    (appBridge ? ' · 页面请求 ' + appBridge.stats().requests + ' 次' : '');
}

// 测试台专用调试出口：让「页面到底有没有在说话」可被外部查证。
// 生产宿主（小程序/固件侧）不暴露这两个名字。
window.__appHost = appHost;
window.__appBridgeStats = () => (appBridge ? appBridge.stats() : null);

$('btn-app-load').addEventListener('click', loadApps);

$('sel-app').addEventListener('change', () => { appSelected = $('sel-app').value; syncPhaseOptions(); });

$('btn-app-run').addEventListener('click', () => {
  const id = $('sel-app').value;
  if (!id) return;
  const phase = $('sel-phase').value || undefined;
  const r = appHost.run(id, phase);
  if (!r.ok) {
    // 被拒时绝不能紧跟着 renderP6()——那会把这条提示冲成「灯权空闲/当前灯权」，
    // 用户只看到「点了一下，什么都没发生」。拒绝必须留在屏幕上。
    $('p6-state').innerHTML = '<b class="warn">运行被拒</b>：' + esc(r.error.code) + ' · ' + esc(r.error.msg);
    return;
  }
  {
    const a = pickCatalog(id);
    // page / hybrid：把页面关进沙箱挂上来；preset：没有页面，灯就是全部
    if (a && a.manifest.kind !== 'preset' && window.createPageBridge) {
      if (appBridge) appBridge.unmount();
      appBridge = window.createPageBridge({ host: appHost, appId: id });
      appBridge.mount($('p6-page'), a.entryUrl);
    }
  }
  renderP6();
});

$('btn-app-stop').addEventListener('click', () => {
  appHost.stop('manual');
  if (appBridge) { appBridge.unmount(); appBridge = null; }
  $('p6-page').innerHTML = '';
  renderP6();
});

$('btn-app-abort').addEventListener('click', () => { appHost.abort('测试台手动'); renderP6(); });

// ===== P5 事件接线（ESP32 习惯记录，模拟 + daemon 连接） =====

// daemon 连接：连上后由 /status 轮询 + /events 订阅驱动 P5 表格；断连回落本地模拟
$('btn-daemon-connect').addEventListener('click', () => {
  if (daemonClient && daemonClient.isConnected()) return;
  const url = $('in-daemon-url').value || 'http://127.0.0.1:7700';
  daemonClient = DaemonClientFactory();
  daemonClient.on('status', (st) => { renderP5Conn(); renderP5Procs(st); });
  daemonClient.on('conn', () => { renderP5(); });
  daemonClient.connect(url);
  renderP5();
});
$('btn-daemon-disconnect').addEventListener('click', () => {
  if (daemonClient) daemonClient.disconnect();
  daemonClient = null;
  renderP5();
});

$('btn-esp32-start').addEventListener('click', () => {
  if (esp32Src && esp32Src.isRunning()) return;
  // 原生 IO→proc 模拟占位（真实硬件替换为 GPIO/I2C/BLE 读取驱动，emit 同 schema 事件）
  esp32Src = createEsp32HabitSource({ now: () => clock.now, emit: esp32Rec.onSensor });
  esp32Src.start();
  renderP5();
});
$('btn-esp32-stop').addEventListener('click', () => {
  if (esp32Src) { esp32Src.stop(); esp32Src = null; }
  renderP5();
});
$('btn-esp32-manual').addEventListener('click', () => {
  // 手动注入：模拟物理按钮/触摸（与小程序触摸 UI 同源，走统一 SensorSource 契约）
  const m = createManualSource({ now: () => clock.now, emit: esp32Rec.onSensor });
  m.start();
  m.push(schema.BREAK_SOURCES.BUTTON, { duration_s: 4, recover_s: 15 });
  m.stop();
  renderP5();
});
$('btn-esp32-focus').addEventListener('click', () => {
  esp32FocusId += 1;
  esp32Rec.onFocusStart('web_demo_' + esp32FocusId);
  renderP5();
});

// runtime 变更订阅（adopt/finish/markOutput 时全量刷新）
unsub = runtime.subscribe(renderAll);

// 时钟视图
setInterval(() => {
  const d = new Date(clock.now);
  $('clock-view').textContent = '模拟时钟 ' + d.toLocaleTimeString() + '（' + clock.speed + 'x）';
}, 200);

renderAll();

// App 宿主逐帧：灯是「持续诉求」，不是一次性指令——停这个定时器灯就不再更新
setInterval(pumpApp, 100);

// ===== P7 番茄工作法母体（H37）：core/method-* 的 Web 调试台 =====

const methodCoordinator = Core.methodCoordinator;
const methodProgress = Core.methodProgress;
const methodMother = methodCoordinator.createMethodMother({ now: () => clock.now });
let methodTaskSeq = 0;
let methodLightOnline = true;
let methodCurrentTaskId = null;

const METHOD_SCENE_COLOR = { workFocus: '#ffffff', break: '#ff9d4d', pause: '#9aa0a6', complete: '#7ddc7d', alert: '#ff3b30' };

function methodLastLightDelivery() {
  const arr = methodMother.getDeliveries({ kind: 'light' });
  return arr.length ? arr[arr.length - 1] : null;
}

function methodNextNotice(states) {
  const arr = methodMother.getDeliveries({ kind: 'notification' });
  const wanted = states || ['dispatched'];
  for (let i = arr.length - 1; i >= 0; i--) {
    if (wanted.indexOf(arr[i].state) >= 0 && arr[i].noticeId) return arr[i];
  }
  return null;
}

function renderP7() {
  const snap = methodMother.snapshot(clock.now);
  $('p7-state').textContent = snap.stage + ' · ' + snap.stageLabel +
    (snap.remainingMs > 0 ? ' · 剩余 ' + Math.ceil(snap.remainingMs / 1000) + 's' : '');
  $('p7-domain').innerHTML = '番茄 <b>' + snap.tomatoCount + '</b>' +
    (snap.plannedTomatoes > 0 ? ' / ' + snap.plannedTomatoes : '') +
    ' · 任务 ' + (snap.activeTaskId ? '<b>' + esc(snap.activeTaskId) + '</b>' : '—') +
    ' · 专注力 ' + snap.focusLevel +
    ' · 投递 ' + snap.dispatch.total + '（acked ' + snap.dispatch.acked + ' / dispatched ' + snap.dispatch.dispatched +
    ' / receipted ' + snap.dispatch.receipted + ' / failed ' + snap.dispatch.failed + ' / suppressed ' + snap.dispatch.suppressed + '）';

  const ld = methodLastLightDelivery();
  const lamp = $('p7-lamp');
  const lampStyle = lamp && lamp.style;
  if (ld && ld.method === 'applyScene' && ld.state === 'acked' && ld.scene) {
    if (lampStyle) {
      lampStyle.width = ld.scene.intensity + '%';
      lampStyle.background = METHOD_SCENE_COLOR[ld.scene.kind] || '#fff';
    }
    $('p7-scene').innerHTML = '灯光场景：<b>' + esc(ld.scene.kind) + '</b> · ' + esc(ld.scene.label) +
      ' · 强度 ' + ld.scene.intensity + '% · pulse ' + esc(ld.scene.pulse) + ' · colorRole ' + esc(ld.scene.colorRole);
  } else {
    if (lampStyle) {
      lampStyle.width = '0%';
      lampStyle.background = '';
    }
    $('p7-scene').textContent = '灯光场景：—' + (ld && ld.state === 'failed' ? '（最近一次投递失败：' + ld.lastError + '）' : '');
  }

  const deliveries = methodMother.getDeliveries().slice(-14).reverse();
  $('p7-deliveries').innerHTML = deliveries.length ? deliveries.map(d =>
    '#' + d.id + ' seq ' + (d.seq === null ? '—' : d.seq) + ' · ' + esc(d.kind) + '/' + esc(d.method) +
    ' · <b>' + esc(d.state) + '</b>' + (d.lastError ? '（' + esc(d.lastError) + '）' : '') +
    (d.noticeId ? ' · ' + esc(d.noticeId) : '') +
    (d.scene ? ' · ' + esc(d.scene.kind) + '@' + d.scene.intensity : '') +
    (d.record ? ' · ' + esc(d.record.kind) : '')
  ).join('<br>') : '尚无投递';

  const devs = Object.keys(snap.device);
  $('p7-device').innerHTML = devs.length ? devs.map(id => {
    const d = snap.device[id];
    return esc(id) + ' · role ' + esc(d.role) + ' · online ' + d.online + ' · status <b>' + esc(d.status) + '</b>' +
      ' · 最后场景 ' + (d.lastSceneKind || '—') + (d.lastError ? ' · 错误 ' + esc(d.lastError) : '');
  }).join('<br>') : '尚无设备';

  const recs = methodMother.ports.habitRecord.all();
  $('p7-habits').innerHTML = recs.length ? recs.slice(-10).map(r =>
    esc(r.kind) + ' · [' + esc(r.source) + '] · ' + esc(r.status) + (r.confirmed ? ' ✓' : '（候选）')
  ).join(' · ') + ' ｜ <b>有效 ' + methodMother.ports.habitRecord.stats().valid + '</b> / 共 ' + recs.length : '尚无记录';

  const g = methodProgress.buildGantt(methodMother.progressStore);
  if (!g.rows.length) {
    $('p7-gantt').innerHTML = '尚无任务';
  } else {
    const from = g.range.from;
    const to = g.range.to;
    const span = (from !== null && to !== null && to > from) ? (to - from) : 1;
    $('p7-gantt').innerHTML = g.rows.map(row => {
      const bars = row.bars.map(b => {
        const left = from === null ? 0 : ((b.startedAt - from) / span * 100);
        const width = Math.max(1, (((b.endedAt === null ? clock.now : b.endedAt) - b.startedAt) / span * 100));
        const color = b.status === 'completed' ? '#7ddc7d' : (b.status === 'skipped' ? '#f0c674' : '#ff6b6b');
        return '<div class="lamp-bar" style="height:10px;margin:2px 0"><div class="lamp-fill" style="margin-left:' +
          left.toFixed(1) + '%;width:' + Math.max(1, Math.min(100 - left, width)).toFixed(1) + '%;background:' + color + '"></div></div>';
      }).join('');
      return '<div>' + esc(row.title) + ' · 番茄 ' + row.completedTomatoes + '/' + row.plannedTomatoes +
        ' · 实际 ' + Math.round(row.actualMs / 1000) + 's' + bars + '</div>';
    }).join('');
  }

  const errs = methodMother.getErrors();
  $('p7-errors').innerHTML = errs.length
    ? '错误通道：' + errs.slice(-5).map(e => '[' + esc(e.code) + '] ' + esc(e.message)).join(' ｜ ')
    : '错误通道：空';
}

$('btn-method-addtask').addEventListener('click', () => {
  methodTaskSeq += 1;
  const title = ($('in-method-task').value || '').trim() || ('任务 ' + methodTaskSeq);
  const task = methodMother.progressStore.addTask({ title: title, plannedTomatoes: 1 });
  methodCurrentTaskId = task.id;
  renderP7();
});

$('btn-method-prepare').addEventListener('click', () => { methodMother.prepare({ at: clock.now }); renderP7(); });
$('btn-method-start').addEventListener('click', () => {
  if (!methodCurrentTaskId) {
    methodTaskSeq += 1;
    const title = ($('in-method-task').value || '').trim() || ('任务 ' + methodTaskSeq);
    methodCurrentTaskId = methodMother.progressStore.addTask({ title: title, plannedTomatoes: 1 }).id;
  }
  methodMother.start({ at: clock.now, taskId: methodCurrentTaskId });
  renderP7();
});
$('btn-method-pause').addEventListener('click', () => { methodMother.pause({ at: clock.now }); renderP7(); });
$('btn-method-resume').addEventListener('click', () => { methodMother.resume({ at: clock.now }); renderP7(); });
$('btn-method-skip').addEventListener('click', () => { methodMother.skip({ at: clock.now }); renderP7(); });
$('btn-method-finish').addEventListener('click', () => { methodMother.finish({ at: clock.now }); renderP7(); });
$('btn-method-abort').addEventListener('click', () => { methodMother.abort({ at: clock.now, reason: 'web:user-abort' }); renderP7(); });
$('btn-method-reset').addEventListener('click', () => { methodMother.reset({ at: clock.now }); methodCurrentTaskId = null; renderP7(); });

$('btn-method-receipt').addEventListener('click', () => {
  const d = methodNextNotice(['dispatched']);
  if (d) {
    methodMother.ports.notification.deliver(d.noticeId);
    methodMother.onNotificationReceipt(d.noticeId);
  }
  renderP7();
});
$('btn-method-ack').addEventListener('click', () => {
  const d = methodNextNotice(['receipted', 'dispatched']);
  if (d) methodMother.acknowledgeNotification(d.noticeId);
  renderP7();
});
$('btn-method-offline').addEventListener('click', () => {
  methodLightOnline = !methodLightOnline;
  methodMother.ports.light.setOnline(methodLightOnline);
  renderP7();
});
$('btn-method-reconcile').addEventListener('click', () => {
  methodMother.reconcileDevice({ reportedSceneKind: 'pause', online: methodLightOnline });
  renderP7();
});
$('btn-method-sweep').addEventListener('click', () => { methodMother.sweep(clock.now); renderP7(); });
$('sel-method-focus').addEventListener('change', () => {
  methodMother.setFocusLevel(Number($('sel-method-focus').value));
  renderP7();
});

// 母体逐帧：到点由页面定时器驱动（clock actor），其余阶段只刷新倒计时
setInterval(() => {
  methodMother.tick(clock.now);
  renderP7();
}, 500);

renderP7();

// tests/test_method_platform.js — 番茄工作法母体 · 平台层测试（P11/P12，零依赖，node 直接跑）
//
// 覆盖：
//   P1 标准接入接口（Integration API）：令牌/事件白名单/seq 幂等与过期/任务与状态查询
//   P2 扩展开发接口（Authoring API）校验：封印字段/硬件字段/alert 不可降级/id/版本/空扩展
//   P3 扩展槽位与生命周期：policy/focusLevel/scene/notice/hooks 生效与关闭、叠加顺序、原子替换、导入导出
//   P4 PC 局域网宿主（HTTP+SSE+文件持久化）：鉴权/事件/扩展启停/重启恢复/静态页托管
//   P5 轻客户端与 API 控制台静态接线：clientId/seq、令牌头、SSE 订阅、页面资源

'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const coordMod = require('../core/method-coordinator');
const mockMod = require('../core/method-mock');
const integrationMod = require('../core/method-integration');
const authoringMod = require('../core/method-authoring');
const daemonMod = require('../pc/method-daemon');
const clientMod = require('../web/method-client');

const FAST_POLICY = { focusMs: 1000, shortBreakMs: 200, longBreakMs: 500, longBreakEvery: 2 };

function eq(actual, expected, msg) {
  if (actual !== expected) throw new Error(`${msg || '断言失败'}: 期望 ${expected}, 实际 ${actual}`);
}

function ok(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败: 期望为真');
}

function hasErrorWithCode(result, code) {
  const errors = (result && result.errors) || [];
  return errors.some(e => e.code === code);
}

function makeManifest(extra) {
  return Object.assign({
    schemaVersion: 1,
    id: 'user.demo.short-focus@1',
    name: '演示：短专注',
    version: '1.0.0',
    kind: 'rules',
    description: '测试用扩展',
    policy: { focusMs: 1500 },
    focusLevel: 0,
    sceneOverrides: {
      workFocus: { intensity: 40, pulse: 'none' },
      alert: { intensity: 90, pulse: 'blink', priority: 'alarm' }
    },
    noticeTemplates: {
      'focus-started': { title: '开始了 {{title}}', body: '{{body}}' }
    },
    hooks: [
      { on: 'onTransition', when: { to: 'focus' }, emit: [{ type: 'log', message: 'focus {{to}}' }] }
    ]
  }, extra || {});
}

function httpRequest(baseUrl, method, pathName, token, body) {
  const u = new URL(pathName, baseUrl);
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const headers = {};
    if (token) headers['X-Aicu-Token'] = token;
    if (data !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(data);
    }
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method: method,
      headers: headers
    }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(text); } catch (e) { /* 非 JSON（静态页） */ }
        resolve({ status: res.statusCode, headers: res.headers, text: text, json: json });
      });
    });
    req.on('error', reject);
    if (data !== null) req.write(data);
    req.end();
  });
}

function openSse(baseUrl, pathName) {
  const u = new URL(pathName, baseUrl);
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('SSE 超时未收到首个事件'));
    }, 3000);
    const req = http.get({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search
    }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (c) => {
        buf += c;
        if (!settled && buf.indexOf('event: state') >= 0) {
          settled = true;
          clearTimeout(timer);
          resolve({
            text: () => buf,
            contentType: res.headers['content-type'],
            close: () => { try { req.destroy(); res.destroy(); } catch (e) { /* ignore */ } }
          });
        }
      });
      res.on('error', (e) => { if (!settled) { settled = true; clearTimeout(timer); reject(e); } });
    });
    req.on('error', (e) => { if (!settled) { settled = true; clearTimeout(timer); reject(e); } });
  });
}

const tests = [];
function t(name, fn) { tests.push([name, fn]); }

// ---------- P1 ----------

t('P1 标准接入接口：鉴权 / 事件白名单 / seq 幂等与过期 / 任务与查询', () => {
  const mother = coordMod.createMethodMother({ now: () => 1000, policy: FAST_POLICY });
  const gw = integrationMod.createIntegrationGateway({ mother: mother, now: () => 1000, token: 's3cret' });

  let r = gw.handleOp({ op: 'event', event: 'prepare', clientId: 'c1', seq: 1, token: 'bad' });
  eq(r.ok, false, '错误令牌拒绝');
  eq(r.error.code, 'E_AUTH', '错误令牌错误码');

  r = gw.handleOp({ op: 'event', event: 'stage-timeout', clientId: 'c1', seq: 1, token: 's3cret' });
  eq(r.ok, false, '时钟事件不可由接入方发送');
  eq(r.error.code, 'E_EVENT_FORBIDDEN', '时钟事件错误码');

  r = gw.handleOp({ op: 'event', event: 'pause', clientId: 'c1', seq: 1, token: 's3cret' });
  eq(r.ok, false, '非法迁移拒绝');
  eq(r.error.code, 'E_TRANSITION', '非法迁移错误码');
  eq(mother.history().length, 0, '失败迁移不写历史');

  // seq=1 的失败结果被缓存：同 seq 重试返回 duplicate，不再次执行
  const retry = gw.handleOp({ op: 'event', event: 'pause', clientId: 'c1', seq: 1, token: 's3cret' });
  eq(retry.duplicate, true, '同 seq 重试幂等');
  eq(mother.history().length, 0, '重复请求不重复执行');

  r = gw.handleOp({ op: 'event', event: 'prepare', clientId: 'c1', seq: 2, token: 's3cret' });
  eq(r.ok, true, 'prepare 成功');
  eq(r.data.transition.to, 'ready', 'prepare → ready');
  eq(r.data.transition.actor, 'user', '接入事件 actor=user');

  const dup = gw.handleOp({ op: 'event', event: 'prepare', clientId: 'c1', seq: 2, token: 's3cret' });
  eq(dup.duplicate, true, '重复 prepare 幂等返回');
  eq(mother.history().length, 1, '重复事件不产生新迁移');

  r = gw.handleOp({ op: 'task.add', clientId: 'c1', seq: 3, token: 's3cret', payload: { title: '写文档', plannedTomatoes: 2 } });
  eq(r.ok, true, 'task.add 成功');
  const taskId = r.data.task.id;
  ok(!!taskId, '返回 task id');

  r = gw.handleOp({ op: 'event', event: 'start', clientId: 'c1', seq: 4, token: 's3cret', payload: { event: 'start', taskId: taskId } });
  eq(r.ok, true, 'start 成功');
  eq(r.data.snapshot.stage, 'focus', '进入 focus');
  eq(r.data.snapshot.activeTaskId, taskId, '活动任务已绑定');

  r = gw.handleOp({ op: 'focus.set', clientId: 'c1', seq: 5, token: 's3cret', payload: { level: 2 } });
  eq(r.ok, true, 'focus.set 成功');
  eq(r.data.focusProfile.level, 2, '专注力档位 2');

  // 跳过中间 seq 后旧 seq 过期
  r = gw.handleOp({ op: 'task.add', clientId: 'c2', seq: 10, token: 's3cret', payload: { title: '任务 B' } });
  eq(r.ok, true, 'c2 首个 seq=10 接受');
  r = gw.handleOp({ op: 'task.add', clientId: 'c2', seq: 3, token: 's3cret', payload: { title: '任务 C' } });
  eq(r.error && r.error.code, 'E_SEQ_STALE', '旧 seq 被拒');

  const snap = gw.querySnapshot(1000);
  eq(snap.apiVersion, 1, '快照带 apiVersion');
  eq(snap.stage, 'focus', '快照阶段 focus');
  eq(gw.queryHistory().length, 2, '历史 2 条（prepare/start）');
  const gantt = gw.queryGantt({});
  eq(gantt.rows.length, 2, '甘特有 2 个任务');
  ok(gantt.rows.some(r => r.title === '写文档'), '甘特包含写文档任务');
  eq(gw.queryDeliveries({ kind: 'light' }).length >= 1, true, '灯光投递可查询');
});

// ---------- P2 ----------

t('P2 扩展 manifest 校验：封印字段 / 硬件字段 / alert 不可降级 / 版本与空扩展', () => {
  const good = makeManifest();
  const v = authoringMod.validateManifest(good);
  eq(v.ok, true, '合法 manifest 通过: ' + JSON.stringify(v.errors));

  const sealed = authoringMod.validateManifest(makeManifest({ events: ['start'] }));
  eq(sealed.ok, false, 'events 字段被拒');
  eq(hasErrorWithCode(sealed, 'E_SEALED'), true, '错误码 E_SEALED');

  const transitions = authoringMod.validateManifest(makeManifest({ transitions: {} }));
  eq(hasErrorWithCode(transitions, 'E_SEALED'), true, 'transitions 错误码 E_SEALED');

  const hw = makeManifest();
  hw.sceneOverrides.workFocus.rgb = '#ffffff';
  const vhw = authoringMod.validateManifest(hw);
  eq(vhw.ok, false, '硬件字段被拒');
  eq(hasErrorWithCode(vhw, 'E_L3'), true, '错误码 E_L3');

  const pwm = makeManifest();
  pwm.noticeTemplates['focus-started'].pwm = 128;
  eq(hasErrorWithCode(authoringMod.validateManifest(pwm), 'E_L3'), true, '深层硬件字段递归拒绝');

  const lowAlert = makeManifest();
  lowAlert.sceneOverrides.alert = { intensity: 20, pulse: 'blink', priority: 'alarm' };
  eq(hasErrorWithCode(authoringMod.validateManifest(lowAlert), 'E_ALERT'), true, 'alert 强度不可降级');

  const slowAlert = makeManifest();
  slowAlert.sceneOverrides.alert = { intensity: 90, pulse: 'ramp', priority: 'alarm' };
  eq(hasErrorWithCode(authoringMod.validateManifest(slowAlert), 'E_ALERT'), true, 'alert pulse 只能是 blink');

  const normalAlert = makeManifest();
  normalAlert.sceneOverrides.alert = { intensity: 90, pulse: 'blink', priority: 'notice' };
  eq(hasErrorWithCode(authoringMod.validateManifest(normalAlert), 'E_ALERT'), true, 'alert priority 只能是 alarm');

  eq(hasErrorWithCode(authoringMod.validateManifest(makeManifest({ id: 'demo@1' })), 'E_ID'), true, 'id 格式');
  const badVer = makeManifest({ version: '2.0.0' });
  eq(hasErrorWithCode(authoringMod.validateManifest(badVer), 'E_VERSION'), true, '主版本与 @major 一致');
  eq(hasErrorWithCode(authoringMod.validateManifest(makeManifest({ kind: 'page' })), 'E_KIND'), true, 'v1 只允许 rules');
  eq(hasErrorWithCode(authoringMod.validateManifest({
    schemaVersion: 1, id: 'user.demo.empty@1', name: '空', version: '1.0.0', kind: 'rules'
  }), 'E_ARG'), true, '空扩展拒绝');
  eq(hasErrorWithCode(authoringMod.validateManifest(makeManifest({ unknownSlot: 1 })), 'E_UNKNOWN_FIELD'), true, '未知槽位拒绝');
});

// ---------- P3 ----------

t('P3 扩展槽位与生命周期：策略/专注力/场景/通知/hooks 生效，叠加顺序与原子替换', () => {
  const host = authoringMod.createExtensionHost({ now: () => 2000 });
  const manifest = makeManifest();

  let r = host.install(manifest);
  eq(r.ok, true, '安装成功');
  eq(r.extension.enabled, false, '安装后默认不启用');
  eq(host.resolvePolicy(FAST_POLICY).focusMs, 1000, '未启用不改策略');
  eq(host.resolveFocusLevel(), null, '未启用不改专注力');

  r = host.enable(manifest.id);
  eq(r.ok, true, '启用成功');
  eq(host.resolvePolicy(FAST_POLICY).focusMs, 1500, '启用后 policy 生效');
  eq(host.resolveFocusLevel(), 0, '启用后 focusLevel 生效');

  // 端口包装器：场景投影 + 通知模板
  const captured = { light: [], notices: [] };
  const fakeLight = {
    capabilities: () => ({ port: 'light', deviceId: 'fake-light' }),
    applyScene: (s) => { captured.light.push(s); return { ok: true }; },
    clear: () => ({ ok: true }),
    getStatus: () => ({ port: 'light', deviceId: 'fake-light', online: true, status: 'applied' })
  };
  const fakeNotify = {
    send: (n) => { captured.notices.push(n); return { ok: true, id: 'notice-fake' }; },
    queryReceipt: () => ({ ok: true }),
    acknowledge: () => ({ ok: true })
  };
  const mother = coordMod.createMethodMother({
    now: () => 2000,
    policy: host.resolvePolicy(FAST_POLICY),
    focusLevel: host.resolveFocusLevel(),
    ports: {
      light: authoringMod.wrapLightPort(fakeLight, host),
      notification: authoringMod.wrapNotificationPort(fakeNotify, host)
    }
  });
  eq(mother.snapshot(2000).focusLevel, 0, '母体拿到扩展专注力档位');
  mother.prepare({ at: 2000 });
  mother.start({ at: 2000 });
  eq(captured.light.length >= 1, true, '灯光端口被调用');
  const lastLight = captured.light[captured.light.length - 1];
  eq(lastLight.kind, 'workFocus', '灯光场景 kind=workFocus');
  eq(lastLight.intensity, 40, '场景强度被扩展覆写为 40');
  eq(lastLight.pulse, 'none', '场景 pulse 被扩展覆写为 none');
  eq(captured.notices.length >= 1, true, '通知端口被调用');
  const notice = captured.notices[captured.notices.length - 1];
  eq(notice.kind, 'focus-started', '通知 kind');
  ok(notice.title.indexOf('开始了') === 0, '通知模板生效: ' + notice.title);

  const hooks = host.emitHook('onTransition', mother.history()[mother.history().length - 1]);
  eq(hooks.length, 1, '钩子命中 1 条');
  eq(hooks[0].message, 'focus focus', '钩子消息插值');
  ok(host.getTrace().some(x => x.hook === 'onTransition' && x.type === 'log'), '钩子留痕');

  // 叠加顺序：order 小的先，order 大的后覆盖
  const second = makeManifest({
    id: 'user.demo.long-focus@1',
    name: '长专注',
    version: '1.0.0',
    order: 10,
    policy: { focusMs: 2000 },
    focusLevel: 2,
    sceneOverrides: { workFocus: { intensity: 70 } },
    noticeTemplates: { 'focus-started': { title: '第二标题' } },
    hooks: []
  });
  eq(host.install(second).ok, true, '安装第二个扩展');
  eq(host.enable(second.id).ok, true, '启用第二个扩展');
  eq(host.resolvePolicy(FAST_POLICY).focusMs, 2000, 'order 大的覆盖策略');
  eq(host.resolveFocusLevel(), 2, 'order 大的覆盖专注力');
  eq(host.projectScene({ kind: 'workFocus', label: '工作中', colorRole: 'focus', intensity: 80, pulse: 'breathe-slow', priority: 'active' }).intensity, 70, 'order 大的覆盖场景');
  eq(host.renderNotice({ kind: 'focus-started', title: 't', body: 'b' }).title, '第二标题', 'order 大的覆盖通知模板');

  // 原子替换：非法 manifest 不得破坏现有版本
  const badReplace = makeManifest({
    id: manifest.id,
    name: '坏扩展',
    sceneOverrides: { alert: { intensity: 10, pulse: 'blink', priority: 'alarm' } }
  });
  const before = host.get(manifest.id);
  const rep = host.install(badReplace);
  eq(rep.ok, false, '非法替换被拒');
  eq(host.get(manifest.id).name, before.name, '旧版本保持不动');

  // 导出/导入扩展库
  const store = host.exportStore();
  const host2 = authoringMod.createExtensionHost({ now: () => 3000 });
  const imp = host2.importStore(store);
  eq(imp.ok, true, '扩展库导入成功: ' + JSON.stringify(imp.errors));
  eq(host2.list().length, 2, '导入 2 个扩展');
  eq(host2.resolvePolicy(FAST_POLICY).focusMs, 2000, '导入后策略一致');
  eq(host2.get(manifest.id).enabled, true, '导入后启用状态保持');

  const badStore = host2.importStore({ version: 1, extensions: [{ manifest: badReplace, enabled: true }] });
  eq(badStore.ok, false, '非法扩展库导入被拒');
  eq(host2.list().length, 2, '失败导入不破坏现有扩展库');

  // 关闭与卸载
  eq(host.disable(second.id).ok, true, '停用第二个扩展');
  eq(host.resolvePolicy(FAST_POLICY).focusMs, 1500, '停用后回到第一个扩展策略');
  eq(host.uninstall(manifest.id).ok, true, '卸载第一个扩展');
  eq(host.list().length, 1, '剩 1 个扩展');
  eq(host.resolvePolicy(FAST_POLICY).focusMs, 1000, '无启用扩展回到底座策略');
  eq(host.uninstall('user.missing.ext@1').ok, false, '卸载不存在扩展报错');
});

// ---------- P4 ----------

t('P4 PC 局域网宿主：HTTP 鉴权/事件/SSE/扩展启停/重启恢复/静态页', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'method-platform-'));
  const token = 't0k';
  const srv1 = daemonMod.createMethodHostServer({
    port: 0, host: '127.0.0.1', token: token, dataDir: dir,
    policy: FAST_POLICY, autoClock: false
  });
  let srv2 = null;
  try {
    const info1 = await srv1.start();
    const base1 = 'http://127.0.0.1:' + info1.port;

    const ping = await httpRequest(base1, 'GET', '/ping', null);
    eq(ping.status, 200, 'ping 无令牌可访问');
    eq(ping.json.name, 'pomodoro-method', 'ping 标识');

    const noauth = await httpRequest(base1, 'GET', '/api/snapshot', null);
    eq(noauth.status, 401, '无令牌 401');
    eq(noauth.json.error.code, 'E_AUTH', '无令牌错误码');

    let res = await httpRequest(base1, 'GET', '/api/snapshot', token);
    eq(res.status, 200, '带令牌读快照');
    eq(res.json.data.stage, 'init', '初始阶段 init');

    const page = await httpRequest(base1, 'GET', '/method-api.html', null);
    eq(page.status, 200, '静态控制台可访问');
    ok(page.text.indexOf('method-client.js') >= 0, '静态页引用轻客户端');

    res = await httpRequest(base1, 'POST', '/api/tasks', token, { clientId: 'pc', seq: 1, title: 'HTTP 任务', plannedTomatoes: 2 });
    eq(res.status, 200, 'POST /api/tasks 成功');
    const taskId = res.json.data.task.id;

    res = await httpRequest(base1, 'POST', '/api/events', token, { clientId: 'pc', seq: 2, event: 'prepare' });
    eq(res.json.data.transition.to, 'ready', 'HTTP prepare → ready');

    res = await httpRequest(base1, 'POST', '/api/events', token, { clientId: 'pc', seq: 3, event: 'start', taskId: taskId });
    eq(res.json.data.transition.to, 'focus', 'HTTP start → focus');

    const dup = await httpRequest(base1, 'POST', '/api/events', token, { clientId: 'pc', seq: 3, event: 'start', taskId: taskId });
    eq(dup.json.duplicate, true, 'HTTP 重复事件幂等');

    res = await httpRequest(base1, 'GET', '/api/snapshot', token);
    eq(res.json.data.stage, 'focus', '快照 focus');
    eq(res.json.data.activeTaskId, taskId, '快照活动任务');

    const hist1 = await httpRequest(base1, 'GET', '/api/history', token);
    eq(hist1.json.data.length, 2, '重复请求不增历史');

    res = await httpRequest(base1, 'POST', '/api/events', token, { clientId: 'pc', seq: 4, event: 'stage-timeout' });
    eq(res.status, 400, '时钟事件经 HTTP 被拒');
    eq(res.json.error.code, 'E_EVENT_FORBIDDEN', 'HTTP 时钟事件错误码');

    res = await httpRequest(base1, 'POST', '/api/events', token, { clientId: 'pc', seq: 4, event: 'pause' });
    eq(res.status, 200, '被拒的时钟事件未消耗 seq，pause 可用 seq=4');
    eq(res.json.data.transition.to, 'pause', 'pause → pause 阶段');

    // SSE 推送
    const sse = await openSse(base1, '/api/stream?token=' + token);
    ok(sse.contentType.indexOf('text/event-stream') === 0, 'SSE Content-Type');
    ok(sse.text().indexOf('"apiVersion":1') >= 0, 'SSE 首帧带快照');
    sse.close();

    // 扩展开发接口经 HTTP：安装 + 启用（策略/专注力/钩子）
    const manifest = makeManifest({
      id: 'user.demo.http-ext@1',
      name: 'HTTP 扩展',
      version: '1.0.0',
      policy: { focusMs: 1500 },
      focusLevel: 2,
      sceneOverrides: { workFocus: { intensity: 40, pulse: 'none' } },
      noticeTemplates: { 'focus-started': { title: '扩展标题' } },
      hooks: [{ on: 'onTransition', when: { to: 'focus' }, emit: [{ type: 'log', message: 'hit {{to}}' }] }]
    });
    res = await httpRequest(base1, 'POST', '/api/extensions/validate', token, { manifest: manifest });
    eq(res.json.data.ok, true, 'HTTP 校验通过');

    res = await httpRequest(base1, 'POST', '/api/extensions/install', token, { manifest: manifest });
    eq(res.status, 200, 'HTTP 安装扩展');
    eq(res.json.data.extension.enabled, false, '安装后默认未启用');

    res = await httpRequest(base1, 'POST', '/api/extensions/enable', token, { id: manifest.id });
    eq(res.status, 200, 'HTTP 启用扩展');
    res = await httpRequest(base1, 'GET', '/api/snapshot', token);
    eq(res.json.data.domain.policy.focusMs, 1500, '扩展开启后母体策略更新');
    eq(res.json.data.focusLevel, 2, '扩展开启后专注力更新');

    // reset → prepare → start，触发 onTransition 钩子留痕
    res = await httpRequest(base1, 'POST', '/api/events', token, { clientId: 'pc', seq: 5, event: 'reset' });
    eq(res.json.data.transition.to, 'init', 'reset → init');
    res = await httpRequest(base1, 'POST', '/api/events', token, { clientId: 'pc', seq: 6, event: 'prepare' });
    res = await httpRequest(base1, 'POST', '/api/events', token, { clientId: 'pc', seq: 7, event: 'start', taskId: taskId });
    eq(res.json.data.transition.to, 'focus', '再次 start → focus');

    const trace = await httpRequest(base1, 'GET', '/api/extensions/trace', token);
    ok(trace.json.data.some(x => x.hook === 'onTransition' && x.message === 'hit focus'), 'HTTP 扩展钩子被调用并留痕');

    await srv1.stop();

    // 重启：同一数据目录恢复母体状态与扩展库
    srv2 = daemonMod.createMethodHostServer({
      port: 0, host: '127.0.0.1', token: token, dataDir: dir,
      policy: FAST_POLICY, autoClock: false
    });
    const info2 = await srv2.start();
    const base2 = 'http://127.0.0.1:' + info2.port;
    res = await httpRequest(base2, 'GET', '/api/snapshot', token);
    eq(res.json.data.stage, 'focus', '重启后阶段恢复 focus');
    eq(res.json.data.activeTaskId, taskId, '重启后活动任务恢复');
    eq(res.json.data.domain.policy.focusMs, 1500, '重启后扩展策略恢复');
    eq(res.json.data.focusLevel, 2, '重启后扩展专注力恢复');

    const hist2 = await httpRequest(base2, 'GET', '/api/history', token);
    eq(hist2.json.data.length, 6, '重启后历史 6 条（reset 只清计数不清历史）');

    const exts = await httpRequest(base2, 'GET', '/api/extensions', token);
    eq(exts.json.data.extensions.length, 1, '重启后扩展库恢复');
    eq(exts.json.data.active.length, 1, '重启后扩展保持启用');
  } finally {
    await srv1.stop();
    if (srv2) await srv2.stop();
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  }
});

// ---------- P5 ----------

t('P5 轻客户端与 API 控制台静态接线', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url: url, opts: opts });
    return { ok: true, status: 200, json: async () => ({ ok: true, apiVersion: 1, data: {} }) };
  };
  class FakeES {
    constructor(url) { esUrl = url; }
    addEventListener(name, fn) { esHandlers[name] = fn; }
    close() { closed = true; }
  }
  let esUrl = null;
  let esHandlers = {};
  let closed = false;
  const client = clientMod.createMethodClient({ baseUrl: 'http://host:8787/', token: 'abc', fetchImpl: fakeFetch, clientId: 'cli-1', EventSourceImpl: FakeES });
  await client.prepare();
  eq(calls[0].url, 'http://host:8787/api/events', '事件地址拼接');
  eq(calls[0].opts.headers['X-Aicu-Token'], 'abc', '令牌放请求头');
  let body = JSON.parse(calls[0].opts.body);
  eq(body.clientId, 'cli-1', 'clientId 透传');
  eq(body.seq, 1, 'seq 自增 1');
  eq(body.event, 'prepare', 'event 透传');

  await client.addTask('写文档', 2);
  eq(calls[1].url, 'http://host:8787/api/ops', '任务操作走 /api/ops');
  body = JSON.parse(calls[1].opts.body);
  eq(body.op, 'task.add', 'op=task.add');
  eq(body.seq, 2, 'seq 自增 2');
  eq(body.payload.title, '写文档', '任务标题');
  eq(body.payload.plannedTomatoes, 2, '计划番茄数');

  await client.enableExtension('user.demo.ext@1');
  body = JSON.parse(calls[2].opts.body);
  eq(calls[2].url, 'http://host:8787/api/extensions/enable', '扩展启启用 URL');
  eq(body.id, 'user.demo.ext@1', '扩展 id');

  // SSE 订阅（伪 EventSource）
  const received = [];
  const sub = client.subscribe((data) => received.push(data), null, null);
  eq(esUrl, 'http://host:8787/api/stream?token=abc', 'SSE 地址带 token');
  esHandlers.state({ data: JSON.stringify({ type: 'state', seq: 3 }) });
  eq(received.length, 1, 'SSE state 回调');
  eq(received[0].seq, 3, 'SSE 数据解析');
  sub.close();
  eq(closed, true, 'SSE 可关闭');

  const webDir = path.join(__dirname, '..', 'web');
  const html = fs.readFileSync(path.join(webDir, 'method-api.html'), 'utf8');
  const apiJs = fs.readFileSync(path.join(webDir, 'method-api.js'), 'utf8');
  const clientJs = fs.readFileSync(path.join(webDir, 'method-client.js'), 'utf8');
  ok(html.indexOf('src="method-client.js"') >= 0, '控制台引入 method-client.js');
  ok(html.indexOf('src="method-api.js"') >= 0, '控制台引入 method-api.js');
  ok(html.indexOf('http://') < 0 && html.indexOf('https://') < 0, '控制台不依赖外部资源');
  ok(html.indexOf('id="workflow-standalone"') >= 0, '控制台开头有母体独立运行工作流');
  ok(html.indexOf('id="workflow-standalone"') < html.indexOf('id="api-token"'), '工作流位于连接区之前');
  ok(html.indexOf('传感器') >= 0 && html.indexOf('更高效') >= 0, '控制台使用说明覆盖传感器与高效工作');
  ok(html.indexOf('id="usage-guide"') > html.indexOf('id="api-token"'), '使用说明位于页面末尾（连接区之后）');
  ok(html.indexOf('href="#usage-guide"') > 0, '顶部工作流可跳到末尾使用说明');
  ok(apiJs.indexOf('renderWorkflow') >= 0, '控制台按快照驱动工作流高亮');
  const guidePath = path.join(__dirname, '..', '..', 'doc', '🟣-产品', '02-母体独立运行使用说明.md');
  ok(fs.existsSync(guidePath), '使用说明文档存在');
  ok(apiJs.indexOf('createMethodClient') >= 0, '控制台通过客户端调用接口');
  ok(clientJs.indexOf('/api/events') >= 0 && clientJs.indexOf('/api/ops') >= 0, '客户端覆盖事件与扩展入口');
  ok(fs.existsSync(path.join(__dirname, '..', 'pc', 'method-daemon.js')), 'PC 宿主文件存在');
});

// ===== 异步 TAP runner =====

(async function main() {
  let pass = 0;
  let fail = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      pass++;
      console.log('ok - ' + name);
    } catch (e) {
      fail++;
      console.log('not ok - ' + name);
      console.log('  ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n  ') : e));
    }
  }
  console.log('\n# pass ' + pass + ' / ' + (pass + fail));
  if (fail > 0) process.exit(1);
})();
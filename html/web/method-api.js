// web/method-api.js — 局域网宿主 API 控制台（P11）：只调用标准接入接口与扩展开发接口
(function () {
  'use strict';

  const $ = function (id) { return document.getElementById(id); };
  const METHOD_API_DOCS = () => window.location.origin + '/api/info';

  const SAMPLE_MANIFEST = {
    schemaVersion: 1,
    id: 'user.demo.short-focus@1',
    name: '演示：柔和的专注场景',
    version: '1.0.0',
    kind: 'rules',
    description: '把专注场景改成中等强度正弦呼吸，并给通知换文案（示例扩展）',
    policy: { focusMs: 1500000, shortBreakMs: 300000, longBreakMs: 900000, longBreakEvery: 4 },
    focusLevel: 1,
    sceneOverrides: { workFocus: { intensity: 60, pulse: 'sine' } },
    noticeTemplates: { 'focus-started': { title: '专注开始', body: '{{title}} · 保持节奏' } },
    hooks: [
      { on: 'onTransition', when: { to: 'focus' }, emit: [{ type: 'log', message: '进入专注（扩展留痕）' }] }
    ]
  };

  let client = null;
  let stream = null;
  let lastTaskId = null;
  let seq = 1;
  let connected = false;
  let hasTask = false;
  let lastSnapshot = null;

  const WF_STAGE_LABEL = {
    init: '待准备', ready: '准备就绪 · 可开始专注', focus: '专注中', pause: '已暂停',
    shortBreak: '短休中', longBreak: '长休中', done: '计划完成 · 可复盘',
    aborted: '已中止 · 可复盘', exception: '异常 · 可点「从异常恢复」'
  };

  function setWfBadge(text, tone) {
    const el = $('wf-now');
    if (!el) return;
    el.textContent = text;
    if (tone) el.setAttribute('data-tone', tone);
    else el.removeAttribute('data-tone');
  }

  function renderWorkflow(data) {
    const steps = {};
    document.querySelectorAll('#wf-steps li').forEach(function (li) {
      steps[li.getAttribute('data-wf')] = li;
    });
    function setState(name, state) {
      if (steps[name]) steps[name].setAttribute('data-state', state);
    }
    if (!steps.host) return;
    if (!connected) {
      setState('host', 'active');
      setState('connect', 'todo');
      setState('plan', 'todo');
      setState('run', 'todo');
      setState('review', 'todo');
      setWfBadge('未连接', null);
      return;
    }
    setState('host', 'done');
    setState('connect', 'done');
    if (!hasTask) {
      setState('plan', 'active');
      setState('run', 'todo');
      setState('review', 'todo');
      setWfBadge('已连接 · 下一步：建任务', 'active');
      return;
    }
    setState('plan', 'done');
    const snap = (data && data.snapshot) ? data.snapshot : data;
    const stage = snap && snap.stage;
    const activeStages = ['ready', 'focus', 'pause', 'shortBreak', 'longBreak'];
    if (activeStages.indexOf(stage) >= 0) {
      setState('run', 'active');
      setState('review', (snap && snap.tomatoCount > 0) ? 'done' : 'todo');
    } else if (stage === 'done' || stage === 'aborted' || stage === 'exception') {
      setState('run', 'done');
      setState('review', 'active');
    } else {
      setState('run', 'active');
      setState('review', (snap && snap.tomatoCount > 0) ? 'done' : 'todo');
    }
    const bad = stage === 'exception' || stage === 'aborted';
    setWfBadge(WF_STAGE_LABEL[stage] || ('阶段：' + (stage || '—')), bad ? 'warn' : 'active');
  }

  function log(text) {
    const box = $('api-log');
    const line = '[' + new Date().toLocaleTimeString() + '] ' + text;
    box.textContent = box.textContent === '—' ? line : (line + '\n' + box.textContent);
    const lines = box.textContent.split('\n');
    if (lines.length > 80) box.textContent = lines.slice(0, 80).join('\n');
  }

  function showJson(id, value) {
    $(id).textContent = JSON.stringify(value, null, 2);
  }

  function renderSnapshot(data) {
    if (!data) return;
    lastSnapshot = data;
    showJson('api-snapshot', data);
    renderWorkflow(data);
  }

  function apiErrorText(res) {
    if (!res) return '无响应';
    if (res.error) return (res.error.code || 'E_ERR') + ': ' + (res.error.message || '');
    return JSON.stringify(res);
  }

  function ensureClient() {
    const token = ($('api-token').value || '').trim();
    if (!client || client.token !== token) {
      if (stream) { stream.close(); stream = null; }
      client = window.MethodClient.createMethodClient({
        baseUrl: '',
        token: token,
        clientId: 'console-' + Math.random().toString(36).slice(2, 8),
        startSeq: seq
      });
    }
    return client;
  }

  async function refreshSnapshot() {
    if (!client) return;
    try {
      const res = await client.snapshot();
      if (res && res.ok) renderSnapshot(res.data);
      else log('snapshot 失败：' + apiErrorText(res));
    } catch (e) { log('snapshot 异常：' + (e.message || e)); }
  }

  async function refreshExtensions() {
    if (!client) return;
    try {
      const list = await client.extensions();
      if (list && list.ok) showJson('api-extensions', list.data);
      const trace = await client.extensionTrace();
      if (trace && trace.ok) showJson('api-trace', trace.data);
    } catch (e) { log('扩展列表异常：' + (e.message || e)); }
  }

  async function connect() {
    const c = ensureClient();
    connected = false;
    renderWorkflow(lastSnapshot);
    $('api-conn').textContent = '连接中…';
    try {
      const ping = await c.ping();
      if (!ping || !ping.ok) throw new Error('ping 失败');
      const info = await c.info();
      if (!info || !info.ok) {
        $('api-conn').textContent = '鉴权失败';
        log('info 失败：' + apiErrorText(info));
        return;
      }
      connected = true;
      try {
        const tasksRes = await c.tasks();
        if (tasksRes && tasksRes.ok) {
          const list = tasksRes.data && Array.isArray(tasksRes.data.tasks) ? tasksRes.data.tasks : tasksRes.data;
          hasTask = Array.isArray(list) && list.length > 0;
        }
      } catch (e) { /* 任务查询失败不阻塞连接 */ }
      $('api-conn').textContent = '已连接 · ' + (info.data.name || 'pomodoro-method') + ' API v' + info.data.apiVersion;
      log('已连接宿主：' + METHOD_API_DOCS());
      renderWorkflow(lastSnapshot);
      await refreshSnapshot();
      await refreshExtensions();
      if (stream) stream.close();
      stream = c.subscribe(function (data) {
        if (data && data.snapshot) renderSnapshot(data.snapshot);
        if (data && data.extensions) showJson('api-extensions', { active: data.extensions, op: data.op });
      }, function () {
        $('api-conn').textContent = 'SSE 重连中…';
      }, function () {
        $('api-conn').textContent = '已连接（SSE 推送中）';
      });
    } catch (e) {
      $('api-conn').textContent = '连接失败';
      log('连接异常：' + (e.message || e));
    }
  }

  async function sendEvent(eventName) {
    if (!ensureClient()) return;
    const extra = {};
    if (eventName === 'start' && lastTaskId) extra.taskId = lastTaskId;
    try {
      const res = await client.sendEvent(eventName, extra);
      showJson('api-last', res);
      log('事件 ' + eventName + ' → ' + (res.ok ? 'ok' : apiErrorText(res)));
      if (res.ok && res.data && res.data.transition && res.data.transition.activeTaskId) {
        lastTaskId = res.data.transition.activeTaskId;
      }
      await refreshSnapshot();
    } catch (e) { log('事件异常：' + (e.message || e)); }
  }

  async function addTask() {
    if (!ensureClient()) return;
    try {
      const res = await client.addTask(($('api-task-title').value || '').trim(), 1);
      showJson('api-last', res);
      if (res.ok) {
        lastTaskId = res.data.task.id;
        hasTask = true;
        renderWorkflow(lastSnapshot);
        log('添加任务：' + res.data.task.title + '（' + lastTaskId + '）');
      } else log('添加任务失败：' + apiErrorText(res));
      await refreshSnapshot();
    } catch (e) { log('添加任务异常：' + (e.message || e)); }
  }

  async function setFocus() {
    if (!ensureClient()) return;
    try {
      const res = await client.setFocus(Number($('api-focus').value));
      showJson('api-last', res);
      log('专注力 → ' + (res.ok ? 'ok' : apiErrorText(res)));
      await refreshSnapshot();
    } catch (e) { log('设置专注力异常：' + (e.message || e)); }
  }

  function readManifest() {
    try {
      return { ok: true, value: JSON.parse($('api-manifest').value) };
    } catch (e) {
      log('manifest 不是合法 JSON：' + (e.message || e));
      return { ok: false };
    }
  }

  async function extensionAction(kind) {
    if (!ensureClient()) return;
    if (kind === 'validate' || kind === 'install') {
      const parsed = readManifest();
      if (!parsed.ok) return;
      try {
        const res = kind === 'validate'
          ? await client.validateExtension(parsed.value)
          : await client.installExtension(parsed.value);
        showJson('api-last', res);
        log((kind === 'validate' ? '校验' : '安装') + ' → ' + (res.ok ? 'ok' : apiErrorText(res)));
        if (res.ok && kind === 'install' && res.data && res.data.extension) {
          $('api-ext-id').value = res.data.extension.id;
        }
        await refreshExtensions();
      } catch (e) { log('扩展操作异常：' + (e.message || e)); }
      return;
    }
    const id = ($('api-ext-id').value || '').trim();
    if (!id) { log('请先填写扩展 id'); return; }
    try {
      let res;
      if (kind === 'enable') res = await client.enableExtension(id);
      else if (kind === 'disable') res = await client.disableExtension(id);
      else res = await client.uninstallExtension(id);
      showJson('api-last', res);
      log(kind + ' ' + id + ' → ' + (res.ok ? 'ok' : apiErrorText(res)));
      await refreshExtensions();
      await refreshSnapshot();
    } catch (e) { log('扩展操作异常：' + (e.message || e)); }
  }

  async function runQuery(name) {
    if (!ensureClient()) return;
    try {
      let res;
      if (name === 'history') res = await client.history();
      else if (name === 'deliveries') res = await client.deliveries();
      else if (name === 'records') res = await client.records();
      else if (name === 'gantt') res = await client.gantt();
      else if (name === 'tasks') res = await client.tasks();
      else res = await client.sessions();
      showJson('api-query', res);
      log('查询 ' + name + ' → ' + (res.ok ? 'ok' : apiErrorText(res)));
    } catch (e) { log('查询异常：' + (e.message || e)); }
  }

  function init() {
    $('api-manifest').value = JSON.stringify(SAMPLE_MANIFEST, null, 2);
    const params = new URLSearchParams(window.location.search);
    const t = params.get('token');
    if (t) $('api-token').value = t;

    $('btn-api-connect').addEventListener('click', connect);
    $('btn-api-refresh').addEventListener('click', refreshSnapshot);
    $('btn-api-addtask').addEventListener('click', addTask);
    $('btn-api-focus').addEventListener('click', setFocus);
    document.querySelectorAll('[data-api-event]').forEach(function (btn) {
      btn.addEventListener('click', function () { sendEvent(btn.getAttribute('data-api-event')); });
    });
    $('btn-api-validate').addEventListener('click', function () { extensionAction('validate'); });
    $('btn-api-install').addEventListener('click', function () { extensionAction('install'); });
    $('btn-api-enable').addEventListener('click', function () { extensionAction('enable'); });
    $('btn-api-disable').addEventListener('click', function () { extensionAction('disable'); });
    $('btn-api-uninstall').addEventListener('click', function () { extensionAction('uninstall'); });
    $('btn-api-extlist').addEventListener('click', refreshExtensions);
    $('btn-api-history').addEventListener('click', function () { runQuery('history'); });
    $('btn-api-deliveries').addEventListener('click', function () { runQuery('deliveries'); });
    $('btn-api-records').addEventListener('click', function () { runQuery('records'); });
    $('btn-api-gantt').addEventListener('click', function () { runQuery('gantt'); });
    $('btn-api-tasks').addEventListener('click', function () { runQuery('tasks'); });
    $('btn-api-sessions').addEventListener('click', function () { runQuery('sessions'); });

    if (t) connect();
  }

  init();
})();
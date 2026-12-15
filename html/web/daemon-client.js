// web/daemon-client.js — PC 侧 daemon 浏览器客户端（M8 S-C，零依赖）
//
// 经 http 拉 /status（JSON 快照：每 proc 运行态/事件数/封印态/os_pid）+ 经 SSE 订阅 /events
// （实时封印条目广播）。既能被浏览器 <script> 直接使用（window.createDaemonClient），
// 也能被 tests/test_web_glue.js 注入假客户端（window.createDaemonClient = fakeFactory）。
//
// 设计依据：doc/AICU-SS-番茄灯PC侧proc进程与双proc架构-2026-10-21.md §6.1（本地 WS/SSE 只读推送）
//           + S-C（web P5 升级「PC proc 进程面板」，无 daemon 回落本地模拟）。

'use strict';

(function (root) {
  // 真实连接器：浏览器用 fetch 轮询 /status + EventSource 订阅 /events
  function realConnector(url) {
    let es = null;
    let timer = null;
    return {
      start(handlers) {
        const onStatus = handlers.onStatus || function () {};
        const onEvent = handlers.onEvent || function () {};
        const onError = handlers.onError || function () {};
        const poll = () => {
          fetch(url + '/status')
            .then(r => r.json())
            .then(onStatus)
            .catch(onError);
        };
        poll();
        timer = setInterval(poll, 1000);
        try {
          es = new EventSource(url + '/events');
          es.onmessage = (ev) => { try { onEvent(JSON.parse(ev.data)); } catch (e) {} };
          es.onerror = onError;
        } catch (e) { onError(e); }
      },
      stop() {
        if (timer) { clearInterval(timer); timer = null; }
        if (es) { try { es.close(); } catch (e) {} es = null; }
      }
    };
  }

  // 空客户端：无 daemon 能力时的安全兜底（Web 测试台 Node 环境 / 注入缺失）
  function nullClient() {
    return {
      isConnected: () => false,
      on: () => {},
      connect: () => false,
      disconnect: () => {},
      status: () => null,
      url: null
    };
  }

  function createDaemonClient(opts) {
    opts = opts || {};
    const connector = opts.connector || realConnector;
    const url = opts.url || 'http://127.0.0.1:7700';
    let connected = false;
    let lastStatus = null;
    let conn = null;
    const listeners = { status: [], event: [], conn: [] };
    function emit(type, payload) { listeners[type].forEach(cb => { try { cb(payload); } catch (e) {} }); }

    return {
      get url() { return url; },
      isConnected() { return connected; },
      lastStatus() { return lastStatus; },
      on(type, cb) { if (listeners[type]) listeners[type].push(cb); },
      connect(targetUrl) {
        const u = targetUrl || url;
        conn = connector(u);
        conn.start({
          onStatus: (st) => { lastStatus = st; connected = true; emit('status', st); },
          onEvent: (ev) => emit('event', ev),
          onError: () => { connected = false; emit('conn', false); }
        });
        emit('conn', true);
        return true;
      },
      disconnect() {
        if (conn) conn.stop();
        conn = null;
        connected = false;
        emit('conn', false);
      },
      status() { return lastStatus; }
    };
  }

  root.createDaemonClient = createDaemonClient;
  root.nullDaemonClient = nullClient;
})(typeof window !== 'undefined' ? window : this);

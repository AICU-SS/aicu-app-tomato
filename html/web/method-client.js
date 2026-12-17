// web/method-client.js — 番茄工作法母体 · 标准接入接口的浏览器/Node 轻客户端（P11）
//
// 只做「HTTP + SSE + 令牌 + clientId/seq 自增」的薄封装；规则都在母体宿主里。
// 可被浏览器 <script> 直接引入（window.MethodClient），也可在 Node 测试里 require。

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MethodClient = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function trimSlash(s) {
    return String(s || '').replace(/\/+$/, '');
  }

  function buildQuery(params) {
    if (!params) return '';
    const parts = [];
    for (const k of Object.keys(params)) {
      const v = params[k];
      if (v === undefined || v === null || v === '') continue;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
    }
    return parts.length ? ('?' + parts.join('&')) : '';
  }

  function createMethodClient(opts) {
    const o = opts || {};
    const baseUrl = trimSlash(o.baseUrl || '');
    const token = o.token || '';
    const fetchImpl = o.fetchImpl || (typeof fetch === 'function' ? fetch.bind(typeof globalThis !== 'undefined' ? globalThis : self) : null);
    const EventSourceImpl = o.EventSourceImpl || (typeof EventSource !== 'undefined' ? EventSource : null);
    const clientId = o.clientId || ('web-' + Math.random().toString(36).slice(2, 10));
    let seq = Number.isFinite(Number(o.startSeq)) ? Number(o.startSeq) : 0;

    function nextSeq() {
      seq += 1;
      return seq;
    }

    async function request(method, path, body, reqOpts) {
      if (!fetchImpl) throw new Error('method-client: 当前环境没有 fetch');
      const headers = Object.assign({}, o.headers || {});
      if (token) headers['X-Aicu-Token'] = token;
      let payload;
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
      }
      const res = await fetchImpl(baseUrl + path, {
        method: method,
        headers: headers,
        body: payload,
        signal: reqOpts && reqOpts.signal
      });
      let json = null;
      try { json = await res.json(); } catch (e) { throw new Error('method-client: 响应不是 JSON（HTTP ' + res.status + '）'); }
      if (!res.ok && (!json || json.ok !== false)) {
        throw new Error('method-client: HTTP ' + res.status);
      }
      return json;
    }

    function get(path, params) {
      return request('GET', path + buildQuery(params));
    }

    function chooseSeq(extra) {
      if (extra && Number.isInteger(extra.seq) && extra.seq > 0) return extra.seq;
      return nextSeq();
    }

    function mutate(op, payload, extra) {
      const body = Object.assign({
        clientId: clientId,
        seq: chooseSeq(extra),
        op: op,
        payload: payload
      }, extra && extra.reason ? { reason: extra.reason } : {});
      // reason 放 payload 里由宿主读；这里保持 body 简洁
      if (extra && extra.reason) body.payload = Object.assign({}, payload, { reason: extra.reason });
      return request('POST', '/api/ops', body);
    }

    function sendEvent(event, extra) {
      const e = extra || {};
      const body = {
        clientId: clientId,
        seq: chooseSeq(e),
        event: event
      };
      if (e.taskId !== undefined) body.taskId = e.taskId;
      if (e.reason !== undefined) body.reason = e.reason;
      if (e.plannedTomatoes !== undefined) body.plannedTomatoes = e.plannedTomatoes;
      return request('POST', '/api/events', body);
    }

    function subscribe(onState, onError, onOpen) {
      if (!EventSourceImpl) throw new Error('method-client: 当前环境没有 EventSource');
      const url = baseUrl + '/api/stream' + (token ? ('?token=' + encodeURIComponent(token)) : '');
      const es = new EventSourceImpl(url);
      const handler = (ev) => {
        let data = null;
        try { data = JSON.parse(ev.data); } catch (e) { return; }
        if (typeof onState === 'function') onState(data);
      };
      if (typeof es.addEventListener === 'function') es.addEventListener('state', handler);
      else es.onmessage = handler;
      if (typeof onError === 'function') es.onerror = onError;
      if (typeof onOpen === 'function') es.onopen = onOpen;
      return {
        close: () => { try { es.close(); } catch (e) { /* ignore */ } },
        source: es
      };
    }

    return {
      clientId: clientId,
      token: token,
      baseUrl: baseUrl,
      nextSeq: nextSeq,
      getSeq: () => seq,
      ping: () => request('GET', '/ping'),
      info: () => request('GET', '/api/info'),
      snapshot: () => request('GET', '/api/snapshot'),
      history: () => request('GET', '/api/history'),
      deliveries: (filter) => get('/api/deliveries', filter || {}),
      records: (filter) => get('/api/records', filter || {}),
      gantt: (filter) => get('/api/gantt', filter || {}),
      tasks: (filter) => get('/api/tasks', filter || {}),
      sessions: (filter) => get('/api/sessions', filter || {}),
      devices: () => request('GET', '/api/devices'),
      errors: () => request('GET', '/api/errors'),
      sendEvent: sendEvent,
      prepare: (extra) => sendEvent('prepare', extra),
      start: (extra) => sendEvent('start', extra),
      pause: (extra) => sendEvent('pause', extra),
      resume: (extra) => sendEvent('resume', extra),
      skip: (extra) => sendEvent('skip', extra),
      finish: (extra) => sendEvent('finish', extra),
      abort: (extra) => sendEvent('abort', extra),
      recover: (extra) => sendEvent('recover', extra),
      reset: (extra) => sendEvent('reset', extra),
      addTask: (title, plannedTomatoes, extra) => mutate('task.add', {
        title: title === undefined ? '' : title,
        plannedTomatoes: plannedTomatoes
      }, extra),
      updateTask: (id, patch, extra) => mutate('task.update', { id: id, patch: patch || {} }, extra),
      setFocus: (level, extra) => mutate('focus.set', { level: level }, extra),
      noticeReceipt: (noticeId, receipt, extra) => mutate('notice.receipt', { noticeId: noticeId, receipt: receipt }, extra),
      noticeAck: (noticeId, extra) => mutate('notice.ack', { noticeId: noticeId }, extra),
      deviceEvent: (event, extra) => mutate('device.event', { event: event }, extra),
      reconcileDevice: (params, extra) => mutate('device.reconcile', params || {}, extra),
      bindDevice: (deviceId, role, extra) => mutate('device.bind', { deviceId: deviceId, role: role }, extra),
      extensions: () => request('GET', '/api/extensions'),
      extensionTrace: () => request('GET', '/api/extensions/trace'),
      validateExtension: (manifest) => request('POST', '/api/extensions/validate', { manifest: manifest }),
      installExtension: (manifest) => request('POST', '/api/extensions/install', { manifest: manifest }),
      enableExtension: (id) => request('POST', '/api/extensions/enable', { id: id }),
      disableExtension: (id) => request('POST', '/api/extensions/disable', { id: id }),
      uninstallExtension: (id) => request('POST', '/api/extensions/uninstall', { id: id }),
      subscribe: subscribe
    };
  }

  return { createMethodClient: createMethodClient };
});
// web/page-bridge.js — App 页面桥：把一个 page.html 关进沙箱，用 postMessage 与宿主讲
//
// 定位：core/app-host.js 是「谁能拿到灯」的判定，本文件是「页面怎么和它说话」的通道。
//   宿主逻辑不碰 DOM（所以能在 Node 里测）；碰 DOM 的部分全部收在这里。
//
// 纪律（CUSTOM-SPEC §15）：
//   1. sandbox 只给 allow-scripts。不给 allow-same-origin（给了页面就能读 localStorage、
//      伪造同源请求），不给 allow-top-navigation（给了页面就能把测试台导走）。
//   2. 页面发什么都要过 capability 检查与限流，本文件不做二次信任——一律交 host.feed。
//   3. 页面崩了，灯不能跟着黑（§18.1）。iframe 出错只记一次失败，灯由宿主持有继续跑完。
//   4. 页面不许白屏：出错要把「最后已知状态 + 时间戳」写回页面所在的卡片，不是留个空框。
//
// 依据：apps/CUSTOM-SPEC.md §15（消息协议）§18（兜底）

'use strict';

(function (root) {

  function createPageBridge(opts) {
    const o = opts || {};
    const host = o.host;
    const appId = o.appId;
    const sandboxAttr = o.sandboxAttr || 'sandbox="allow-scripts"';
    const logger = o.logger || function () {};

    let iframe = null;
    let container = null;
    let lastReplyAt = 0;
    let requests = 0;

    // 消息合法性：只认本 App 的 iframe 发来的、形状对的对象
    function onMessage(ev) {
      const m = ev.data;
      if (!m || typeof m !== 'object' || Array.isArray(m)) return;

      // 只收自己那个 iframe 的消息（多 App 同页时必须区分，否则会串台）
      if (iframe && ev.source && ev.source !== iframe.contentWindow) return;

      requests += 1;
      lastReplyAt = Date.now();

      const reply = host.feed(appId, m);
      const msg = reply.ok
        ? { v: m.v, id: m.id, ok: true, data: reply.data || {} }
        : { v: m.v, id: m.id, ok: false, error: reply.error };

      try {
        if (iframe && iframe.contentWindow) iframe.contentWindow.postMessage(msg, '*');
      } catch (e) {
        // 页面已经没了：不抛，灯还在宿主手里跑
        logger('[page-bridge] 回包失败: ' + e.message);
      }
    }

    function mount(el, entryUrl) {
      if (!el) throw new Error('page-bridge.mount 需要一个挂载容器');
      unmount();
      container = el;
      iframe = document.createElement('iframe');
      iframe.className = 'app-page';
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.setAttribute('referrerpolicy', 'no-referrer');
      iframe.setAttribute('title', appId);
      iframe.src = entryUrl;

      iframe.addEventListener('error', function () {
        host.recordFailure(appId, 'iframe 加载失败');
        renderFallback('页面加载失败');
      });

      el.appendChild(iframe);
      window.addEventListener('message', onMessage);
      logger('[page-bridge] mount ' + appId + ' ← ' + entryUrl);
      return iframe;
    }

    function unmount() {
      window.removeEventListener('message', onMessage);
      if (iframe && container && iframe.parentNode === container) container.removeChild(iframe);
      iframe = null;
      container = null;
    }

    // §15 的「不许白屏」：崩了也要能看见最后状态与时间
    function renderFallback(reason, snapshot) {
      if (!container) return;
      const when = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      const pct = snapshot && typeof snapshot.perceptual === 'number'
        ? snapshot.perceptual.toFixed(1) + '%' : '—';
      container.innerHTML =
        '<div class="app-fallback">' +
        '<div class="dim">' + (reason || '页面无响应') + '</div>' +
        '<div>最后已知亮度：<b>' + pct + '</b></div>' +
        '<div class="dim">' + when + ' · 灯由宿主持有，仍按原计划执行</div>' +
        '</div>';
    }

    function stats() {
      return { requests: requests, lastReplyAt: lastReplyAt, mounted: !!iframe };
    }

    return { mount: mount, unmount: unmount, renderFallback: renderFallback, stats: stats };
  }

  root.createPageBridge = createPageBridge;
})(typeof window !== 'undefined' ? window : this);
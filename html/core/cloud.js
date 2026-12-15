// core/cloud.js — AICU-SS 番茄灯小程序 · 联网对比池契约与离线骨架（M4 联网对比）
//
// 定位：P4 联网对比（同知识点 + 同学段匿名 ABC）的**中立契约层**。
// 解除 M4 阻塞（云侧对比池未部署）的做法 = 设计文档 §8.3「模拟云」：
//   把"真实云池"抽象为同一契约，离线时用本地匿名聚合顶替群体，联网后换真实校准带。
//
// 铁律：本文件零微信专有 API / 零网络调用；真网络通信在 pages/ 适配层（离线优先，云只在需要时升级）。
//   本模块只定义契约 + 离线 mock 实现 + 断网缓存 + 联网对账骨架。
//
// 契约（云兼容接口，真实云端与离线 mock 同签名）：
//   submitLocal(anchorKey, stats) → 提交本地锚点统计（离线入 pending 缓存）
//   fetchCompare(anchorKey)       → 返回同锚点匿名 ABC 基准 { available, peer_avg, peer_n, band }
//   reconcile()                   → 离线→在线切换时冲刷 pending + 拉取基准（对账）
// band 来自 fetchCompare，供 efficiency.assess(stats, band) 替换本地暂定带（云校准）。

'use strict';

// 云连接模式（离线优先：新流程先过中间，云只在需要时升级）
const CloudMode = Object.freeze({
  ONLINE: 'online',
  OFFLINE: 'offline'
});

// 构造一个对比池实例。
//   opts.mode     初始模式（默认 OFFLINE）
//   opts.baseline 匿名基准库（mock：{ [anchorKey]: { peer_avg_breaks_per_round, peer_n } }）
//                 真实云端实现：从服务端按同学段聚合拉取，结构同
function createCloud(opts) {
  const o = opts || {};
  let mode = (o.mode === CloudMode.ONLINE) ? CloudMode.ONLINE : CloudMode.OFFLINE;
  const baseline = o.baseline || Object.create(null);
  const pending = [];          // 断网缓存：{ anchorKey, stats, at }
  let lastReconciled = false;

  function setMode(m) {
    if (m !== CloudMode.ONLINE && m !== CloudMode.OFFLINE) {
      throw new Error('createCloud.setMode: 非法模式 ' + m);
    }
    mode = m;
  }
  function getMode() { return mode; }

  // 提交本地锚点统计到对比池。
  //   离线：入 pending 缓存，返回 { synced:false, queued }
  //   在线（mock）：并入 baseline（peer_n+1，刷新 peer_avg 为滑动平均）
  function submitLocal(anchorKey, stats) {
    if (!anchorKey) throw new Error('submitLocal: anchorKey 必填');
    const entry = { anchorKey: anchorKey, stats: stats, at: (stats && stats.end) || 0 };
    if (mode === CloudMode.OFFLINE) {
      pending.push(entry);
      return { synced: false, queued: pending.length };
    }
    const avg = (stats && typeof stats.avg_breaks_per_round === 'number')
      ? stats.avg_breaks_per_round : null;
    const b = baseline[anchorKey] || { peer_avg_breaks_per_round: 0, peer_n: 0 };
    if (avg !== null) {
      // 滑动平均（mock 群体聚合；真实云池由服务端权威聚合，此处仅结构对齐）
      const n = b.peer_n + 1;
      b.peer_avg_breaks_per_round = (b.peer_avg_breaks_per_round * b.peer_n + avg) / n;
      b.peer_n = n;
      baseline[anchorKey] = b;
    }
    return { synced: true, queued: pending.length };
  }

  // 拉取同锚点 + 同学段匿名 ABC 基准（云兼容）。
  //   返回 { available, anchorKey, peer_avg_breaks_per_round, peer_n, band, compared }
  //   available=false → 真实云池尚未有该锚点群体（P4 据以提示"联网后获取对比"）
  // band：a_max/b_max 由群体均值派生（mock 比例；真实云池由服务端下发校准带，形状对齐 efficiency.assess）
  function fetchCompare(anchorKey) {
    const b = baseline[anchorKey];
    if (!b || b.peer_n === 0) {
      return {
        available: false,
        anchorKey: anchorKey,
        peer_avg_breaks_per_round: null,
        peer_n: 0,
        band: null,
        compared: false
      };
    }
    const peerAvg = b.peer_avg_breaks_per_round;
    // 校准带（mock 派生；真实云池：服务端按同学段下发；结构对齐 efficiency.DEFAULT_LOCAL_BAND）
    const band = {
      avg_breaks_per_round: {
        a_max: Math.max(0, peerAvg * 0.8),
        b_max: peerAvg * 1.5
      }
    };
    return {
      available: true,
      anchorKey: anchorKey,
      peer_avg_breaks_per_round: peerAvg,
      peer_n: b.peer_n,
      band: band,
      compared: true
    };
  }

  // 联网对账：离线→在线切换时冲刷 pending 缓存并提交，返回 { flushed, mode }
  // 对账即已联网：flush 前切到 ONLINE，使 submitLocal 走在线分支并入 baseline（而非再回写 pending）
  function reconcile() {
    mode = CloudMode.ONLINE;
    const flushed = pending.length;
    const items = pending.splice(0, pending.length);
    for (const e of items) submitLocal(e.anchorKey, e.stats);
    lastReconciled = true;
    return { flushed: flushed, mode: mode };
  }

  function pendingCount() { return pending.length; }
  function isReconciled() { return lastReconciled; }

  return {
    setMode: setMode,
    getMode: getMode,
    submitLocal: submitLocal,
    fetchCompare: fetchCompare,
    reconcile: reconcile,
    pendingCount: pendingCount,
    isReconciled: isReconciled,
    _baseline: baseline,
    _pending: pending
  };
}

module.exports = { CloudMode, createCloud };

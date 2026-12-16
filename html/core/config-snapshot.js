// core/config-snapshot.js — 配置留痕：改了什么、什么时候、谁改的，事后能一条条查回来
//
// 依据：apps/CUSTOM-SPEC.md §16 判定 2（"用户改得比出厂更松"取"生效但留痕"，不取"拒绝"）
//        §14 的 config.snapshot 能力（原本只有读，没有写侧）
//
// 一条必须先说清的区别：
//   §16 说的"生效但留痕"——**不是"先生效，有空再记"**，而是"不因改动更松而拒绝"。
//   留痕本身是生效的前提：记不下来就不许改。理由和错误通道的"先封印后发送"完全同构——
//   一件事如果只在生效之后才可能被记录，那它在记录里就是不存在的，事后所有举证都失去依据。
//
// 因此 record() 失败时调用方必须放弃这次编辑，而不是"先应用、稍后补记"。
// 接口刻意做成 {ok:false} 而不是抛错：一个表单里改了三项，第一项记不下就整批不动，
// 调用方需要知道"是因为留痕失败"，而不是 catch 一个异常再猜。

'use strict';

const layers = require('./config-layers');

const MAX_RECORDS = 512;   // 单 App 留痕条数上限；满了丢最旧（并计数，不静默）

// ── 摘要：稳定、键序无关、非密码学 ───────────────────────────────────
// 与 err-channel 的 ctxHash 同源思路（FNV-1a 64 位）。**不是安全边界**：
// 它挡不住有意伪造，只能让"事后补一条"或"删一条"在链上显出断裂。
// 真要抗篡改，换固件侧 SHA-256，接口不变。
function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  const ks = Object.keys(v).sort();
  return '{' + ks.map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
}

function fnv1a64(str) {
  // 分两段 32 位算，拼成 16 位十六进制
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i) & 0xff;
    h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i) & 0xff; h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
}

function digestOf(rec, prevHash) {
  return fnv1a64(prevHash + '|' + stableStringify({
    appId: rec.appId, layer: rec.layer, path: rec.path,
    from: rec.from, to: rec.to, at: rec.at, actor: rec.actor, seq: rec.seq
  }));
}

// 校验一条链：prevHash 接得上、内容与摘要相符、seq 连续。
// 第三条是必须的——只查 prevHash 的话，把中间一条删掉再重算后面那条的 hash，
// 内存里看不出问题；seq 跳号是删改最难抹平的痕迹。
function verifyChain(list, appId) {
  const problems = [];
  let prevHash = 'genesis';
  let prevSeq = 0;
  for (const r of list || []) {
    if (r.seq !== prevSeq + 1 && !r.chainTruncated) {
      problems.push({ appId: appId, seq: r.seq, why: 'seq 不连续（' + prevSeq + '→' + r.seq + '），中间被删过' });
      return { ok: false, problems: problems };
    }
    if (r.prevHash !== prevHash && !r.chainTruncated) {
      problems.push({ appId: appId, seq: r.seq, why: 'prevHash 断裂' });
      return { ok: false, problems: problems };
    }
    const want = digestOf(r, prevHash);
    if (want !== r.hash) {
      problems.push({ appId: appId, seq: r.seq, why: '内容与摘要不符（被改动过）' });
      return { ok: false, problems: problems };
    }
    prevHash = r.hash;
    prevSeq = r.seq;
  }
  return { ok: problems.length === 0, problems: problems };
}

function createConfigSnapshot(opts) {
  const o = opts || {};
  const ledger = o.ledger;
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const maxRecords = o.maxRecords || MAX_RECORDS;

  const byApp = new Map();   // appId → [record]
  const stats = { recorded: 0, rejected: 0, dropped: 0, sealedSkipped: 0 };

  // 只读：查不到就返回空数组，**不顺手创建**（history() 查一个从没改过的 App 不该留下空条目）
  function chainOf(appId) {
    return byApp.get(appId) || [];
  }

  // 写：确保这个 appId 有自己的链。首版漏了这一步——chainOf 返回的是新数组，
  // push 完就丢了，byApp 永远是空的，于是 history() 一直为 0 条。
  function chainForWrite(appId) {
    if (!byApp.has(appId)) byApp.set(appId, []);
    return byApp.get(appId);
  }

  // 记一条。**必须先落账本再返回 ok**——顺序反了就是"改了但查不到"。
  function record(entry) {
    const e = entry || {};
    const appId = e.appId;
    if (typeof appId !== 'string' || !appId) return { ok: false, reason: 'bad-app' };

    // 会话层不进快照（§16：session 只活在当前会话，不落盘、不进快照）
    if (layers.VOLATILE_LAYERS.indexOf(e.layer) >= 0) {
      return { ok: false, reason: 'volatile-layer', detail: e.layer + ' 不进快照' };
    }

    const chk = layers.checkEdit(e.layer, { path: e.path, to: e.to });
    if (!chk.ok) {
      if (chk.reason === 'sealed') stats.sealedSkipped += 1;
      stats.rejected += 1;
      return chk;
    }

    const chain = chainForWrite(appId);
    const prevHash = chain.length ? chain[chain.length - 1].hash : 'genesis';
    const seq = chain.length ? chain[chain.length - 1].seq + 1 : 1;
    const rec = {
      seq: seq,
      appId: appId,
      layer: e.layer,
      path: e.path,
      from: 'from' in e ? e.from : null,
      to: e.to,
      at: e.at !== undefined ? e.at : now(),
      actor: e.actor || null
    };
    rec.hash = digestOf(rec, prevHash);
    rec.prevHash = prevHash;

    // 先封印：账本写不进去，这条就不存在，编辑也不该生效
    if (ledger && typeof ledger.append === 'function') {
      const w = ledger.append({
        kind: 'config-edit',
        appId: appId,
        seq: rec.seq,
        layer: rec.layer,
        path: rec.path,
        from: rec.from,
        to: rec.to,
        at: rec.at,
        actor: rec.actor,
        hash: rec.hash
      });
      if (!w || !w.ok) {
        stats.rejected += 1;
        return { ok: false, reason: 'ledger-unavailable', detail: '配置留痕失败，本次编辑不应生效' };
      }
      rec.ledgerId = w.id;
      rec.seal = w.seal || null;
    } else {
      stats.rejected += 1;
      return { ok: false, reason: 'no-ledger', detail: '没有账本就没有留痕，配置不可改' };
    }

    chain.push(rec);
    if (chain.length > maxRecords) {
      const dropped = chain.shift();
      stats.dropped += 1;
      // 丢了最旧的那条，链首的 prevHash 就悬空了 —— 显式标记，不留"看起来完整"的假象
      if (chain.length) chain[0].chainTruncated = true;
      rec.note = 'dropped:' + dropped.seq;
    }
    stats.recorded += 1;
    return { ok: true, record: rec };
  }

  function history(appId) {
    return chainOf(appId).slice();
  }

  // 重放到当前配置：把留痕当成唯一的真相来源，而不是去问内存里的表单
  function current(appId, base) {
    const chain = chainOf(appId);
    const stack = [];
    const seen = {};
    for (const r of chain) {
      if (!seen[r.layer]) { seen[r.layer] = {}; stack.push({ layer: r.layer, values: seen[r.layer] }); }
      seen[r.layer][r.path] = r.to;
    }
    const ordered = layers.LAYERS
      .filter((l) => seen[l])
      .map((l) => ({ layer: l, values: seen[l] }));
    return layers.resolveAll(base || {}, ordered);
  }

  // 校验链：任何一条被改过、被删过，都要在这里显出断裂。
  // 用可导出的 verifyChain，而不是塞在闭包里——固件侧把记录从存储读回来时，
  // 校验的必须是"读回来的那份"，不是内存里那份；否则验的永远是自己的缓存。
  function verify(appId) {
    const targets = appId ? [[appId, chainOf(appId)]] : Array.from(byApp.entries());
    const problems = [];
    for (const [id, list] of targets) {
      const v = verifyChain(list, id);
      if (!v.ok) problems.push(v.problems[0]);
    }
    return { ok: problems.length === 0, problems: problems };
  }

  return {
    record: record,
    history: history,
    current: current,
    verify: verify,
    state: () => ({ ...stats })
  };
}

module.exports = {
  createConfigSnapshot,
  verifyChain,
  stableStringify,
  fnv1a64,
  MAX_RECORDS
};
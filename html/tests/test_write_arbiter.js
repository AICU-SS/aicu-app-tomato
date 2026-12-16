// tests/test_write_arbiter.js — 写权仲裁回归（W1 单写者 / W2 租约 / CAS by seq / HTTP 通道）
//
// 依据：doc/🔵-physical/03-资源占用与共享模型.md §5、doc/🟠-decision/02-设计决策规约.md §10
// 对应知识库：aicu-ss/knowledge/B-电子工程/B13（资源三分类与写权归属）
//
// 覆盖：A 单写者拒绝第二人 / B 释放后可接管 / C 租约惰性过期 / D renew 与错误 token
//       E CAS 检测覆盖 / F 非持有者不可写 / G 状态快照 / H HTTP 通道（/writer + POST /claim /write）
//
// 铁律：虚拟时钟，零真实定时器；只有 H 组起真实 http（端口 0）。

'use strict';

const path = require('path');
const { createWriteArbiter, MODE, REASON } = require(path.join(__dirname, '..', 'core', 'write-arbiter'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail) + ' - ' + name); }
  catch (e) { fail++; console.log('not ok ' + (pass + fail) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }

function mk(opts) {
  let clock = 1000000;
  const a = createWriteArbiter(Object.assign({ now: () => clock }, opts || {}));
  return { a, tick: (ms) => { clock += ms; }, at: () => clock };
}

// ===== A 单写者：第二人拿不到，且拿到明确 reason =====
t('A1 默认模式是 single', () => {
  const { a } = mk();
  eq(a.mode, MODE.SINGLE);
});
t('A2 首个 claim 成功并拿到 token', () => {
  const { a } = mk();
  const r = a.claim('app1');
  eq(r.ok, true); ok(r.token, 'token 必须非空'); eq(r.writer, 'app1');
});
t('A3 第二人被拒且 reason=held + 回带持有者', () => {
  const { a } = mk();
  a.claim('app1');
  const r = a.claim('app2');
  eq(r.ok, false); eq(r.reason, REASON.HOLDER); eq(r.holder.writer, 'app1');
});
t('A4 single 模式不会随时间过期', () => {
  const { a, tick } = mk();
  a.claim('app1');
  tick(3600 * 1000);
  eq(a.holder().writer, 'app1');
  eq(a.claim('app2').reason, REASON.HOLDER);
});
t('A5 非法 clientId 被拒（白名单防御）', () => {
  const { a } = mk();
  eq(a.claim('').reason, REASON.BAD_CLIENT);
  eq(a.claim(null).reason, REASON.BAD_CLIENT);
});

// ===== B 释放与接管 =====
t('B1 release 后他人可 claim', () => {
  const { a } = mk();
  const r1 = a.claim('app1');
  eq(a.release(r1.token).ok, true);
  eq(a.holder(), null);
  const r2 = a.claim('app2');
  eq(r2.ok, true); eq(r2.writer, 'app2');
});
t('B2 错误 token 不能释放（防误踢）', () => {
  const { a } = mk();
  a.claim('app1');
  eq(a.release('wt_999').reason, REASON.BAD_TOKEN);
  eq(a.holder().writer, 'app1');
});
t('B3 isWriter 只认当前写者', () => {
  const { a } = mk();
  a.claim('app1');
  eq(a.isWriter('app1'), true);
  eq(a.isWriter('app2'), false);
});

// ===== C 租约惰性过期（W2） =====
t('C1 租约到期前仍持有', () => {
  const { a, tick } = mk({ mode: MODE.LEASE, defaultTtlMs: 1000 });
  const r = a.claim('app1');
  eq(r.expiresAt, 1001000);
  tick(999);
  eq(a.holder().writer, 'app1');
});
t('C2 到期后自动释放，第二人可接管', () => {
  const { a, tick } = mk({ mode: MODE.LEASE, defaultTtlMs: 1000 });
  a.claim('app1');
  tick(1000);
  eq(a.holder(), null);
  const r = a.claim('app2');
  eq(r.ok, true); eq(r.writer, 'app2');
});
t('C3 过期后原写者 renew 失败（expired）', () => {
  const { a, tick } = mk({ mode: MODE.LEASE, defaultTtlMs: 1000 });
  const r = a.claim('app1');
  tick(1000);
  eq(a.renew(r.token).reason, REASON.EXPIRED);
});
t('C4 自定义 ttlMs 覆盖默认值', () => {
  const { a } = mk({ mode: MODE.LEASE, defaultTtlMs: 1000 });
  const r = a.claim('app1', { ttlMs: 5000 });
  eq(r.expiresAt, 1005000);
});

// ===== D renew =====
t('D1 renew 延长租约（心跳续租）', () => {
  const { a, tick } = mk({ mode: MODE.LEASE, defaultTtlMs: 1000 });
  const r = a.claim('app1');
  tick(900);
  const rn = a.renew(r.token);
  eq(rn.ok, true); eq(rn.expiresAt, 1001900);
  tick(900);
  eq(a.holder().writer, 'app1');
});
t('D2 错误 token renew 被拒', () => {
  const { a } = mk({ mode: MODE.LEASE });
  a.claim('app1');
  eq(a.renew('wt_999').reason, REASON.BAD_TOKEN);
});
t('D3 single 模式 renew 是幂等空操作', () => {
  const { a } = mk();
  const r = a.claim('app1');
  const rn = a.renew(r.token);
  eq(rn.ok, true); eq(rn.expiresAt, null);
});

// ===== E CAS：覆盖必须可检测（02 §10.4 第 2 条） =====
t('E1 expectedSeq 一致才放行，成功后 seq+1', () => {
  const { a } = mk();
  const r = a.claim('app1');
  const w1 = a.write('app1', r.token, { expectedSeq: 0 });
  eq(w1.ok, true); eq(w1.seq, 1);
});
t('E2 期间被别人写过 → seq-mismatch 并回带 currentSeq', () => {
  const { a } = mk();
  const r = a.claim('app1');
  a.write('app1', r.token, { expectedSeq: 0 });     // 现在 seq = 1
  a.write('app1', r.token, { expectedSeq: 1 });     // 现在 seq = 2
  const stale = a.write('app1', r.token, { expectedSeq: 1 });  // 拿着旧版本号写
  eq(stale.ok, false); eq(stale.reason, REASON.SEQ_MISMATCH); eq(stale.currentSeq, 2);
});
t('E3 seq 单调不回退', () => {
  const { a } = mk();
  const r = a.claim('app1');
  a.write('app1', r.token); a.write('app1', r.token);
  eq(a.seq(), 2);
  a.release(r.token);
  const r2 = a.claim('app2');
  const w = a.write('app2', r2.token);
  eq(w.seq, 3);                                   // 换人不重置版本号
});

// ===== F 非持有者不可写（双闸：写权 + token） =====
t('F1 没持有时 write 被拒 not-holder', () => {
  const { a } = mk();
  const r = a.claim('app1');
  eq(a.write('app2', r.token).reason, REASON.NOT_HOLDER);
});
t('F2 持有者用错 token 被拒 bad-token', () => {
  const { a } = mk();
  a.claim('app1');
  eq(a.write('app1', 'wt_999').reason, REASON.BAD_TOKEN);
});
t('F3 租约过期后 write 被拒（防止过期后静默写入）', () => {
  const { a, tick } = mk({ mode: MODE.LEASE, defaultTtlMs: 1000 });
  const r = a.claim('app1');
  tick(1000);
  const w = a.write('app1', r.token);
  eq(w.ok, false); eq(w.reason, REASON.EXPIRED);
});

// ===== G 状态快照（供 /writer 与前端显示） =====
t('G1 status 反映 writer/seq/writable', () => {
  const { a } = mk();
  const s0 = a.status();
  eq(s0.writer, null); eq(s0.writable, true); eq(s0.seq, 0);
  a.claim('app1');
  const s1 = a.status();
  eq(s1.writer, 'app1'); eq(s1.writable, false); eq(s1.claims, 1);
});
t('G2 拒绝次数被计数（诊断用，不参与判定）', () => {
  const { a } = mk();
  a.claim('app1');
  a.claim('app2');
  eq(a.status().denials, 1);
});
t('G3 sweep 是惰性过期的显式入口', () => {
  const { a, tick } = mk({ mode: MODE.LEASE, defaultTtlMs: 100 });
  a.claim('app1');
  tick(100);
  eq(a.sweep(), null);
});

// ===== H HTTP 通道：两个前端在真实服务上协商 =====
async function httpGroup() {
  const { createSSEServer } = require(path.join(__dirname, '..', 'pc', 'proc-daemon'));
  let clock = 5000000;
  const arbiter = createWriteArbiter({ mode: MODE.LEASE, now: () => clock, defaultTtlMs: 60000 });
  const srv = createSSEServer({ logger: () => {}, statusProvider: () => [], arbiter: arbiter });
  const server = await srv.start(0);
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = async (url, body) => {
    const r = await fetch(base + url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    return r.json();
  };
  try {
    const a1 = await post('/claim', { client: 'tab1' });
    eq(a1.ok, true, 'H1 第一个前端拿到写权');
    const a2 = await post('/claim', { client: 'tab2' });
    eq(a2.ok, false, 'H2 第二个前端被拒'); eq(a2.reason, REASON.HOLDER);
    const w1 = await post('/write', { client: 'tab1', token: a1.token, expectedSeq: 0 });
    eq(w1.ok, true, 'H3 持有者可写'); eq(w1.seq, 1);
    const bad = await post('/write', { client: 'tab2', token: a2.token, expectedSeq: 1 });
    eq(bad.ok, false, 'H4 被拒方拿不到 token 也写不进');
    const wj = await (await fetch(base + '/writer')).json();
    eq(wj.writer, 'tab1', 'H5 /writer 暴露当前写者'); eq(wj.seq, 1);
    const rel = await post('/release', { token: 'wt_999' });
    eq(rel.ok, false, 'H6 错误 token 释放被拒');
    const rel2 = await post('/release', { token: a1.token });
    eq(rel2.ok, true, 'H7 释放成功');
    const t2 = await post('/claim', { client: 'tab2' });
    eq(t2.ok, true, 'H8 释放后第二人可接管');
    clock += 60000;
    const after = await post('/write', { client: 'tab2', token: t2.token });
    eq(after.ok, false, 'H9 租约过期后 HTTP 侧写入同样被拒');
    eq(after.reason, REASON.EXPIRED);
  } finally {
    srv.stop();
  }
}

(async () => {
  try { await httpGroup(); pass += 9; }
  catch (e) { fail += 9; console.log('not ok - H 组失败 :: ' + e.message); }
  console.log(`# pass ${pass} / ${pass + fail}`);
  process.exit(fail === 0 ? 0 : 1);
})();
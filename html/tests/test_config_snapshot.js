// tests/test_config_snapshot.js — 配置留痕：改了什么能查回来，改不动的时候要说明为什么
//
// 依据：apps/CUSTOM-SPEC.md §16 判定 2（"生效但留痕"）+ §14 的 config.snapshot（原本只有读侧）
//
// 核心不变量：**留痕失败 → 编辑不生效**。这不是"先生效、稍后补记"，
// 而是与错误通道「先封印后发送」同构的顺序要求。R4/R5/R6 三条在守它。
//
// 覆盖：R 记录闸门（7） / C 链完整性（4） / P 重放（3） / L 容量（2）

'use strict';

const path = require('path');
const S = require(path.join(__dirname, '..', 'core', 'config-snapshot'));
const L = require(path.join(__dirname, '..', 'core', 'config-layers'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail) + ' - ' + name); }
  catch (e) { fail++; console.log('not ok ' + (pass + fail) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }
function notOk(v, msg) { if (v) throw new Error(msg || '断言失败（应为假）'); }

// 可开关失败的假账本；行为与 err-channel 的账本接口一致
function mkLedger(opts) {
  const o = opts || {};
  const recs = new Map();
  let seq = 0;
  let dead = !!o.fail;
  return {
    append(entry) {
      if (dead) return { ok: false };
      seq += 1;
      const id = 'L' + seq;
      recs.set(id, entry);
      return { ok: true, id: id, seal: o.noSeal ? null : 'seal:' + id };
    },
    has(id) { return recs.has(id); },
    die() { dead = true; },
    revive() { dead = false; },
    size() { return recs.size; }
  };
}

function mk(o) {
  const opt = o || {};
  let t = 1000;
  const ledger = opt.ledger || mkLedger();
  const snap = S.createConfigSnapshot({ ledger: ledger, now: () => t, maxRecords: opt.maxRecords });
  return { snap, ledger, tick: (n) => { t += (n || 1); } };
}

const APP = 'user.example.night-focus@1';

// ── R. 记录闸门 ───────────────────────────────────────────────────────

t('R1 正常一条：返回 ok，seq 从 1 起，带账本 id 与封印', () => {
  const { snap, ledger } = mk();
  const r = snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', from: 120, to: 200, actor: 'owner' });
  ok(r.ok, JSON.stringify(r));
  eq(r.record.seq, 1);
  eq(r.record.ledgerId, 'L1');
  eq(r.record.seal, 'seal:L1');
  eq(ledger.size(), 1, '必须真的落进账本');
});

t('R2 sealed 路径拒收，且不占 seq（被拒的编辑不该在历史里留下空号）', () => {
  const { snap } = mk();
  const r = snap.record({ appId: APP, layer: 'l1', path: 'id', to: 'user.evil@1' });
  eq(r.ok, false);
  eq(r.reason, 'sealed');
  eq(snap.history(APP).length, 0);
  const ok1 = snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 200 });
  eq(ok1.record.seq, 1, '被拒的不该占号');
});

t('R3 会话层不进快照（session 只活在当前会话）', () => {
  const { snap } = mk();
  const r = snap.record({ appId: APP, layer: 'session', path: 'sound.onMs', to: 200 });
  eq(r.ok, false);
  eq(r.reason, 'volatile-layer');
});

t('R4 没有账本 → 配置不可改（不返回"先记着"）', () => {
  const snap = S.createConfigSnapshot({ now: () => 1 });
  const r = snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 200 });
  eq(r.ok, false);
  eq(r.reason, 'no-ledger');
});

t('R5 账本写失败 → 拒收，且不得进入历史（留痕失败即编辑失败）', () => {
  const { snap, ledger } = mk();
  ledger.die();
  const r = snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 200 });
  eq(r.ok, false);
  eq(r.reason, 'ledger-unavailable');
  eq(snap.history(APP).length, 0, '没记下来的不许留在历史里');
});

t('R6 顺序：先落账本，再返回 ok（账本里能看到这条时，调用方才被告知成功）', () => {
  const { snap, ledger } = mk();
  let ledgerSizeAtOk = -1;
  const r = snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 200 });
  ledgerSizeAtOk = ledger.size();
  ok(r.ok);
  eq(ledgerSizeAtOk, 1, '返回 ok 的那一刻，账本里必须已经有了');
});

t('R7 appId 缺失或非字符串拒收（留痕必须知道是谁的配置）', () => {
  const { snap } = mk();
  eq(snap.record({ layer: 'l0', path: 'a', to: 1 }).reason, 'bad-app');
  eq(snap.record({ appId: 123, layer: 'l0', path: 'a', to: 1 }).reason, 'bad-app');
});

// ── C. 链完整性 ───────────────────────────────────────────────────────

t('C1 多条记录串成链，链首 prevHash = genesis', () => {
  const { snap, tick } = mk();
  snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 200 });
  tick();
  snap.record({ appId: APP, layer: 'l0', path: 'sound.repeat', to: 5 });
  const h = snap.history(APP);
  eq(h.length, 2);
  eq(h[0].prevHash, 'genesis');
  eq(h[1].prevHash, h[0].hash, '后一条要挂在前一条上');
});

t('C2 校验通过；改掉一条的内容，链就断', () => {
  const { snap } = mk();
  snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 200 });
  snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 300 });
  eq(snap.verify(APP).ok, true);

  const h = snap.history(APP);
  h[1].to = 999;   // 直接篡改内存里那条
  const v = snap.verify(APP);
  eq(v.ok, false, '改过就该验不过');
  eq(v.problems[0].seq, 2);
});

t('C3 删掉中间一条 → seq 跳号，断点被指出来（校验的是传进去的那份链，不是内存缓存）', () => {
  const { snap } = mk();
  snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 200 });
  snap.record({ appId: APP, layer: 'l0', path: 'sound.repeat', to: 5 });
  snap.record({ appId: APP, layer: 'l0', path: 'sound.offMs', to: 500 });
  const h = snap.history(APP);
  // history 返回的是副本（浅拷贝），splice 动不到内部链 —— 所以校验必须能被喂外部的链。
  // 这也正是固件侧的真实情形：记录从存储读回来，验的是读回来那份。
  const broken = [h[0], h[2]];
  const v = S.verifyChain(broken, APP);
  eq(v.ok, false);
  ok(v.problems[0].why.indexOf('seq 不连续') >= 0, '应当报 seq 不连续，实际：' + v.problems[0].why);
});

t('C4 多 App 的链互相独立（A 的改动不影响 B 的校验）', () => {
  const { snap } = mk();
  const B = 'user.other.demo@1';
  snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 200 });
  snap.record({ appId: B, layer: 'l0', path: 'sound.onMs', to: 300 });
  eq(snap.history(APP).length, 1);
  eq(snap.history(B).length, 1);
  eq(snap.history(B)[0].prevHash, 'genesis', 'B 的链不该挂在 A 后面');
  eq(snap.verify().ok, true, '不传 appId 就全查');
});

// ── P. 重放 ───────────────────────────────────────────────────────────

t('P1 从留痕重放当前配置：不信任内存里的表单，只信记下来的', () => {
  const { snap } = mk();
  snap.record({ appId: APP, layer: 'l0', path: 'phases.focus.duration', to: 600000 });
  const base = { phases: { focus: { duration: 1500000, curve: { type: 'ramp', from: 40, to: 0 } } } };
  const r = snap.current(APP, base);
  eq(r.config.phases.focus.duration, 600000);
  eq(r.sources['phases.focus.duration'], 'l0');
});

t('P2 重放按层序合流，不按写入顺序（l0 写在 l1 后面也要按层排）', () => {
  const { snap } = mk();
  snap.record({ appId: APP, layer: 'l1', path: 'phases.focus.duration', to: 300000 });
  snap.record({ appId: APP, layer: 'l0', path: 'phases.focus.duration', to: 3600000 });
  const base = { phases: { focus: { duration: 1500000 } } };
  const r = snap.current(APP, base);
  // l1 在 l0 之后合并；duration 取更严者 → 30 万 < 360 万
  eq(r.config.phases.focus.duration, 300000);
});

t('P3 重放结果与 diff 对得上：说得出改了什么，才证明留痕有用', () => {
  const { snap } = mk();
  snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 200 });
  snap.record({ appId: APP, layer: 'l0', path: 'sound.repeat', to: 5 });
  const base = { sound: { onMs: 120, offMs: 880, repeat: 3 } };
  const r = snap.current(APP, base);
  const d = L.diffOf(base, r.config);
  eq(d.length, 2);
  eq(d[0].path, 'sound.onMs');
  eq(d[0].from, 120);
  eq(d[0].to, 200);
});

// ── L. 容量 ───────────────────────────────────────────────────────────

t('L1 超过上限丢最旧，并计数（不静默）', () => {
  const { snap } = mk({ maxRecords: 2 });
  for (let i = 0; i < 3; i++) {
    snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 100 + i });
  }
  const h = snap.history(APP);
  eq(h.length, 2);
  eq(h[1].to, 102, '最新的必须在');
  eq(snap.state().dropped, 1);
});

t('L2 丢过之后链首显式标记 chainTruncated —— 不留"看起来完整"的假象', () => {
  const { snap } = mk({ maxRecords: 2 });
  for (let i = 0; i < 3; i++) {
    snap.record({ appId: APP, layer: 'l0', path: 'sound.onMs', to: 100 + i });
  }
  const h = snap.history(APP);
  eq(h[0].chainTruncated, true, '链首要知道自己前面被截过');
});

console.log('\n# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
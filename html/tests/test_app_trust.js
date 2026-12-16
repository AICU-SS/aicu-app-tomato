// tests/test_app_trust.js — 信任根：包字节确定、验签、两级信任合成
//
// 依据：apps/CUSTOM-SPEC.md §14.2（红档）· §21（包格式与验签）
//
// 这里用真 ECDSA P-256（node:crypto）签名与验签，**不是 mock**：
// 验签逻辑如果只用假签名测，最容易错的两处（覆盖范围、DER 编码）都测不出来。
//
// 覆盖：K 打包（6） / V 验签（7） / L 两级信任（4） / R 红档联动（3）

'use strict';

const path = require('path');
const crypto = require('crypto');
const T = require(path.join(__dirname, '..', 'core', 'app-trust'));
const A = require(path.join(__dirname, '..', 'core', 'app-manifest'));

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('ok ' + (pass + fail) + ' - ' + name); }
  catch (e) { fail++; console.log('not ok ' + (pass + fail) + ' - ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || '') + ' 期望=' + JSON.stringify(b) + ' 实际=' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }
function throws(fn, msg) {
  let hit = false;
  try { fn(); } catch (_) { hit = true; }
  if (!hit) throw new Error(msg || '应当抛错但没有');
}

// 两对真密钥：一对在白名单，一对不在
const K1 = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const K2 = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const KNOWN = T.addToKeyring(T.emptyKeyring(), K1.publicKey);

const FILES = [
  { path: 'manifest.json', data: JSON.stringify({ schemaVersion: 1, id: 'user.t.demo@1' }) },
  { path: 'page.html', data: '<!doctype html><title>x</title>' }
];

// ── K. 打包 ───────────────────────────────────────────────────────────

t('K1 打包-解析往返：文件内容与路径原样回来', () => {
  const buf = T.pack(FILES);
  const p = T.parse(buf);
  eq(p.files.length, 2);
  eq(p.files[0].path, 'manifest.json');
  eq(p.files[1].path, 'page.html');
  eq(p.files[1].data.toString(), FILES[1].data);
  eq(p.sig.length, 0, '未签名的包签名段必须为空');
});

t('K2 文件顺序不影响字节：同一组文件乱序输入得到同一哈希', () => {
  const a = T.pkgHash(T.pack(FILES));
  const b = T.pkgHash(T.pack([FILES[1], FILES[0]]));
  eq(a, b, '顺序必须被排序抹平，否则两端签名对不上');
});

t('K3 改一个字节，哈希就变（签名失效可检测）', () => {
  const buf = T.pack(FILES);
  const bad = Buffer.from(buf);
  bad[bad.length - 3] ^= 0x01;
  ok(T.pkgHash(buf) !== T.pkgHash(bad));
});

t('K4 路径穿越一律在打包前拒（不等到解包）', () => {
  throws(() => T.pack([{ path: '../etc/passwd', data: 'x' }]), '.. 必须拒');
  throws(() => T.pack([{ path: '/abs.html', data: 'x' }]), '绝对路径必须拒');
  throws(() => T.pack([{ path: 'a\\b.html', data: 'x' }]), '反斜杠必须拒');
  throws(() => T.pack([{ path: 'a//b.html', data: 'x' }]), '空段必须拒');
  throws(() => T.pack([{ path: 'a\0b', data: 'x' }]), 'NUL 必须拒');
});

t('K5 重复路径直接拒，不静默取后一个', () => {
  throws(() => T.pack([{ path: 'a', data: '1' }, { path: 'a', data: '2' }]));
});

t('K6 空文件列表被拒；截断包与追加字节都被拒', () => {
  throws(() => T.pack([]), '空包无意义');
  const buf = T.pack(FILES);
  throws(() => T.parse(buf.subarray(0, buf.length - 1)), '截断必须抛');
  throws(() => T.parse(Buffer.concat([buf, Buffer.from([0])])), '尾部追加字节必须抛');
});

// ── V. 验签 ───────────────────────────────────────────────────────────

t('V1 未签名的包恒为 user（unsigned），不是"默认通过"', () => {
  const r = T.verifyTrust(T.pack(FILES), KNOWN);
  eq(r.verifiedTrust, T.TRUST.USER);
  eq(r.reason, 'unsigned');
});

t('V2 白名单里的钥签名 → signed，且 signerFp 就是那支钥', () => {
  const sealed = T.sign(T.pack(FILES), K1.privateKey);
  const r = T.verifyTrust(sealed, KNOWN);
  eq(r.verifiedTrust, T.TRUST.SIGNED);
  eq(r.reason, 'verified');
  eq(r.signerFp, T.fpOf(K1.publicKey));
});

t('V3 白名单外的钥签名 → user（no-match）：能签不算数，被认才算', () => {
  const sealed = T.sign(T.pack(FILES), K2.privateKey);
  const r = T.verifyTrust(sealed, KNOWN);
  eq(r.verifiedTrust, T.TRUST.USER);
  eq(r.reason, 'no-match');
  ok(r.tried.indexOf(T.fpOf(K1.publicKey)) >= 0, '日志要能说清试过哪些槽');
});

t('V4 签名后改内容 → 验不过（覆盖范围真的包含文件段）', () => {
  const sealed = T.sign(T.pack(FILES), K1.privateKey);
  const p = T.parse(sealed);
  const tampered = Buffer.from(sealed);
  // 动 manifest 内容里的一个字符（在 signed 段内）
  const idx = sealed.indexOf(Buffer.from('user.t.demo'));
  ok(idx > 0, '定位失败，测试本身有问题');
  tampered[idx] = 'X'.charCodeAt(0);
  const r = T.verifyTrust(tampered, KNOWN);
  eq(r.verifiedTrust, T.TRUST.USER);
  eq(r.reason, 'no-match');
});

t('V5 换一个文件名但内容不变 → 也验不过（路径在签名范围内）', () => {
  const sealed = T.sign(T.pack(FILES), K1.privateKey);
  const p = T.parse(sealed);
  const renamed = T.pack([
    { path: 'manifest.json', data: p.files[0].data },
    { path: 'page2.html', data: p.files[1].data }
  ]);
  const r = T.verifyTrust(T.sign(renamed, K2.privateKey), KNOWN);
  eq(r.verifiedTrust, T.TRUST.USER);
});

t('V6 已签名的包不许二次签名（会覆盖前一个 signer）', () => {
  const sealed = T.sign(T.pack(FILES), K1.privateKey);
  throws(() => T.sign(sealed, K2.privateKey));
});

t('V7 坏包与空 keyring 各有明确的 reason，不抛到调用方', () => {
  const bad = T.verifyTrust(Buffer.from('not a package'), KNOWN);
  eq(bad.reason, 'bad-package');
  eq(bad.verifiedTrust, T.TRUST.USER);

  const sealed = T.sign(T.pack(FILES), K1.privateKey);
  const none = T.verifyTrust(sealed, T.emptyKeyring());
  eq(none.reason, 'no-keyring');
  eq(none.verifiedTrust, T.TRUST.USER);
});

// ── L. 两级信任 ───────────────────────────────────────────────────────

t('L1 自称 signed 但没验过 → downgraded，effective 仍是 user', () => {
  const r = T.resolveTrust(T.TRUST.SIGNED, T.verifyTrust(T.pack(FILES), KNOWN));
  eq(r.claimed, T.TRUST.SIGNED);
  eq(r.verified, T.TRUST.USER);
  eq(r.effective, T.TRUST.USER, '自称不许提升权限');
  eq(r.downgraded, true);
});

t('L2 验过就是 signed，与 manifest 写什么无关', () => {
  const sealed = T.sign(T.pack(FILES), K1.privateKey);
  const r = T.resolveTrust(undefined, T.verifyTrust(sealed, KNOWN));
  eq(r.effective, T.TRUST.SIGNED, '没自称但验过，也该是 signed');
  eq(r.downgraded, false);
});

t('L3 完全没验（undefined）按 user 处理，不留"默认放过"的口子', () => {
  const r = T.resolveTrust(T.TRUST.SIGNED, undefined);
  eq(r.effective, T.TRUST.USER);
  eq(r.reason, 'not-checked');
  eq(r.downgraded, true);
});

t('L4 keyring 槽位命中与顺序无关；重复加同一支钥不会长出两个槽', () => {
  let kr = T.addToKeyring(T.emptyKeyring(), K2.publicKey);
  kr = T.addToKeyring(kr, K1.publicKey);
  eq(kr.slots.length, 2);
  kr = T.addToKeyring(kr, K1.publicKey);
  eq(kr.slots.length, 2, '同指纹不该重复占槽');
  const sealed = T.sign(T.pack(FILES), K2.privateKey);
  eq(T.verifyTrust(sealed, kr).verifiedTrust, T.TRUST.SIGNED);
});

// ── R. 与红档联动 ─────────────────────────────────────────────────────

t('R1 自称 signed 的包读心率：effective=user → canRead 拒绝', () => {
  const trust = T.resolveTrust(T.TRUST.SIGNED, T.verifyTrust(T.pack(FILES), KNOWN));
  eq(A.canRead(['sensor.read'], 'hr', trust.effective), false,
    '自称签名不等于签名，红档必须挡住');
});

t('R2 真验过的包读心率：放行', () => {
  const sealed = T.sign(T.pack(FILES), K1.privateKey);
  const trust = T.resolveTrust(T.TRUST.SIGNED, T.verifyTrust(sealed, KNOWN));
  eq(A.canRead(['sensor.read'], 'hr', trust.effective), true);
});

t('R3 验签过的包读非红档：本来就能读，签名不改变这一点', () => {
  const trust = T.resolveTrust(undefined, T.verifyTrust(T.pack(FILES), KNOWN));
  eq(A.canRead(['sensor.read'], 'pir', trust.effective), true);
  eq(A.canRead([], 'pir', trust.effective), false, '没声明就是没声明，签名不能替它声明能力');
});

console.log('\n# pass ' + pass + ' / ' + (pass + fail));
if (fail) process.exit(1);
// core/app-trust.js — App 包的信任根：什么算"签名过"，谁说了算
//
// 依据：apps/CUSTOM-SPEC.md §14.2（生理数据红档，只有签名 App 可读）· §21（包格式与验签）
//
// 一句话：**信任的结论由设备上的指纹白名单给出，不由包自己声明。**
// manifest 里写 "trust":"signed" 只是一句自称（claimed）；授权看的是验签结论（verified）。
//
// 三层职责分开，别混：
//   pack()      把一组文件拼成**字节确定**的包（顺序、长度前缀、无空白），这是签名能成立的前提
//   verifyTrust()  用白名单里的公钥验签名，得出 verified
//   resolveTrust() 把 claimed 与 verified 合成 effective —— **授权只看 effective**
//
// 为什么签名必须覆盖字节流而不是"对象序列化结果"：
//   JSON 的键序、空白、数字表示法（1 / 1.0 / 1e0）、Unicode 规范化（NFC/NFD）任何一处不同都会
//   让同一份语义映射到两个不同字节串，于是"签名有效"与"内容相同"不再等价。稳定序列化（错，
//   那是 ctx_hash 需要的性质）在这里恰好是反的：我们要的是**只有一种字节表示**。

'use strict';

const crypto = require('crypto');

const MAGIC = Buffer.from('AICUPKG1', 'latin1'); // 8 字节，含版本前缀
const VERSION = 1;
const HEAD = 11; // magic(8) + version(1) + fileCount(2)
const MAX_PATH_BYTES = 255;
const MAX_FILES = 64;
const MAX_PKG_BYTES = 8 * 1024 * 1024; // 8 MiB，够一个 HTML App 用很久

const TRUST = { USER: 'user', SIGNED: 'signed' };

// ── 路径校验：包里的路径同时是安装路径，穿越必须在解包前就拒 ──────────
function assertPath(p) {
  if (typeof p !== 'string' || !p.length) throw new Error('包内路径为空');
  const b = Buffer.byteLength(p, 'utf8');
  if (b > MAX_PATH_BYTES) throw new Error('包内路径过长（>' + MAX_PATH_BYTES + ' 字节）：' + p);
  if (p.indexOf('\0') >= 0) throw new Error('包内路径含 NUL：' + JSON.stringify(p));
  if (p.indexOf('\\') >= 0) throw new Error('包内路径不许用反斜杠（跨平台歧义）：' + p);
  if (p[0] === '/') throw new Error('包内路径必须是相对路径：' + p);
  if (p.endsWith('/')) throw new Error('包内路径不能以 / 结尾：' + p);
  const segs = p.split('/');
  for (const s of segs) {
    if (s === '' || s === '.' || s === '..') throw new Error('包内路径含空段/./..：' + p);
  }
  return p;
}

// ── 打包：字节确定 ───────────────────────────────────────────────────
// 布局（大端）：
//   [0,8)   "AICUPKG1"
//   [8]     version = 1
//   [9,11)  fileCount u16
//   每文件： pathLen u16 · path utf8 · dataLen u32 · data
//   末尾：   sigLen u16 · sig
// 签名覆盖 [0, sigLen 字段起始) —— 即整包减去签名段本身。
//
// 文件按路径的 **utf8 字节序** 升序排列（不是 localeCompare）：同一组文件在任何平台
// 任何语言环境都得到同一串字节，否则签名在另一端必然验不过。
function pack(files) {
  if (!Array.isArray(files) || !files.length) throw new Error('pack 需要至少一个文件');
  if (files.length > MAX_FILES) throw new Error('文件数超过上限 ' + MAX_FILES);

  const list = files.map((f) => {
    assertPath(f && f.path);
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data === undefined ? '' : f.data), 'utf8');
    return { path: f.path, pathBuf: Buffer.from(f.path, 'utf8'), data: data };
  });

  list.sort((a, b) => Buffer.compare(a.pathBuf, b.pathBuf));

  // 同路径去重：静默保留后一个会让"打出来的包"与"作者以为的包"不一致
  for (let i = 1; i < list.length; i++) {
    if (Buffer.compare(list[i - 1].pathBuf, list[i].pathBuf) === 0) {
      throw new Error('包内有重复路径：' + list[i].path);
    }
  }

  let size = HEAD;
  for (const f of list) size += 2 + f.pathBuf.length + 4 + f.data.length;
  size += 2; // 空签名段
  if (size > MAX_PKG_BYTES) throw new Error('包体积超过上限 ' + MAX_PKG_BYTES);

  const out = Buffer.alloc(size);
  MAGIC.copy(out, 0);
  out[8] = VERSION;
  out.writeUInt16BE(list.length, 9);

  let off = HEAD;
  for (const f of list) {
    out.writeUInt16BE(f.pathBuf.length, off); off += 2;
    f.pathBuf.copy(out, off); off += f.pathBuf.length;
    out.writeUInt32BE(f.data.length, off); off += 4;
    f.data.copy(out, off); off += f.data.length;
  }
  out.writeUInt16BE(0, off); // sigLen = 0：未签名包
  return out;
}

// ── 解析：越界就抛，不猜 ─────────────────────────────────────────────
function parse(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf || []);
  if (b.length < HEAD) throw new Error('包太短，无法解析');
  if (Buffer.compare(b.subarray(0, 8), MAGIC) !== 0) throw new Error('不是 AICUPKG 包（magic 不符）');
  if (b[8] !== VERSION) throw new Error('包版本不支持：' + b[8] + '（本实现只认 ' + VERSION + '）');

  const count = b.readUInt16BE(9);
  if (count > MAX_FILES) throw new Error('包内文件数超上限：' + count);

  const files = [];
  let off = HEAD;
  for (let i = 0; i < count; i++) {
    if (off + 2 > b.length) throw new Error('包在路径长度处截断');
    const plen = b.readUInt16BE(off); off += 2;
    if (off + plen + 4 > b.length) throw new Error('包在路径或数据长度处截断');
    const path = b.subarray(off, off + plen).toString('utf8'); off += plen;
    assertPath(path);
    const dlen = b.readUInt32BE(off); off += 4;
    if (off + dlen > b.length) throw new Error('包在数据段截断：' + path);
    files.push({ path: path, data: b.subarray(off, off + dlen) }); off += dlen;
  }

  if (off + 2 > b.length) throw new Error('包缺少签名长度字段（可能被截断）');
  const sigLen = b.readUInt16BE(off);
  const signedEnd = off; // 签名覆盖到 sigLen 字段之前
  off += 2;
  if (off + sigLen !== b.length) throw new Error('包尾长度与签名长度不一致（被追加或截断）');

  return {
    version: VERSION,
    files: files,
    sig: sigLen ? b.subarray(off, off + sigLen) : Buffer.alloc(0),
    signed: b.subarray(0, signedEnd),
    bytes: b.length
  };
}

// 包哈希：给日志与台账用（也是"这个包是哪个包"的唯一标识）
function pkgHash(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// ── 签名与验签 ───────────────────────────────────────────────────────
// 算法固定 ECDSA P-256 + SHA-256，签名用 DER。
// 不自己实现 SHA-256：一旦自己写，就得跑主仓 specs/kat/*.txt 黄金向量自证，那是另一件事。
// 固件侧用 mbedTLS 同一算法，ABI 不变。
function sign(buf, privateKey) {
  const p = parse(buf);
  if (p.sig.length) throw new Error('这个包已经签过了，不要二次签名（会覆盖前一个 signer）');
  const sig = crypto.sign('sha256', p.signed, { key: privateKey, dsaEncoding: 'der' });
  if (sig.length > 0xffff) throw new Error('签名过长');
  const out = Buffer.alloc(p.bytes + sig.length);
  p.signed.copy(out, 0);
  let off = p.signed.length;
  out.writeUInt16BE(sig.length, off); off += 2;
  sig.copy(out, off);
  return out;
}

// 公钥指纹 = SHA-256(SPKI DER) 的前 8 字节，hex 共 16 字符。
// 只取 8 字节是刻意的：白名单是"防误装/防诱导"的闸门，不是抗碰撞研究，
// 8 字节（64 bit）在 8 个槽位的规模下够用，且能塞进一行日志。
function fpOf(publicKey) {
  const der = Buffer.isBuffer(publicKey)
    ? publicKey
    : publicKey.export({ type: 'spki', format: 'der' });
  return crypto.createHash('sha256').update(der).digest().subarray(0, 8).toString('hex');
}

// keyring：{ version:1, slots:[{ fp, pub }] }，pub 为 SPKI DER 的 base64。
// 白名单存在设备上（NVS），**不在包里**——这是整套方案唯一的实质优势：
// 攻击者可以伪造签名，改不了设备里的指纹表。
function normalizeKeyring(keyring) {
  if (!keyring || typeof keyring !== 'object') return [];
  const slots = Array.isArray(keyring.slots) ? keyring.slots : [];
  const out = [];
  for (const s of slots) {
    if (!s || typeof s.pub !== 'string' || !s.pub) continue;
    let der;
    try { der = Buffer.from(s.pub, 'base64'); } catch (_) { continue; }
    if (!der.length) continue;
    let key;
    try { key = crypto.createPublicKey({ key: der, format: 'der', type: 'spki' }); } catch (_) { continue; }
    out.push({ fp: s.fp || fpOf(der), key: key });
  }
  return out;
}

// 验签结论。**返回值只表达"设备认不认"，不读 manifest 的任何声明。**
// reason 取值：unsigned / no-match / verified / bad-package
function verifyTrust(pkgBuf, keyring) {
  let p;
  try { p = parse(pkgBuf); }
  catch (e) { return { verifiedTrust: TRUST.USER, reason: 'bad-package', detail: e.message, signerFp: null }; }

  if (!p.sig.length) {
    return { verifiedTrust: TRUST.USER, reason: 'unsigned', detail: '包未签名', signerFp: null, pkgHash: pkgHash(pkgBuf) };
  }

  const slots = normalizeKeyring(keyring);
  if (!slots.length) {
    return { verifiedTrust: TRUST.USER, reason: 'no-keyring', detail: '设备上没有任何白名单公钥', signerFp: null, pkgHash: pkgHash(pkgBuf) };
  }

  const tried = [];
  for (const s of slots) {
    tried.push(s.fp);
    let good = false;
    try {
      good = crypto.verify('sha256', p.signed, { key: s.key, dsaEncoding: 'der' }, p.sig);
    } catch (_) { good = false; }
    if (good) {
      return { verifiedTrust: TRUST.SIGNED, reason: 'verified', detail: '命中白名单 ' + s.fp, signerFp: s.fp, pkgHash: pkgHash(pkgBuf) };
    }
  }
  // 走到这里只有两种可能：签名被篡改，或签名者不在白名单。两者从包内无法区分
  // （签名不携带公钥），所以合并成一个 reason，日志里带上试过哪些槽。
  return { verifiedTrust: TRUST.USER, reason: 'no-match', detail: '签名者对不上任何白名单公钥', tried: tried, signerFp: null, pkgHash: pkgHash(pkgBuf) };
}

// ── 两级信任合成：授权只看 effective ─────────────────────────────────
// claimed 来自 manifest（作者自称，可能是编的）；verified 来自验签（设备说了算）。
// 这不是"两个都要满足"，而是"claimed 只在没验过时给出提示，永远不能提升权限"。
function resolveTrust(claimedTrust, verifyResult) {
  const claimed = claimedTrust === TRUST.SIGNED ? TRUST.SIGNED : TRUST.USER;
  const verified = verifyResult && verifyResult.verifiedTrust === TRUST.SIGNED ? TRUST.SIGNED : TRUST.USER;
  return {
    claimed: claimed,
    verified: verified,
    effective: verified, // ← 唯一可以传给 canRead 的值
    downgraded: claimed === TRUST.SIGNED && verified !== TRUST.SIGNED,
    reason: verifyResult ? verifyResult.reason : 'not-checked',
    signerFp: verifyResult ? verifyResult.signerFp || null : null,
    pkgHash: verifyResult ? verifyResult.pkgHash || null : null
  };
}

// ── 一个够用的空 keyring（出厂态：白名单为空 = 谁都没签名）────────────
function emptyKeyring() {
  return { version: 1, slots: [] };
}

// 把公钥加进 keyring（发布侧准备阶段用；设备侧改 keyring 必须物理按键确认）
function addToKeyring(keyring, publicKey) {
  const der = Buffer.isBuffer(publicKey) ? publicKey : publicKey.export({ type: 'spki', format: 'der' });
  const fp = fpOf(der);
  const base = keyring && Array.isArray(keyring.slots) ? keyring : emptyKeyring();
  const slots = base.slots.filter((s) => s.fp !== fp);
  slots.push({ fp: fp, pub: der.toString('base64') });
  return { version: 1, slots: slots };
}

module.exports = {
  MAGIC,
  VERSION,
  TRUST,
  MAX_FILES,
  MAX_PATH_BYTES,
  MAX_PKG_BYTES,
  pack,
  parse,
  pkgHash,
  sign,
  fpOf,
  verifyTrust,
  resolveTrust,
  emptyKeyring,
  addToKeyring
};
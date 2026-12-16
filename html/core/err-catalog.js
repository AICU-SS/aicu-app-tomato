// core/err-catalog.js — 错误规则层：什么算错（B38 §2 的 catalog + eval 两层）
//
// 定位：本仓已经有一套散落各处的错误枚举（dual-control 的 REASON、pairing 的 TAP_REASON、
//   broadcast 的送达失败），但散在三处就无法被枚举、被求值、被一帧带出去。
//   本模块把它们收拢成一张**数据表**，并给出"现在错没错"的求值器。
//
// 四条纪律（B38 §2）：
//   1. catalog 是数据不是代码。新增一条 = 表里一行 + 一个谓词 + 一条测试，不许改求值器。
//   2. eval 只产结论，不做 I/O。它不知道网络存不存在。
//   3. channel 只搬结论，不做判决。
//   4. ledger 先于 channel。先封印后发送。
//
// 本仓的特殊性（08 号文档 §0）：这里没有医疗风险、没有计费，错误几乎全是
//   **会话与协作层面的失配**。所以本仓的 FATAL 不是"出人命"，而是"证据链断了"——
//   一个连记录都写不进去的灯，之后说的每一句话都无法对账。
//
// 码段：B38 规定 0x1xxx 留给仓内私有。本仓按来源分段，段内自增，永不复用。

'use strict';

// ── 严重度（B38 §8.1 三档）───────────────────────────────────────────
// FATAL/BLOCK → 上行抢占，立即
// WARN        → 上行批量，聚合后发
// INFO        → 只落本地，不上行（上了就是噪音，会淹掉真正的错误）
const SEV = Object.freeze({
  INFO: 1,
  WARN: 2,
  FATAL: 3
});

const SEV_NAME = Object.freeze({ 1: 'INFO', 2: 'WARN', 3: 'FATAL' });

// 上行通道：INFO 只落本地
function goesUp(sev) {
  return sev === SEV.WARN || sev === SEV.FATAL;
}

// ── 码段（0x1xxx 仓内私有）───────────────────────────────────────────
const SEG = Object.freeze({
  SESSION: 0x1001,   // 0x1001–0x10FF 会话与双控
  PAIRING: 0x1101,   // 0x1101–0x11FF 配对凭证
  BCAST: 0x1201,     // 0x1201–0x12FF 家人群广播
  APPHOST: 0x1301,   // 0x1301–0x13FF App 宿主
  CHANNEL: 0x1401    // 0x1401–0x14FF 错误通道自身（自指，但必须存在）
});

// ── 码表 ────────────────────────────────────────────────────────────
//
// 每条：
//   code  u16 码值（进帧）
//   key   稳定字符串（进本地账本、进测试、进日志；码值不许当字符串用）
//   sev   三档
//   layer 归属模块（回答"这条该谁来修"）
//   kind  'state' 状态型（evaluate 会跑）/ 'event' 事件型（调用方直接 report）
//   when  状态型谓词：ctx → bool
//
// 判据：**"谁该修"必须能从表里读出来。** 读不出来的错误码，等于把排查工作留给下一个人。

const CODES = Object.freeze([
  // ── 会话与双控（对应 dual-control.js 的 REASON）──────────────────
  {
    code: 0x1001, key: 'toggle-forbidden', sev: SEV.WARN, layer: 'dual-control', kind: 'event',
    why: '发的是 toggle 而不是目标状态——同一句话在两端会解出相反结果'
  },
  {
    code: 0x1002, key: 'seq-stale', sev: SEV.WARN, layer: 'dual-control', kind: 'event',
    why: '乱序到达的旧指令被拒；拒是对的，但要能看见它发生过'
  },
  {
    code: 0x1003, key: 'conflict-lost', sev: SEV.WARN, layer: 'dual-control', kind: 'event',
    why: '并发写了同一格，这一侧输了 CAS'
  },
  {
    code: 0x1004, key: 'bad-op', sev: SEV.WARN, layer: 'dual-control', kind: 'event',
    why: '请求里没有这个操作'
  },
  {
    code: 0x1005, key: 'bad-point', sev: SEV.WARN, layer: 'dual-control', kind: 'event',
    why: '控制点身份不明或越权'
  },
  {
    code: 0x1006, key: 'ended-locked', sev: SEV.WARN, layer: 'dual-control', kind: 'event',
    why: '想改动一段已经结束的会话'
  },
  {
    code: 0x1007, key: 'mute-conflict', sev: SEV.WARN, layer: 'dual-control', kind: 'event',
    why: '静音 CAS 失败（另一侧刚改过），说明两个控制点在同一秒都在动'
  },
  {
    code: 0x1008, key: 'bad-channel', sev: SEV.WARN, layer: 'dual-control', kind: 'event',
    why: '通道标识不认识'
  },
  {
    code: 0x1009, key: 'slot-busy', sev: SEV.INFO, layer: 'dual-control', kind: 'event',
    why: '灯已被占用。这是**预期拒绝**不是故障：一灯一会话，换人要两步。只落本地，不进上行——'
       + '否则家人换个番茄就发一条，上行会被正常操作淹掉'
  },
  {
    code: 0x100A, key: 'ttl-timeout', sev: SEV.INFO, layer: 'dual-control', kind: 'event',
    why: '灯到期。正常生命周期结束，不需要任何人处理'
  },

  // ── 配对（对应 pairing.js 的 TAP_REASON）──────────────────────────
  { code: 0x1101, key: 'tap-expired', sev: SEV.WARN, layer: 'pairing', kind: 'event', why: '凭证超 5 分钟' },
  { code: 0x1102, key: 'tap-used', sev: SEV.WARN, layer: 'pairing', kind: 'event', why: '一次一用，已被用掉' },
  { code: 0x1103, key: 'tap-mismatch', sev: SEV.WARN, layer: 'pairing', kind: 'event', why: '输错码' },
  { code: 0x1104, key: 'tap-exhausted', sev: SEV.WARN, layer: 'pairing', kind: 'event', why: '错满 3 次作废，要重新贴一下' },
  { code: 0x1105, key: 'tap-bad', sev: SEV.WARN, layer: 'pairing', kind: 'event', why: '凭证结构损坏' },

  // ── 广播（本仓独有：其它仓没有"广播"这个面）────────────────────
  {
    code: 0x1201, key: 'bcast-undelivered', sev: SEV.WARN, layer: 'broadcast', kind: 'event',
    why: '08 号文档新增的建议码 BCAST-01：下行帧无 ACK。家人侧看到的是旧状态，'
       + '而"旧状态"与"人真的还在专注"必须能被区分'
  },
  {
    code: 0x1202, key: 'bcast-stale-treat-as-free', sev: SEV.WARN, layer: 'broadcast', kind: 'state',
    when: (c) => c && c.unknownTreatedAsFree === true,
    why: '把 unknown 当成了空闲。这是 broadcast 里最严重的一类误判——'
       + '「我不知道」被读成「没人在用」，灯就会被人抢走'
  },

  // ── App 宿主（本轮新增）──────────────────────────────────────────
  {
    code: 0x1301, key: 'app-rejected', sev: SEV.WARN, layer: 'app-host', kind: 'event',
    why: '用户 App 的 manifest 没通过校验，整份拒收。旧版继续跑'
  },
  {
    code: 0x1302, key: 'app-preempted', sev: SEV.INFO, layer: 'app-host', kind: 'event',
    why: '灯权被更高优先级的 App 拿走了。归档正常，不需要人处理'
  },
  {
    code: 0x1303, key: 'app-rollback', sev: SEV.WARN, layer: 'app-host', kind: 'event',
    why: '连续 3 次启动失败被自动回滚。用户装的东西坏了，设备还是好的'
  },
  {
    code: 0x1304, key: 'app-rate-dropped', sev: SEV.INFO, layer: 'app-host', kind: 'event',
    why: '页面请求超频被丢弃（不排队）。这是背压按设计生效，不是故障'
  },
  {
    code: 0x1306, key: 'app-trust-downgraded', sev: SEV.WARN, layer: 'app-host', kind: 'event',
    why: 'App 自称签名但设备没验过，授权被降级为 user。用户以为它签了名，实际没有——'
       + '这是偏离预期，必须让人看见；否则他会以为自己在用签名版'
  },
  {
    code: 0x1305, key: 'app-page-dead', sev: SEV.WARN, layer: 'app-host', kind: 'state',
    when: (c) => c && c.pageSilentMs >= 1500,
    why: '页面 1500ms 没有应答，但灯还在跑。要让用户知道「界面死了、灯没死」，'
       + '否则他会去拔电源'
  },

  // ── 通道自身（自指）─────────────────────────────────────────────
  {
    code: 0x1401, key: 'ledger-unavailable', sev: SEV.FATAL, layer: 'err-ledger', kind: 'state',
    when: (c) => c && c.ledgerOk === false,
    why: '**本仓唯一的 FATAL**：记录写不进去。B38 的硬顺序是「先封印后发送」，'
       + '账本断了以后，之后每一句上报都无法对账——不是"漏了一条"，是"全部失去依据"'
  },
  {
    code: 0x1402, key: 'frame-no-ref', sev: SEV.FATAL, layer: 'err-channel', kind: 'event',
    why: '下行帧没带 ref_uid。B38 I3 的反例：按"最新那条"去应用纠正，'
       + '结果纠正套到了另一条错误上——不报错，只会悄悄错。所以按 FATAL 处理'
  },
  {
    code: 0x1403, key: 'frame-replay', sev: SEV.WARN, layer: 'err-channel', kind: 'event',
    why: '同一个 nonce 重复到达，按重放丢弃（I2 的另一面）'
  },
  {
    code: 0x1404, key: 'down-unsupported', sev: SEV.WARN, layer: 'err-channel', kind: 'event',
    why: '收到不认识的 verdict 或 rule_ver 漂移'
  }
]);

// key → 条目 的索引（只读）
const BY_KEY = Object.freeze(CODES.reduce((m, e) => { m[e.key] = e; return m; }, {}));
// code → 条目
const BY_CODE = Object.freeze(CODES.reduce((m, e) => { m[e.code] = e; return m; }, {}));

// ── 对外查询 ────────────────────────────────────────────────────────

function get(key) {
  return BY_KEY[key] || null;
}

function byCode(code) {
  return BY_CODE[code] || null;
}

// 事件型上报前的查表：不认识就抛——静默接受未知码等于让 catalog 失去权威
function must(key) {
  const e = BY_KEY[key];
  if (!e) throw new Error('catalog 里没有这条错误: ' + key);
  return e;
}

// ── 求值器（B38 的 err_eval）────────────────────────────────────────
//
// 只跑 kind='state' 的谓词：这些是"现在是否仍然错着"的持续性故障。
// 事件型的（tap-expired 之类）是"刚才那次失败了"，不该每帧重报——由调用方 report。
function evaluate(ctx) {
  const hit = [];
  for (const e of CODES) {
    if (e.kind !== 'state' || typeof e.when !== 'function') continue;
    let on = false;
    try { on = !!e.when(ctx); } catch (_) { on = false; }   // 谓词抛错按"没命中"，不阻断求值
    if (on) hit.push(e);
  }
  // 排序：严重度高在前，同档按码值稳定排序（不许依赖数组顺序，否则换个写法结论就变）
  hit.sort((a, b) => (b.sev - a.sev) || (a.code - b.code));
  return {
    errors: hit,
    worst: hit.length ? hit[0].sev : null,
    worstName: hit.length ? SEV_NAME[hit[0].sev] : null
  };
}

// 码段自检：不许两个条目抢同一个码，不许跨段
function audit() {
  const problems = [];
  const seen = new Map();
  for (const e of CODES) {
    if (seen.has(e.code)) problems.push('码重复 ' + e.code + '：' + seen.get(e.code) + ' / ' + e.key);
    seen.set(e.code, e.key);
    if (!(e.code >= 0x1000 && e.code <= 0x1FFF)) problems.push('越出私有段 0x1xxx：' + e.key);
    if (!SEV_NAME[e.sev]) problems.push('档位非法：' + e.key);
    if (!e.layer) problems.push('缺 layer（谁该修）：' + e.key);
    if (e.kind === 'state' && typeof e.when !== 'function') problems.push('状态型缺谓词：' + e.key);
    if (e.kind === 'event' && typeof e.when === 'function') problems.push('事件型不该有谓词：' + e.key);
  }
  return problems;
}

module.exports = {
  SEV,
  SEV_NAME,
  SEG,
  CODES,
  BY_KEY,
  BY_CODE,
  get,
  byCode,
  must,
  evaluate,
  goesUp,
  audit
};
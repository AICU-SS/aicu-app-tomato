// core/broadcast.js — 家人群广播：把"别打扰我"变成一条可读的信号
//
// 定位：`doc/🟠-decision/06-家人群广播与免打扰.md`。
//   场景：家人在家人群里看到"他现在专注中，约 15 分钟后"，于是不来打断；
//         家里的另一盏灯用缀点提示同一件事，但**不改主人那盏灯的显示**。
//
// 三个面互不派生（这是本模块存在的理由）：
//   control（物理键 / 同账号手机）→ 能改
//   request（跨账号手机）          → 能申请，由设备侧确认
//   observe（家人群）              → 只能看"能不能打扰"，看完什么都不能改
//   把"能看"与"能改"绑在一起，是这类系统最常见的错。
//
// 四条硬规则（每条都对应一个反例，见 doc §9）：
//
//   1. 广播的键是**人**，不是灯。一人多灯取最严档——否则"书房空闲"会被读成"他有空"。
//   2. 时间要粗，且必须**向上**取整（5 分钟粒度）。
//      向上＝给等待者一个"不早到"的下限；向下会让家人提前推门，广播当场失效。
//   3. 只在**跨档**时发，30 秒内往返合并。每分钟推一条的结局是被群静音，被静音的告示等于不存在。
//   4. **未知不等于空闲**：离线/超时一律 `unknown` 且 `treatAsFree=false`。
//      把"我不知道"显示成"空闲"，等于把家人放进一个可能正在专注的房间（同 H25）。
//
// 铁律：零 wx.* / 零浏览器 / 零网络 / 零定时器；时钟与 lastSeen 由调用方注入。

'use strict';

// 三个面
const SURFACE = Object.freeze({
  CONTROL: 'control',
  REQUEST: 'request',
  OBSERVE: 'observe'
});

// 四个可打断档（不是两个：paused 必须独立成 maybe，否则家人永远找不到开口时机）
const BAND = Object.freeze({
  DND: 'dnd',         // running：别说话、别推门
  MAYBE: 'maybe',     // paused：可以问一句短的
  FREE: 'free',       // idle / ended
  UNKNOWN: 'unknown'  // 超时 / 离线 / 状态不明：当作 dnd 处理
});

// 聚合优先级：dnd > maybe > unknown > free
// 注意 unknown 排在 free 之上——"有一盏灯不知道"不许被"另一盏灯空闲"抵消。
const BAND_RANK = Object.freeze({ dnd: 4, maybe: 3, unknown: 2, free: 1 });

const STEP_MS = 5 * 60 * 1000;      // 时间粒度：5 分钟
const MIN_MINUTES = 5;              // 最小档："5 分钟内"
const STALE_MS = 90 * 1000;         // 心跳超时：90 秒没有 lastSeen 即 unknown
const DEBOUNCE_MS = 30 * 1000;      // 往返防抖：30 秒内同一对档位来回跳，合并不发

const VIEWER = Object.freeze({ OWNER: 'owner', FAMILY: 'family', STRANGER: 'stranger' });

function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function isNum(v) { return typeof v === 'number' && isFinite(v); }
function isStr(v) { return typeof v === 'string' && v.length > 0; }

// 会话状态 → 可打断档
function bandOf(state) {
  switch (state) {
    case 'running': return BAND.DND;
    case 'paused': return BAND.MAYBE;
    case 'idle':
    case 'ended': return BAND.FREE;
    default: return BAND.UNKNOWN;
  }
}

// 剩余毫秒 → 粗粒度分钟（向上取整，最小 5）
// 向上取整的理由：广播是给等待者的**下限**。宁可让他晚到 1 分钟，不可让他早到 10 分钟。
function coarseRemaining(ms) {
  if (!isNum(ms)) return null;
  if (ms <= 0) return MIN_MINUTES;            // 到点未结算：最保守的"5 分钟内"
  const steps = Math.ceil(ms / STEP_MS);
  return Math.max(MIN_MINUTES, steps * 5);
}

// 单盏灯的呈现 → 一条 presence 分量
// 入参：{ device, state, lastSeen }；now 由调用方给（便于测试）。
function componentOf(dev, now, staleMs) {
  const stale = isNum(staleMs) ? staleMs : STALE_MS;
  if (!isObj(dev)) return { device: null, band: BAND.UNKNOWN, why: 'no-device' };
  const seenOk = isNum(dev.lastSeen) ? (now - dev.lastSeen <= stale) : false;
  if (!seenOk) return { device: dev.device || null, band: BAND.UNKNOWN, why: 'stale' };
  const band = bandOf(dev.state);
  return { device: dev.device || null, band: band, why: band === BAND.UNKNOWN ? 'bad-state' : null };
}

// 一人多灯 → 一条 presence（取最严档）
function presenceOf(p) {
  const o = isObj(p) ? p : {};
  const now = isNum(o.now) ? o.now : 0;
  const staleMs = isNum(o.staleMs) ? o.staleMs : STALE_MS;
  const list = Array.isArray(o.devices) ? o.devices : [];
  const comps = list.map(function (d) { return componentOf(d, now, staleMs); });

  let band = BAND.UNKNOWN;            // 没有任何呈现 → unknown（不是 free）
  let why = list.length ? null : 'no-presentation';
  if (comps.length) {
    let best = null;
    comps.forEach(function (c) {
      if (!best || BAND_RANK[c.band] > BAND_RANK[best.band]) best = c;
    });
    band = best.band;
    why = best.why;
  }

  // ETA 只在 dnd 有意义；maybe/free 给 null（给个数字会变成"还剩几分钟可以聊"，很怪）
  const etaMin = band === BAND.DND ? coarseRemaining(o.remainingMs) : null;

  // 键是 session（decision 07 §2）：双灯场景两盏灯播同一条会话，广播只能出一条。
  // displayName 只是"让人看懂是哪一盏"，不参与任何判定，也不对外泄露 sessionId。
  return {
    session: isStr(o.session) ? o.session : null,
    displayName: isStr(o.displayName) ? o.displayName : null,
    band: band,
    etaMin: etaMin,
    why: why,
    treatAsFree: band === BAND.FREE,   // unknown 恒 false —— 这是本模块最重要的一行
    at: now
  };
}

// 户内聚合：多条会话（父亲工作 + 孩子作业）只出一句话，不并列展示。
// 理由（06 §11.5 / 07 §2）：并列就会变成比较，而"专注多久"一旦可比较就成了绩效。
function aggregateHousehold(list, opts) {
  const o = opts || {};
  const arr = Array.isArray(list) ? list.filter(function (p) { return isObj(p) && isStr(p.band); }) : [];
  if (!arr.length) {
    return { count: 0, nextFreeMin: null, band: BAND.UNKNOWN, summary: '没有在专注的会话' };
  }
  let dnd = 0;
  let unknown = 0;
  let nextFree = null;
  arr.forEach(function (p) {
    if (p.band === BAND.DND) {
      dnd++;
      if (isNum(p.etaMin)) nextFree = nextFree === null ? p.etaMin : Math.min(nextFree, p.etaMin);
    }
    if (p.band === BAND.UNKNOWN) unknown++;
  });
  // 有一条不知道 → 整句不许断言"没人专注"（未知不等于空闲）
  if (unknown > 0) {
    return {
      count: dnd,
      nextFreeMin: null,
      band: BAND.UNKNOWN,
      summary: dnd > 0
        ? dnd + ' 处在专注，另有 ' + unknown + ' 处状态未知'
        : unknown + ' 处状态未知，可能有人正在专注'
    };
  }
  if (dnd === 0) {
    return { count: 0, nextFreeMin: null, band: BAND.FREE, summary: '都不在专注，可以说话' };
  }
  const tail = nextFree === null ? '' : '，约 ' + nextFree + ' 分钟后有人空出来';
  return {
    count: dnd,
    nextFreeMin: nextFree,
    band: BAND.DND,
    summary: dnd + ' 处在专注' + tail
  };
}

// 跨档才发；unknown 立即发（安全侧不等防抖）；30 秒内往返合并
function shouldPublish(prev, next, opts) {
  const o = opts || {};
  const debounceMs = isNum(o.debounceMs) ? o.debounceMs : DEBOUNCE_MS;
  if (!isObj(next) || !isStr(next.band)) return { publish: false, reason: 'bad-next' };
  if (!isObj(prev) || !isStr(prev.band)) return { publish: true, reason: 'first' };
  if (prev.band === next.band) return { publish: false, reason: 'same-band' };
  if (next.band === BAND.UNKNOWN) return { publish: true, reason: 'to-unknown' };
  const dt = (isNum(next.at) ? next.at : 0) - (isNum(prev.at) ? prev.at : 0);
  if (dt < debounceMs) return { publish: false, reason: 'debounced', pending: next.band };
  return { publish: true, reason: 'band-cross' };
}

// 家人看到的文案（主人看到的是另一套，见 textOf）
const FAMILY_TEXT = Object.freeze({
  dnd: '专注中',
  maybe: '暂停中，可以问一句',
  free: '空闲',
  unknown: '状态未知'
});

function textOf(presence, viewer) {
  if (!isObj(presence)) return '';
  const b = presence.band;
  const base = FAMILY_TEXT[b] || '状态未知';
  if (viewer === VIEWER.OWNER) {
    // 主人视图：可以看精确剩余与原因（这是自己的数据）
    if (b === BAND.DND && isNum(presence.etaMin)) return base + '，约 ' + presence.etaMin + ' 分钟后';
    if (b === BAND.UNKNOWN && presence.why) return base + '（' + presence.why + '）';
    return base;
  }
  // 家人视图：只有粗 ETA，不带原因细节以外的任何东西
  if (b === BAND.DND && isNum(presence.etaMin)) return base + '，约 ' + presence.etaMin + ' 分钟后';
  return base;
}

// 脱敏：family 只拿 band + 粗 ETA + 未知原因；sessionId / 静音 / 历史一律不出户
function redact(presence, viewer) {
  if (!isObj(presence)) return null;
  if (viewer === VIEWER.OWNER) {
    return {
      session: presence.session,
      displayName: presence.displayName,
      band: presence.band,
      etaMin: presence.etaMin,
      why: presence.why,
      treatAsFree: presence.treatAsFree
    };
  }
  if (viewer === VIEWER.FAMILY) {
    return {
      displayName: presence.displayName,   // 家人只看到"哪盏灯"，看不到 sessionId
      band: presence.band,
      etaMin: presence.etaMin,
      // 未知必须给原因，否则家人第一反应是"是不是坏了"
      why: presence.band === BAND.UNKNOWN ? (presence.why || 'unknown') : null,
      text: textOf(presence, VIEWER.FAMILY)
      // 注意：没有 sessionId、没有 muted、没有历史、没有设备位置
    };
  }
  return null;                        // stranger：什么都不给
}

// 观看权：家人可以 observe，但 observe 不等于 control/request
function canObserve(viewer) {
  const v = isObj(viewer) ? viewer : {};
  const kind = v.kind;
  if (kind === VIEWER.OWNER) return { ok: true, surface: SURFACE.OBSERVE };
  if (kind === VIEWER.FAMILY) {
    // 家人必须在群内（groupId 存在）且未被主人关闭共享
    if (!isStr(v.groupId)) return { ok: false, surface: null, reason: 'no-group' };
    if (v.shared === false) return { ok: false, surface: null, reason: 'owner-disabled' };
    return { ok: true, surface: SURFACE.OBSERVE };
  }
  return { ok: false, surface: null, reason: 'not-visible' };
}

// 家人不能借"看得到"去改：observe 面永远拿不到写权
function canWrite(surface) {
  return surface === SURFACE.CONTROL;
}

// 灯上呈现：广播只用缀点，不改主人那盏灯的亮度/颜色/节奏（04 §6 红线）
function lightHint(presence, opts) {
  const o = opts || {};
  const count = isNum(o.count) ? o.count : 4;      // rev A：WS2812B × 4
  const at = isNum(o.pixel) ? o.pixel : count - 1; // 默认最后一颗当缀点
  if (!isObj(presence)) return { mode: 'none', pixel: null };
  if (presence.band === BAND.DND) return { mode: 'dot', pixel: at, brightness: 0.15, breathing: false };
  if (presence.band === BAND.MAYBE) return { mode: 'dot', pixel: at, brightness: 0.08, breathing: true };
  if (presence.band === BAND.UNKNOWN) return { mode: 'dot', pixel: at, brightness: 0.03, breathing: false };
  return { mode: 'none', pixel: null };
}

module.exports = {
  SURFACE,
  BAND,
  BAND_RANK,
  VIEWER,
  STEP_MS,
  MIN_MINUTES,
  STALE_MS,
  DEBOUNCE_MS,
  FAMILY_TEXT,
  bandOf,
  coarseRemaining,
  componentOf,
  presenceOf,
  aggregateHousehold,
  shouldPublish,
  textOf,
  redact,
  canObserve,
  canWrite,
  lightHint
};
// core/daylight.js — 环境光包络：夜里灯不该太亮，也不该太冷
//
// 用户原话：「跟随着日间夜间切换灯光强度……提醒灯光暗了以后不伤眼睛，因为周围光已经下去了」。
//
// 所以这不是"到点换主题"，是**一个环境量去压灯的上限**：周围光越弱，灯的天花板越低。
// 判据来源两级（用户拍板：时间表 + 天气）：
//   一级：日出日落表（按纬度经度日期算，离线可算，零依赖）
//   二级：天气（云量→光照系数，联网取）
// 联网挂了就退到一级，**并显式标 degraded**——不标的话，事后没人说得清
// 那天傍晚为什么灯没暗下来。
//
// 输出是三个 modifier（复用 RECORD-SPEC §6 的机制，灯端断连也能自己走）：
//   amb-mul   整体乘系数（环境整体偏暗时，连"亮"的那一档也该收一点）
//   night-ceil 压强度的上限（这是主作用，不伤眼靠它）
//   night-warm 色温向暖偏（0–1，不参与亮度求值）

'use strict';

const DEG = Math.PI / 180;

// 天气系数：云量 → 还剩多少环境光。
// 这组数字是"能解释"的量级，不是实测标定——标定要等光敏（H2）。所以它们是常量而不是秘密。
const WEATHER_FACTOR = {
  clear: 1.0,      // 晴
  partly: 0.75,    // 多云
  cloudy: 0.45,    // 阴
  rain: 0.3,       // 雨/雪
  degraded: 0.8    // 拿不到天气时的假设：略阴。
                   // 为什么不是 1.0（假设晴）：那会让灯在黄昏偏亮，正好违背"不伤眼"。
                   // 为什么不是 0.45（假设阴）：那会让灯在大晴天也发闷。
                   // 0.8 是"我看不见天，但我倾向于保守"的方向。
};

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
function clamp01(v) { return clamp(v, 0, 1); }

// 一年中的第几天（1–366）
function dayOfYear(d) {
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - start) / 86400000) + 1;
}

// NOAA 简化式：给纬度/经度/日期，返回日出日落（当日 00:00 起算的分钟，按给定时区偏移）。
// 极昼/极夜时 acos 的参数越界——这不是异常，是真实存在的纬度，必须返回 polar 而不是 NaN。
function sunTimes(opts) {
  const o = opts || {};
  const lat = Number(o.lat);
  const lon = Number(o.lon);
  const tzOffsetMin = Number(o.tzOffsetMin || 0);
  const date = o.date instanceof Date ? o.date : new Date(o.date || Date.now());
  if (!isFinite(lat) || !isFinite(lon)) throw new Error('sunTimes 需要有限纬经度');
  if (Math.abs(lat) > 90) throw new Error('纬度必须在 -90..90');

  const doy = dayOfYear(date);
  // 分数年角（NOAA）
  const g = (2 * Math.PI / 365) * (doy - 1);

  // 时差（分钟）
  const eqtime = 229.18 * (0.000075
    + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));

  // 太阳赤纬（弧度）
  const decl = 0.006918
    - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g)
    - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g)
    - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);

  // 时角（日出日落时太阳中心在地平线下 0.833°，含大气折射与日面半径）
  const cosHa = Math.cos(90.833 * DEG) / (Math.cos(lat * DEG) * Math.cos(decl))
    - Math.tan(lat * DEG) * Math.tan(decl);

  if (cosHa > 1) {
    // 太阳一整天都在地平线下：极夜
    return { polar: 'night', sunriseMin: null, sunsetMin: null, noonMin: 720 - 4 * lon - eqtime + tzOffsetMin };
  }
  if (cosHa < -1) {
    return { polar: 'day', sunriseMin: null, sunsetMin: null, noonMin: 720 - 4 * lon - eqtime + tzOffsetMin };
  }

  const ha = Math.acos(cosHa) / DEG;   // 度
  const sunriseUTC = 720 - 4 * (lon + ha) - eqtime;
  const sunsetUTC = 720 - 4 * (lon - ha) - eqtime;
  const noonUTC = 720 - 4 * lon - eqtime;

  return {
    polar: null,
    sunriseMin: sunriseUTC + tzOffsetMin,
    sunsetMin: sunsetUTC + tzOffsetMin,
    noonMin: noonUTC + tzOffsetMin
  };
}

// 把时刻折算成"环境光估计值" e ∈ [0,100]
// 模型：日出到日落之间按正弦拱起（正午 100，日出日落 0），再乘天气系数。
// 为什么用正弦而不是太阳高度角：高度角要再算一遍方位与大气质量，精度提升对"压个上限"没有意义，
// 而正弦拱起有一条能讲清的性质——**日出日落时刻 e 连续为 0**，不会有台阶。
function envLightOf(o) {
  const sun = o.sun;
  const factor = o.weatherFactor;
  const atMin = o.atMin;

  if (sun.polar === 'night') return 0;
  if (sun.polar === 'day') return clamp(100 * factor, 0, 100);

  const { sunriseMin, sunsetMin } = sun;
  if (atMin <= sunriseMin || atMin >= sunsetMin) return 0;
  const u = (atMin - sunriseMin) / (sunsetMin - sunriseMin);
  const arc = Math.sin(Math.PI * u);          // 0 → 1 → 0
  return clamp(100 * arc * factor, 0, 100);
}

// 环境光 → 三条包络线
//  ceil：25 起底（再暗也留一点，否则"看不见"也是伤害），到 100 封顶
//  mul ：只在很暗时收（< 35），避免把"用户明明想要亮"也一起压掉
//  warm：越暗越暖，封顶 0.7（再暖就发橙，红绿色盲下也会糊）
function envelopeOf(e) {
  const ceil = clamp(25 + 0.75 * e, 25, 100);
  const mul = e >= 35 ? 1 : clamp(0.5 + (e / 35) * 0.5, 0.5, 1);
  const warm = clamp(1 - e / 100, 0, 0.7);
  return { ceil: Math.round(ceil * 10) / 10, mul: Math.round(mul * 100) / 100, warm: Math.round(warm * 100) / 100 };
}

// 主入口：算出此刻该下发哪几条 modifier
//  opts: {lat, lon, tzOffsetMin, date, atMin 或 at(Date), weather:{cloud}|{kind}}
function envelopeAt(opts) {
  const o = opts || {};
  const date = o.date instanceof Date ? o.date : new Date(o.date || Date.now());

  let atMin;
  if (typeof o.atMin === 'number') {
    atMin = o.atMin;
  } else {
    const at = o.at instanceof Date ? o.at : date;
    atMin = at.getUTCHours() * 60 + at.getUTCMinutes() + at.getUTCSeconds() / 60
      + Number(o.tzOffsetMin || 0);
  }

  const sun = sunTimes({
    lat: o.lat, lon: o.lon, date: date, tzOffsetMin: o.tzOffsetMin
  });

  // 天气：能拿到就用，拿不到就降级——并且降级要**说出来**
  let weatherFactor = WEATHER_FACTOR.degraded;
  let degraded = true;
  let weatherWhy = 'no-weather';
  if (o.weather && typeof o.weather === 'object') {
    if (typeof o.weather.cloud === 'number' && isFinite(o.weather.cloud)) {
      const c = clamp(o.weather.cloud, 0, 100);
      // 云量 0 → 1.0；100 → 0.3（云再厚也有散射光）
      weatherFactor = 1 - (c / 100) * 0.7;
      degraded = false;
      weatherWhy = 'cloud=' + c;
    } else if (typeof o.weather.kind === 'string' && WEATHER_FACTOR[o.weather.kind] !== undefined) {
      weatherFactor = WEATHER_FACTOR[o.weather.kind];
      degraded = o.weather.kind === 'degraded';
      weatherWhy = 'kind=' + o.weather.kind;
    }
  }

  const e = envLightOf({ sun: sun, weatherFactor: weatherFactor, atMin: atMin });
  const env = envelopeOf(e);

  // 相位名：给人看的，不参与计算
  let phase = 'day';
  if (sun.polar === 'night') phase = 'night';
  else if (sun.polar === 'day') phase = 'day';
  else if (atMin < sun.sunriseMin - 30 || atMin > sun.sunsetMin + 30) phase = 'night';
  else if (atMin < sun.sunriseMin + 60 || atMin > sun.sunsetMin - 60) phase = 'dusk';
  else phase = 'day';

  return {
    phase: phase,
    envLight: Math.round(e * 10) / 10,
    weatherFactor: Math.round(weatherFactor * 100) / 100,
    degraded: degraded,
    why: weatherWhy + ' · ' + phase + ' · e=' + (Math.round(e * 10) / 10),
    sun: sun,
    atMin: Math.round(atMin * 10) / 10,
    modifiers: [
      { id: 'amb-mul', type: 'mul', value: env.mul, applied: true },
      { id: 'night-ceil', type: 'ceil', value: env.ceil, applied: true },
      // warm 不参与亮度求值，灯端只用来调色温。放在同一个列表里，是为了断连之后
      // 亮度与色温仍然是同一份快照，不会一个 0.3 一个 0.7 各走各的。
      { id: 'night-warm', type: 'warm', value: env.warm, applied: true }
    ]
  };
}

module.exports = {
  sunTimes,
  envLightOf,
  envelopeOf,
  envelopeAt,
  WEATHER_FACTOR,
  dayOfYear
};
// core/method-focus.js — 番茄工作法母体 · 专注力缩放（P9，H37 §5⑦ / H33）
//
// 定位：专注力档位只做一件事——**缩放表达与反馈**（灯光 / 声音 / 通知 / 记录展示），
// 不改计时、不改记录、不改任务进度。后者是领域事实，前者只是「怎么给你看」。
//
// 三个档位是**草案默认值**（H37 §11 未决项「专注力档位」拍板前先用可覆盖的默认表）：
//   full     完整表达：全部表达打开
//   focused  收窄表达：灯光减半、不呼吸、声音减半、通知不打扰、记录列表紧凑
//   minimal  极简表达：只留一点光（无呼吸）、静音、不通知、记录最简
//
// 本模块只做纯函数变换，不持有状态、不触碰时钟。

'use strict';

const FOCUS_LEVELS = Object.freeze([
  Object.freeze({
    level: 0,
    id: 'full',
    label: '完整表达',
    light: { intensityScale: 1, allowPulse: true },
    sound: { allowCue: true, volumeScale: 1 },
    notification: { allow: true },
    recordView: { detail: 'full' }
  }),
  Object.freeze({
    level: 1,
    id: 'focused',
    label: '收窄表达',
    light: { intensityScale: 0.6, allowPulse: false },
    sound: { allowCue: true, volumeScale: 0.5 },
    notification: { allow: false },
    recordView: { detail: 'compact' }
  }),
  Object.freeze({
    level: 2,
    id: 'minimal',
    label: '极简表达',
    light: { intensityScale: 0.35, allowPulse: false },
    sound: { allowCue: false, volumeScale: 0 },
    notification: { allow: false },
    recordView: { detail: 'minimal' }
  })
]);

function cloneProfile(p) {
  return {
    level: p.level,
    id: p.id,
    label: p.label,
    light: { intensityScale: p.light.intensityScale, allowPulse: p.light.allowPulse },
    sound: { allowCue: p.sound.allowCue, volumeScale: p.sound.volumeScale },
    notification: { allow: p.notification.allow },
    recordView: { detail: p.recordView.detail }
  };
}

// getFocusProfile(levelOrId) — 数字档位或 id 字符串；缺省 0（完整表达）
function getFocusProfile(levelOrId) {
  if (levelOrId === undefined || levelOrId === null) return cloneProfile(FOCUS_LEVELS[0]);
  for (const p of FOCUS_LEVELS) {
    if (p.level === levelOrId || p.id === levelOrId) return cloneProfile(p);
  }
  throw new Error('method-focus: 未知专注力档位: ' + levelOrId);
}

// 灯光：缩放强度、按档位关呼吸/闪烁（返回新场景，不改原对象）
function applyToScene(profile, scene) {
  if (!scene) return scene;
  const s = profile.light.intensityScale;
  const out = Object.assign({}, scene, {
    intensity: Math.round(Number(scene.intensity || 0) * s)
  });
  if (!profile.light.allowPulse) out.pulse = 'none';
  return out;
}

// 声音：返回 { ...cue, allowed, volumeScale, suppressed }
function applyToCue(profile, cue) {
  if (!cue) return cue;
  const allowed = !!profile.sound.allowCue;
  return Object.assign({}, cue, {
    allowed: allowed,
    suppressed: !allowed,
    volumeScale: profile.sound.volumeScale
  });
}

// 通知：返回 { ...notice, allowed, suppressed }
function applyToNotice(profile, notice) {
  if (!notice) return notice;
  const allowed = !!profile.notification.allow;
  return Object.assign({}, notice, { allowed: allowed, suppressed: !allowed });
}

// 记录展示：只给展示粒度（不改记录本身）
function recordViewOptions(profile) {
  return { detail: profile.recordView.detail };
}

module.exports = {
  FOCUS_LEVELS,
  getFocusProfile,
  applyToScene,
  applyToCue,
  applyToNotice,
  recordViewOptions
};
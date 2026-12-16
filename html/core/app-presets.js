// core/app-presets.js — App 预设表：一个引擎，十二层皮
//
// 定位：证明"换 App ≠ 换系统"。每个 App 只是一份声明——曲线 + 时长 + 优先级 + 颜色，
//   外加硬件门槛与它真正新增的那一点点东西。代码全在 core/light.js + core/light-mixer.js。
//
// 依据：apps/README.md §7（App 清单）· §1（目标 4：App 退化成预设配置）
//
// 纪律：需要新传感器的 App 一律标 requires，不许在软件层假装它能跑。

'use strict';

const light = require('./light');

// 常用时长（毫秒）
const MIN = 60 * 1000;
const POMODORO_FOCUS = 25 * MIN;
const POMODORO_SHORT = 5 * MIN;
const POMODORO_LONG = 15 * MIN;

// 优先级分层：数字越大越优先
//   100 告警（中断/强提醒）  50 使用中（专注/呼吸）  20 提示（久坐/日程）
//   10 背景（门牌/打卡）      0 待机由 mixer 的 idle 负责
const PRIO = { ALARM: 100, ACTIVE: 50, NOTICE: 20, AMBIENT: 10 };

const PRESETS = [
  {
    id: 'pomodoro',
    name: '番茄专注灯',
    reuse: ['curve', 'mixer'],
    adds: '专注/短休/长休/中断 四态状态机',
    requires: [],
    priority: PRIO.ACTIVE,
    // 专注：25 分钟从满亮线性降到 0（"看得见时间在流逝"）
    phases: {
      focus: { curve: { type: light.CURVE.RAMP, from: 100, to: 0 }, duration: POMODORO_FOCUS, color: '#ff6b3d' },
      shortBreak: { curve: { type: light.CURVE.BREATHE, from: 10, to: 45, period: 6000 }, duration: POMODORO_SHORT, color: '#4cc9f0' },
      longBreak: { curve: { type: light.CURVE.BREATHE, from: 10, to: 60, period: 8000 }, duration: POMODORO_LONG, color: '#4361ee' },
      // 中断：快闪红，禁止柔和淡出（柔和淡出会让人以为"还在跑"）
      aborted: { curve: { type: light.CURVE.BLINK, from: 0, to: 90, period: 240, onRatio: 0.5 }, duration: 1200, color: '#ff2d2d' }
    }
  },
  {
    id: 'breathe',
    name: '呼吸引导灯',
    reuse: ['curve'],
    adds: '4-7-8 节律（吸 4 秒 / 屏 7 秒 / 呼 8 秒）',
    requires: [],
    priority: PRIO.ACTIVE,
    phases: {
      run: {
        curve: {
          type: light.CURVE.STEP,
          from: 5,
          steps: [
            { at: 0.00, value: 5 },
            { at: 0.21, value: 95 },   // 4s 吸气上升
            { at: 0.58, value: 95 },   // 7s 屏息保持
            { at: 1.00, value: 5 }     // 8s 呼气下降
          ]
        },
        duration: 19 * 1000,
        color: '#9b5de5'
      }
    }
  },
  {
    id: 'sunrise',
    name: '日出唤醒 / 渐暗助眠',
    reuse: ['curve'],
    adds: '数十分钟缓变曲线',
    requires: ['RTC'],
    priority: PRIO.NOTICE,
    phases: {
      wake: { curve: { type: light.CURVE.RAMP, from: 0, to: 100 }, duration: 20 * MIN, color: '#ffb703' },
      sleep: { curve: { type: light.CURVE.RAMP, from: 60, to: 0 }, duration: 15 * MIN, color: '#ff8fab' }
    }
  },
  {
    id: 'sedentary',
    name: '久坐/休息提醒灯',
    reuse: ['curve'],
    adds: '45 分钟长周期 + 3 秒强提示',
    requires: [],
    priority: PRIO.NOTICE,
    phases: {
      countdown: { curve: { type: light.CURVE.HOLD, from: 12 }, duration: 45 * MIN, color: '#2a9d8f' },
      alert: { curve: { type: light.CURVE.BLINK, from: 0, to: 100, period: 400, onRatio: 0.5 }, duration: 3000, color: '#e9c46a' }
    }
  },
  {
    id: 'speech',
    name: '演讲/会议计时灯',
    reuse: ['curve', 'mixer'],
    adds: '色相表示剩余时间 + 最后 1 分钟闪烁',
    requires: ['RGB'],
    priority: PRIO.ACTIVE,
    phases: {
      speaking: { curve: { type: light.CURVE.STEP, from: 80, steps: [{ at: 0, value: 80 }, { at: 0.8, value: 60 }] }, duration: 10 * MIN, color: '#43aa8b' },
      lastMinute: { curve: { type: light.CURVE.BLINK, from: 0, to: 90, period: 600, onRatio: 0.5 }, duration: MIN, color: '#f94144' }
    }
  },
  {
    id: 'doorplate',
    name: '门牌状态灯',
    reuse: ['mixer'],
    adds: '远程设置 + 状态广播',
    requires: ['Wi-Fi'],
    priority: PRIO.AMBIENT,
    phases: {
      focus: { curve: { type: light.CURVE.HOLD, from: 30 }, duration: 0, color: '#e63946' },
      free: { curve: { type: light.CURVE.HOLD, from: 30 }, duration: 0, color: '#2ec4b6' }
    }
  },
  {
    id: 'checkin',
    name: '学习打卡灯',
    reuse: ['curve'],
    adds: '连续天数 → 亮度累积',
    requires: ['Flash'],
    priority: PRIO.AMBIENT,
    phases: {
      streak: { curve: { type: light.CURVE.HOLD, from: 20 }, duration: 0, color: '#ffd166' }
    },
    // 连续天数映射到感知亮度：7 天封顶，避免第 30 天亮成一片
    modulate: function (days) {
      const d = Math.max(0, Math.min(7, Number(days) || 0));
      return { perceptual: Math.round(d / 7 * 100) };
    }
  },
  {
    id: 'kids',
    name: '儿童作业陪伴灯',
    reuse: ['curve'],
    adds: '无文字极简视觉',
    requires: [],
    priority: PRIO.ACTIVE,
    phases: {
      working: { curve: { type: light.CURVE.RAMP, from: 70, to: 10 }, duration: 20 * MIN, color: '#8ecae6' }
    }
  },
  {
    id: 'soundVisual',
    name: '声音可视化灯',
    reuse: ['mixer'],
    adds: '声音/门铃事件 → 光语言',
    requires: ['MIC'],
    priority: PRIO.ALARM,
    phases: {
      doorbell: { curve: { type: light.CURVE.BLINK, from: 0, to: 100, period: 500, onRatio: 0.6 }, duration: 4000, color: '#ffffff' },
      kettle: { curve: { type: light.CURVE.BLINK, from: 0, to: 80, period: 1000, onRatio: 0.3 }, duration: 6000, color: '#ffd60a' }
    }
  },
  {
    id: 'heartRate',
    name: '心率节律灯',
    reuse: ['curve'],
    adds: 'BLE 心率带 → 周期随 bpm 变化',
    requires: ['BLE'],
    priority: PRIO.ACTIVE,
    phases: {
      pulse: { curve: { type: light.CURVE.BLINK, from: 0, to: 85, period: 800, onRatio: 0.25 }, duration: 0, color: '#f72585' }
    },
    // bpm → 周期（毫秒）：60 bpm = 1000 ms
    modulate: function (bpm) {
      const b = Math.max(30, Math.min(220, Number(bpm) || 60));
      return { period: Math.round(60000 / b) };
    }
  },
  {
    id: 'ambientLoop',
    name: '环境光闭环',
    reuse: ['curve'],
    adds: '光敏读数 → 目标亮度（反馈控制，非开环曲线）',
    requires: ['ADC'],
    priority: PRIO.AMBIENT,
    phases: {
      adaptive: { curve: { type: light.CURVE.HOLD, from: 30 }, duration: 0, color: '#f8f9fa' }
    },
    // lux 越低，灯越亮（补光）；给的是开环建议值，闭环在 App 侧
    modulate: function (lux) {
      const l = Math.max(0, Number(lux) || 0);
      const target = 100 - Math.min(100, Math.sqrt(l) * 4);
      return { perceptual: Math.round(target) };
    }
  },
  {
    id: 'multiSync',
    name: '多灯同步（家庭/团队）',
    reuse: ['curve', 'mixer'],
    adds: '时钟对齐（多设备同一曲线相位）',
    requires: ['Wi-Fi'],
    priority: PRIO.ACTIVE,
    phases: {
      shared: { curve: { type: light.CURVE.BREATHE, from: 15, to: 70, period: 5000 }, duration: 0, color: '#48cae4' }
    }
  }
];

const INDEX = new Map(PRESETS.map(p => [p.id, p]));

function list() {
  return PRESETS.map(p => ({
    id: p.id,
    name: p.name,
    reuse: p.reuse,
    adds: p.adds,
    requires: p.requires,
    priority: p.priority,
    phases: Object.keys(p.phases || {})
  }));
}

function get(id) {
  return INDEX.get(id) || null;
}

// 把预设的某一相 + 调用方给的 id/时刻，装配成一路光诉求
function build(id, phase, opts) {
  const p = get(id);
  if (!p) throw new Error('未知 App 预设: ' + id);
  const ph = (p.phases || {})[phase || 'focus'] || (p.phases || {})[Object.keys(p.phases || {})[0]];
  if (!ph) throw new Error('预设 ' + id + ' 没有相位 ' + phase);
  const o = opts || {};
  return light.createLight({
    id: o.lightId || id,
    priority: o.priority !== undefined ? o.priority : p.priority,
    curve: Object.assign({}, ph.curve, o.curvePatch || {}),
    duration: o.duration !== undefined ? o.duration : ph.duration,
    color: o.color || ph.color,
    startedAt: o.startedAt || 0,
    meta: { app: id, phase: phase || 'focus' }
  });
}

// 需要某类硬件的 App 有哪些（硬件到货后按这张表验证）
function byRequirement(req) {
  return PRESETS.filter(p => p.requires.indexOf(req) >= 0).map(p => p.id);
}

// 不需要任何硬件就能跑的 App（当前这一轮的全部可验证范围）
function noHardware() {
  return PRESETS.filter(p => p.requires.length === 0).map(p => p.id);
}

module.exports = { MIN, PRIO, PRESETS, list, get, build, byRequirement, noHardware };
// core/session-model.js — AICU-SS 番茄灯小程序 · 会话生命周期模型（M0 骨架）
//
// 定位：确定性执行层的中立内核。只含纯逻辑（无 wx.*、无全局时钟、无定时器），
// 时间经 now() 注入——小程序页面、Web 前端、单测（虚拟时钟）三方复用同一份行为。
// 对应设计「确定性执行留在手机（断网本我照常）」：本模块不依赖任何网络/云能力。
//
// 状态机：idle → focus(25min) → break(5min) → idle（轮数 rounds 累计）；
// 触摸冷却 2s 不应期（registerTouch 唯一计数入口，B1/B2 修复语义的下沉）。
// 打断事件经 recordBreak() 进入（触摸 / 按钮 / 未来 C6 蓝牙事件同 schema）。

'use strict';

const schema = require('./schema');

class SessionModel {
  // now: () => ms（注入时钟；页面传 Date.now，测试传虚拟时钟）
  constructor(opts) {
    const o = opts || {};
    this._now = o.now || (() => Date.now());

    this.state = schema.STATES.IDLE;
    this.session = null;          // createSession() 记录（focus 起建）
    this.endTime = 0;             // 当前阶段绝对结束时刻
    this.currentBreak = null;     // 尚未 recover 的打断（恢复时长可后补）
    this.lastTouchTime = 0;       // 上次计入的触摸时刻（冷却窗口）
    this.disturbCount = 0;        // 打断计数（P0 实时展示）
    this.bySource = {};           // 来源 → 次数（P0 实时展示）
  }

  // ===== 会话生命周期 =====

  // 开始新的专注会话（onLoad → startFocusSession 的模型侧）
  beginSession(opts) {
    const o = opts || {};
    const now = this._now();
    this.session = schema.createSession({ id: o.id, start: now });
    this.state = schema.STATES.FOCUS;
    this.endTime = now + schema.FOCUS_MS;
    this.currentBreak = null;
    this.lastTouchTime = 0;
    this.disturbCount = 0;
    this.bySource = {};
    return this.session;
  }

  // tick 决策：到点该切什么（纯函数式查询，副作用由调用方落 setData）
  //   返回 'toBreak' | 'toIdle' | null
  onTick() {
    if (this.state === schema.STATES.IDLE) return null;
    if (this._now() < this.endTime) return null;
    return this.state === schema.STATES.FOCUS ? 'toBreak' : 'toIdle';
  }

  // focus → break（一轮专注完成：rounds+1，结束时刻重设）
  enterBreak() {
    if (this.state !== schema.STATES.FOCUS) return;
    this.session.rounds += 1;
    this.state = schema.STATES.BREAK;
    this.endTime = this._now() + schema.BREAK_MS;
  }

  // break → idle（会话收尾：回填 end/duration_s，返回归档记录）
  enterIdle() {
    if (this.state !== schema.STATES.BREAK) return null;
    const now = this._now();
    this.state = schema.STATES.IDLE;
    this.session.end = now;
    this.session.duration_s = Math.round((now - this.session.start) / 1000);
    this.endTime = 0;
    return this.session;
  }

  // 中途放弃（页面 onUnload / 用户强制退出）：非 idle 强制收尾，不计 rounds，
  // 打 aborted 标记供 P1/P3 判断是否计入。
  // 与 enterIdle 的区别：enterIdle 只认 BREAK（正常收尾，rounds 已在 enterBreak 计过）；
  // abort 认 FOCUS/BREAK 任意非 idle（中断）——FOCUS 中断时 rounds 不计（没跑完一轮），
  // BREAK 中断时 rounds 保留 enterBreak 已计的那次（那一轮确实完成了）。
  abort() {
    if (this.state === schema.STATES.IDLE) return null;
    const now = this._now();
    this.state = schema.STATES.IDLE;
    this.session.end = now;
    this.session.duration_s = Math.round((now - this.session.start) / 1000);
    this.session.aborted = true;
    this.endTime = 0;
    return this.session;
  }

  // ===== 展示查询 =====

  remainingMs() {
    if (this.state === schema.STATES.IDLE) return 0;
    return Math.max(0, this.endTime - this._now());
  }

  statusText() {
    if (this.state !== schema.STATES.FOCUS) {
      return this.state === schema.STATES.BREAK ? '休息时间' : '番茄周期完成';
    }
    const remaining = this.remainingMs();
    if (remaining < 60 * 1000) return '专注中 (最后1分钟)';
    if (remaining < 5 * 60 * 1000) return '专注中 (最后5分钟)';
    return '专注中';
  }

  // ===== 打断记录 =====

  // 触摸唯一计数入口：focus 态 + 冷却窗口外才计入（B1/B2 修复语义）。
  // 返回 true 表示本次触摸被计为打断。
  registerTouch(now) {
    if (this.state !== schema.STATES.FOCUS) return false;
    const t = (now === undefined ? this._now() : now);
    if (t - this.lastTouchTime < schema.TOUCH_COOLDOWN_MS) return false;
    this.lastTouchTime = t;
    this.recordBreak(schema.BREAK_SOURCES.TOUCH, { t: t - this.session.start });
    return true;
  }

  // 记录一条打断（触摸 / 按钮 / 模拟源 / 未来 C6 蓝牙事件共用）。
  //   source: BREAK_SOURCES 之一
  //   opts.t 相对 session.start 的 ms（默认当前时刻）
  //   opts.duration_s / opts.recover_s 来源自带时回填（模拟源场景）
  // 同一时刻只保持一条未恢复打断；新打断到达时旧打断按间隔自动闭合。
  recordBreak(source, opts) {
    if (!this.session) return null;
    const o = opts || {};
    const t = (o.t === undefined ? this._now() - this.session.start : o.t);
    if (this.currentBreak) {
      // 旧打断尚未标注恢复：以新打断时刻作为其恢复点（保守：不计 null 悬挂）
      this.currentBreak.recover_s = Math.round((t - this.currentBreak.t) / 1000);
      this.currentBreak = null;
    }
    const same = this.session.breaks.filter(b => b.source === source).length;
    const rec = schema.createBreak({
      source: source,
      t: t,
      duration_s: o.duration_s,
      recover_s: o.recover_s,
      same_source_recur: same
    });
    this.session.breaks.push(rec);
    // 仅「未标注恢复」的打断挂起等待 recover()；来源已自带 recover_s 的视为已解决
    this.currentBreak = (rec.recover_s === null) ? rec : null;
    this.disturbCount += 1;
    this.bySource[source] = (this.bySource[source] || 0) + 1;
    return rec;
  }

  // 标注当前打断已恢复（用户手动 / 模拟源恢复事件）
  recover(now) {
    if (!this.currentBreak) return null;
    const t = (now === undefined ? this._now() : now);
    this.currentBreak.recover_s = Math.round((t - this.session.start - this.currentBreak.t) / 1000);
    const rec = this.currentBreak;
    this.currentBreak = null;
    return rec;
  }

  // ===== 产出关联（效率分子） =====

  // 打勾关联：todolist 完成项 + 知识点锚点，写入 session.output_mark
  markOutput(outputMark) {
    if (!this.session) return null;
    this.session.output_mark = outputMark;
    return this.session;
  }
}

module.exports = { SessionModel };

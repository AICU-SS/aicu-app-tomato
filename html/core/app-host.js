// core/app-host.js — App 宿主：把一份 manifest 装成「一盏真的会亮的灯」
//
// 定位：app-manifest.js 是闸门（能不能进），本模块是装机器（进来以后怎么跑）。
//   没有它，apps/user/ 下的样例只是「格式合法的 JSON」——能被校验，不能被使用。
//
// 纪律：
//   1. 先全量校验再原子替换（§18.2）。不存在「导进去一半」的中间态，旧版在新版通过前继续跑。
//   2. 页面生命期与执行生命期解耦（§18.1）。灯由宿主持有，页面崩了灯按 TTL 跑完再回落，不跟着黑。
//   3. 宿主中断（abort）盖一切。它不排队、不协商，直接压在 current 之上——中断是安全通道，不是又一个 App。
//   4. 任何拒绝都要能被解释。被拒有码、被抢有留痕、回滚本身也写一条记录（§18 反向纪律）。
//
// 刻意不做的事：
//   · 不用 write-arbiter。那是跨进程/跨终端的写权（租约 + seq + CAS），宿主内是单进程内存态，
//     同一时刻只有一个 current，用简单 priority 比较即可判定。两层语义不要混。
//   · 不碰固件层。灯命令只到 toCommand() 的形状，谁去拉 PWM 不归这里管。
//
// 依据：apps/CUSTOM-SPEC.md §12（包结构）§13（字段）§14（capability）§15（协议）§16（覆盖层）§18（回滚）
// 对偶：core/app-manifest.js（校验）· core/light.js（光）· core/palette.js（role → hex）

'use strict';

const manifestApi = require('./app-manifest');
const lightLib = require('./light');
const palette = require('./palette');
const layersApi = require('./config-layers');
const knobApi = require('./knob');
const knobBind = require('./knob-binding');
const idleLib = require('./idle-window');

const { ABI, ERR, OPS, PRIO, VITAL_TYPES } = manifestApi;

// 宿主自己的一档：中断。不进 manifest 的 priority 序列，任何 App 都抢不走。
const HOST_ABORT = {
  duration: 1200,
  curve: { type: 'blink', from: 0, to: 60, period: 240 },
  color: 'abort',
  sound: { pattern: 'beep', onMs: 120, offMs: 880, repeat: 3, gain: 0.4 }
};

// 启动失败几次后自动回滚（§18.3）
const FAIL_LIMIT = 3;

// ── 工具 ──────────────────────────────────────────────────────────────

function isPlainObj(x) {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

// manifest 里 priority 是字符串（'ambient'/'notice'/'active'），仲裁必须用数值。
// 这里显式转换而不是指望校验器改构——校验器只判合法性，不该动作者写的值。
function prioOf(manifest) {
  const raw = String((manifest && manifest.priority) || '').toUpperCase();
  return PRIO[raw] !== undefined ? PRIO[raw] : PRIO.ACTIVE;
}

// color 可以是 role 名（首选）或 hex。role 走色板，hex 原样——色盲模式换的是 role，不改用户写死的 hex。
function resolveColor(color, mode) {
  if (typeof color !== 'string' || !color) return palette.resolve('neutral', mode);
  if (color.charAt(0) === '#') return color;
  return palette.resolve(color, mode);
}

// 声音在这一刻该不该响。返回 null 表示静默窗口（不是「没声音」，是「本轮还没响/已响完」）。
function soundAt(sound, elapsed) {
  if (!isPlainObj(sound) || sound.pattern === 'silence') return null;
  const onMs = Math.max(0, Number(sound.onMs) || 0);
  const offMs = Math.max(0, Number(sound.offMs) || 0);
  const repeat = Math.max(0, Number(sound.repeat) || 0);
  if (!onMs || !repeat) return null;
  const cycle = onMs + offMs;
  if (elapsed >= cycle * repeat) return null;
  return {
    pattern: sound.pattern,
    on: (elapsed % cycle) < onMs,
    gain: typeof sound.gain === 'number' ? sound.gain : 1,
    round: Math.floor(elapsed / cycle) + 1,
    total: repeat
  };
}

// ── 宿主 ──────────────────────────────────────────────────────────────

function createAppHost(opts) {
  const o = opts || {};
  const now = o.now || (() => Date.now());
  const colorMode = o.colorMode || 'normal';
  const logger = o.logger || (() => {});

  const apps = new Map();   // id -> { manifest, installedAt, failCount, disabled }
  const trace = [];         // 全部决策留痕：装/卸/抢/拒/中断/回滚
  let current = null;       // { appId, phase, light, startedAt, priority }
  let abortUntil = 0;       // 宿主中断覆盖到期时间（0 = 无中断）
  let abortLight = null;
  const windows = new Map(); // id -> { intent: [], sub: [], req: [] } 滚动 1 秒窗口
  // 每台设备/每个 App 的旋钮实例。表空=无极，表满=分段（decision 10）。
  // 装在宿主而不是页面里：档位是**硬件事实**，不该让每个页面各算一套。
  const knobs = new Map();

  function note(kind, appId, detail) {
    const rec = { t: now(), kind: kind, app: appId || null, detail: detail || null };
    trace.push(rec);
    logger('[app-host] ' + kind + (appId ? ' ' + appId : '') + (detail ? ' · ' + detail : ''));
    return rec;
  }

  function fail(code, msg) {
    return { ok: false, error: { code: code, msg: msg } };
  }

  // ── 装载 ────────────────────────────────────────────────────────────

  // 全量校验 → 通过才替换。同 id 的旧版在新版通过前一直可用（原子替换）。
  // 信任闸门（CUSTOM-SPEC §14.2 红档的唯一入口）
  // opts.trust 是**验签结论**（app-trust.resolveTrust().effective），不是 manifest 自评值。
  // 不传、传错、传 null 一律按 user —— 失败方向永远朝"更没权限"，不朝"更放行"。
  function trustOf(manifest, opts) {
    const claimed = manifest && manifest.trust === 'signed' ? 'signed' : 'user';
    const verified = opts && opts.trust === 'signed' ? 'signed' : 'user';
    return { claimed: claimed, verified: verified, downgraded: claimed === 'signed' && verified !== 'signed' };
  }

  function install(manifest, opts) {
    const v = manifestApi.validate(manifest);
    if (!v.ok) {
      note('install.rejected', isPlainObj(manifest) ? manifest.id : null,
        v.errors.map((e) => e.code + '@' + e.path).join(','));
      return { ok: false, errors: v.errors, warnings: v.warnings || [] };
    }
    const tr = trustOf(manifest, opts);

    // 红档复核：校验器已经拦了"非签名且声明红档"，这里再核一次。
    // 理由不是不信任校验器，而是 install 是公开入口——有人传一个绕过 validate 的对象进来，
    // 或者校验器将来放宽了某条，闸门都不能跟着松。
    const vital = (Array.isArray(manifest.capabilities) ? manifest.capabilities : [])
      .filter((c) => typeof c === 'string' && c.indexOf('sensor.read.') === 0 &&
        VITAL_TYPES.indexOf(c.slice('sensor.read.'.length)) >= 0);
    if (vital.length && tr.verified !== 'signed') {
      note('install.trust-rejected', manifest.id, vital.join(','));
      return {
        ok: false,
        errors: [{
          code: ERR.CAP,
          path: 'capabilities',
          msg: vital.join(',') + ' 属生理数据红档，只有验签通过的 App 可读（当前 trust=' + tr.verified + '）'
        }],
        warnings: v.warnings || []
      };
    }

    // 装载时把覆盖层合流算一次，存成 effective —— 宿主从此只认这一份，
    // 不再各处直接读 manifest.phases/ramp。否则同一条配置在宿主、页面、改造台三处
    // 各有各的读法，迟早出现「界面显示 25 分钟，灯跑 150 分钟」。
    const id = manifest.id;
    const resolved = layersApi.resolveAll(manifest, Array.isArray(opts && opts.layers) ? opts.layers : []);
    const sealedBad = layersApi.sealedViolations
      ? layersApi.sealedViolations((opts && opts.layers) || [])
      : [];

    const old = apps.get(id);
    const wasDisabled = !!(old && old.disabled);

    apps.set(id, {
      manifest: manifest,
      installedAt: now(),
      failCount: wasDisabled ? old.failCount : 0,
      disabled: wasDisabled,
      trust: tr.verified,
      claimedTrust: tr.claimed,
      effective: resolved.config,
      configSources: resolved.sources
    });
    note('install', id, (old ? 'replaced' : 'first') + ' trust=' + tr.verified);

    // 声明了 knob 才建实例；没声明就是 null，页面调 knob.set 会被明确拒掉。
    if (manifest.knob) {
      try {
        knobs.set(id, knobApi.createKnob({
          detents: (manifest.knob.detents || []).slice(),
          hysteresis: manifest.knob.hysteresis,
          defaultT: manifest.knob.defaultT,
          ambientT: manifest.knob.ambientT
        }));
      } catch (e) {
        // 校验器已经拦过非法表；走到这里说明是宿主自己的问题，不能让 App 装上一个坏旋钮
        note('install.knob-rejected', id, e.code || e.message);
        knobs.delete(id);
      }
    } else {
      knobs.delete(id);
    }

    // 正在跑旧版 → 停掉它，避免「新版装上了、灯还按旧曲线跑」
    if (current && current.appId === id) {
      stop('replaced');
    }

    const warnings = (v.warnings || []).slice();
    if (tr.downgraded) {
      // 用户以为它签了名、实际没有 —— 这是偏离预期，必须让它出现在告警里而不只是日志里
      note('install.trust-downgraded', id, 'claimed=signed verified=user');
      warnings.push({
        code: 'E_TRUST',
        path: 'trust',
        msg: 'manifest 自称 signed，但设备没有验过这个包，实际按 user 授权（红档不可读）'
      });
    }
    if (sealedBad.length) {
      // 有人往不可改的字段里写了东西。**不因为它脏就拒绝整个 App**（灯不该停在一个说不清的状态），
      // 但也绝不能当没发生：逐条报出来，让改造台能指着说「这条你没资格改」。
      note('install.sealed-ignored', id, sealedBad.map((x) => x.path).join(','));
      warnings.push({
        code: 'E_SEALED',
        path: 'layers',
        msg: '这些字段不接受覆盖，已忽略：' + sealedBad.map((x) => x.path).join(', ')
      });
    }

    return {
      ok: true, warnings: warnings, trust: tr.verified, claimedTrust: tr.claimed,
      downgraded: tr.downgraded,
      effective: resolved.config, configSources: resolved.sources
    };
  }

  // 相对**正在跑的那个** App 算空闲窗口。
  // 传的是运行实例自己的 curve 与 duration —— 不是 manifest 的。运行中可能被 patch 改过，
  // 用 manifest 算出来的窗口会和灯实际在做的事对不上。
  function planAgainstCurrent(opts) {
    if (!current) return { ok: true, mode: 'free', start: 0, end: 0, reason: 'nothing-running' };
    const o = opts || {};
    const w = idleLib.createIdleWindow({
      curve: current.light.curve,
      duration: current.light.duration
    });
    return w.plan({ needMs: o.needMs, at: typeof o.at === 'number' ? o.at - current.startedAt : 0, priority: o.priority });
  }

  // 对外：某个 App 的静默段（改造台要画"什么时候能插提示"）
  function idleSegmentsOf(appId) {
    const a = apps.get(appId);
    if (!a) return null;
    if (current && current.appId === appId) {
      return idleLib.createIdleWindow({ curve: current.light.curve, duration: current.light.duration }).segments();
    }
    return null;   // 没在跑就没有"现在的时间轴"，别拿 manifest 猜
  }

  // 这台机器上某个 App 实际生效的配置（覆盖层合流结果）。
  // 取不到就返回 null——调用方该退回 manifest，而不是猜一个。
  function configOf(id) {
    const a = apps.get(id);
    return a ? a.effective : null;
  }

  function uninstall(id) {
    if (!apps.has(id)) return fail(ERR.ARG, '未安装：' + id);
    if (current && current.appId === id) stop('uninstalled');
    apps.delete(id);
    windows.delete(id);
    knobs.delete(id);
    note('uninstall', id);
    return { ok: true };
  }

  function list() {
    const out = [];
    apps.forEach((a, id) => {
      out.push({
        id: id,
        name: a.manifest.name,
        kind: a.manifest.kind,
        priority: prioOf(a.manifest),
        priorityName: a.manifest.priority,
        phases: Object.keys(a.manifest.phases || {}),
        knob: !!a.manifest.knob,
        disabled: a.disabled,
        failCount: a.failCount,
        installedAt: a.installedAt,
        trust: a.trust || 'user',
        running: !!(current && current.appId === id)
      });
    });
    return out.sort((x, y) => y.priority - x.priority || String(x.id).localeCompare(String(y.id)));
  }

  // ── 运行 ────────────────────────────────────────────────────────────

  // 申请灯权。成功 = 拿到了灯；失败 = 灯在别人（或更高优先）手里。
  function run(id, phase, patch) {
    const entry = apps.get(id);
    if (!entry) return fail(ERR.ARG, '未安装：' + id);
    if (entry.disabled) return fail(ERR.BUSY, '该 App 已自动回滚（连续启动失败 ' + entry.failCount + ' 次）');

    const t = now();
    if (abortUntil > t) return fail(ERR.BUSY, '宿主中断中，剩余 ' + (abortUntil - t) + 'ms');

    const mf = entry.manifest;
    // 生效配置优先：没有覆盖层时 effective 就是 manifest 的等价深拷贝，行为不变
    const cfg = entry.effective || mf;
    const phases = cfg.phases || {};
    const phaseName = phase || (phases.focus ? 'focus' : Object.keys(phases)[0]);
    const ph = phases[phaseName];

    // preset 必须声明 phase；page/hybrid 允许页面稍后自带曲线，故这里放宽为「有就用，没有就等页面」
    if (!ph && mf.kind === 'preset') return fail(ERR.ARG, '该 App 没有 phase：' + phaseName);

    const p = isPlainObj(patch) ? patch : {};
    const curve = p.curve || (ph && ph.curve);
    if (!curve) return fail(ERR.ARG, '没有可执行的曲线（preset 需在 manifest 声明 phases）');

    const duration = p.duration !== undefined ? p.duration : (ph && ph.duration);
    if (typeof duration !== 'number' || duration < 1000 || duration > 4 * 3600 * 1000) {
      return fail(ERR.ARG, 'duration 必须在 1 秒 ~ 4 小时之间');
    }

    const prio = prioOf(mf);

    // 仲裁：单写者。优先级高者抢占，平手不抢（先到先得）。
    if (current && current.appId !== id) {
      if (prio <= current.priority) {
        note('run.refused', id, 'priority ' + prio + ' ≤ 当前 ' + current.priority);
        // 光说"不行"是没用的——用户要知道"那什么时候行"。
        // 主 App 在暗下去的那段时间本来就不指望这束光，副 App 借几秒不疼；
        // 但借位**不推迟主 App 结束**，所以借不到就给明确时刻，不硬塞。
        const plan = planAgainstCurrent({ needMs: duration, at: t, priority: prio });
        const msg = '灯正被 ' + current.appId + '（priority ' + current.priority + '）占用'
          + (plan.ok
            ? '；' + Math.round((plan.start - (t - current.startedAt)) / 1000) + ' 秒后可借静默段 ' + Math.round(plan.end - plan.start) / 1000 + ' 秒'
            : '；需等它结束（' + Math.round(plan.waitedMs / 1000) + ' 秒）');
        note('run.refused.window', id, plan.mode + ' ' + (plan.reason || ''));
        return {
          ok: false,
          error: { code: ERR.BUSY, msg: msg },
          window: plan
        };
      }
      note('run.preempt', id, '挤下 ' + current.appId);
    }

    const light = lightLib.createLight({
      id: mf.id + ':' + phaseName,
      priority: prio,
      curve: curve,
      duration: duration,
      color: resolveColor((ph && ph.color) || p.color || 'focus', colorMode),
      startedAt: t,
      meta: { app: mf.id, phase: phaseName }
    });

    current = {
      appId: id,
      phase: phaseName,
      light: light,
      startedAt: t,
      priority: prio,
      sound: p.sound || mf.sound || null
    };
    note('run', id, phaseName + ' · ' + duration + 'ms');
    return { ok: true, phase: phaseName, duration: duration };
  }

  function stop(reason) {
    if (!current) return { ok: true, was: null };
    const was = current.appId;
    note('stop', was, reason || 'manual');
    current = null;
    return { ok: true, was: was };
  }

  // 宿主中断：不协商、不排队，直接盖。这是「出了事怎么让人立刻知道」的通道。
  function abort(reason) {
    const t = now();
    abortUntil = t + HOST_ABORT.duration;
    abortLight = lightLib.createLight({
      id: 'host:abort',
      priority: PRIO.ALARM,
      curve: HOST_ABORT.curve,
      duration: HOST_ABORT.duration,
      color: resolveColor(HOST_ABORT.color, colorMode),
      startedAt: t,
      meta: { app: null, phase: 'abort' }
    });
    note('abort', current ? current.appId : null, reason || 'manual');
    return { ok: true, until: abortUntil };
  }

  // ── 帧输出 ──────────────────────────────────────────────────────────

  function tick(t) {
    const at = typeof t === 'number' ? t : now();

    // 中断优先：它存在期间，current 被压住但不清空（中断结束后原来的灯继续，不用重新申请）
    if (abortUntil > at) {
      return {
        app: null,
        phase: 'abort',
        host: true,
        light: lightLib.toCommand(abortLight, at),
        sound: soundAt(HOST_ABORT.sound, at - abortLight.startedAt),
        progress: 0
      };
    }
    if (abortUntil && abortUntil <= at) {
      abortUntil = 0;
      abortLight = null;
    }

    if (!current) return null;

    // 到期即结束。此后不再输出——灯回落安全态是灯端的事，宿主只负责不再提诉求。
    if (lightLib.isExpired(current.light, at)) {
      note('expire', current.appId, current.phase);
      current = null;
      return null;
    }

    return {
      app: current.appId,
      phase: current.phase,
      host: false,
      light: lightLib.toCommand(current.light, at),
      sound: soundAt(current.sound, at - current.startedAt),
      progress: lightLib.progressAt(current.light, at)
    };
  }

  // ── 页面消息（§15）──────────────────────────────────────────────────

  function _windowOf(id) {
    if (!windows.has(id)) windows.set(id, { intent: [], sub: [], req: [] });
    return windows.get(id);
  }

  // 一次给前端"这一档等于多少"：状态 + 绑定量，省得页面自己再算一遍曲线
  function _knobData(kn) {
    const st = kn.state();
    return Object.assign({}, st, knobBind.resolveOf(st));
  }

  function knobOf(id) {
    const kn = knobs.get(id);
    return kn ? _knobData(kn) : null;
  }

  function _rateKind(op) {
    if (op === 'light.intent') return 'intent';
    if (op === 'knob.set' || op === 'knob.release') return 'intent';
    if (op === 'sensor.subscribe' || op === 'sensor.unsubscribe') return 'subscribe';
    return 'req';
  }

  function _countAndPush(id, kind, at) {
    const w = _windowOf(id);
    const arr = w[kind];
    // 滚动 1 秒：把窗口外的丢掉
    while (arr.length && at - arr[0] >= 1000) arr.shift();
    arr.push(at);
    return arr.length;
  }

  // 页面发来一条消息 → 回一条。v 用消息自带的值（不是 ABI，用来判 E_VERSION）。
  function feed(appId, msg) {
    const entry = apps.get(appId);
    const t = now();
    if (!entry) return fail(ERR.ARG, '未安装：' + appId);
    if (!isPlainObj(msg)) return fail(ERR.ARG, '消息必须是对象');
    if (msg.v !== ABI) return fail(ERR.VERSION, '协议版本不匹配：收到 ' + msg.v + '，当前 ' + ABI);

    const op = msg.op;
    const mf = entry.manifest;

    // 未在白名单的 op：这条不是「无权」而是「协议里没有」，报 E_ARG
    if (OPS.indexOf(op) < 0) return fail(ERR.ARG, '未知 op：' + op);
    if (!manifestApi.opAllowed(mf.capabilities, op)) {
      note('feed.denied', appId, op + ' 未声明 capability');
      return fail(ERR.CAP, '未声明 capability：' + (manifestApi.OP_CAP[op] || op));
    }

    // 限流：超限丢弃，不排队（排队等于把 loop() 顶死）
    const kind = _rateKind(op);
    const n = _countAndPush(appId, kind, t);
    const rc = manifestApi.rateCheck(kind, n - 1, mf.limits);
    if (!rc.allowed) return fail(ERR.RATE, '超频：' + kind + ' 上限 ' + rc.cap + '/秒，丢弃');

    const args = isPlainObj(msg.args) ? msg.args : {};

    if (op === 'knob.set' || op === 'knob.release') {
      const kn = knobs.get(appId);
      if (!kn) return fail(ERR.ARG, '这个 App 没有声明 knob，不能调档');
      if (op === 'knob.release') {
        kn.release();
        note('knob.release', appId, '');
        return { ok: true, data: _knobData(kn) };
      }
      const hasT = typeof args.t === 'number' && isFinite(args.t);
      const hasD = typeof args.delta === 'number' && isFinite(args.delta);
      if (!hasT && !hasD) return fail(ERR.ARG, 'knob.set 需要 t 或 delta');
      if (hasT) kn.set({ t: args.t, ttl: args.ttl, source: 'app', id: appId });
      else kn.nudge({ delta: args.delta, ttl: args.ttl, source: 'app', id: appId });
      note('knob.set', appId, String(hasT ? args.t : 'd' + args.delta));
      return { ok: true, data: _knobData(kn) };
    }
    if (op === 'light.intent') {
      const r = run(appId, args.phase, { curve: args.curve, duration: args.duration, color: args.color });
      if (!r.ok) return r;
      return { ok: true, data: { phase: r.phase, duration: r.duration } };
    }
    if (op === 'sensor.list') {
      // sensor.declare 只给「这台设备声明支持哪些类」，不含任何数值
      return { ok: true, data: { types: (mf.requires || []).slice() } };
    }
    if (op === 'sensor.subscribe' || op === 'sensor.unsubscribe') {
      // sensor.read 是黄档；没有具体读数来源时不假装有数据
      return { ok: true, data: { op: op, type: args.type || null, note: '未接线数据源' } };
    }
    if (op === 'consent.get') return { ok: true, data: { canSample: false, note: '未接线同意状态' } };
    if (op === 'config.get') {
      return { ok: true, data: { id: mf.id, priority: prioOf(mf), kind: mf.kind, phases: Object.keys(mf.phases || {}) } };
    }
    if (op === 'log') {
      note('page.log', appId, String(args.msg || '').slice(0, 200));
      return { ok: true, data: { logged: true } };
    }
    return fail(ERR.ARG, '未实现的 op：' + op);
  }

  // 启动失败计数：到达上限就禁用并留痕（§18.3 自动回滚）
  function recordFailure(id, why) {
    const entry = apps.get(id);
    if (!entry) return fail(ERR.ARG, '未安装：' + id);
    entry.failCount += 1;
    note('failure', id, (why || '') + ' (' + entry.failCount + '/' + FAIL_LIMIT + ')');
    if (entry.failCount >= FAIL_LIMIT) {
      entry.disabled = true;
      if (current && current.appId === id) stop('auto_rollback');
      note('auto_rollback', id, '连续 ' + entry.failCount + ' 次启动失败');
    }
    return { ok: true, failCount: entry.failCount, disabled: entry.disabled };
  }

  function state() {
    return {
      // remaining 必须给：不看它，外部就只能说"在跑"，说不出"还要亮多久"。
      // 双灯迁移要 remaining 重锚，改造台要它画进度，家人群要它判断"快结束了"。
      current: current ? {
        app: current.appId,
        phase: current.phase,
        priority: current.priority,
        startedAt: current.startedAt,
        duration: current.light.duration,
        remaining: Math.max(0, current.light.duration - (now() - current.startedAt))
      } : null,
      aborting: abortUntil > now(),
      apps: list(),
      trace: trace.slice()
    };
  }

  return {
    install,
    configOf,
    knobOf,
    idleSegmentsOf,
    planAgainstCurrent,
    uninstall,
    list,
    run,
    stop,
    abort,
    tick,
    feed,
    recordFailure,
    state,
    // 便于测试与调试
    _trace: () => trace.slice()
  };
}

module.exports = {
  createAppHost,
  HOST_ABORT,
  FAIL_LIMIT,
  // install() 返回的 errors[].code 来自这张表，调用方要能判码而不必自己去 require 校验器
  APP_ERR: ERR,
  resolveColor,
  soundAt,
  prioOf
};
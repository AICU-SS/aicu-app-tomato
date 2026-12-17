// core/method-authoring.js — 番茄工作法母体 · 扩展开发接口 Authoring API v1（P12，H37 §14）
//
// 定位：**母体边界外的平台层**。让用户/第三方用 JSON manifest 声明自己的番茄工作法规则扩展：
//   槽位（可编辑的表达/规则）：policy / focusLevel / sceneOverrides / noticeTemplates
//   观察钩子（v1 只留痕，不直接改状态）：beforeCommand / onTransition / onDeliver / onRecord / onDeviceEvent
//
// 硬边界：
//   - 不能改状态机：manifest 出现 events / transitions / stateMachine / commands 直接 E_SEALED 拒绝；
//   - 不能碰硬件：RGB / PWM / 引脚 / 帧等字段递归拒绝（E_L3）；
//   - 安全兜底不可降级：alert 场景覆写要求 intensity≥50、pulse=blink、priority=alarm；
//   - 生命周期：install → enable → disable → uninstall；同 id 替换先全量校验再原子替换；
//   - 没有任意 JS：v1 只接受声明式 JSON；页面沙箱留给后续版本（对齐 apps/CUSTOM-SPEC.md）。

'use strict';

const stateMod = require('./method-state');
const portsMod = require('./method-ports');
const paletteMod = require('./palette');

const SCHEMA_VERSION = 1;
const KIND_RULES = 'rules';

const HOOK_NAMES = Object.freeze([
  'beforeCommand', 'onTransition', 'onDeliver', 'onRecord', 'onDeviceEvent'
]);

const ALLOWED_PULSES = Object.freeze(['none', 'hold', 'ramp', 'sine', 'breathe-slow', 'blink', 'step']);
const ALLOWED_PRIORITIES = Object.freeze(['background', 'notice', 'active', 'alarm']);
const NOTICE_KIND_LIST = Object.freeze(Object.keys(portsMod.NOTICE_KINDS).map(k => portsMod.NOTICE_KINDS[k]));
const SCENE_KIND_LIST = Object.freeze(Object.keys(portsMod.SCENE_DEFAULTS));

const ROOT_KEYS = Object.freeze([
  'schemaVersion', 'id', 'name', 'version', 'kind', 'description', 'author',
  'order', 'policy', 'focusLevel', 'sceneOverrides', 'noticeTemplates', 'hooks'
]);

// 这些键出现在 manifest 任何位置都视为「想改状态机底盘」→ E_SEALED
const SEALED_KEYS = Object.freeze(['events', 'transitions', 'stateMachine', 'commands', 'firmware']);

// 硬件字段递归拒绝（与 method-ports.SCENE_FORBIDDEN_KEYS 对齐，并补常见固件词）
const HARDWARE_KEYS = Object.freeze(Array.from(new Set(portsMod.SCENE_FORBIDDEN_KEYS.concat([
  'gpio', 'pin', 'pwm', 'duty', 'dutyCycle', 'rgb', 'hex', 'frame', 'bytes', 'freqHz', 'bits'
]))));

const ID_RE = /^user\.([a-z0-9][a-z0-9-]{0,23})\.([a-z0-9][a-z0-9-]{0,23})@([1-9]\d{0,2})$/;
const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)$/;
const ROLE_RE = /^[a-z][a-z0-9-]*$/;

const ERRORS = Object.freeze({
  ABI: 'E_ABI',
  ID: 'E_ID',
  VERSION: 'E_VERSION',
  KIND: 'E_KIND',
  SEALED: 'E_SEALED',
  L3: 'E_L3',
  UNKNOWN_FIELD: 'E_UNKNOWN_FIELD',
  ARG: 'E_ARG',
  ALERT: 'E_ALERT',
  HOOK: 'E_HOOK',
  NOT_FOUND: 'E_NOT_FOUND'
});

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function addErr(errors, code, path, message) {
  errors.push({ code: code, path: path, message: message });
}

function scanKeys(value, path, errors) {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) scanKeys(value[i], path + '[' + i + ']', errors);
    return;
  }
  if (!isPlainObject(value)) return;
  for (const k of Object.keys(value)) {
    const p = path ? (path + '.' + k) : k;
    if (SEALED_KEYS.indexOf(k) >= 0) {
      addErr(errors, ERRORS.SEALED, p, '状态机底盘字段不可编辑: ' + k);
      continue;
    }
    if (HARDWARE_KEYS.indexOf(k) >= 0) {
      addErr(errors, ERRORS.L3, p, '场景/扩展只描述语义，不接受硬件字段: ' + k);
      continue;
    }
    scanKeys(value[k], p, errors);
  }
}

function validatePolicy(policy, errors) {
  if (!isPlainObject(policy)) {
    addErr(errors, ERRORS.ARG, 'policy', 'policy 必须是对象');
    return;
  }
  const allowed = ['focusMs', 'shortBreakMs', 'longBreakMs', 'longBreakEvery'];
  for (const k of Object.keys(policy)) {
    if (allowed.indexOf(k) < 0) {
      addErr(errors, ERRORS.UNKNOWN_FIELD, 'policy.' + k, 'policy 不支持字段: ' + k);
    }
  }
  const durations = ['focusMs', 'shortBreakMs', 'longBreakMs'];
  for (const k of durations) {
    if (policy[k] === undefined) continue;
    const n = Number(policy[k]);
    if (!Number.isFinite(n) || n <= 0 || n > 24 * 60 * 60 * 1000) {
      addErr(errors, ERRORS.ARG, 'policy.' + k, k + ' 必须是正数（≤24h）');
    }
  }
  if (policy.longBreakEvery !== undefined) {
    const n = Number(policy.longBreakEvery);
    if (!Number.isInteger(n) || n < 1 || n > 100) {
      addErr(errors, ERRORS.ARG, 'policy.longBreakEvery', 'longBreakEvery 必须是 1–100 的整数');
    }
  }
}

function validateSceneOverrides(overrides, errors) {
  if (!isPlainObject(overrides)) {
    addErr(errors, ERRORS.ARG, 'sceneOverrides', 'sceneOverrides 必须是对象');
    return;
  }
  for (const kind of Object.keys(overrides)) {
    const path = 'sceneOverrides.' + kind;
    if (SCENE_KIND_LIST.indexOf(kind) < 0) {
      addErr(errors, ERRORS.ARG, path, '未知场景 kind: ' + kind);
      continue;
    }
    const ov = overrides[kind];
    if (!isPlainObject(ov)) {
      addErr(errors, ERRORS.ARG, path, '场景覆写必须是对象');
      continue;
    }
    const allowed = ['label', 'colorRole', 'intensity', 'pulse', 'priority'];
    for (const k of Object.keys(ov)) {
      if (allowed.indexOf(k) < 0) addErr(errors, ERRORS.UNKNOWN_FIELD, path + '.' + k, '场景覆写不支持字段: ' + k);
    }
    if (ov.label !== undefined && (!isNonEmptyString(ov.label) || ov.label.length > 40)) {
      addErr(errors, ERRORS.ARG, path + '.label', 'label 必须是非空字符串（≤40）');
    }
    if (ov.colorRole !== undefined) {
      if (typeof ov.colorRole !== 'string' || !ROLE_RE.test(ov.colorRole) || !paletteMod.isRole(ov.colorRole)) {
        addErr(errors, ERRORS.ARG, path + '.colorRole', 'colorRole 必须是色板已登记的语义角色');
      }
    }
    if (ov.intensity !== undefined) {
      const n = Number(ov.intensity);
      if (!Number.isFinite(n) || n < 0 || n > 100) addErr(errors, ERRORS.ARG, path + '.intensity', 'intensity 必须在 0–100');
    }
    if (ov.pulse !== undefined && ALLOWED_PULSES.indexOf(ov.pulse) < 0) {
      addErr(errors, ERRORS.ARG, path + '.pulse', 'pulse 必须是语义脉冲之一: ' + ALLOWED_PULSES.join('/'));
    }
    if (ov.priority !== undefined && ALLOWED_PRIORITIES.indexOf(ov.priority) < 0) {
      addErr(errors, ERRORS.ARG, path + '.priority', 'priority 必须是 background/notice/active/alarm');
    }
    if (kind === 'alert') {
      if (ov.intensity !== undefined && Number(ov.intensity) < 50) {
        addErr(errors, ERRORS.ALERT, path + '.intensity', 'alert 场景不可降级：intensity 必须 ≥50');
      }
      if (ov.pulse !== undefined && ov.pulse !== 'blink') {
        addErr(errors, ERRORS.ALERT, path + '.pulse', 'alert 场景不可降级：pulse 只能是 blink');
      }
      if (ov.priority !== undefined && ov.priority !== 'alarm') {
        addErr(errors, ERRORS.ALERT, path + '.priority', 'alert 场景不可降级：priority 只能是 alarm');
      }
    }
  }
}

function validateNoticeTemplates(templates, errors) {
  if (!isPlainObject(templates)) {
    addErr(errors, ERRORS.ARG, 'noticeTemplates', 'noticeTemplates 必须是对象');
    return;
  }
  for (const kind of Object.keys(templates)) {
    const path = 'noticeTemplates.' + kind;
    if (NOTICE_KIND_LIST.indexOf(kind) < 0) {
      addErr(errors, ERRORS.ARG, path, '未知通知 kind: ' + kind + '（可用: ' + NOTICE_KIND_LIST.join('/') + '）');
      continue;
    }
    const tpl = templates[kind];
    if (!isPlainObject(tpl)) {
      addErr(errors, ERRORS.ARG, path, '通知模板必须是对象');
      continue;
    }
    for (const k of Object.keys(tpl)) {
      if (k !== 'title' && k !== 'body') addErr(errors, ERRORS.UNKNOWN_FIELD, path + '.' + k, '通知模板只支持 title/body');
    }
    if (tpl.title !== undefined && (typeof tpl.title !== 'string' || tpl.title.length > 80)) {
      addErr(errors, ERRORS.ARG, path + '.title', 'title 必须是字符串（≤80）');
    }
    if (tpl.body !== undefined && (typeof tpl.body !== 'string' || tpl.body.length > 200)) {
      addErr(errors, ERRORS.ARG, path + '.body', 'body 必须是字符串（≤200）');
    }
    if (tpl.title === undefined && tpl.body === undefined) {
      addErr(errors, ERRORS.ARG, path, '通知模板至少提供 title 或 body');
    }
  }
}

function validateHooks(hooks, errors) {
  if (!Array.isArray(hooks)) {
    addErr(errors, ERRORS.HOOK, 'hooks', 'hooks 必须是数组');
    return;
  }
  if (hooks.length > 32) {
    addErr(errors, ERRORS.HOOK, 'hooks', 'hooks 最多 32 条');
    return;
  }
  for (let i = 0; i < hooks.length; i++) {
    const path = 'hooks[' + i + ']';
    const h = hooks[i];
    if (!isPlainObject(h)) {
      addErr(errors, ERRORS.HOOK, path, '钩子必须是对象');
      continue;
    }
    for (const k of Object.keys(h)) {
      if (['on', 'when', 'emit'].indexOf(k) < 0) addErr(errors, ERRORS.UNKNOWN_FIELD, path + '.' + k, '钩子不支持字段: ' + k);
    }
    if (HOOK_NAMES.indexOf(h.on) < 0) {
      addErr(errors, ERRORS.HOOK, path + '.on', '钩子名必须是: ' + HOOK_NAMES.join('/'));
    }
    if (h.when !== undefined) {
      if (!isPlainObject(h.when)) {
        addErr(errors, ERRORS.HOOK, path + '.when', 'when 必须是对象');
      } else {
        const keys = Object.keys(h.when);
        if (keys.length > 8) addErr(errors, ERRORS.HOOK, path + '.when', 'when 最多 8 个条件');
        for (const k of keys) {
          const v = h.when[k];
          const scalar = (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean');
          if (!scalar) addErr(errors, ERRORS.HOOK, path + '.when.' + k, '条件值只能是字符串/数字/布尔');
        }
      }
    }
    if (!Array.isArray(h.emit) || h.emit.length < 1 || h.emit.length > 4) {
      addErr(errors, ERRORS.HOOK, path + '.emit', 'emit 必须是 1–4 条动作');
      continue;
    }
    for (let j = 0; j < h.emit.length; j++) {
      const ep = path + '.emit[' + j + ']';
      const a = h.emit[j];
      if (!isPlainObject(a)) { addErr(errors, ERRORS.HOOK, ep, '动作必须是对象'); continue; }
      for (const k of Object.keys(a)) {
        if (k !== 'type' && k !== 'message') addErr(errors, ERRORS.UNKNOWN_FIELD, ep + '.' + k, '动作只支持 type/message');
      }
      if (a.type !== 'log' && a.type !== 'trace') {
        addErr(errors, ERRORS.HOOK, ep + '.type', 'v1 钩子动作只支持 log / trace（观察留痕，不执行副作用）');
      }
      if (!isNonEmptyString(a.message) || a.message.length > 200) {
        addErr(errors, ERRORS.HOOK, ep + '.message', 'message 必须是非空字符串（≤200）');
      }
    }
  }
}

// 校验入口：纯函数，返回 { ok, errors }
function validateManifest(manifest) {
  const errors = [];
  if (!isPlainObject(manifest)) {
    return { ok: false, errors: [{ code: ERRORS.ARG, path: '$', message: 'manifest 必须是对象' }] };
  }
  scanKeys(manifest, '', errors);
  for (const k of Object.keys(manifest)) {
    if (ROOT_KEYS.indexOf(k) < 0 && SEALED_KEYS.indexOf(k) < 0 && HARDWARE_KEYS.indexOf(k) < 0) {
      addErr(errors, ERRORS.UNKNOWN_FIELD, k, 'manifest 不支持字段: ' + k);
    }
  }
  if (manifest.schemaVersion !== SCHEMA_VERSION) {
    addErr(errors, ERRORS.ABI, 'schemaVersion', 'schemaVersion 必须是 ' + SCHEMA_VERSION);
  }
  if (typeof manifest.id !== 'string' || !ID_RE.test(manifest.id)) {
    addErr(errors, ERRORS.ID, 'id', 'id 必须形如 user.<author>.<name>@<major>');
  }
  if (!isNonEmptyString(manifest.name) || manifest.name.length > 40) {
    addErr(errors, ERRORS.ARG, 'name', 'name 必须是非空字符串（≤40）');
  }
  if (typeof manifest.version !== 'string' || !VERSION_RE.test(manifest.version)) {
    addErr(errors, ERRORS.VERSION, 'version', 'version 必须是 x.y.z');
  }
  if (typeof manifest.id === 'string' && typeof manifest.version === 'string') {
    const idm = ID_RE.exec(manifest.id);
    const vm = VERSION_RE.exec(manifest.version);
    if (idm && vm && idm[3] !== vm[1]) {
      addErr(errors, ERRORS.VERSION, 'version', 'version 主版本必须与 id 的 @major 一致');
    }
  }
  if (manifest.kind !== KIND_RULES) {
    addErr(errors, ERRORS.KIND, 'kind', 'v1 只支持 kind="rules"（页面扩展后续版本再做沙箱）');
  }
  if (manifest.description !== undefined && (typeof manifest.description !== 'string' || manifest.description.length > 200)) {
    addErr(errors, ERRORS.ARG, 'description', 'description 必须是字符串（≤200）');
  }
  if (manifest.author !== undefined && (typeof manifest.author !== 'string' || manifest.author.length > 40)) {
    addErr(errors, ERRORS.ARG, 'author', 'author 必须是字符串（≤40）');
  }
  if (manifest.order !== undefined) {
    const n = Number(manifest.order);
    if (!Number.isInteger(n) || n < -1000 || n > 1000) addErr(errors, ERRORS.ARG, 'order', 'order 必须是 -1000–1000 的整数');
  }
  if (manifest.policy !== undefined) validatePolicy(manifest.policy, errors);
  if (manifest.focusLevel !== undefined && manifest.focusLevel !== null) {
    const n = Number(manifest.focusLevel);
    if (!Number.isInteger(n) || n < 0 || n > 2) addErr(errors, ERRORS.ARG, 'focusLevel', 'focusLevel 必须是 0 / 1 / 2');
  }
  if (manifest.sceneOverrides !== undefined) validateSceneOverrides(manifest.sceneOverrides, errors);
  if (manifest.noticeTemplates !== undefined) validateNoticeTemplates(manifest.noticeTemplates, errors);
  if (manifest.hooks !== undefined) validateHooks(manifest.hooks, errors);
  const hasPolicy = isPlainObject(manifest.policy) && Object.keys(manifest.policy).length > 0;
  const hasFocus = manifest.focusLevel !== undefined && manifest.focusLevel !== null;
  const hasScenes = isPlainObject(manifest.sceneOverrides) && Object.keys(manifest.sceneOverrides).length > 0;
  const hasNotices = isPlainObject(manifest.noticeTemplates) && Object.keys(manifest.noticeTemplates).length > 0;
  const hasHooks = Array.isArray(manifest.hooks) && manifest.hooks.length > 0;
  if (!hasPolicy && !hasFocus && !hasScenes && !hasNotices && !hasHooks) {
    addErr(errors, ERRORS.ARG, '$', '扩展至少需要一个槽位或 hooks');
  }
  return { ok: errors.length === 0, errors: errors };
}

function compileManifest(manifest) {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: manifest.id,
    name: manifest.name.trim(),
    version: manifest.version,
    kind: KIND_RULES,
    description: manifest.description === undefined ? '' : manifest.description,
    author: manifest.author === undefined ? '' : manifest.author,
    order: manifest.order === undefined ? 0 : Number(manifest.order),
    policy: manifest.policy ? clone(manifest.policy) : {},
    focusLevel: manifest.focusLevel === undefined ? null : Number(manifest.focusLevel),
    sceneOverrides: manifest.sceneOverrides ? clone(manifest.sceneOverrides) : {},
    noticeTemplates: manifest.noticeTemplates ? clone(manifest.noticeTemplates) : {},
    hooks: manifest.hooks ? clone(manifest.hooks) : []
  };
}

function interpolate(template, ctx) {
  if (typeof template !== 'string') return template;
  return template.replace(/\{\{([a-zA-Z0-9_-]+)\}\}/g, (m, k) => {
    const v = ctx ? ctx[k] : undefined;
    return (v === undefined || v === null) ? '' : String(v);
  });
}

function createExtensionHost(opts) {
  const o = opts || {};
  const nowFn = typeof o.now === 'function' ? o.now : () => Date.now();
  const maxTrace = Number.isFinite(o.maxTrace) ? Math.max(16, o.maxTrace) : 200;
  const entries = new Map(); // id → { compiled, enabled, seq, installedAt }
  const traces = [];
  let seqCounter = 0;

  function recordTrace(item) {
    traces.push(Object.assign({ at: nowFn() }, item));
    while (traces.length > maxTrace) traces.shift();
  }

  function summary(entry) {
    const c = entry.compiled;
    return {
      id: c.id,
      name: c.name,
      version: c.version,
      kind: c.kind,
      description: c.description,
      author: c.author,
      order: c.order,
      enabled: entry.enabled,
      installedAt: entry.installedAt,
      slots: {
        policy: Object.keys(c.policy || {}),
        focusLevel: c.focusLevel,
        sceneOverrides: Object.keys(c.sceneOverrides || {}),
        noticeTemplates: Object.keys(c.noticeTemplates || {}),
        hooks: (c.hooks || []).length
      }
    };
  }

  function sortedEntries() {
    return Array.from(entries.entries())
      .map(([id, e]) => ({ id: id, entry: e }))
      .sort((a, b) => (a.entry.compiled.order - b.entry.compiled.order) ||
        (a.entry.seq - b.entry.seq) || (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)));
  }

  function validate(manifest) {
    return validateManifest(manifest);
  }

  function install(manifest) {
    const v = validateManifest(manifest);
    if (!v.ok) {
      const id = (manifest && typeof manifest.id === 'string') ? manifest.id : null;
      recordTrace({ action: 'install.rejected', id: id, errorCount: v.errors.length });
      return { ok: false, errors: v.errors };
    }
    const compiled = compileManifest(manifest);
    const existing = entries.get(compiled.id) || null;
    seqCounter += 1;
    const entry = {
      compiled: compiled,
      enabled: existing ? existing.enabled : false,
      seq: existing ? existing.seq : seqCounter,
      installedAt: nowFn()
    };
    entries.set(compiled.id, entry);
    recordTrace({ action: existing ? 'replace' : 'install', id: compiled.id, version: compiled.version });
    return { ok: true, replaced: !!existing, extension: summary(entry) };
  }

  function enable(id) {
    const e = entries.get(id);
    if (!e) return { ok: false, error: { code: ERRORS.NOT_FOUND, message: '扩展未安装: ' + id } };
    if (e.enabled) return { ok: true, already: true, extension: summary(e) };
    e.enabled = true;
    recordTrace({ action: 'enable', id: id });
    return { ok: true, extension: summary(e) };
  }

  function disable(id) {
    const e = entries.get(id);
    if (!e) return { ok: false, error: { code: ERRORS.NOT_FOUND, message: '扩展未安装: ' + id } };
    if (!e.enabled) return { ok: true, already: true, extension: summary(e) };
    e.enabled = false;
    recordTrace({ action: 'disable', id: id });
    return { ok: true, extension: summary(e) };
  }

  function uninstall(id) {
    if (!entries.has(id)) return { ok: false, error: { code: ERRORS.NOT_FOUND, message: '扩展未安装: ' + id } };
    entries.delete(id);
    recordTrace({ action: 'uninstall', id: id });
    return { ok: true };
  }

  function list() {
    return sortedEntries().map(x => summary(x.entry));
  }

  function get(id) {
    const e = entries.get(id);
    return e ? summary(e) : null;
  }

  function activeEntries() {
    return sortedEntries().map(x => x.entry).filter(e => e.enabled);
  }

  function resolvePolicy(basePolicy) {
    const merged = Object.assign({}, basePolicy || {});
    for (const e of activeEntries()) {
      Object.assign(merged, e.compiled.policy || {});
    }
    return stateMod.normalizePolicy(merged);
  }

  function resolveFocusLevel() {
    let level = null;
    for (const e of activeEntries()) {
      if (e.compiled.focusLevel !== null && e.compiled.focusLevel !== undefined) level = e.compiled.focusLevel;
    }
    return level;
  }

  function projectScene(scene) {
    if (!isPlainObject(scene)) return scene;
    const out = clone(scene);
    for (const e of activeEntries()) {
      const ov = e.compiled.sceneOverrides && e.compiled.sceneOverrides[out.kind];
      if (!ov) continue;
      for (const k of ['label', 'colorRole', 'intensity', 'pulse', 'priority']) {
        if (ov[k] !== undefined) out[k] = ov[k];
      }
    }
    return out;
  }

  function renderNotice(notice) {
    if (!isPlainObject(notice)) return notice;
    const out = clone(notice);
    for (const e of activeEntries()) {
      const tpl = e.compiled.noticeTemplates && e.compiled.noticeTemplates[notice.kind];
      if (!tpl) continue;
      if (tpl.title !== undefined) out.title = interpolate(tpl.title, out);
      if (tpl.body !== undefined) out.body = interpolate(tpl.body, out);
    }
    return out;
  }

  function matchWhen(when, ctx) {
    if (!when) return true;
    for (const k of Object.keys(when)) {
      if (ctx[k] !== when[k]) return false;
    }
    return true;
  }

  function emitHook(hookName, ctx) {
    if (HOOK_NAMES.indexOf(hookName) < 0) return [];
    const c = ctx || {};
    const emitted = [];
    for (const e of activeEntries()) {
      const hooks = e.compiled.hooks || [];
      for (const h of hooks) {
        if (h.on !== hookName) continue;
        if (!matchWhen(h.when, c)) continue;
        for (const a of (h.emit || [])) {
          const item = {
            action: 'hook',
            hook: hookName,
            id: e.compiled.id,
            type: a.type,
            message: interpolate(a.message, c)
          };
          recordTrace(item);
          emitted.push({ extension: e.compiled.id, hook: hookName, type: a.type, message: item.message });
        }
      }
    }
    return emitted;
  }

  function exportStore() {
    const list = sortedEntries().map(x => ({
      manifest: clone(x.entry.compiled),
      enabled: x.entry.enabled
    }));
    return { version: 1, extensions: list };
  }

  function importStore(store) {
    if (!isPlainObject(store) || store.version !== 1 || !Array.isArray(store.extensions)) {
      return { ok: false, errors: [{ code: ERRORS.ARG, path: '$', message: '扩展库格式必须是 {version:1, extensions:[]}' }] };
    }
    const errors = [];
    const prepared = [];
    for (let i = 0; i < store.extensions.length; i++) {
      const item = store.extensions[i];
      if (!isPlainObject(item) || !isPlainObject(item.manifest)) {
        addErr(errors, ERRORS.ARG, 'extensions[' + i + '].manifest', '缺少 manifest');
        continue;
      }
      const v = validateManifest(item.manifest);
      if (!v.ok) {
        for (const er of v.errors) {
          errors.push({ code: er.code, path: 'extensions[' + i + '].' + er.path, message: er.message });
        }
        continue;
      }
      prepared.push({ compiled: compileManifest(item.manifest), enabled: item.enabled === true });
    }
    if (errors.length) return { ok: false, errors: errors };
    entries.clear();
    seqCounter = 0;
    for (const p of prepared) {
      seqCounter += 1;
      entries.set(p.compiled.id, { compiled: p.compiled, enabled: p.enabled, seq: seqCounter, installedAt: nowFn() });
    }
    recordTrace({ action: 'import', count: prepared.length });
    return { ok: true, imported: prepared.length };
  }

  function getTrace() { return traces.map(t => Object.assign({}, t)); }

  return {
    schemaVersion: SCHEMA_VERSION,
    hookNames: HOOK_NAMES,
    validate: validate,
    install: install,
    enable: enable,
    disable: disable,
    uninstall: uninstall,
    list: list,
    get: get,
    active: () => sortedEntries().map(x => summary(x.entry)).filter(x => x.enabled),
    resolvePolicy: resolvePolicy,
    resolveFocusLevel: resolveFocusLevel,
    projectScene: projectScene,
    renderNotice: renderNotice,
    emitHook: emitHook,
    exportStore: exportStore,
    importStore: importStore,
    getTrace: getTrace
  };
}

// 在母体投递边界套一层：灯光场景先经扩展槽位投影，再交给真实子体
function wrapLightPort(inner, host) {
  portsMod.assertPort('light', inner);
  return Object.assign({}, inner, {
    applyScene: (scene) => inner.applyScene(host && host.projectScene ? host.projectScene(scene) : scene)
  });
}

// 在母体投递边界套一层：通知文案先经扩展模板渲染，再交给通知子体
function wrapNotificationPort(inner, host) {
  portsMod.assertPort('notification', inner);
  return Object.assign({}, inner, {
    send: (notice) => inner.send(host && host.renderNotice ? host.renderNotice(notice) : notice)
  });
}

module.exports = {
  SCHEMA_VERSION,
  KIND_RULES,
  HOOK_NAMES,
  ALLOWED_PULSES,
  ALLOWED_PRIORITIES,
  ERRORS,
  validateManifest,
  compileManifest,
  createExtensionHost,
  wrapLightPort,
  wrapNotificationPort
};
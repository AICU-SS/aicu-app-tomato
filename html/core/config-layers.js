// core/config-layers.js — 覆盖层：谁能改什么、改完生效值是多少、这次改动怎么用一句话说清
//
// 依据：apps/CUSTOM-SPEC.md §16（覆盖层优先级链，三条判定 + 单条 diff 推论）
//
// 三层（factory 之下还有 palette，但 palette 换的是 role → hex，不在这套路径里）：
//   factory  出厂 preset
//   l0       用户参数（改造台表单改的单 App 数值）
//   l1       用户声明（manifest 里改的 phase / priority / sound）
//   session  会话临时覆盖（不落盘、不进快照）
//
// §16 的三条判定，这里逐条落成代码：
//   1. 语义不可被下层改写 —— 靠 SEALED 路径清单在编辑入口就挡住，而不是解析时补救
//   2. 数值取"更严者" —— 复用 app-manifest 的 mergeLayer（duration/interval 取短、priority 取高并封顶）
//   3. 同层后写覆盖先写，且每次写都带 layer 与 seq —— 靠 applyEdit 累加 seq，不留"谁最后改的"疑问
//
// 一条推论，也是本模块存在的理由：
//   **改动量必须能被单条 diff 表达**（{path, from, to}）。如果一次改动需要"重算整份配置"才能说明，
//   说明这层设计错了——它就不是覆盖层，是另一份预设。所以 diffOf() 是这里的一等公民，不是附属工具。

'use strict';

const manifestApi = require('./app-manifest');
const { LAYERS, USER_PRIO_MAX, PRIO } = manifestApi;

// priority 有两套表示法，必须在这里对齐：
//   manifest 里写的是**名字**（'ambient'/'notice'/'active'/'alarm'），
//   mergeLayer 里算的是**数值**（10/20/50/100）。
// 直接把名字丢进 Math.max 会得到 NaN，而 NaN 一旦写进配置，灯就停在一个说不清的状态。
// 所以 priority 不走 mergeLayer，在这里按数值比、再转回名字。
function prioNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : NaN;
  const k = String(v || '').toUpperCase();
  return PRIO[k] !== undefined ? PRIO[k] : NaN;
}
function prioName(n) {
  for (const k of Object.keys(PRIO)) if (PRIO[k] === n) return k.toLowerCase();
  return null;
}

// ── 不可改的路径：语义与授权归 manifest 与校验器，覆盖层碰不到 ──────
// 注意这里挡的是"改"，不是"读"。用户能看见自己的 App 是什么 id、要什么 capability，
// 但改不了——改 id 等于换一个 App，改 capability 等于绕过红档闸门。
const SEALED = [
  'schemaVersion',
  'id',
  'version',
  'kind',
  'entry',
  'capabilities',
  'trust',
  'requires',
  'limits'
];

// 只在会话内有效、绝不进快照的层
const VOLATILE_LAYERS = ['session'];

// ── 路径工具 ─────────────────────────────────────────────────────────
function flatten(obj, prefix, out) {
  const acc = out || {};
  const pre = prefix ? prefix + '.' : '';
  if (obj === null || typeof obj !== 'object') return acc;
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    const p = pre + k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) flatten(v, p, acc);
    else acc[p] = v;
  }
  return acc;
}

function getPath(obj, path) {
  const segs = String(path).split('.');
  let cur = obj;
  for (const s of segs) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = cur[s];
  }
  return cur;
}

function setPath(obj, path, value) {
  const segs = String(path).split('.');
  let cur = obj;
  for (let i = 0; i < segs.length - 1; i++) {
    const s = segs[i];
    if (cur[s] === null || typeof cur[s] !== 'object') cur[s] = {};
    cur = cur[s];
  }
  cur[segs[segs.length - 1]] = value;
  return obj;
}

// 路径是否落在不可改清单里（含其子树：capabilities.0 也算 capabilities）
function isSealed(path) {
  const p = String(path);
  for (const s of SEALED) {
    if (p === s || p.indexOf(s + '.') === 0) return true;
  }
  return false;
}

// ── 编辑校验：先挡住不该改的，再谈合流 ───────────────────────────────
// 返回 {ok, reason}。reason 取值：sealed / unknown-layer / bad-shape / missing-path
function checkEdit(layer, edit) {
  if (LAYERS.indexOf(layer) < 0) return { ok: false, reason: 'unknown-layer', detail: String(layer) };
  if (!edit || typeof edit.path !== 'string' || !edit.path) return { ok: false, reason: 'bad-shape', detail: '缺 path' };
  if (!('to' in edit)) return { ok: false, reason: 'bad-shape', detail: '缺 to' };
  if (isSealed(edit.path)) {
    return { ok: false, reason: 'sealed', detail: edit.path + ' 属语义/授权字段，覆盖层不可改' };
  }
  return { ok: true };
}

// ── diff：一次改动必须能被单条表达 ───────────────────────────────────
// 两层含义，两个函数：
//   diffOf(from, to)      比较两份配置，给出 [{path, from, to}]
//   editsToDiffs(base, edits)  把一串编辑换算成"净变化"，滤掉改了又改回原值的部分
function sameValue(x, y) {
  if (x === y) return true;
  // 数组当叶子节点。两个内容相同的数组引用不等，直接 === 会把「没差异」判成有差异——
  // 这个坑在 capabilities / phases 名字列表这类字段上必然踩到。
  if (Array.isArray(x) && Array.isArray(y)) return JSON.stringify(x) === JSON.stringify(y);
  return false;
}

function diffOf(from, to) {
  const a = flatten(from);
  const b = flatten(to);
  const out = [];
  const keys = Object.keys(a).concat(Object.keys(b).filter((k) => !(k in a)));
  for (const k of keys) {
    const x = a[k];
    const y = b[k];
    if (sameValue(x, y)) continue;
    out.push({ path: k, from: x === undefined ? null : x, to: y === undefined ? null : y });
  }
  return out.sort((p, q) => (p.path < q.path ? -1 : p.path > q.path ? 1 : 0));
}

function editsToDiffs(base, edits) {
  let cur = JSON.parse(JSON.stringify(base));
  for (const e of edits || []) {
    setPath(cur, e.path, e.to);
  }
  return diffOf(base, cur);
}

// ── 合流：给出最终配置 + 每一项的出处 ────────────────────────────────
// 与 resolveLayers 的区别：那个是"一条路径问最终值"，这个是"整份配置一起算并记来源"。
// 后者是快照与改造台真正需要的东西——只算一条，就说不清"这份配置凭什么是这样"。
// 把一层 values 展开成叶子路径。
// 为什么必须展开：mergeLayer 是**叶子级**函数（它看路径最后一段决定取 min 还是取高）。
// 只传顶层键的话，path='phases' 会命中 mergeLayer 的兜底分支 `return b`——整个 phases 被替换，
// 用户只想改 duration，curve 就一起没了。这个 bug 在宿主接线的 G9 上当场炸出来。
// 数组与标量都算叶子：数组要整体替换，不能按下标合流。
// 返回 [{path, value}]。**两种写法都要认**：嵌套对象（改造台表单产出的）与点路径（编辑日志产出的）。
// 键名自带「.」就整条当路径，不再拼前缀也不下钻——否则 'phases.focus.duration' 会被当成
// 一个名叫 "phases.focus.duration" 的字面键，合流时读出来是 undefined。
function leafPaths(obj, prefix) {
  const out = [];
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (k.indexOf('.') >= 0) { out.push({ path: k, value: v }); continue; }
    const p = prefix ? prefix + '.' + k : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const sub = leafPaths(v, p);
      if (sub.length === 0) out.push({ path: p, value: v });   // 空对象本身当叶子
      for (const x of sub) out.push(x);
    } else {
      out.push({ path: p, value: v });
    }
  }
  return out;
}

function resolveAll(base, stack) {
  const layers = Array.isArray(stack) ? stack : [];
  const config = JSON.parse(JSON.stringify(base));
  const sources = {};   // path → 最后一层改过它的 layer 名

  for (const layer of layers) {
    if (LAYERS.indexOf(layer.layer) < 0) throw new Error('未知覆盖层：' + layer.layer);
    const values = layer.values || {};
    for (const leaf of leafPaths(values)) {
      const path = leaf.path;
      if (isSealed(path)) continue;            // 这里静默跳过，由 sealedViolations() 单独报出来
      const prev = getPath(config, path);
      let next = leaf.value;

      if (path === 'priority') {
        const a = prioNum(prev);
        const b = prioNum(next);
        if (!isFinite(a) && !isFinite(b)) continue;   // 两边都不是合法档位，保留原值
        const hi = Math.max(isFinite(a) ? a : 0, isFinite(b) ? b : 0);
        const capped = Math.min(hi, USER_PRIO_MAX);
        next = prioName(capped) || next;
      } else if (prev !== undefined) {
        next = manifestApi.mergeLayer(path, prev, next);
      }

      setPath(config, path, next);
      sources[path] = layer.layer;
    }
  }
  return { config: config, sources: sources };
}

// 上面 resolveAll 对 sealed 路径是 continue（跳过）。为什么要跳过而不是 throw：
// 覆盖层的数据来自用户表单与存储，一条脏数据不该让整份配置解析失败——
// 那会让灯停在一个说不清的状态。但**跳过必须可被看见**：所以另开一个函数把脏路径挑出来。

function sealedViolations(stack) {
  const out = [];
  for (const layer of Array.isArray(stack) ? stack : []) {
    const values = layer.values || {};
    for (const path of Object.keys(values)) {
      if (isSealed(path)) out.push({ layer: layer.layer, path: path });
    }
  }
  return out;
}

// ── 编辑记录：带 layer 与 seq，保证"谁最后改的"永远有答案 ────────────
// §16 判定 3：同层后写覆盖先写，且每次写都带 layer 标识与 seq。
function createEditLog() {
  let seq = 0;
  const items = [];
  return {
    push(layer, edit) {
      const chk = checkEdit(layer, edit);
      if (!chk.ok) return chk;
      seq += 1;
      const rec = {
        seq: seq,
        layer: layer,
        path: edit.path,
        from: 'from' in edit ? edit.from : null,
        to: edit.to,
        at: edit.at || null,
        actor: edit.actor || null
      };
      items.push(rec);
      return { ok: true, record: rec };
    },
    all() { return items.slice(); },
    // 按层折叠成覆盖层栈，可直接喂给 resolveAll
    toStack() {
      const byLayer = {};
      for (const it of items) {
        if (!byLayer[it.layer]) byLayer[it.layer] = {};
        byLayer[it.layer][it.path] = it.to;
      }
      return LAYERS.filter((l) => byLayer[l]).map((l) => ({ layer: l, values: byLayer[l] }));
    },
    seq() { return seq; }
  };
}

module.exports = {
  leafPaths,
  LAYERS,
  USER_PRIO_MAX,
  SEALED,
  VOLATILE_LAYERS,
  flatten,
  getPath,
  setPath,
  isSealed,
  checkEdit,
  diffOf,
  editsToDiffs,
  resolveAll,
  sealedViolations,
  createEditLog
};
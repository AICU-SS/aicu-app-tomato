# 休息引导 + 使用记录 · 最小实现方案（规划）

> **状态**：最小实现方案（规划）v0.1（2026-10-27）——尚未动代码，先把改动面、schema、衔接方式钉死。
> **所属仓库**：`TheTomatoLight4Wechat`（微信小程序版）。
> **验证目标**：对应 `../../VALIDATION_PLAN.md` 的 H-A（强制休息）/H-C（闭眼休息→ΔV_g 回归）的**行为侧观测**；H-B 的行为侧已由现有 round 计数覆盖。
> **上游文档**：`../../VALIDATION_MODULES.md`（模块分工）。

---

## 🚨 紧急安全声明（请在阅读任何内容前先读这一段）

本文档涉及双相情感障碍、ADHD、抑郁等精神状态的理论模型与行为干预设计。**请记住：**

1. **作者能在低情绪中靠认知框架"拉回自己"，不代表你也能。** 这是作者多年练习 + 天生临界阈值的组合效果。你的 ζ（抑制性过滤）阈值可能更低、V_ref（共地漂移）速度可能更快。**不要假设你能复制作者的自我调节策略。**
2. **如果你有自杀倾向、或低情绪持续超过 2 周、或睡眠/食欲/工作能力受到明显影响——请立即联系专业人士。** 药物与认知是两条独立且互补的调节通路，**你不需要"靠自己"**。
3. **不要因为用了本小程序就自行停药或拒绝治疗。** 本小程序的"休息引导"是**作息/行为辅助，不是药物、不是医疗手段，不构成医疗建议、不替代诊断与治疗**。
4. 双相混合发作期可能出现幻觉/妄想——这时任何自我引导都可能失效，**立即寻求精神科急诊**。

💡 **专业帮助资源**：全国 24 小时心理援助热线 **400-161-9995**；北京心理危机研究与干预中心 **010-82951332**；或搜索所在城市"精神科急诊"。

> ⚠️ 本文档涉及的"H-A/H-C 机制"均为**理论推导，待验证**。

---

## 一、现状盘点（基于已读源码，规划不脱离实际结构）

已读并作为规划依据的文件：

| 文件 | 实际职责 |
|---|---|
| `core/schema.js` | 中立常量与工厂：`FOCUS_MS=25min`、`BREAK_MS=5min`、`STATES{idle,focus,break}`、`BREAK_SOURCES`、`createSession/createBreak/createOutputMark`、`fmtMMSS`。**纯定义，无 wx.*** |
| `core/session-model.js` | 纯逻辑状态机：`beginSession/onTick/enterBreak/enterIdle/abort`、`registerTouch/recordBreak/recover`、`markOutput`。时间经 `now()` 注入 |
| `core/session-runtime.js` | 跨页单例：`adopt/current/finish/sessions/lastSession/markOutput`、`attachStorage/detachStorage/clearHistory`、`subscribe/_emit`、mock 源 |
| `core/witness-store.js` | append-only 见证链：`seal/updateTail/all/verify/reset`，FNV-1a 哈希，key=`aicu-witness-chain-v1`，存储后端注入 `{getItem,setItem}` |
| `core/output.js` | todolist + 知识点锚点，`toOutputMark/fromOutputMark` |
| `pages/focus/focus.js` | P0：`beginSession`→`onTick`→`switchToBreak`(enterBreak)→`switchToIdle`(enterIdle→runtime.finish)；`onUnload` 走 `abort()` 归档防僵尸会话 |
| `app.json` | 注册 5 页：index / focus / attribution / output / efficiency |

**可复用的现成钩子**：`runtime.attachStorage()` 已把 witness 链接到小程序 `wx.storage`；`runtime.subscribe(fn)` 可让新页面随数据变化刷新；`core/ble-source.js`、`core/cloud.js`、`pc/proc-daemon.js` 是阶段 2+ 接 EEG 的预留通道。

---

## 二、最小改动方案（只加不改）

### 2.1 新增（3 处）

| # | 新增物 | 路径 | 职责（对齐既有命名风格） |
|---|---|---|---|
| 1 | 纯逻辑引导模块 | `core/rest-guide.js` | 引导语库（id + 文案）、按 `mode` 选文案、`createRestRecord()` 工厂。**无 wx.\***，与 `core/output.js` 同风格，可被单测/Web 复用 |
| 2 | 休息引导页 | `pages/rest/rest.js` / `.wxml` / `.json` | 独立引导页：倒计时 + 引导文案 + 一行安全提醒 + 结束后自评；**不依赖 live 会话也能独立用** |
| 3 | runtime 追加方法 | `core/session-runtime.js` 新增 `recordRest(rec)`（**纯追加方法，不改既有方法签名**） | 把 rest 记录 `seal` 进见证链 + 推入 `_rest` 镜像 + `_emit()` |

### 2.2 改动（仅 1 行注册）

- `app.json`：`pages` 数组末尾追加 `"pages/rest/rest"`。**不动既有 5 页注册**。

### 2.3 明确不碰（"不改动现有功能"边界）

- ❌ 不改 `core/session-model.js` 的状态机与任何方法；
- ❌ 不改 `core/schema.js` 的 `createSession/createBreak/createOutputMark` 形状（新记录类型走 `rest-guide.js` 自己的工厂，不污染 session schema）；
- ❌ 不改 `pages/focus|attribution|output|efficiency` 任何既有逻辑与 `switchToBreak/switchToIdle/onUnload` 流程；
- ❌ 不改 `witness-store.js` 的链式格式；rest 记录与 session 记录共用同一条链、同一种 `seal` 信封，只是 `record` 内容不同；
- ❌ 不把"必须戴 EEG / 必须联网"设为前置条件——纯手机离线可用。

> **与 focus 页的衔接策略（最小侵入）**：本方案第一版**不修改 focus.js**。休息页从 `pages/index/index` 新增一个入口按钮进入；它读取 `runtime.lastSession()` 拿到最近一次 `session.id` 作为 `linked_session_id`（可空），从而在**不改 focus 流程**的前提下把休息记录挂到最近一轮番茄上。后续若要在 `enterBreak` 时自动跳休息页，作为可选增量另开任务（那才需要改 focus.js，本规划不做）。

---

## 三、记录数据 Schema（可复核）

`core/rest-guide.js` 内 `createRestRecord(opts)` 产出（对齐 `schema.createSession` 的字段风格）：

```js
// rest_record —— 一次休息引导记录（append-only 封印进 witness 链）
{
  id: 'rest_<startMs>',          // 唯一 id
  start: 172... ,                // ms 绝对时间戳（开始，可复核）
  end:   172... ,                // ms 绝对时间戳（结束，可复核）
  duration_s: 120,               // = round((end-start)/1000)，计算字段
  mode: 'eyes_closed_2min',       // 'eyes_closed_2min' | 'break_5min' | 'standup'
  condition: 'after_focus',        // 'after_focus' | 'after_interrupt' | 'standalone'
  linked_session_id: 'sess_...',  // 关联最近一轮番茄；无 live 会话时为 null
  guidance_id: 'G_EC_01',         // 用了哪条引导语（可复核：回查引导语库）
  user_rating: 4,                 // 用户自评 1~5（放松/平静感）；跳过为 null
  safety_ack: true,               // 用户进入前已看到并确认安全提醒
  metrics: {                      // EEG 指标（阶段2+ 外挂；现在一律为 null）
    deltaV_g_start: null,         // μV，闭眼静息 2min 基线偏移
    deltaV_g_end:   null,
    pc1_std:        null,
    device:         null,         // 设备名（如 Muse2），阶段2+ 填，可复核
    measured_at:    null          // ms 时间戳
  }
}
```

**可复核性清单（验收硬要求）**：
- ✅ `start/end` 为绝对 ms 时间戳（对齐阶段 2 EEG 切片）；
- ✅ `condition` 枚举收敛（不自由文本污染统计，对齐 `createBreak` 的防御式设计）；
- ✅ `guidance_id` 可回查文案；`device/measured_at` 为 null 时显式为 null 而非缺字段；
- ✅ `duration_s` 由时间戳算出，用户不可手改；
- ✅ 落 `seal` 后可 `runtime._store.verify()` 验链完整性。

---

## 四、休息引导语文本示例（含简短安全提醒）

引导语库存于 `core/rest-guide.js`，每条带 id。示例：

```js
// G_EC_01 · 闭眼 2 分钟（对应 H-C）
{
  id: 'G_EC_01',
  mode: 'eyes_closed_2min',
  lead: '闭上眼睛，自然呼吸，不用刻意用力。',
  body: '这 2 分钟只是让神经歇一歇，不是治疗。',
  safety: '若中途明显头晕、情绪崩溃，请立即停下；' +
          '持续情绪低落超过 2 周，请拨打 400-161-9995。'
}

// G_BREAK_01 · 5 分钟普通休息（对应 H-A 的强制休息）
{
  id: 'G_BREAK_01',
  mode: 'break_5min',
  lead: '站起来，离开屏幕，喝口水。',
  body: '强制中断是为了防止过度专注把状态推过冲。',
  safety: '这是作息辅助，不替代你的治疗安排。'
}
```

> 安全提醒在页面顶部常驻一行（不做可关闭的横幅），每次进入休息都展示——对齐"医疗触发词处必插声明"。

---

## 五、与现有 session-runtime 的衔接方式

```
pages/rest/rest.js
  │  onLoad: 读 runtime.lastSession() → linked_session_id（可空）
  │  开始倒计时（mode 决定 120s / 300s）
  │  结束: createRestRecord({start,end,mode,condition,guidance_id,user_rating,safety_ack})
  ▼
runtime.recordRest(rec)          // ★ 新增纯追加方法
  ├─ this._rest.push(rec)        // 内存镜像
  ├─ if (this._store) this._store.seal(rec)   // 复用既有见证链落档
  └─ this._emit()                // 复用既有订阅刷新
```

**为什么这样衔接是安全的**：
- `recordRest` 只调既有 `_store.seal()`（append-only），**不**改 `finish/markOutput/abort`；
- rest 页**不调用** `beginSession/adopt/abort`，因此不会制造僵尸 live 会话（对齐 focus.js `onUnload` 注释里的行业教训）；
- `runtime._rest` 是新增数组，不污染 `_sessions`；未来 `pages/efficiency` 想展示"休息/专注比"时，读 `runtime._rest()` 即可，与现有效率计算互不干扰。

---

## 六、落地顺序（最小里程碑）

1. `core/rest-guide.js`：引导语库 + `createRestRecord` 工厂 + 单测（`tests/test_rest_guide.js`，对齐 `tests/` 既有风格）。
2. `core/session-runtime.js`：加 `recordRest(rec)` + `rests()` 读取器；单测覆盖"seal 进链 + verify 通过"。
3. `pages/rest/rest.*`：UI + 倒计时 + 自评 + 安全提醒常驻。
4. `app.json` 注册一页；`pages/index/index` 加一个入口按钮。
5. 跑 `tests/run_all.js`，确认既有测试全绿（回归不破）。

> 阶段 2+ 再接 `core/cloud.js`/`pc/proc-daemon.js` 把 EEG `metrics` 补进 `metrics` 字段——届时只追加指标，不改本方案 schema。

---

**版本历史**
- v0.1（2026-10-27）：最小实现方案（规划）——只加不改、schema 可复核、衔接 session-runtime 的纯追加路径。

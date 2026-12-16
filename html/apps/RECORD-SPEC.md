# RECORD-SPEC：传感器原始记录与采样时序（开发规格）

> 状态：**Implemented**（2026-12-16 首版，对应 `core/sensor-record.js`、`core/record-buffer.js`、`core/sample-arbiter.js`、`core/light-mixer.js` 的 modifiers）
> 上游依据：主仓 `knowledge/H/H24`（两套账与满载留痕）、`H25`（三主体分离与"测不到"）、`H23`（断连续跑）、`H21`（合流）、`B11 §3.4`（采样窗口插进 PWM 关断窗口）；`doc/B19` §4（不做判读）、`F18`（五段采信链）
> 本文只定**记录与采样时序**。判读、告警、采信口径不在本文范围内（`B19`/`F18` 已定：不做判读）。

---

## 0. 本文解决的四件事

| # | 问题 | 判据来自 | 落到谁 |
|---|---|---|---|
| 1 | 无效采样不许占一个值 | `H25` §2.3 | `sensor-record.js` |
| 2 | 缓冲满了怎么办、丢弃怎么留痕 | `H24` §3 | `record-buffer.js` |
| 3 | 采样窗口与调光窗口谁分配 | `H25` §2.5 + `B11 §3.4` | `sample-arbiter.js` |
| 4 | 环境光这类"整体缩放"怎么表达 | `apps/README` §10 待补缺口 | `light-mixer.js` modifiers |

---

## 1. 记录格式（16 字节定长）

| 偏移 | 字段 | 类型 | 说明 |
|---:|---|---|---|
| 0 | `seq` | u32 LE | 单调递增序号，**排序一律用 seq**，不用时间戳（无 RTC 会漂，见 `H23`） |
| 4 | `tsUptime` | u32 LE | 开机毫秒数，仅用于估偏移与展示 |
| 8 | `type` | u8 | 见 §1.1 |
| 9 | `state` | u8 | 见 §2 |
| 10 | `reason` | u8 | 见 §2；`state=VALID` 时为 0 |
| 11 | `flags` | u8 | 位标记：bit0 `gapBefore`（本条之前有缺口）、bit1 `clockStale`、bit2 `synthetic`（推演值，非实测） |
| 12 | `value` | u16 LE | 原始整数，单位由 `type` 决定 |
| 14 | `crc16` | u16 LE | CCITT-FALSE，poly 0x1021，init 0xFFFF，覆盖 [0,14) |

### 1.1 type 枚举与 value 单位

| type | 值 | value 单位 | 备注 |
|---|---:|---|---|
| `HR` | 1 | bpm | 心率 |
| `SPO2` | 2 | 0.1 % | 例：972 = 97.2% |
| `AMBIENT` | 3 | lux | 光敏 |
| `PRESENCE` | 4 | 0/1 | PIR |
| `CONSENT` | 5 | 0/1 | 同意状态变更事件 |
| `SESSION` | 6 | App 自定义 | 会话相位变更 |

> 新增 type 只允许**追加**，不允许改既有值——历史记录的字节含义不能变。

---

## 2. 三态：无效值不许占位（硬约束）

| state | 值 | 允许 value | 允许 reason | 含义 |
|---|---:|---|---|---|
| `VALID` | 1 | 必须为有限数 | **必须为 0（无）** | 测到了 |
| `INVALID` | 2 | **必须为 0** | 必须为枚举值 | 试过，条件不成立 |
| `NOT_MEASURED` | 3 | **必须为 0** | 必须为枚举值 | 压根没采（未同意 / 不在窗口 / 未启用） |

`reason` 枚举：

| 常量 | 值 | 用于 |
|---|---:|---|
| `LOW_PERFUSION` | 1 | 末梢灌注不足（夜间手凉） |
| `NOT_WORN` | 2 | 未佩戴 |
| `MOTION` | 3 | 运动伪影 |
| `AMBIENT_LIGHT` | 4 | 环境光过强 |
| `NOT_READY` | 5 | 设备未就绪/自检未过 |
| `NO_CONSENT` | 6 | 数据主体未同意或已撤回 |
| `OUT_OF_WINDOW` | 7 | 不在允许采样窗口 |

**代码级防线**：`makeRecord()` 对非法组合**直接抛错**，不返回降级对象。理由——降级对象会被上层当成正常记录写进去，而 `H25` §2.3 已经指出那是最危险的失效模式（把"我不知道"伪造成"我知道"）。

**禁止事项**（写进 review checklist）：
- 不许用 `0` 表示"没测到"；
- 不许沿用上次有效值；
- 不许 `state=INVALID` 却带一个 value（"测到但不可信"要拆成两条：`VALID` + `flags` 标记质量，或直接 `INVALID`）。

---

## 3. 缓冲：两域两策略

| mode | 满了以后 | `append` 返回 | 用途 |
|---|---|---|---|
| `cache`（默认） | 覆盖最旧 | `{accepted:true, dropped:[seq...]}` | L0 设备缓冲 |
| `evidence` | 拒绝新记录 | `{accepted:false, alarm:true}` | 证据域（不可覆盖） |

### 3.1 丢弃留痕（三字段，缺一不可）

```
oldestTs      现存最早记录的时刻（无记录时 null）
droppedCount  累计丢弃条数
gapRanges     缺口区间 [{fromSeq, toSeq}]，连续丢弃合并为一个区间
```

理由（`H24` §3.1）：不记丢弃，下游无法区分"那段时间没数据（人没在用）"和"那段时间数据被覆盖了（容量不足）"。

`flags.gapBefore` 在缺口之后的第一条上置位，使得**单条记录自带"我之前有洞"**——不依赖外层元数据才能看出来。

### 3.2 容量口径

`capacity` 用**条数**计，不用字节。字节数由 `capacity × 16` 推出，换算参考 `H24` §3.2 的算例。

---

## 4. 同意门（`H25` §2.1/§2.2）

```
consent.state ∈ {none, granted, revoked}
```

| 状态 | 采样行为 | 记什么 |
|---|---|---|
| `none` | 不采 | `NOT_MEASURED + NO_CONSENT` |
| `granted` | 采 | 正常 |
| `revoked` | 不采 | `NOT_MEASURED + NO_CONSENT` |

硬规则：
1. **同意只能由数据主体给**（`grant(subjectId)` 必须显式带主体），不接受"持有人代签"的 API 形状。
2. **撤回必须可物理触发**：`revokeByPhysical()` 是一个独立入口，不经过任何 App/网络；调用后立即生效，且必须写一条 `type=CONSENT, value=0` 的事件记录。
3. 撤回后原有记录**不删除**（删除本身就是篡改）。

---

## 5. 采样窗口与调光窗口：同一仲裁层

`B11 §3.4` 的手法代码化。给定 PWM 频率 `f`、当前占空比 `d`、需要的暗窗口 `w`（毫秒）：

```
T        = 1000 / f            周期 ms
darkMs   = T × (1 - d/100)     一个周期内的灭灯时长
需要周期数 n = ceil(w / darkMs)
可行     ⟺  darkMs > 0
```

- `darkMs = 0`（`d=100`）→ **不可行**。此时两个选项：降占空比，或接受一次"插空"（临时把 duty 压下来开一个暗窗口，并标记 `introducedDark:true`）。
- 返回的窗口形如 `{startMs, lenMs}`，相对周期起点，起点落在灭灯段内。
- **灯效与采样都由同一个 arbiter 分配**，禁止"灯效自己跑、传感器自己采"（`H25` §2.5）。

`superpose(duty, requiredDarkRatio)`：把 duty 钳到 `1 - requiredDarkRatio` 上限，返回 `{duty, clamped}`。这是"环境光/心率要窗口 → 灯必须让位"的唯一合法路径。

---

## 6. 光的 modifiers（补 `apps/README` §10 的缺口）

现在 `light-mixer` 只有 `priority` + 同层取 max，表达不了"整体乘系数 / 整体钳上限"。补一层 **modifier**：

| 类型 | 语义 | 叠加方式 | 典型来源 |
|---|---|---|---|
| `mul` | 整体乘系数（包络） | 所有 mul 相乘 | 日夜强度（0.3 / 0.7 / 1.0） |
| `ceil` | 整体钳上限 | 取所有 ceil 的**最小值** | 环境光暗了要补光但不能刺眼 |
| `warm` | 色温向暖偏（0–1） | 取**最大值**（最暖的那个说了算） | 夜间包络（`CUSTOM-SPEC` §23） |

`warm` 不参与亮度求值——它是颜色，不是亮度。放进同一个列表的理由不是顺手：色温若走旁路，
断连之后亮度与色温就是两份快照，灯端重连时无法还原当初那一帧。

**求值顺序：先 mul 后 ceil。** 理由：`ceil` 是"最终值不许超过多少"，必须先做完所有缩放再钳；反过来先钳再乘，等于允许任意值通过乘系数越过上限。

modifier 对 idle（待机呼吸）同样生效——包络描述的是环境，不是某个 App 的诉求。

`toCommand(light, t, modifiers)` 新增第三参，指令里多一段：

```json
{ "modifiers": [{ "id": "ambient", "type": "mul", "value": 0.3, "applied": true }] }
```

`applied:false` 表示该 modifier 已过期但仍在列表里（便于灯端看到"刚才有个包络挂了"）。

---

## 7. 验收映射

| 规格条目 | 测试套件 | 断言组 |
|---|---|---|
| §2 三态与非法组合抛错 | `test_sensor_record.js` | A |
| §1 编解码与 crc 检出 | `test_sensor_record.js` | B |
| §3 两域两策略 + 丢弃留痕 | `test_sensor_record.js` | C |
| §4 同意门与物理撤回 | `test_sensor_record.js` | D |
| §5 窗口可行性 / 插空 / 钳制 | `test_sample_arbiter.js` | A/B |
| §6 modifiers 求值顺序与 idle 生效 | `test_light_mixer.js` | F |

---

## 8. 明确不做的事

1. **不做判读**：不输出"异常/正常"，不产生告警（`B19` §4）。
2. **不做采信口径**：不写"可作为法律依据/必然采信"（`F18` §3.1）。
3. **不跨仓引代码**：监护语义归 `watchdog4heart-bt`，本仓只实现记录与窗口分配（容器 `CONSTRAINTS.md`）。
4. **不做 WebSocket/长连**：高频流走长连是后续事项，本轮全部为纯函数 + 注入时钟。
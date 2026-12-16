# apps/user/ — 用户自制 App 的落地目录

> 规格：[`../CUSTOM-SPEC.md`](../CUSTOM-SPEC.md) §12–§20。这里只放**能跑的东西**和**怎么动手**。
> 一句话：用户改的是"台本 + 色板 + 页面"，固件与记录格式一行不动。

## 一个 App 长什么样

```
apps/user/<你的目录名>/
├── manifest.json   必需
├── page.html       可选（kind = page / hybrid 才需要）
└── README.md       可选，给人看
```

**只有 `manifest.json` 也是一个合法 App**（`kind: "preset"`）。不写一行代码就能做完——改曲线、时长、role 颜色、声音节奏。

## 七步（照抄即可）

```bash
# 1. 复制样例
cp -r apps/user/example-night-focus apps/user/my-focus

# 2. 改 manifest：先只改 id / name / phases 里的数值
#    id 必须是 user.<你>.<名字>@<major>，且 version 主版本要与之相同

# 3. 本地校验（离线、零依赖，错误带字段路径）
node tools/check-app.js apps/user/my-focus

# 4. 导入改造台（预览模式只接 mock 源，不碰真设备）

# 5. 点一遍四态：进行中 / 结束 / 中断 / 空闲
#    中断那一下必须刺眼——你自己看着都犯困，它就不合格

# 6. 导出分享（带 capabilities 清单，别人装之前能看见你要了哪些权限）

# 7. 不满意就回滚（CUSTOM-SPEC §18：恢复出厂只清 user 层，绝不清记录域）
```

## 两个样例

| 目录 | kind | 演示什么 |
|---|---|---|
| `example-night-focus/` | `preset` | 最省事的一档：纯 JSON，无页面，25 分钟弱光专注 + 240 ms 快闪中断 |
| `example-hybrid-page/` | `hybrid` | 加一个页面：`postMessage` 发意图、`E_TIMEOUT` 退化为"最后已知状态"（不许白屏） |

## 三条踩了就白做

1. **别碰 L3 字段**：`gpio` / `pwm` / `freq` / `pin` 一旦出现在 manifest 任何层级，整份拒收（`E_L3`）。那是固件语法。
2. **别把 `abort` 做成渐变或静音**：`abort` 只能是 `blink` 且 `period ≤ 500 ms`，声音不许 `silence`、`repeat` 不许 0（`E_ABORT` / `E_SOUND`）。告警的意义在于"不依赖你当时注意到它"。
3. **别自称告警档**：`priority` 封顶 `active`(50)，`alarm`(100) 只发给签名 App（`E_PRIO`）。

## 错误码速查

| 码 | 含义 | 怎么修 |
|---|---|---|
| `E_REQUIRED` | 必填字段缺 | 看 path 补字段 |
| `E_ABI` | `schemaVersion` ≠ 1 | 改成 1，不猜不兼容 |
| `E_ID` | id 缺 `user.` 前缀 / major 与 version 不一致 | 按 `user.a.b@1` + `1.x.y` 写 |
| `E_ENTRY` | 页面入口路径非法或文件不存在 | 包内相对路径，不许 `..` / URL |
| `E_PRIO` | 优先级越档 | 用 `ambient` / `notice` / `active` |
| `E_PHASE` | phase 名不是 role / curve 类型非法 / duration 越界 | 键只能用 `core/palette.js` 的 20 个 role |
| `E_ABORT` | abort 不是 blink 或周期 > 500 ms | 改 `blink` + `period: 240` |
| `E_SOUND` | gain 不在 0..1 / abort 静音 / repeat=0 | gain 是相对值不是 dB |
| `E_CAP` | capability 不在白名单 | 见 CUSTOM-SPEC §14 六条 |
| `E_FORBIDDEN` | 碰了 `record.write` / `gpio.*` / `firmware.*` | 这三类格式上不存在，改不了 |
| `E_L3` | manifest 里出现固件字段 | 删掉 |

运行期（页面里）另有 6 个协议错误码 `E_CAP / E_RATE / E_ARG / E_TIMEOUT / E_BUSY / E_VERSION`，见 CUSTOM-SPEC §15。
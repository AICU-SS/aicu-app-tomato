# tomato-wechat/doc — 番茄灯 HTML 本地调试规约

> 🏷️ **已降级**（2026-12-14）：原微信小程序已归档到 `_archive/wechat-miniprogram/`，
> 本仓现为 **HTML 本地调试台 + core/ 中立内核回归**。

## 🎯 三层截断（tomato 版）

与 cane 产品线的**行为分层**（物理/判决/认知）不同，tomato-wechat 是**数据/业务/认知**的职责分层：

| 层 | 职责 | 核心模块 |
|---|---|---|
| 🔵 基础层 | 传感器数据契约 + 多源统一输入 | schema.js · sensor-source.js · ble-source.js · mock-source.js · esp32-habit.js |
| 🟠 业务层 | 会话生命周期 + 确定性执行 + 见证封印 + 写权仲裁 | session-model.js · session-runtime.js · proc-model.js · witness-store.js · write-arbiter.js · attribution.js |
| 🟣 认知层 | 效率 ABC 分档 + 认知分级 + 联网对比 | efficiency.js · output.js · cognition.js · cloud.js |

## 📚 关联知识教案

全部来自 `knowledge/I-项目专题/TM-TheTomatoLight4Wechat/`（6 份）：

| 教案 | 对应 core 模块 | 层级 |
|---|---|---|
| TM-COG01 注意力残留与任务切换代价 | cognition.js（认知分级） | 🟣 |
| TM-COG02 番茄工作法与超日节律 | session-model.js（focus 周期） | 🟠 |
| TM-MEAS01 效率指标的效度与古德哈特定律 | efficiency.js（ABC 分档） | 🟣 |
| TM-SENSOR01 事件帧解码与离线缓存同步 | ble-source.js（C6 帧解码） | 🔵 |
| TM-STAT01 ABC 分档的统计口径 | efficiency.js（A/B/C 边界） | 🟣 |
| TM-WIT01 本地优先与端侧见证链 | witness-store.js（封印） | 🟠 |

## 🏷️ _reference/ — 历史设计文档（不约束代码）

| 文件 | 说明 |
|---|---|
| 架构与模块说明-2026-10-20.md | 原始模块划分 |
| AICU-SS-番茄灯小程序改造前后架构对比-2026-10-20.md | 改造历程 |
| VALIDATION_MINIMAL_IMPL.md | 最小实现验证 |

> **进仓读码建议**：根 README → 三层表 → target 层级的 core/*.js → knowledge/TM-* 教案。_reference/ 里的东西**不要当现行规约**。

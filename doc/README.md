# tomato 文档入口

本目录是 **aicu-app-tomato**（番茄灯 v2.0.0）所有参考文档的权威集中地。
参考 cane（aicu-app-cane）的三层截断模式，按 CONTROL 规约 / 产品手册 / 历史参考 分组。

## 🔵 物理层（CONTROL：改此章 = 必须同步改 fw）

| 文件 | 内容 | 改动需同步 |
|---|---|---|
| [01-pinout.md](🔵-physical/01-pinout.md) | GPIO 引脚分配 | `Firmware/now/v2.0.0/c6/config.h` |
| [02-ESP32-C6-IO规划.md](🔵-physical/02-ESP32-C6-IO规划.md) | **ESP32-C6 物理 GPIO 总数/可用数/片选规则/strapping 坑/满配 IO 预算** | 所有 ESP32-C6 硬件规划 |
| [02-模拟器说明书.md](🔵-physical/02-模拟器说明书.md) | **PC C 模拟器 + HTML 模拟器**：47 断言 / 179 断言 / CSV 双源融合 / 边界纪律 | `Firmware/now/v2.0.0/sim/*.cpp` / html/core/*.js |

## 🟠 判决层（CONTROL：改此章 = 必须同步改 fw）

| 文件 | 内容 | 改动需同步 |
|---|---|---|
| [02-设计决策规约.md](🟠-decision/02-设计决策规约.md) | RC 积分阈值 + EventSeal + HTTP API | `shared/*.cpp` |
| [03-sim测试规约.md](🟠-decision/03-sim测试规约.md) | sim 架构 + 测试计划 | `Firmware/now/v2.0.0/sim/*.cpp` |
| [04-自检清单规约.md](🟠-decision/04-自检清单规约.md) | 固件自检项目 | `c6/main.ino` |

## 🟣 产品层

| 文件 | 内容 |
|---|---|
| [01-使用手册.md](🟣-产品/01-使用手册.md) | 用户使用说明（已归档自 fw/doc/how2use.md）|

## 📁 历史参考

- **2026-12-15**：`fw/doc/` 下 5 份 D58-D62 番茄灯工作法、`html/_reference/` 3 份小程序改造参考、`html/doc/README.md` 已移至主仓外部归档 `e:\code\AICU-SS\_archive\tomato-history\`。新版本统一在本目录。
- fw/_archive/ 和 Firmware/archive/ 是 fw 版本历史归档（git 跟踪），**不动**。
- html/_archive/wechat-miniprogram/ 是小程序代码归档（git 跟踪），**不动**。

## 🔗 主仓 knowledge/

- [TW-HTML01-Tomato从微信小程序到HTMLcore中立内核的架构演进](../../aicu-ss/knowledge/I-项目专题/TW-番茄灯/TW-HTML01-Tomato从微信小程序到HTMLcore中立内核的架构演进.md)
- [TW-FW01-TomatoRC积分器阈值检测与硬件绑定的解耦点](../../aicu-ss/knowledge/I-项目专题/TW-番茄灯/TW-FW01-TomatoRC积分器阈值检测与硬件绑定的解耦点.md)

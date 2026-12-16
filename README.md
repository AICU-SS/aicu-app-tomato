# aicu-app-tomato — 番茄灯应用仓（app 级子仓）

> 结构规约：**app 目录本身就是 git 根**。本仓包含该 app 的全部代码，不再拆成
> `-fw` / `-wechat` 多个独立仓。
> 立档：2026-12-15（文档治理 Phase B 前置 · 仓结构归并）。

## 1. 目录分工

| 目录 | 内容 |
|---|---|
| `fw/` | 番茄灯固件 + C6 通用固件（Level 1 起步），含 `Firmware/now/v2.0.0/` 与 PC 模拟器 |
| `html/` | HTML 调试台 + 协议级 mock + `apps/` 一灯多 App 承载层（无硬件可开发）|
| `wechat/` | 预留（当前为空目录；小程序侧未落地）|
| `doc/` | 📚 三层截断规约文档入口（2026-12-15 从 fw/doc/ 和 html/ 统一归组）|

## 📚 文档入口

> 🧭 **待做事项**：[NEXT-STEPS.md](NEXT-STEPS.md)（P0 阻塞 → P1 功能 → P2 文档修正，含验收判据）

所有参考文档统一在 [doc/](./doc/) 三层截断目录：
- [🔵-physical/pinout](doc/🔵-physical/01-pinout.md) · 物理层 GPIO 分配
- [🟠-decision/设计决策](doc/🟠-decision/02-设计决策规约.md) · 架构决策规约（含 §9 多源融合：同量纲异源渠道分区，2026-12-15 新增）
- [🟠-decision/sim测试](doc/🟠-decision/03-sim测试规约.md) · sim 架构与测试规约
- [🟠-decision/自检清单](doc/🟠-decision/04-自检清单规约.md) · 固件抽象纪律自检
- [🟣-产品/使用手册](doc/🟣-产品/01-使用手册.md) · 用户使用说明
- 历史设计文档已移至主仓外部归档 `_archive/tomato-history/`
- 抽 knowledge 教案已写入 `aicu-ss/knowledge/I-项目专题/TW-番茄灯/`
- 专注力 / 信息降级已抽象升格：`aicu-ss/knowledge/H-架构与组织/H33-专注力即观测维度的收窄.md`（2026-12-16）

## 2. 仓结构变更说明（2026-12-15）

本仓由两个独立仓合并而来：

| 原仓 | 原远端 | 并入位置 | 历史 |
|---|---|---|---|
| aicu-app-tomato-fw | `gitee.com/aicu-ss/aicu-app-tomato-fw` | `fw/` | **已改名为 `aicu-app-tomato`**（2026-12-16），旧名保留为重定向别名 |
| aicu-app-tomato-wechat | `gitee.com/aicu-ss/aicu-app-tomato-wechat` | `html/` | 远端保留但**不再使用**，不挂本地 |

**远端纪律**：本仓的唯一远端是 `gitee.com/aicu-ss/aicu-app-tomato`，不配置任何旧仓 remote。旧的 `-fw` / `-wechat` 一律不再挂、不再推、不再从它们 clone。**远端接管做法**：新结构 root-commit force push 覆盖旧 master，旧 master 先存为 `legacy/fw-html-history-2026-12-16` 分支留档。

两处历史遗留问题在此一并记录：

1. **命名错位**：本地目录一直叫 `html/`，远端仓却叫 `aicu-app-tomato-wechat`。合并后以**本地目录名 `html/` 为准**（它装的是 HTML 调试台，不是小程序）。
2. **`wechat/` 是空目录**：git 不跟踪空目录，它不会进入版本库，只是文件系统残留。小程序侧真正动工时再决定是复用它还是另起。

**代价**：合并采用"重开初始提交"而非 subtree（CONSTRAINTS §一.1 禁 subtree/submodule），逐行历史不连续。旧仓 `.git` 已完整备份至
`AICU-SS/_archive/merged-repos-2026-12-15/`。远端旧 master 另存为 `legacy/fw-html-history-2026-12-16` 分支。

## 3. 常用入口

```powershell
# 固件模拟器（PC，无需 ESP32 工具链）
cd fw/Firmware/now/v2.0.0/sim
make test          # 6 场景 + 断言测试
make test-api      # 47 断言，含 SHA-256 KAT v1 12 向量 + RC 积分自然触发

# Phase 2：CSV 双源（硬件 DHT11 单总线 + WiFi Open-Meteo）喂入
#   注：实物 DHT11 只出整数温湿度；CSV 喂的是浮点（15.0/14.8），
#   即仿真按 DHT22 精度建模。输出串里的 "DHT22=" 是仿真标签，不代表实物型号。
mingw32-make sim
./aicu-sim.exe --inject-csv data/shanghai_temp_2026-11-12.csv --clock 10x --duration 5

# 无硬件调试台
cd html
node web/serve.js  # 选 mock 通道
```

## 4. 与主仓的关系

- `specs/`（主仓）只读：`aicu_bus_protocol.h` 等契约头文件，本仓只消费不改。
- `impl/`（主仓）是公共实现母版：`fw/Firmware/now/v2.0.0/sim/sha256.c` 与 `sim/sha256.h` 是它的抄本，由 `vendor_impl.ps1` 同步。
- `sim/stub_sha256.h` 保留为 **mbedtls 签名适配层**（转调 vendored `sha256.h`），算法不再在本仓存第二份；真机走 ESP32 自带 mbedtls。
- `sim/Makefile` 的 `SPECS_DIR` 默认指向本仓 `fw/.vendor/specs/`（协议头抄本），母版在主仓 `specs/`，由 `vendor_impl.ps1` 同步与校验；CI 因此不依赖主仓路径。

---

## 5. 许可

本仓采用 **Apache License 2.0**，与主仓 `aicu-ss` 同一许可、同一署名，全文见 [`LICENSE`](LICENSE)。

```
Copyright (c) 2026 悦和美物（YinHarmonoy，chider）
```

改本仓文件即视为按 Apache 2.0 第 5 条向本项目提交贡献。

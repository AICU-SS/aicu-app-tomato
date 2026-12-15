# 🍅 TomatoLight ESP32-S3 / ESP32-C6 MVP

番茄专注灯 - ESP32-S3 / ESP32-C6 最小可行产品版本

## 📋 版本信息

| 项目       | 内容                    |
| -------- | --------------------- |
| **支持硬件** | ESP32-S3 / ESP32-C6   |
| **固件版本** | v1.0.0                |
| **发布日期** | 2026-05-23            |

---

## 📝 更新日志 (增量)

### 2026-05-23

- 🔧 **迁移 Web 服务器**: `ESPAsyncWebServer` → `WebServer.h` (内置库，修复 mbedtls 编译错误)
- ✨ **增强呼吸效果**: CSS circle 尺寸放大 2 倍 (300px → 600px)
- 🏗️ **模块化重构**: 拆分为 StateManager、LEDManager、WiFiManager、WebManager、ButtonManager
- 🔌 **移除依赖**: 删除 ESPAsyncWebServer + AsyncTCP 外部依赖
- 🎯 **Web 状态同步**: Web 页面自动查询硬件状态，显示实际番茄钟进度

---

## 📖 使用手册

### 快速开始

#### 1. 硬件连接

```
┌─────────────────────────────────────┐
│       ESP32-S3 / ESP32-C6           │
├─────────────────────────────────────┤
│  USB-C  →  5V 电源输入              │
│  GPIO0 →  启动按钮 (无按钮则自动)    │
│  GPIO48 →  RGB LED (30颗 WS2812)   │
└─────────────────────────────────────┘
```

#### 2. 启动方式

**方式一：按按钮启动**
1. 按下 GPIO0 按钮
2. LED 显示展示模式动画（绿色渐变熄灭 → 跑马灯 → 黄色 → 全灭）
3. 自动进入 25 分钟专注模式

**方式二：Web 启动**
1. 上电后等待 10 秒
2. 若无已保存的 WiFi，自动启动 AP 热点
3. 连接热点 `TomatoLight`，密码 `12345678`
4. 访问 `http://192.168.4.1` 查看状态
5. 若硬件已在运行，显示当前状态和剩余时间

#### 3. 工作流程

```
[待机] → 按按钮 → [展示模式] → [专注 25分钟] → [休息 5分钟] → [待机]

    专注阶段              休息阶段
┌──────────────┐    ┌──────────────┐
│  绿色呼吸灯   │    │  黄色常亮    │
│  25:00 倒计时 │    │  05:00 倒计时 │
│  LED 渐灭    │    │  LED 全亮    │
└──────────────┘    └──────────────┘
```

#### 4. 按钮功能

| 操作 | 时间 | 功能 |
| ---- | ---- | ---- |
| 短按 | < 3秒 | 待机状态下启动展示模式 |
| 长按 | > 3秒 | 复位 WiFi 配置并重启（红色 LED 闪烁 3 次） |

#### 5. WiFi 配网

**首次配置**：
1. 上电后等待 10 秒（尝试连接已保存的 WiFi）
2. 若无已保存 WiFi 或连接失败，自动启动 AP 热点
3. 手机连接热点 `TomatoLight`（密码 `12345678`）
4. 访问 `http://192.168.4.1/config`
5. 输入 WiFi 信息并保存
6. 设备重启并连接新 WiFi

**更换网络**：
1. 长按按钮 3 秒复位 WiFi
2. 设备重启后重新配网

#### 6. Web 界面说明

打开浏览器访问 `http://<设备IP>`：

| 状态 | Web 显示 |
| ---- | -------- |
| **待机** | 显示"开始专注"按钮 |
| **专注中** | 显示倒计时、呼吸效果动画、专注次数 |
| **休息中** | 显示休息倒计时、黄色背景 |
| **硬件已在运行** | 自动同步显示当前状态和剩余时间 |

> **注意**：Web 界面是**监控界面**，显示硬件实际状态。控制应通过物理按钮进行。

#### 7. 灯光效果

| 状态 | 灯光效果 |
| ---- | -------- |
| 待机 | 全灭 |
| 展示模式 | 绿色渐变熄灭 → 跑马灯 → 黄色 → 全灭 |
| 专注中 | 绿色呼吸灯 (0.3Hz)，每 5 分钟 LED 熄灭 5 颗 |
| 专注警告 | 绿色跑马灯 |
| 休息中 | 黄色常亮 (78% 亮度) |
| 休息警告 | 黄色跑马灯 |
| 即将结束 | 黄色闪烁 |

---

## 🛠️ 开发手册

### 项目结构

```
esp32/
├── esp32.ino              # 主程序 (简洁调用各模块)
├── config.h               # 集中配置 (版本、硬件、时间参数)
├── StateManager.h/cpp     # 状态机管理
├── LEDManager.h/cpp       # LED 灯带控制
├── WiFiManager.h/cpp      # WiFi 连接与配网
├── WebManager.h/cpp       # Web 服务器与 API
├── ButtonManager.h/cpp    # 物理按键处理
├── DemoManager.h/cpp      # 展示模式管理
├── html.h/cpp            # Web UI 内容 (嵌入式 HTML)
└── README.md             # 项目说明
```

### 配置文件 (config.h)

```cpp
// 版本信息
#define FIRMWARE_VERSION "v1.0.0"

// 开发板选择 (取消注释对应配置)
#define BOARD_ESP32C6
#define LED_PIN     8
#define BUTTON_PIN  9

// LED 配置
#define NUM_LEDS    30

// WiFi 配置
#define DEFAULT_SSID     "Hi_juice"
#define DEFAULT_PASSWORD "aa555888"
#define AP_SSID         "TomatoLight"
#define AP_PASSWORD     "12345678"

// 番茄钟时间配置 (毫秒)
#define FOCUS_DURATION      (25 * 60 * 1000)  // 25 分钟
#define BREAK_DURATION      (5 * 60 * 1000)   // 5 分钟
#define WARNING_DURATION    (15 * 1000)        // 15 秒
#define FLASHING_DURATION   (10 * 1000)        // 10 秒
```

### 状态机 (StateManager)

```cpp
enum SystemState {
    STATE_IDLE_OFF,      // 待机
    STATE_DEMO_MODE,     // 展示模式
    STATE_GREEN_FOCUS,   // 专注中
    STATE_GREEN_WARNING, // 专注警告
    STATE_YELLOW_BREAK,  // 休息中
    STATE_YELLOW_WARNING,// 休息警告
    STATE_YELLOW_FLASHING // 即将结束
};
```

**状态转换**：
```
STATE_IDLE_OFF
    ↓ (按钮点击)
STATE_DEMO_MODE → STATE_GREEN_FOCUS → STATE_GREEN_WARNING
    ↑                                   ↓
    └────────── STATE_IDLE_OFF ← STATE_YELLOW_FLASHING
                                        ↓
                              STATE_YELLOW_BREAK → STATE_YELLOW_WARNING
```

> **注意**：番茄钟结束后回到 `STATE_IDLE_OFF`，需手动点击按钮才能开始下一个。

### Web API

| 端点 | 方法 | 说明 |
| ---- | ---- | ---- |
| `/` | GET | 主页面 |
| `/config` | GET/POST | WiFi 配置页面 |
| `/api/status` | GET | JSON 状态信息 |
| `/api/set?state=FOCUS` | GET | 启动专注 |
| `/api/command?cmd=start` | GET | 发送命令 |

**`/api/status` 返回示例**：
```json
{
  "state": 2,
  "stateText": "专注中",
  "remaining": 1500000,
  "remainingMinutes": 25,
  "remainingSeconds": 0,
  "running": true,
  "isFocusPhase": true,
  "isBreakPhase": false,
  "version": "v1.0.0",
  "focusCount": 1,
  "wifiConnected": true,
  "wifiSSID": "MyWiFi",
  "wifiIP": "192.168.1.100",
  "wifiRSSI": -45
}
```

### 开发环境

- **开发板**: ESP32-S3 / ESP32-C6 DevKitC-1
- **Arduino Core**: ESP32 Arduino 2.x
- **串口波特率**: 115200

### 编译烧录

1. Arduino IDE 中选择对应开发板
2. 选择正确的 GPIO 引脚配置
3. 编译并烧录
4. 打开串口监视器查看日志

### GPIO 引脚分配

| 组件 | ESP32-S3 | ESP32-C6 |
| ---- | -------- | -------- |
| LED 灯带 | GPIO48 | GPIO8 |
| 启动按钮 | GPIO0 | GPIO9 |
| UART TX | GPIO43 | GPIO40 |
| UART RX | GPIO44 | GPIO41 |

---

## 📦 依赖库

| 库名称 | 说明 | 安装方式 |
| ------ | ---- | -------- |
| WiFi | ESP32 WiFi库 | ESP32 Arduino 内置 |
| **WebServer** | HTTP 服务器 | ESP32 Arduino 内置 (安全/现代) |
| Adafruit_NeoPixel | LED 灯带驱动 | Library Manager 安装 |
| ArduinoJson | JSON 处理 | Library Manager 安装 |
| Preferences | NVS 存储 | ESP32 Arduino 内置 |

> ⚠️ 已移除 ESPAsyncWebServer + AsyncTCP（存在 mbedtls 兼容性问题）

---

## 🔧 故障排除

| 问题 | 原因 | 解决方案 |
| ---- | ---- | -------- |
| LED 不亮 | 电源不足 | 使用 5V/500mA 电源 |
| WiFi 连不上 | 密码错误或信号弱 | 长按 3 秒复位后重新配网 |
| AP 模式不启动 | 已有 WiFi 配置 | 长按 3 秒清除配置 |
| Web 不显示状态 | WiFi 未连接 | 检查网络或访问 AP IP |

---

## 📄 许可证

Apache License 2.0

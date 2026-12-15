# 🍅 TomatoLight ESP32 v1.0.1

番茄专注灯 - ESP32 模块化版本

## 📋 版本信息

| 项目       | 内容                  |
| -------- | ------------------- |
| **支持硬件** | ESP32-S3 / ESP32-C6 |
| **固件版本** | v1.0.1              |
| **发布日期** | 2026-05-24          |

***

## 📝 更新日志

### 2026-05-24 (v1.0.1)

**主要修复：**

- 🔧 **修复SSD1306 API混用问题**：改为全局对象模式，严格遵循Adafruit_SSD1306库API
- 🔧 **修复屏保动画问题**：正确调用ScreenSaver绘制流星雨动画
- 🔧 **修复阻塞延迟问题**：活动提醒改为非阻塞式状态机，不影响WiFi和按键响应
- 🔧 **DHT11 GPIO优化**：从GPIO10改为GPIO7（安全GPIO，避免系统冲突）

**功能调整：**

- ⚠️ **PIR人体感应已禁用**：传感器不够精准，保留逻辑接口
- 🔔 **活动提醒改为定时模式**：休息5分钟后每分钟提醒一次，不依赖PIR

**新增功能：**

- 🌡️ **Web传感器监控**：独立测试项目，支持网页显示温湿度
- 📱 **Web页面温度显示**：所有页面实时显示传感器数据
- ⚙️ **PIR灵敏度可调**：Web配置页面可设置防抖时间

### 2026-05-23 (v1.0.1)

**新增功能：**

- 🌡️ **传感器支持**: DHT11 (温湿度) + PIR (人体感应)
- 🔔 **音效系统**: 超级玛丽音效、投币音效
- 💡 **LED 特效**: 金币灯效、呼吸灯 0.3Hz 正弦波
- 🎨 **颜色配置**: Web 界面颜色可调
- 📱 **Web 配置 API**: `/api/config` GET/POST
- ⚙️ **参数可调**: LED 数量、GPIO 引脚可配置
- 🔘 **软复位**: 长按7秒重启设备
- ⏰ **屏保动画**: 流星雨 + 下雨特效 (SSD1306)

**架构优化:**

- 🏗️ **模块化重构**: StateManager、LEDManager、WiFiManager、WebManager、ButtonManager、SensorManager、BuzzerManager、SSD1306、ScreenSaver
- 🔧 **Web 服务器**: 内置 WebServer.h (替代 ESPAsyncWebServer)
- 🎯 **Web 状态同步**: 自动查询硬件状态

***

## 📖 使用手册

### 番茄工作法流程

```
┌─────────────────────────────────────────────────────────┐
│                     待机状态 (IDLE)                      │
│                 按下按键 → 开始专注                       │
└─────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────┐
│                   专注模式 (FOCUS)                       │
│                        25分钟                           │
│              ★ 专注期间禁用所有干扰检测 ★                  │
│         按键切换：正常显示 → 温度显示 → 关闭屏幕           │
└─────────────────────────────────────────────────────────┘
                            ↓ 15秒警告
┌─────────────────────────────────────────────────────────┐
│                   休息模式 (BREAK)                       │
│                         5分钟                           │
│   前5分钟不提醒 → 之后每分钟提醒一次，共2次               │
│   定时提醒 → 蜂鸣两声 + 5秒黄灯闪烁（非阻塞）             │
└─────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────┐
│                    待机状态 (IDLE)                      │
└─────────────────────────────────────────────────────────┘
```

**空闲提醒机制**：
- 30分钟无操作：蜂鸣器提醒开始专注
- 1小时无操作：提示可软关机

### 硬件连接

#### ESP32-C6 引脚分配

| GPIO   | 功能           | 说明                   |
| ------ | ------------ | -------------------- |
| GPIO7  | DHT11\_PIN   | 温湿度传感器 (安全GPIO)     |
| GPIO8  | LED\_PIN     | WS2812B 灯带数据         |
| GPIO9  | BUTTON\_PIN  | 按键开关 (INPUT\_PULLUP) |
| GPIO11 | PIR\_PIN     | 人体红外传感器 (**已禁用**)   |
| GPIO19 | BUZZER\_PIN  | 无源蜂鸣器 (可选)           |
| GPIO2  | SSD1306\_SCK | OLED 软件 SPI 时钟       |
| GPIO3  | SSD1306\_SDA | OLED 软件 SPI 数据       |
| GPIO4  | SSD1306\_DC  | OLED 数据/命令           |
| GPIO5  | SSD1306\_RST | OLED 复位              |
| GPIO6  | SSD1306\_CS  | OLED 片选              |
| GPIO13 | POWER\_BTN   | 软关机按钮              |

### 按钮功能

| 操作 | 时间   | 功能      | 提示音效   |
| -- | ---- | ------- | ------ |
| 短按 | < 3秒 | 启动专注  | 金币音效   |
| 长按 | 3-7秒 | 重置 WiFi | 马里奥管道音 |
| 长按 | > 7秒 | 软复位     | 快速蜂鸣3声 |

### WiFi 配网

1. 上电后等待 10 秒
2. 若无已保存 WiFi，启动 AP 热点 `TomatoLight`，密码 `12345678`
3. 访问 `http://192.168.4.1/config` 配置 WiFi

### Web 配置页面

访问 `http://<IP>/config` 可配置：

- LED 灯珠数量 (1-255)
- LED/按键/蜂鸣器 GPIO 引脚
- 专注/休息颜色
- PIR 防抖时间 (100-5000ms)
- 蜂鸣器开关

***

## 🛠️ 开发手册

### 项目结构

```
esp32/
├── esp32.ino              # 主程序
├── config.h               # 集中配置
├── StateManager.h/cpp     # 状态机管理（番茄工作法）
├── LEDManager.h/cpp       # LED 灯带控制
├── WiFiManager.h/cpp      # WiFi 连接
├── WebManager.h/cpp       # Web 服务器
├── ButtonManager.h/cpp    # 按键处理
├── DemoManager.h/cpp      # 展示模式
├── SensorManager.h/cpp    # 传感器管理（DHT11）
├── BuzzerManager.h/cpp    # 蜂鸣器音效
├── mySSD1306.h/cpp       # OLED 全局对象
├── DisplayManager.h/cpp   # 显示管理
├── ScreenSaver.h/cpp     # 屏保动画
└── html.h               # Web UI
```

### Web API

| 端点                     | 方法       | 说明          |
| ---------------------- | -------- | ----------- |
| `/`                    | GET      | 主页面         |
| `/config`              | GET      | 配置页面        |
| `/api/status`          | GET      | 状态信息 (JSON) |
| `/api/config`          | GET/POST | 配置管理        |
| `/api/config/reset`    | POST     | 重置配置        |
| `/api/set?state=FOCUS` | GET      | 启动专注        |

### 核心API

**SSD1306 API**（全局对象模式）：
```cpp
display.clearDisplay();        // 清除缓冲区
display.display();             // 刷新屏幕
display.drawPixel(x, y, SSD1306_WHITE);  // 绘制像素
display.setTextSize(1);       // 字体大小
display.setCursor(0, 0);       // 光标位置
```

**LED颜色常量**：
```cpp
LEDManager::COLOR_RED      // 红色 - 干扰警告
LEDManager::COLOR_BLUE     // 蓝色 - 干扰警告
LEDManager::COLOR_GREEN    // 绿色 - 专注
LEDManager::COLOR_YELLOW   // 黄色 - 活动提醒
LEDManager::COLOR_ORANGE   // 橙色 - 高温提醒
```

**音效系统**：
```cpp
BuzzerManager::playAlarmSound();          // 报警音 - 急促三连
BuzzerManager::playWarningSound();         // 警告音 - 单次长鸣
BuzzerManager::playNotificationSound();   // 通知音 - 轻快双响
BuzzerManager::playCoinSound();            // 金币音 - 游戏效果
BuzzerManager::playMarioPipeSound();      // 管道音 - 开机音效
BuzzerManager::playBeep(freq, duration);  // 自定义蜂鸣
```

### 屏保动画

- **流星雨**: 第1行，倾斜流星带拖尾
- **下雨特效**: 第2-6行，雨滴下落
- **触发条件**: 30秒无操作
- **退出条件**: 按键按下

***

## 📦 依赖库

| 库名称                | 说明      |
| ------------------ | ------- |
| WiFi               | 内置      |
| WebServer          | 内置      |
| Adafruit\_NeoPixel | LED 灯带  |
| ArduinoJson        | JSON 处理 |
| Preferences        | NVS 存储  |
| DHT                | DHT11传感器 |
| Adafruit\_SSD1306  | OLED显示   |
| Adafruit\_GFX      | 图形库     |

***

## ⚠️ 已知限制

- **PIR人体感应已禁用**：传感器不够精准，后续考虑使用毫米波雷达（LD2410）或加速度传感器替代
- **DHT11采样间隔**：建议5分钟以上，避免频繁读取导致数据不准

***

## 📄 许可证

Apache License 2.0

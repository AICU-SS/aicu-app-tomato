# 🍅 TomatoLight ESP32 v1.0.1

番茄专注灯 - ESP32 模块化版本

## 📋 版本信息

| 项目 | 内容 |
| --- | --- |
| **支持硬件** | ESP32-S3 / ESP32-C6 |
| **固件版本** | v1.0.1 |
| **发布日期** | 2026-05-23 |

---

## 📝 更新日志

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

**架构优化**:
- 🏗️ **模块化重构**: StateManager、LEDManager、WiFiManager、WebManager、ButtonManager、SensorManager、BuzzerManager、SSD1306、ScreenSaver
- 🔧 **Web 服务器**: 内置 WebServer.h (替代 ESPAsyncWebServer)
- 🎯 **Web 状态同步**: 自动查询硬件状态

---

## 📖 使用手册

### 硬件连接

#### ESP32-C6 引脚分配

| GPIO | 功能 | 说明 |
| --- | --- | --- |
| GPIO8 | LED_PIN | WS2812B 灯带数据 |
| GPIO9 | BUTTON_PIN | 按键开关 (INPUT_PULLUP) |
| GPIO10 | DHT11_PIN | 温湿度传感器 (可选) |
| GPIO11 | PIR_PIN | 人体红外传感器 (可选) |
| GPIO19 | BUZZER_PIN | 无源蜂鸣器 (可选) |
| GPIO2 | SSD1306_SCK | OLED 软件 SPI 时钟 |
| GPIO3 | SSD1306_SDA | OLED 软件 SPI 数据 |
| GPIO4 | SSD1306_DC | OLED 数据/命令 |
| GPIO5 | SSD1306_RST | OLED 复位 |
| GPIO6 | SSD1306_CS | OLED 片选 |

#### ESP32-S3 引脚分配

| GPIO | 功能 | 说明 |
| --- | --- | --- |
| GPIO48 | LED_PIN | WS2812B 灯带数据 |
| GPIO0 | BUTTON_PIN | 按键开关 (INPUT_PULLUP) |
| GPIO10 | DHT11_PIN | 温湿度传感器 (可选) |
| GPIO11 | PIR_PIN | 人体红外传感器 (可选) |
| GPIO19 | BUZZER_PIN | 无源蜂鸣器 (可选) |
| GPIO2 | SSD1306_SCK | OLED 软件 SPI 时钟 |
| GPIO3 | SSD1306_SDA | OLED 软件 SPI 数据 |
| GPIO4 | SSD1306_DC | OLED 数据/命令 |
| GPIO5 | SSD1306_RST | OLED 复位 |
| GPIO6 | SSD1306_CS | OLED 片选 |

#### 硬件连接图

```
┌─────────────────────────────────────────────────┐
│              ESP32-C6 / ESP32-S3               │
├─────────────────────────────────────────────────┤
│  USB-C  →  5V 电源输入                         │
│  GPIO8  →  RGB LED (WS2812B)                  │
│  GPIO9  →  启动按钮 → GND                      │
│  GPIO10 →  DHT11 (可选)                        │
│  GPIO11 →  PIR (可选)                          │
│  GPIO19 →  蜂鸣器 → GND                        │
│  GPIO2-6 → SSD1306 OLED (可选)                 │
└─────────────────────────────────────────────────┘
```

### 按钮功能

| 操作 | 时间 | 功能 | 提示音效 |
| --- | --- | --- | --- |
| 短按 | < 3秒 | 启动展示模式 | 金币音效 |
| 长按 | 3-7秒 | 重置 WiFi | 马里奥管道音 |
| 长按 | > 7秒 | 软复位 | 快速蜂鸣3声 |

### WiFi 配网

1. 上电后等待 10 秒
2. 若无已保存 WiFi，启动 AP 热点 `TomatoLight`，密码 `12345678`
3. 访问 `http://192.168.4.1/config` 配置 WiFi

### Web 配置页面

访问 `http://<IP>/config` 可配置：
- LED 灯珠数量 (1-255)
- LED/按键/蜂鸣器 GPIO 引脚
- 专注/休息颜色
- 蜂鸣器开关

---

## 🛠️ 开发手册

### 项目结构

```
esp32/
├── esp32.ino              # 主程序
├── config.h               # 集中配置
├── StateManager.h/cpp     # 状态机管理
├── LEDManager.h/cpp       # LED 灯带控制
├── WiFiManager.h/cpp      # WiFi 连接
├── WebManager.h/cpp       # Web 服务器
├── ButtonManager.h/cpp    # 按键处理
├── DemoManager.h/cpp      # 展示模式
├── SensorManager.h/cpp    # 传感器管理
├── BuzzerManager.h/cpp    # 蜂鸣器音效
├── SSD1306.h/cpp          # OLED 软件 SPI 驱动
├── ScreenSaver.h/cpp      # 屏保动画
└── html.h/cpp            # Web UI
```

### Web API

| 端点 | 方法 | 说明 |
| --- | --- | --- |
| `/` | GET | 主页面 |
| `/config` | GET | 配置页面 |
| `/api/status` | GET | 状态信息 (JSON) |
| `/api/config` | GET/POST | 配置管理 |
| `/api/config/reset` | POST | 重置配置 |
| `/api/set?state=FOCUS` | GET | 启动专注 |

### 屏保动画

- **流星雨**: 第1行，倾斜流星带拖尾
- **下雨特效**: 第2-6行，雨滴下落

---

## 📦 依赖库

| 库名称 | 说明 |
| --- | --- |
| WiFi | 内置 |
| WebServer | 内置 |
| Adafruit_NeoPixel | LED 灯带 |
| ArduinoJson | JSON 处理 |
| Preferences | NVS 存储 |

---

## 📄 许可证

Apache License 2.0

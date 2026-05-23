# Tomato Light

基于 PlatformIO 的番茄灯固件项目，支持传感器监控、LED控制和Web配置。

---

## 📝 更新日志 (增量)

### 2026-05-23
- ✨ **增强 Web UI**: 添加呼吸效果动画和传感器卡片显示
- 📊 **扩展 API**: `/api/status` 增加 uptime、rssi 字段
- 🔗 **新增端点**: 添加 `/wifi/config`、`/wifi/reset` WiFi 配置接口
- 🎨 **现代化界面**: 渐变色主题、传感器网格布局、实时状态轮询

---

## 📅 历史更新

- ✅ **软复位功能**：长按按键可触发软复位，设备卡死时可快速恢复
- ✅ **按键操作优化**：短按开始/暂停计时，长按执行复位操作

## 📁 项目结构

```
TomatoLight_Sensor/
├── platformio.ini          # PlatformIO 配置
├── README.md               # 项目说明
├── MODULES.md              # 模块拆分说明
├── src/
│   ├── main.cpp            # 主程序 (setup/loop)
│   ├── Config.cpp          # 配置管理
│   ├── SensorManager.cpp   # 传感器驱动(DHT11/PIR)
│   ├── LEDManager.cpp      # LED控制
│   ├── BuzzerManager.cpp   # 蜂鸣器控制
│   ├── DisplayManager.cpp  # OLED显示
│   ├── ButtonManager.cpp   # 按键处理
│   └── WiFiManager.cpp     # WiFi和Web服务器
└── include/
    ├── Config.h
    ├── SensorManager.h
    ├── LEDManager.h
    ├── BuzzerManager.h
    ├── DisplayManager.h
    ├── ButtonManager.h
    └── WiFiManager.h
```

## 🚀 快速开始

### 安装 PlatformIO
在 VS Code 中安装 PlatformIO IDE 扩展。

### 编译与烧录
- **编译**: 点击底部状态栏的 ✓ Build 按钮
- **烧录**: 点击底部状态栏的 → Upload 按钮
- **串口监视器**: 点击底部状态栏的 🔌 Serial Monitor 按钮

## ⚙️ 配置说明

### platformio.ini

```ini
[env:esp32c6]
platform = espressif32
board = esp32-c6-devkitc-1
framework = arduino
monitor_speed = 115200
upload_speed = 921600
```

### 支持的开发板
- ESP32-C6: `env:esp32c6` (默认)
- ESP32-S3: `env:esp32s3`

## 📡 WiFi 配置

### 首次配置
1. 设备启动后自动创建热点 `TomatoLight`，密码 `12345678`
2. 连接热点后访问 `192.168.4.1`
3. 在网页中配置 WiFi SSID 和密码

### 重置 WiFi
长按按钮 5 秒即可重置 WiFi 配置。

## 🔧 硬件配置

| GPIO | 功能 | 说明 |
|------|------|------|
| GPIO9 | BUTTON_PIN | 按键开关(INPUT_PULLUP) |
| GPIO18 | LED_PIN | NeoPixel LED 数据 |
| GPIO19 | BUZZER_PIN | 无源蜂鸣器(PWM) |
| GPIO21 | DHT11_PIN | 温湿度传感器 |
| GPIO22 | PIR_PIN | 红外传感器 |
| GPIO4 | OLED_SDA | OLED数据 |
| GPIO5 | OLED_SCL | OLED时钟 |

## 📦 依赖库

```ini
lib_deps = 
    adafruit/Adafruit NeoPixel
    adafruit/Adafruit GFX Library
    adafruit/Adafruit SSD1306
```

## 🌐 Web 界面

### 页面路径

| 路径 | 功能 |
|------|------|
| `/` | 状态首页 |
| `/config` | 配置管理 |
| `/api/status` | 获取设备状态(JSON) |

### 配置项

| 项目 | 说明 |
|------|------|
| Sensor | 启用/禁用传感器模块 |
| LED | 启用/禁用LED模块 |
| Buzzer | 启用/禁用蜂鸣器 |
| Brightness | LED亮度(0-255) |

## 🎯 功能特性

- ✅ **传感器监控**: DHT11温湿度 + PIR红外感应
- ✅ **LED控制**: NeoPixel灯带开关和亮度调节
- ✅ **OLED显示**: 状态信息展示
- ✅ **Web配置**: 通过网页修改设备设置
- ✅ **传感器超时**: 无传感器时自动跳过，不影响启动
- ✅ **配置持久化**: 使用Preferences存储，断电不丢失

## ⚠️ 注意事项

1. **传感器超时**: 无外接传感器时，启动不会卡住，2秒超时后跳过
2. **Web配置**: 修改配置后立即生效，无需重启
3. **按键功能**: 长按5秒重置WiFi配置并重启设备

## 📜 许可证

Apache License 2.0
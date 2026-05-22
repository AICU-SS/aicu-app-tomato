# 引脚功能表

本文档汇总项目中所有硬件接口的引脚分配信息。

---

## 📡 USB-C 接口

| 引脚 | 名称   | 当前功能       | 后续规划           | 备注               |
|------|--------|----------------|--------------------|--------------------|
| A4   | VBUS   | 5V 供电输入    | 保持供电           | 串 10kΩ 下拉到 GND |
| A5   | CC     | 受电端标识     | PD 协议升级（预留）| 下拉 5.1kΩ 到 GND  |
| A6   | D+     | 悬空           | 通信功能（补全）   | 预留到 CC2540 USB+ |
| A7   | D-     | 悬空           | 通信功能（补全）   | 预留到 CC2540 USB- |
| B5   | VCONN  | 悬空           | E-Marker 供电      | 带 E-Marker 线时用 |
| 外壳 | SHIELD | 接地           | 保持接地           | 防静电             |

---

## 🧠 ESP32-S3 开发板

### 主控制器引脚

| 引脚 | 名称 | 功能 | 说明 | 参考文件 |
|------|------|------|------|----------|
| GPIO4 | BUTTON_PIN | 物理按钮输入 | 带内部上拉，按下接地 | [tomato_config.h](file:///C:/code/focus-guard_-tomato_-light/Firmware/prototype_esp32s3/esp32s3/v1.0.3%20idf/TheTomatoLight_v1.0.3/components/tomato/include/tomato_config.h) |
| GPIO14 | TOMATO_LED_PIN | WS2812B 数据引脚 | RGB LED 灯带控制 | [tomato_config.h](file:///C:/code/focus-guard_-tomato_-light/Firmware/prototype_esp32s3/esp32s3/v1.0.3%20idf/TheTomatoLight_v1.0.3/components/tomato/include/tomato_config.h) |
| GPIO15 | GREEN_LED_PIN | 独立绿灯输出 | 指示专注状态启动 | [tomato_hardware.h](file:///C:/code/focus-guard_-tomato_-light/Firmware/prototype_esp32s3/esp32s3/v1.0.2%20dev/TheTomatoLight/tomato_hardware.h) |
| GPIO16 | YELLOW_LED_PIN | 独立黄灯输出 | 指示休息状态启动 | [tomato_hardware.h](file:///C:/code/focus-guard_-tomato_-light/Firmware/prototype_esp32s3/esp32s3/v1.0.2%20dev/TheTomatoLight/tomato_hardware.h) |

### 传感器预留引脚

| 引脚 | 规划功能 | 当前状态 | 备注 |
|------|----------|----------|------|
| GPIOXX | PIR 传感器输入 | 待实现 | 人体红外检测 |
| GPIOXX | 麦克风输入 | 待实现 | 噪音监测 |

---

## 🧠 ESP32-C6 开发板

### 主控制器引脚 (v0.0.1)

| 引脚 | 名称 | 功能 | 说明 | 参考文件 |
|------|------|------|------|----------|
| GPIO4 | BUTTON_PIN | 物理按钮输入 | 带内部上拉 | [TheTomotaLightTimer.ino](file:///C:/code/focus-guard_-tomato_-light/Firmware/esp32c6/V0.0.1/TheTomotaLightTimer/TheTomotaLightTimer.ino) |
| GPIO10 | LED_PIN | WS2812B 数据引脚 | 4颗灯珠控制 | [TheTomotaLightTimer.ino](file:///C:/code/focus-guard_-tomato_-light/Firmware/esp32c6/V0.0.1/TheTomotaLightTimer/TheTomotaLightTimer.ino) |
| GPIO6 | BUZZER_PIN | 蜂鸣器输出 | 周期结束报警 | [TheTomotaLightTimer.ino](file:///C:/code/focus-guard_-tomato_-light/Firmware/esp32c6/V0.0.1/TheTomotaLightTimer/TheTomotaLightTimer.ino) |

### 主控制器引脚 (v0.2.0)

| 引脚 | 名称 | 功能 | 说明 |
|------|------|------|------|
| GPIO8 | LED_PIN | 板载 RGB 控制 | 使用板载LED替代外接 |

---

## 🧠 ESP8266 开发板

### 主控制器引脚

| ESP8266 GPIO | 功能 | 说明 | 参考文件 |
|--------------|------|------|----------|
| GPIO0 | 按键开关 | 内部上拉 | [README.md](file:///C:/code/focus-guard_-tomato_-light/Firmware/esp8266/TheTomatoTimer/README.md) |
| GPIO2 | LED 指示灯 | 板载 LED | [README.md](file:///C:/code/focus-guard_-tomato_-light/Firmware/esp8266/TheTomatoTimer/README.md) |
| GPIO4 | 无源蜂鸣器 | PWM 控制 | [README.md](file:///C:/code/focus-guard_-tomato_-light/Firmware/esp8266/TheTomatoTimer/README.md) |

---

## 🖥️ 显示模块

### SSD1306 OLED (128x64)

| 引脚 | 名称 | 功能 | 连接方式 |
|------|------|------|----------|
| VCC | 电源 | 3.3V 输入 | - |
| GND | 接地 | 电源地 | - |
| SDA | I2C 数据线 | 连接 MCU SDA | I2C 通信 |
| SCL | I2C 时钟线 | 连接 MCU SCL | I2C 通信 |

### GC7789 TFT 屏幕

| 引脚 | 名称 | 功能 | 连接方式 |
|------|------|------|----------|
| CS | 片选 | 低电平有效 | 连接 MCU GPIO |
| DC | 数据/命令选择 | 高=数据，低=命令 | 连接 MCU GPIO |
| SDA | SPI 数据线 | MOSI | 连接 MCU MOSI |
| SCL | SPI 时钟线 | SCK | 连接 MCU SCK |
| RST | 复位 | 低电平复位 | 连接 MCU GPIO |
| BL | 背光控制 | PWM 调光 | 连接 MCU PWM |

---

## 🔊 蜂鸣器模块

| 引脚 | 名称 | 功能 | 说明 |
|------|------|------|------|
| VCC | 电源 | 3.3V / 5V | 根据模块类型 |
| GND | 接地 | 电源地 | - |
| I/O | 控制输入 | 高电平触发 | 连接 MCU GPIO |

---

## ⚡ 电源管理

### AMS1117-3.3V 稳压器

| 引脚 | 名称 | 功能 | 说明 |
|------|------|------|------|
| IN | 输入 | 5V 输入 | 来自 USB VBUS |
| GND | 接地 | 电源地 | - |
| OUT | 输出 | 3.3V 输出 | 给 MCU 和传感器供电 |

**推荐滤波电容:**
- 输入电容: 10μF 电解电容
- 输出电容: 10μF 电解电容 + 0.1μF 陶瓷电容

---

## 📋 引脚分配总览

| 功能 | ESP32-S3 | ESP32-C6 (v0.0.1) | ESP32-C6 (v0.2.0) | ESP8266 |
|------|----------|-------------------|-------------------|---------|
| 物理按钮 | GPIO4 | GPIO4 | GPIO4 | GPIO0 |
| WS2812B LED | GPIO14 | GPIO10 | GPIO8 (板载) | - |
| 独立绿灯 | GPIO15 | - | - | - |
| 独立黄灯 | GPIO16 | - | - | - |
| 蜂鸣器 | - | GPIO6 | GPIO6 | GPIO4 |
| OLED SDA | - | GPIOXX | GPIOXX | - |
| OLED SCL | - | GPIOXX | GPIOXX | - |

---

**文档版本**: v1.0  
**最后更新**: 2026-05-22  
**作者**: 悦和美物 (YinHarmonoy, chider)
# 🍅 TomatoLight_SSD1306 | 番茄专注灯 SSD1306 版本

**当前版本: v0.1.0 | Status: Development**

---

## 📅 版本更新日志 | Version Changelog

### v0.1.0 (2026-05-14)

**新功能 | New Features**
- 🌐 **WiFi智能配网**：支持Web配置页面，首次连接自动进入AP配网模式
- ⚙️ **模块化配置系统**：LED、蜂鸣器、显示屏、系统设置均可通过Web界面配置
- 📊 **LED灯珠数量可调**：支持1-12颗灯珠配置
- 🔊 **蜂鸣器音乐选择**：4种预设音效 + 自定义音乐编辑器
- 🖥️ **显示屏模块化**：支持SSD1306/SH1106/纯LED模式
- ⏱️ **自定义时长**：专注和休息时间可配置
- 🔘 **按键复用**：倒计时时可按键开关显示屏
- 🌧️ **待机动画**：流星雨+雨点效果，10分钟显示30秒
- 🔄 **长按WiFi重置**：长按5秒清除WiFi配置，自动重启进入AP模式

**硬件支持 | Hardware Support**
- ESP32-C6 主控
- SSD1306 128x64 OLED (SPI接口)
- NeoPixel LED灯带
- 无源蜂鸣器 (PWM)
- 物理按键控制

---

## 项目简介 | Project Overview

基于 **ESP32-C6** 的番茄工作法计时器，使用 **SSD1306 OLED 显示屏（SPI接口）**、**NeoPixel LED 灯带** 和 **无源蜂鸣器**。

Pomodoro timer based on ESP32-C6 with SSD1306 OLED display (SPI interface), NeoPixel LED strip, and passive buzzer.

---

## 🚀 快速开始 | Quick Start

### 1. 编译上传

使用 Arduino IDE 或 PlatformIO 编译上传到 ESP32-C6。

### 2. 首次配网

首次运行时，设备会创建 WiFi 热点：

| 项目 | 默认值 |
|------|--------|
| SSID | `PomodoroLight` |
| 密码 | `12345678` |
| IP | `192.168.4.1` |

1. 手机/电脑连接热点 `PomodoroLight`
2. 浏览器打开 `http://192.168.4.1`
3. 在 **WiFi** 页面填写您的 WiFi 信息并保存
4. 设备自动重启并连接 WiFi

### 3. 正常使用

连接成功后，通过串口查看设备 IP，然后：
- 浏览器访问 `http://<设备IP>` - Web控制界面
- 按下物理按键 - 启动/控制屏幕

---

## ⚙️ Web配置页面 | Web Configuration

| 页面 | 功能 |
|------|------|
| **WiFi** | 配置WiFi连接信息 |
| **LED** | 灯珠数量、呼吸速度、最小亮度 |
| **Buzzer** | 音乐选择、音量、简易编辑器 |
| **Display** | 显示屏类型、GPIO引脚配置 |
| **System** | 专注时长、休息时长、屏幕选项 |

### LED配置选项

| 选项 | 范围 | 说明 |
|------|------|------|
| LED数量 | 1-12 | NeoPixel灯珠数量 |
| 呼吸速度 | 5-100 | 值越大呼吸越慢 |
| 最小亮度 | 10-100 | 呼吸最低亮度 |

### 蜂鸣器音乐格式

```
格式: freq,duration;freq,duration;...
示例: 523,150;659,150;784,150;1047,300
      频率(Hz),持续时间(ms);频率(Hz),持续时间(ms);...
```

### 预设音效

| ID | 名称 | 说明 |
|----|------|------|
| 0 | Mario Coin | 投币音效 |
| 1 | Mario Victory | 过关音效 |
| 2 | Mario Pipe | 下水道音效 |
| 3 | Simple Beep | 简单蜂鸣 |

---

## 📱 显示屏 | Display

### 物理特性

- **尺寸**：1.3英寸 OLED
- **分辨率**：128 x 64 像素
- **接口**：SPI
- **颜色**：黄蓝双色（顶部黄色区域，底部蓝色区域）

### 显示布局

```
屏幕高度：64像素
├─ 0-15:   顶部区域（黄色）
├─ 16-63:  底部区域（蓝色）
└─────────
```

### 待机动画

- **流星雨**：顶部黄色区域，8颗流星斜向划过
- **雨滴**：底部蓝色区域，15条雨线垂直下落
- **显示间隔**：每10分钟显示30秒

---

## 🔌 硬件连接 | Hardware Connection

### 显示屏接口 | Display Interface

| ESP32-C6 GPIO | SSD1306 Pin | 说明 |
|--------------|-------------|------|
| GPIO15 | CS | 片选 |
| GPIO20 | DC | 数据/命令 |
| GPIO21 | RST | 复位 |
| GPIO22 | SCK | SPI时钟 |
| GPIO23 | MOSI | SPI数据 |
| 3.3V | VCC | 电源 |
| GND | GND | 接地 |

### 其他硬件 | Other Hardware

| ESP32-C6 GPIO | 功能 | 组件 |
|--------------|------|------|
| GPIO9 | BUTTON_PIN | 触摸按键 |
| GPIO18 | LED_PIN | NeoPixel数据 |
| GPIO19 | BUZZER_PIN | 无源蜂鸣器 |

### 接线图 | Wiring Diagram

```
ESP32-C6              SSD1306 OLED (SPI)
───────────────────────────────────────────
GPIO15   ──────────── CS
GPIO20   ──────────── DC
GPIO21   ──────────── RST
GPIO22   ──────────── SCK
GPIO23   ──────────── MOSI
3.3V     ──────────── VCC
GND      ──────────── GND

ESP32-C6              Other Components
───────────────────────────────────────────
GPIO9    ──────────── Button ──┬─ GND
GPIO18   ──────────── NeoPixel DIN
GPIO19   ──────────── Buzzer +
GND      ──────────── Buzzer -
```

---

## 📡 Web 界面 | Web Interface

### API端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/` | GET | 主界面 |
| `/status` | GET | 获取状态 (JSON) |
| `/start` | GET | 开始计时 |
| `/reset` | GET | 重置计时 |

### 状态JSON格式

```json
{
  "time": "25:00",
  "state": "idle|focus|break|completed",
  "brightness": 128
}
```

---

## ⏱️ 番茄钟流程 | Pomodoro Flow

```
┌─────────────┐     按下按钮     ┌─────────────┐
│   IDLE      │ ─────────────→ │   FOCUS     │
│  待机动画   │                 │   专注中    │
│  流星雨+雨点│                 │ 25:00 → 00:00│
└─────────────┘                 └──────┬──────┘
                                       │ (25分钟)
                                       ▼
┌─────────────┐     5分钟      ┌─────────────┐
│  COMPLETED  │ ←──────────── │   BREAK     │
│    完成     │                 │   休息中    │
│  超级玛丽   │                 │ 05:00 → 00:00│
└─────────────┘                 └─────────────┘
```

---

## 🔊 音效功能 | Sound Effects

| 音效 | 触发条件 | 音乐类型 |
|------|----------|----------|
| 投币音 | 按下按钮开始 | Mario Coin |
| 过关音 | 完成番茄周期 | Mario Victory |
| 下水道音 | 休息结束 | Mario Pipe |

---

## 📚 库依赖 | Library Dependencies

| 库 | 来源 | 用途 |
|----|------|------|
| WiFi | 内置 | WiFi连接 |
| WebServer | 内置 | Web服务器 |
| DNSServer | 内置 | DNS服务(配网) |
| Preferences | 内置 | NVS存储 |
| Adafruit NeoPixel | 库管理器 | LED灯带控制 |
| Adafruit GFX | 库管理器 | 图形库 |
| Adafruit SSD1306 | 库管理器 | OLED显示驱动 |

---

## 🔧 串口调试 | Serial Debug

| 设置 | 值 |
|------|-----|
| 波特率 | 115200 |
| 数据位 | 8 |
| 停止位 | 1 |
| 校验位 | 无 |

### 启动日志示例

```
=== Pomodoro Light Starting ===
LED init OK
OLED init OK
=== Setup Complete ===

WiFi Connected!
SSID: MyWiFi
IP: 192.168.1.100
Web Server Started
```

### 配置模式日志

```
=== Pomodoro Light Starting ===
=== Setup Complete ===

Starting Config Portal...
Connect to AP: PomodoroLight
Password: 12345678
```

---

## 🎮 按键控制 | Button Control

| 状态 | 短按(< 5秒) | 长按(> 5秒) |
|------|-------------|-------------|
| 待机 (IDLE) | 启动番茄钟 | 重置WiFi配置 |
| 专注 (FOCUS) | 开关屏幕 | 重置WiFi配置 |
| 休息 (BREAK) | 开关屏幕 | 重置WiFi配置 |
| 完成 (COMPLETED) | 关闭屏幕 | 重置WiFi配置 |

### WiFi重置流程

当设备更换网络时：

1. **长按按钮5秒**
   - 听到三声提示音（低→中→高）
   - 屏幕显示 "WiFi Reset!"

2. **设备自动重启**
   - 清除保存的WiFi配置
   - 启动AP配置热点

3. **重新配网**
   - 连接热点 `PomodoroLight`
   - 浏览器打开配置页面

---

## ⚡ AICU 架构 | AICU Architecture

本项目是 AICU-SS (Artificial Intelligence Companionship Unit - Silicon Seed) 架构的物理实现：

| 通道 | 模块 | 传感器 | 功能 |
|------|------|--------|------|
| CH0 | SS_Sound | 麦克风 | 检测对话打断 |
| CH1 | SS_Presence | PIR | 监测用户在场 |
| CH2 | SS_UserIO | 按钮 | 用户启动控制 |
| CH3 | (预留) | - | 未来扩展 |

---

## 📋 功能清单 | Feature Checklist

| 功能 | 状态 | 说明 |
|------|------|------|
| 25分钟专注计时 | ✅ | 可配置 |
| 5分钟休息计时 | ✅ | 可配置 |
| 绿色呼吸灯 | ✅ | 可调速度/亮度 |
| 黄色休息灯 | ✅ | 固定亮度 |
| LED灯珠控制 | ✅ | 1-12颗可调 |
| SSD1306显示 | ✅ | SPI接口 |
| 超级玛丽音效 | ✅ | 3种+可选 |
| Web配网 | ✅ | AP模式 |
| Web控制界面 | ✅ | 响应式设计 |
| 串口调试 | ✅ | 115200 baud |
| 按键屏幕控制 | ✅ | 复用功能 |
| 待机动画 | ✅ | 流星雨+雨点 |

---

## 📄 许可证 | License

Apache License 2.0

Copyright (c) 2026 悦和美物 (YinHarmony, chider)

*AICU-SS Project - 源自 aicu-ss 硅基种子的物理 AI 伴侣*

---

## 📝 注意事项 | Notes

1. **WiFi配网**：首次使用请先配置WiFi，设备会自动保存
2. **屏幕背光**：BLK引脚可接3.3V（常亮）或保持断开
3. **无源蜂鸣器**：使用PWM驱动，无需额外电路
4. **NeoPixel**：确保5V供电，添加限流电阻保护
5. **配置重置**：在System页面可恢复出厂设置

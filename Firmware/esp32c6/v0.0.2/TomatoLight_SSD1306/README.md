# 🍅 TomatoLight_SSD1306 | 番茄专注灯 SSD1306 版本

---

## 📅 最近更新 (5/22)

- ✅ **软复位功能**：长按按键 5 秒可触发软复位，设备卡死时可快速恢复
- ✅ **WiFi 重置**：长按按键 3 秒可重置 WiFi 配置
- ✅ **按键操作优化**：短按开始/暂停或触发传感器读取，长按执行复位操作

## 项目简介 | Project Overview

基于 **ESP32-C6** 的番茄工作法计时器，使用 **SSD1306 OLED 显示屏（SPI接口）**、**NeoPixel LED 灯带** 和 **无源蜂鸣器**。

Pomodoro timer based on ESP32-C6 with SSD1306 OLED display (SPI interface), NeoPixel LED strip, and passive buzzer.

***

## 硬件连接 | Hardware Connection

### 显示屏接口 | Display Interface

**SSD1306 OLED 使用 SPI 接口**

| ESP32-C6 GPIO      | SSD1306 Pin | Function         |
| ------------------ | ----------- | ---------------- |
| GPIO15 (TFT\_CS)   | CS          | Chip Select      |
| GPIO20 (TFT\_DC)   | DC          | Data/Command     |
| GPIO21             | RST         | Reset (Optional) |
| GPIO22 (TFT\_SCK)  | SCK         | SPI Clock        |
| GPIO23 (TFT\_MOSI) | MOSI        | SPI Data         |
| 3.3V               | VCC         | Power            |
| GND                | GND         | Ground           |

### 其他硬件 | Other Hardware

| ESP32-C6 GPIO | Function    | Component                      |
| ------------- | ----------- | ------------------------------ |
| GPIO9         | BUTTON\_PIN | Tactile Button (INPUT\_PULLUP) |
| GPIO18        | LED\_PIN    | NeoPixel Data                  |
| GPIO19        | BUZZER\_PIN | Passive Buzzer (PWM)           |

### 接线图 | Wiring Diagram

```
ESP32-C6              SSD1306 OLED (SPI)
───────────────────────────────────────────
GPIO15   ──────────── CS (Pin 2)
GPIO20   ──────────── DC (Pin 3)
GPIO21   ──────────── RST (Pin 4)
GPIO22   ──────────── SCK (Pin 5)
GPIO23   ──────────── MOSI (Pin 6)
3.3V     ──────────── VCC (Pin 7)
GND      ──────────── GND (Pin 8)
         ──────────── BLK (Pin 1) ──→ 3.3V or GND

ESP32-C6              Other Components
───────────────────────────────────────────
GPIO9    ──────────── Button ──┬─ GND
GPIO18   ──────────── NeoPixel DIN
GPIO19   ──────────── Buzzer +
GND      ──────────── Buzzer -
```

### 显示屏引脚顺序 | Display Pinout

```
1.BLK   2.CS   3.DC   4.RST   5.SCK   6.MOSI   7.VCC   8.GND
│       │      │      │       │       │        │       │
└───────┴──────┴──────┴───────┴───────┴────────┴───────┴───────┘
          (Left to right, component side up)
          (从左到右，元件面朝上)
```

***

## 软件配置 | Software Configuration

### WiFi 设置 | WiFi Settings

```cpp
const char* ssid = "Hi_juice";
const char* password = "aa555888";
```

### 时间配置 | Timer Settings

| Setting         | Value      | Description |
| --------------- | ---------- | ----------- |
| Focus Duration  | 25 minutes | 专注时间        |
| Break Duration  | 5 minutes  | 休息时间        |
| Breath Step     | 5          | 呼吸灯亮度步长     |
| Breath Interval | 20ms       | 呼吸灯更新间隔     |

***

## Web 界面 | Web Interface

连接设备 WiFi 后，在浏览器中访问设备 IP 地址：

| Endpoint  | Method | Description    |
| --------- | ------ | -------------- |
| `/`       | GET    | 主界面（沉浸式番茄钟）    |
| `/status` | GET    | 获取计时器状态 (JSON) |
| `/start`  | GET    | 开始计时           |
| `/reset`  | GET    | 重置计时           |

### Web 功能 | Web Features

- 🎨 **沉浸式专注模式**：全屏体验，绿色呼吸背景
- 🍅 **番茄计时器**：25分钟专注 + 5分钟休息
- ⚠️ **干扰检测**：触摸警告提示
- 📊 **进度条**：实时显示剩余时间

***

## 功能特性 | Features

| Feature | Status            | Description       |
| ------- | ----------------- | ----------------- |
| ✅       | Focus Timer       | 25分钟专注计时          |
| ✅       | Break Timer       | 5分钟休息计时           |
| ✅       | Breathing LED     | 绿色呼吸灯效果           |
| ✅       | Buzzer Sounds     | 超级玛丽音效（投币、过关、下水道） |
| ✅       | SSD1306 Display   | 128x64 OLED 显示    |
| ✅       | Button Control    | 物理按钮控制            |
| ✅       | Web Interface     | 远程控制界面            |
| ✅       | WiFi Connectivity | WiFi 连接           |

***

## 番茄钟流程 | Pomodoro Flow

```
┌─────────────┐     按下按钮     ┌─────────────┐
│   IDLE      │ ─────────────→ │   FOCUS     │
│  等待开始   │                 │   专注中    │
└─────────────┘                 │ 25:00 → 00:00│
                                └──────┬──────┘
                                       │ (时间到)
                                       ▼
┌─────────────┐     时间到     ┌─────────────┐
│  COMPLETED  │ ←──────────── │   BREAK     │
│    完成     │                 │   休息中    │
└─────────────┘                 │ 05:00 → 00:00│
                                └─────────────┘
```

***

## 音效功能 | Sound Effects

| Sound             | Description | Trigger  |
| ----------------- | ----------- | -------- |
| **Coin Sound**    | 投币音效        | 按下按钮开始计时 |
| **Mario Victory** | 超级玛丽过关音效    | 完成一个番茄周期 |
| **Pipe Sound**    | 下水道音效       | 周期结束后    |

***

## 库依赖 | Library Dependencies

| Library           | Source          | Purpose             |
| ----------------- | --------------- | ------------------- |
| WiFi              | Built-in        | WiFi connectivity   |
| WebServer         | Built-in        | Web server          |
| Adafruit NeoPixel | Library Manager | LED strip control   |
| Adafruit GFX      | Library Manager | Graphics library    |
| Adafruit SSD1306  | Library Manager | OLED display driver |

***

## 串口调试 | Serial Debug

| Setting   | Value  |
| --------- | ------ |
| Baud Rate | 115200 |
| Data Bits | 8      |
| Stop Bits | 1      |
| Parity    | None   |

### 调试输出示例 | Debug Output Example

```
WiFi connected
Server started. IP: 192.168.1.100
```

***

## 许可证 | License

Apache License 2.0

Copyright (c) 2026 悦和美物 (YinHarmonoy, chider)

***

## 注意事项 | Notes

1. **SSD1306 接口**：本版本使用 **SPI 接口**，如需使用 I2C 接口，请修改初始化代码
2. **屏幕背光**：BLK 引脚可接 3.3V（常亮）或 GND（关闭），也可接 GPIO 控制
3. **无源蜂鸣器**：需要外部驱动电路或使用 PWM 直接驱动
4. **NeoPixel**：确保使用 5V 电源，并添加适当的限流电阻


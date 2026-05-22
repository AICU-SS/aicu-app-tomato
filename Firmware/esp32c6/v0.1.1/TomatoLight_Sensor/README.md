# 🍅 TomatoLight_Sensor

**状态: 开发中**

---

## 📅 更新日志

### 5/22 更新

- ✅ **软复位功能**：长按按键 7 秒可触发软复位，设备卡死时可快速恢复
- ✅ **WiFi 重置**：长按按键 5 秒可重置 WiFi 配置
- ✅ **按键操作优化**：短按切换屏幕显示开关

### v0.1.1 (2026-05-14)

**新增功能:**
- 🌡️ **DHT11 温湿度传感器**
- 👤 **HC-SR501 人体感应**
- 🔊 **机器人语音 (Hello/HI)**
- 😊 **拟人笑脸显示**
- 📦 **模块化结构**

**Web简化:**
- 仅保留 WiFi/LED/Sound 配置
- 移除呼吸效果和倒计时界面

---

## 📁 项目结构

```
TomatoLight_Sensor/
├── TomatoLight_Sensor.ino    # 主程序
├── ConfigManager.h           # 配置管理模块
├── Sensor.h                  # 传感器驱动模块
└── README.md                 # 文档
```

### 文件说明

| 文件 | 功能 |
|------|------|
| `TomatoLight_Sensor.ino` | 主程序入口 |
| `ConfigManager.h` | WiFi配网 + 配置存储 |
| `Sensor.h` | DHT11 + PIR驱动 |

---

## 🔌 硬件连接

### 传感器连接

| ESP32-C6 GPIO | 传感器 | 说明 |
|--------------|--------|------|
| GPIO21 | DHT11 DATA | 温湿度数据 |
| GPIO22 | PIR OUT | 人体感应输出 |
| 3.3V | DHT11 VCC | 电源 |
| 3.3V | PIR VCC | 电源 |
| GND | DHT11 GND | 接地 |
| GND | PIR GND | 接地 |

### 原有硬件

| ESP32-C6 GPIO | 功能 |
|--------------|------|
| GPIO9 | 按键 |
| GPIO18 | NeoPixel |
| GPIO19 | 蜂鸣器 |
| GPIO20 | OLED DC |
| GPIO21 | OLED RST |
| GPIO22 | OLED SCK |
| GPIO23 | OLED MOSI |

---

## 🚀 分模块烧录说明

### 在 Arduino IDE 中烧录

1. **打开项目**
   ```
   文件 → 打开 → TomatoLight_Sensor.ino
   ```

2. **选择开发板**
   ```
   工具 → 开发板 → ESP32 Arduino → ESP32C6 Dev Module
   ```

3. **配置上传参数**
   ```
   工具 → 端口 → 选择您的串口
   工具 → 上传速率 → 921600
   ```

4. **烧录程序**
   ```
   点击上传按钮 (→)
   ```

### 仅更新传感器模块

当只修改 `Sensor.h` 时：

```bash
# 使用 esptool.py 直接烧录 (可选)
esptool.py write_flash 0x10000 firmware.bin
```

### 烧录分区说明

| 分区 | 地址 | 大小 | 说明 |
|------|------|------|------|
| Bootloader | 0x1000 | 40KB | 启动引导 |
| App | 0x10000 | 1MB | 主程序 |
| NVS | 0x9000 | 4KB | 配置存储 |

---

## 🎮 功能说明

### 人体感应

- 检测到人靠近时自动点亮屏幕
- 显示笑脸 `^^` 和问候语 "Hello!"
- 30秒无活动后自动待机

### 温湿度显示

- 每5秒读取一次数据
- 读取前蜂鸣器 "Bi" 提示
- 屏幕显示温度和湿度

### 机器人语音

启动时播放 "Hello" 旋律：
```
音符: 523(Do) 659(Mi) 659(Mi) 698(Fa) 659(Mi) 622(Re) 523(Do)
```

### WiFi重置

- 长按按钮5秒
- 三声提示音
- 自动重启进入AP配网模式

---

## 🌐 Web配置

### AP配网模式

首次启动或重置后：
- SSID: `TomatoLight`
- 密码: `12345678`
- 地址: `http://192.168.4.1`

### 配置页面

| 页面 | 功能 |
|------|------|
| `/` | WiFi配置 |
| `/led` | LED数量和亮度 |
| `/buzzer` | 音量设置 |

---

## 📱 显示界面

### 有人时
```
    Hello!
      ^^
  Temp: 25C
  Humid: 60%
```

### 待机时
```
    Standby...
```

---

## 📚 库依赖

| 库 | 来源 |
|----|------|
| WiFi | 内置 |
| WebServer | 内置 |
| Adafruit NeoPixel | 库管理器 |
| Adafruit GFX | 库管理器 |
| Adafruit SSD1306 | 库管理器 |

---

## 🔧 串口调试

- 波特率: 115200
- 数据位: 8
- 停止位: 1

---

## 📄 许可证

Apache License 2.0

# DHT11和SSD1306问题报告

根据AI分析，代码中存在以下问题，需要修改：

---

## 🚨 致命问题 ①：GPIO被设为INPUT_PULLUP

### 问题描述
在 `DHT11::init()` 中使用了 `INPUT_PULLUP`，这对DHT11来说是错误的。

### 问题代码
[`SensorManager.cpp`](file:///c:/Users/load/code/TheTomatoLight/Firmware/now/v1.0.1/esp32/SensorManager.cpp#L25-L30)

```cpp
bool DHT11::init() {
    pinMode(pin, INPUT_PULLUP);  // ❌ 错误
    available = false;
    delay(1000);  // DHT11需要等待1秒稳定
    return true;
}
```

### 原因
- DHT11必须使用开漏模式 + 外部上拉电阻（4.7k~10k）
- 不能使用MCU内部上拉
- 内部上拉太弱，无法正确拉高电平，导致通信直接失败

### 修正方案
```cpp
bool DHT11::init() {
    pinMode(pin, INPUT);  // ✅ 改成INPUT
    delay(1500);  // 可以稍微延长等待时间
    return true;
}
```

### 硬件要求
确保硬件连接正确：
- DHT11 DATA ── 10kΩ ── VCC

---

## 🚨 致命问题 ②：DHT11上电后根本没读

### 问题描述
虽然构造函数中设置了 `forceRead=true`，但从未调用 `triggerRead()` 或 `read()`，导致上电后一次都没读。

### 问题代码
[`SensorManager.cpp`](file:///c:/Users/load/code/TheTomatoLight/Firmware/now/v1.0.1/esp32/SensorManager.cpp#L173-L178)

```cpp
void SensorManager::init(int dht11Pin, int pirPin) {
    dht11 = new DHT11(dht11Pin);
    pir = new PIR(pirPin);
    dht11->init();
    pir->init();
    // ❌ 没有强制第一次读取
}
```

### 修正方案
```cpp
void SensorManager::init(int dht11Pin, int pirPin) {
    dht11 = new DHT11(dht11Pin);
    pir = new PIR(pirPin);
    dht11->init();
    pir->init();
    dht11->read();  // ✅ 强制第一次读取
}
```

---

## ⚠️ 问题 ③：DHT11时序太"硬"

### 问题描述
当前代码使用纯软件延时 + while等待，在ESP32上极易失败（因为WiFi中断会干扰时序）。

### 问题代码
[`SensorManager.cpp`](file:///c:/Users/load/code/TheTomatoLight/Firmware/now/v1.0.1/esp32/SensorManager.cpp#L32-L99)

整个 `readRawData()` 函数使用while循环等待电平变化。

### 建议方案（可选但强烈推荐）
使用官方DHT库替代自己写的驱动：
```cpp
#include <DHT.h>
#define DHTTYPE DHT11
```

这样可以避免时序问题。

---

## ⚠️ 问题 ④：delay(20)可能不够稳

### 问题描述
DHT11要求拉低≥18ms，当前用了20ms，但ESP的delay()精度不可靠。

### 问题代码
[`SensorManager.cpp`](file:///c:/Users/load/code/TheTomatoLight/Firmware/now/v1.0.1/esp32/SensorManager.cpp#L39)

```cpp
delay(20);  // ⚠️ 可能不够稳
```

### 修正方案
```cpp
delay(25);  // ✅ 更安全
```

---

## 📋 快速自检清单

### 1. 检查串口打印
应该看到：
```
DHT11: T=xx.xC H=xx.x%
```

如果只看到：
```
DHT11: No response (initial low)
```
→ 一定是GPIO/上拉问题

### 2. 万用表检查
| 测试点 | 正常值 |
|--------|--------|
| VCC-GND | 3.3V 或 5V |
| DATA-GND (空闲) | ≈ VCC |
| DATA 上拉 | 必须有电阻 |

---

## 🎯 最低改动修复版（立即可用）

只需修改两处：

### 修改 1：`SensorManager.cpp` 中 `DHT11::init()`
```cpp
bool DHT11::init() {
    pinMode(pin, INPUT);   // ✅ 去掉 INPUT_PULLUP
    available = false;
    delay(1500);
    return true;
}
```

### 修改 2：`SensorManager.cpp` 中 `SensorManager::init()`
```cpp
void SensorManager::init(int dht11Pin, int pirPin) {
    dht11 = new DHT11(dht11Pin);
    pir = new PIR(pirPin);
    dht11->init();
    pir->init();
    dht11->read();   // ✅ 强制第一次读取
}
```

---

## 💡 终极建议

如果不是在做底层驱动学习，建议：
- 别自己写DHT11时序
- 直接用DHT官方库

这样可以避免所有时序问题。

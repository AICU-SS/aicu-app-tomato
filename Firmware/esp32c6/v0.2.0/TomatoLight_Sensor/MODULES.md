# Tomato Light v0.2.0 模块拆分说明文档

## 📁 项目结构变更

### 变更前
```
TomatoLight_Sensor/
├── platformio.ini
├── src/
│   └── main.cpp          # 所有功能集中在一个文件
└── include/
    ├── ConfigManager.h   # WiFi和配置混合
    └── Sensor.h          # DHT11/PIR驱动
```

### 变更后
```
TomatoLight_Sensor/
├── platformio.ini
├── src/
│   ├── main.cpp          # 仅包含setup()和loop()
│   ├── Config.cpp        # 配置管理
│   ├── SensorManager.cpp # 传感器驱动
│   ├── LEDManager.cpp    # LED控制
│   ├── BuzzerManager.cpp # 蜂鸣器控制
│   ├── DisplayManager.cpp # OLED显示
│   ├── ButtonManager.cpp # 按键处理
│   └── WiFiManager.cpp   # WiFi和Web服务器
└── include/
    ├── Config.h
    ├── SensorManager.h
    ├── LEDManager.h
    ├── BuzzerManager.h
    ├── DisplayManager.h
    ├── ButtonManager.h
    └── WiFiManager.h
```

---

## 📋 模块功能说明

| 模块 | 文件 | 功能描述 | Web可配置 |
|------|------|----------|-----------|
| **Config** | Config.cpp/h | 全局配置管理，支持持久化存储 | ✅ |
| **SensorManager** | SensorManager.cpp/h | DHT11温湿度 + PIR红外传感器 | ✅ 可开关 |
| **LEDManager** | LEDManager.cpp/h | NeoPixel LED灯带控制 | ✅ 可开关/亮度 |
| **BuzzerManager** | BuzzerManager.cpp/h | 无源蜂鸣器音效控制 | ✅ 可开关 |
| **DisplayManager** | DisplayManager.cpp/h | SSD1306 OLED显示 | ✅ 可开关 |
| **ButtonManager** | ButtonManager.cpp/h | 按键检测（短按/长按） | ❌ |
| **WiFiManager** | WiFiManager.cpp/h | WiFi连接 + Web服务器 | ❌ |

---

## 🔧 配置项说明

### 通过Web界面可修改的配置

| 配置项 | 类型 | 默认值 | 说明 |
|--------|------|--------|------|
| `sensor_enabled` | bool | true | 是否启用传感器模块 |
| `led_enabled` | bool | true | 是否启用LED模块 |
| `led_brightness` | int | 128 | LED亮度(0-255) |
| `buzzer_enabled` | bool | true | 是否启用蜂鸣器 |

### 其他配置项（代码中定义）

| 配置项 | 默认值 | 说明 |
|--------|--------|------|
| `sensor.dht11Pin` | 21 | DHT11数据引脚 |
| `sensor.pirPin` | 22 | PIR传感器引脚 |
| `sensor.timeout` | 2000 | 传感器初始化超时(ms) |
| `led.pin` | 18 | LED数据引脚 |
| `led.count` | 4 | LED数量 |
| `buzzer.pin` | 19 | 蜂鸣器引脚 |
| `display.timeout` | 60000 | 屏幕自动关闭超时(ms) |

---

## 🌐 Web API 接口

### 状态查询
```
GET /api/status
```
返回当前设备状态（温度、湿度、运动检测、各模块开关状态）

### 配置管理
```
GET /api/config    - 获取所有配置
POST /api/config   - 批量更新配置(JSON格式)
```

### Web界面
| 路径 | 功能 |
|------|------|
| `/` | 状态首页 |
| `/config` | 配置管理页面 |
| `/save` | 保存配置(POST) |
| `/reset` | 重置所有配置(POST) |

---

## ⏱️ 传感器超时机制

### 初始化超时（2秒）
当没有外接传感器时，`SensorManager::init()` 会在2秒内尝试读取DHT11：
- 如果成功读取 → 标记传感器可用
- 如果超时 → 标记传感器不可用，但不影响其他服务启动

### 运行时检测
在 `loop()` 中通过 `Config::sensor.enabled` 和 `SensorManager::isAvailable()` 判断：
- 传感器禁用或不可用时，跳过传感器相关更新
- 不会一直请求查找传感器

---

## 🚀 启动顺序

```
setup() 执行顺序:
1. Serial.begin()           - 初始化串口
2. Config::load()           - 加载配置（优先从Preferences读取）
3. DisplayManager::init()   - 初始化OLED显示
4. BuzzerManager::init()    - 初始化蜂鸣器
5. SensorManager::init()    - 初始化传感器（带2秒超时）
6. LEDManager::init()       - 初始化LED灯带
7. ButtonManager::init()    - 初始化按键
8. WiFiManager::init()      - 初始化WiFi和Web服务器
```

---

## 🔄 主循环逻辑

```
loop() 执行顺序:
1. WiFiManager::handleClient()    - 处理Web请求
2. ButtonManager::update()        - 检测按键状态
3. 长按检测 → WiFi重置            - 长按5秒触发WiFi重置
4. 传感器更新（如果启用且可用）
   - 更新PIR状态
   - 每5秒读取一次温湿度
   - 根据运动状态控制LED
5. DisplayManager::update()       - 更新屏幕状态
6. LEDManager::update()           - 更新LED状态
```

---

## 🎯 按键功能

| 操作 | 效果 |
|------|------|
| 短按 | 预留功能（当前未使用） |
| 长按5秒 | 重置WiFi配置并重启设备 |

---

## 💾 配置持久化

配置存储在ESP32的非易失性存储(NVS)中：
- 命名空间：`tomato`（系统配置）
- 命名空间：`wifi`（WiFi配置）
- 断电后配置不会丢失
- 通过 `/reset` 可清除所有配置

---

## ⚠️ 注意事项

1. **传感器超时**：无传感器时启动不会卡住，2秒超时后跳过传感器模块
2. **模块独立性**：各模块可独立开关，关闭不影响其他模块运行
3. **Web配置**：修改配置后立即生效，无需重启
4. **调试模式**：开启 `Config::system.debugMode` 可查看详细日志

---

## 📝 版本历史

| 版本 | 变更说明 |
|------|----------|
| v0.2.0 | 模块化重构，支持Web配置各模块开关 |
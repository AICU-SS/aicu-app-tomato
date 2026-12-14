# SensorManager 使用指南

## 功能概览

SensorManager 提供了完整的传感器管理功能，支持温度检测、人体感应以及两者的组合检测，适用于办公室工位、学校座位等场景。

## 核心特性

### 1. 阈值配置

| 配置项 | 默认值 | 说明 |
|--------|--------|------|
| `tempWarningThreshold` | 27.0°C | 温度警告阈值 |
| `tempCriticalThreshold` | 32.0°C | 温度临界阈值 |
| `motionTimeout` | 300000ms (5分钟) | 人体感应超时时间 |

### 2. 状态标志

| 标志 | 类型 | 说明 |
|------|------|------|
| `tempWarningTriggered` | bool | 温度警告已触发 |
| `motionActive` | bool | 当前有人活动 |

## 组合检测函数

### `isOccupied()`
检测当前是否有人占用（基于PIR传感器和超时时间）

```cpp
if (SensorManager::isOccupied()) {
    Serial.println("有人占用");
}
```

### `isHotAndOccupied()` 
检测温度是否高于警告阈值且有人占用

```cpp
if (SensorManager::isHotAndOccupied()) {
    // 温度高且有人，提醒用户活动
    BuzzerManager::playNotificationSound();
    LEDManager::setBreathingColor(LEDManager::COLOR_ORANGE);
}
```

### `isIdleTimeout(timeoutMs)`
检测是否空闲超时

```cpp
if (SensorManager::isIdleTimeout(60000)) {  // 1分钟
    // 空闲超时，关闭设备
    turnOffDevice();
}
```

## 回调机制

### 注册回调函数

```cpp
void setup() {
    // 注册温度警告回调
    SensorManager::setOnTempWarning(onTemperatureWarning);
    
    // 注册温度临界回调
    SensorManager::setOnTempCritical(onTemperatureCritical);
    
    // 注册检测到人体回调
    SensorManager::setOnMotionDetected(onMotionDetected);
    
    // 注册人体离开超时回调
    SensorManager::setOnMotionTimeout(onMotionTimeout);
}
```

### 回调函数示例

```cpp
// 温度警告回调
void onTemperatureWarning() {
    if (SensorManager::isOccupied()) {
        BuzzerManager::playWarningSound();
        LEDManager::setWarningColor(LEDManager::COLOR_YELLOW);
    }
}

// 温度临界回调
void onTemperatureCritical() {
    if (SensorManager::isOccupied()) {
        BuzzerManager::playAlarmSound();
        LEDManager::startAlarm();
    }
}

// 检测到人体回调
void onMotionDetected() {
    if (SensorManager::isHotAndOccupied()) {
        // 高温环境下检测到人员活动，提醒休息
        BuzzerManager::playNotificationSound();
    }
}

// 人体离开超时回调
void onMotionTimeout() {
    LEDManager::stopAlarm();
}
```

## 应用场景

### 场景1：办公室工位监测
```cpp
// 当温度高于27°C且有人时，提醒活动
if (SensorManager::isHotAndOccupied()) {
    BuzzerManager::playNotificationSound();
}
```

### 场景2：节能控制
```cpp
// 空闲超过5分钟自动关闭设备
if (SensorManager::isIdleTimeout(300000)) {
    // 关闭灯光、空调等
    controlDevice(OFF);
}
```

### 场景3：学校座位管理
```cpp
// 检测座位占用状态
bool occupied = SensorManager::isOccupied();
sendToServer(occupied ? "OCCUPIED" : "EMPTY");
```

### 场景4：智能提醒系统
```cpp
void onMotionDetected() {
    float temp = SensorManager::getTemperature();
    if (temp > 28) {
        // 高温环境下有人进入，提醒注意防暑
        showMessage("注意防暑，建议开窗通风");
    }
}
```

## 阈值设置

```cpp
// 设置温度警告阈值为28°C
SensorManager::setTempWarningThreshold(28.0f);

// 设置温度临界阈值为35°C
SensorManager::setTempCriticalThreshold(35.0f);

// 设置人体感应超时为10分钟
SensorManager::setMotionTimeout(600000UL);
```

## 数据流图

```
传感器采集 → 状态更新 → 事件检测 → 回调触发 → 执行动作
    ↓           ↓           ↓           ↓           ↓
  DHT11      motionActive  temp>=27    LED变色     蜂鸣提醒
   PIR        tempWarning  temp>=32    启动报警    发送通知
```

## 最佳实践

1. **阈值设置**：根据实际环境调整温度阈值（夏季可适当调高）
2. **超时配置**：根据场景需求调整motionTimeout（办公室建议5-10分钟）
3. **回调解耦**：回调函数中只做简单触发，复杂逻辑放在专门的处理函数中
4. **状态检查**：在回调中检查isOccupied()避免误触发
5. **去抖处理**：温度检测使用滞后比较（恢复正常需要低于阈值1°C）

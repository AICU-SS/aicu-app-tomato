#pragma once
#include <Arduino.h>
#include <DHT.h>
#include "config.h"

// 使用DHT官方库
#define DHTTYPE DHT11

class PIR {
private:
    int pin;
    bool motionDetected;
    bool lastState;
    unsigned long lastTriggerTime;
    unsigned long lastStateChange;

public:
    PIR(int pin = PIR_PIN);
    bool init();
    bool read();
    void update();
    bool hasMotion() { return motionDetected; }
    unsigned long getLastTriggerTime() { return lastTriggerTime; }
};

// 传感器事件回调类型
typedef void (*SensorCallback)(void);

namespace SensorManager {
    extern DHT* dht11;
    extern PIR* pir;

    // 阈值配置
    extern float tempWarningThreshold;    // 温度警告阈值
    extern float tempCriticalThreshold;   // 温度临界阈值
    extern unsigned long motionTimeout;   // 人体感应超时时间
    extern unsigned long pirDebounce;     // PIR防抖时间

    // 状态标志
    extern bool tempWarningTriggered;     // 温度警告已触发
    extern bool motionActive;             // 当前有人活动

    // 回调函数
    extern SensorCallback onTempWarning;      // 温度警告回调
    extern SensorCallback onTempCritical;     // 温度临界回调
    extern SensorCallback onMotionDetected;   // 检测到人体回调
    extern SensorCallback onMotionTimeout;    // 人体离开超时回调

    void init(int dht11Pin, int pirPin);
    void update();
    void triggerDHT11Read();

    float getTemperature();
    float getHumidity();
    bool hasMotion();
    bool isDHT11Available();

    // 组合检测函数（可复用）
    bool isOccupied();                       // 是否有人占用
    bool isHotAndOccupied();                 // 是否温度高且有人
    bool isIdleTimeout(unsigned long timeoutMs); // 是否空闲超时

    // 阈值设置
    void setTempWarningThreshold(float temp);
    void setTempCriticalThreshold(float temp);
    void setMotionTimeout(unsigned long ms);
    void setPirDebounce(unsigned long ms);

    // 注册回调
    void setOnTempWarning(SensorCallback callback);
    void setOnTempCritical(SensorCallback callback);
    void setOnMotionDetected(SensorCallback callback);
    void setOnMotionTimeout(SensorCallback callback);
}

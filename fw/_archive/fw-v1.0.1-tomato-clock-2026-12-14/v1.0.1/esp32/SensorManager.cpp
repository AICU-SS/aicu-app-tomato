#include "SensorManager.h"

// 传感器对象
DHT* SensorManager::dht11 = nullptr;
PIR* SensorManager::pir = nullptr;

// 阈值配置（默认值）
float SensorManager::tempWarningThreshold = 27.0f;    // 温度警告阈值
float SensorManager::tempCriticalThreshold = 32.0f;   // 温度临界阈值
unsigned long SensorManager::motionTimeout = 300000UL; // 人体感应超时时间（5分钟）
unsigned long SensorManager::pirDebounce = 500UL;     // PIR防抖时间

// 状态标志
bool SensorManager::tempWarningTriggered = false;     // 温度警告已触发
bool SensorManager::motionActive = false;             // 当前有人活动

// 回调函数（默认空）
SensorCallback SensorManager::onTempWarning = nullptr;
SensorCallback SensorManager::onTempCritical = nullptr;
SensorCallback SensorManager::onMotionDetected = nullptr;
SensorCallback SensorManager::onMotionTimeout = nullptr;

// DHT读取状态
static bool dht11Available = false;
static float lastTemperature = 0.0f;
static float lastHumidity = 0.0f;
static unsigned long lastDHTReadTime = 0;
static bool needRead = true;

// PIR实现
PIR::PIR(int pin) : pin(pin), motionDetected(false), lastState(false),
    lastTriggerTime(0), lastStateChange(0) {}

bool PIR::init() {
    pinMode(pin, INPUT);
    motionDetected = false;
    lastState = digitalRead(pin);
    return true;
}

bool PIR::read() {
    return digitalRead(pin) == HIGH;
}

void PIR::update() {
    bool currentState = read();
    unsigned long now = millis();

    if (currentState != lastState) {
        lastStateChange = now;
        lastState = currentState;
    }

    // 防抖检测
    if (currentState && (now - lastStateChange) > SensorManager::pirDebounce) {
        if (!motionDetected) {
            motionDetected = true;
            lastTriggerTime = now;
        }
    } else if (!currentState) {
        motionDetected = false;
    }
}

// SensorManager实现
void SensorManager::init(int dht11Pin, int pirPin) {
    // 初始化DHT11（使用官方库）
    dht11 = new DHT(dht11Pin, DHTTYPE);
    dht11->begin();

    // 初始化PIR
    pir = new PIR(pirPin);
    pir->init();

    // 立即读取一次
    float t = dht11->readTemperature();
    float h = dht11->readHumidity();
    if (!isnan(t) && !isnan(h)) {
        dht11Available = true;
        lastTemperature = t;
        lastHumidity = h;
        lastDHTReadTime = millis();
        Serial.printf("DHT11: T=%.1fC H=%.1f%%\n", t, h);
    } else {
        Serial.println("DHT11: Initial read failed");
    }
}

void SensorManager::update() {
    unsigned long now = millis();

    // DHT11 读取（每2秒一次）
    if (now - lastDHTReadTime >= 2000UL) {
        float t = dht11->readTemperature();
        float h = dht11->readHumidity();

        if (!isnan(t) && !isnan(h)) {
            dht11Available = true;
            lastTemperature = t;
            lastHumidity = h;
            lastDHTReadTime = now;
            Serial.printf("DHT11: T=%.1fC H=%.1f%%\n", t, h);

            // 温度检测事件处理
            if (t >= tempCriticalThreshold && !tempWarningTriggered) {
                tempWarningTriggered = true;
                Serial.printf("Temperature critical: %.1fC\n", t);
                if (onTempCritical) onTempCritical();
            } else if (t >= tempWarningThreshold && t < tempCriticalThreshold) {
                if (!tempWarningTriggered) {
                    tempWarningTriggered = true;
                    Serial.printf("Temperature warning: %.1fC\n", t);
                    if (onTempWarning) onTempWarning();
                }
            } else if (t < tempWarningThreshold - 1.0f && tempWarningTriggered) {
                tempWarningTriggered = false;
                Serial.printf("Temperature normal: %.1fC\n", t);
            }
        } else {
            Serial.println("DHT11: Read failed");
        }
    }

    // PIR更新
    if (pir) {
        bool hadMotion = pir->hasMotion();
        pir->update();
        bool hasMotionNow = pir->hasMotion();

        // 更新运动状态（基于超时时间判断是否有人活动）
        motionActive = hasMotionNow ||
            (millis() - pir->getLastTriggerTime() < motionTimeout);

        // 人体感应事件处理（通过回调通知）
        if (hasMotionNow && !hadMotion) {
            Serial.println("Motion detected");
            if (onMotionDetected) onMotionDetected();
        }

        // 运动超时事件处理（通过回调通知）
        if (!motionActive && hadMotion) {
            Serial.println("Motion timeout");
            if (onMotionTimeout) onMotionTimeout();
        }
    }
}

void SensorManager::triggerDHT11Read() {
    needRead = true;
}

float SensorManager::getTemperature() {
    return lastTemperature;
}

float SensorManager::getHumidity() {
    return lastHumidity;
}

bool SensorManager::hasMotion() {
    return pir ? pir->hasMotion() : false;
}

bool SensorManager::isDHT11Available() {
    return dht11Available;
}

// 组合检测函数（可复用）
bool SensorManager::isOccupied() {
    return motionActive;
}

bool SensorManager::isHotAndOccupied() {
    if (!motionActive) return false;
    if (!dht11Available) return false;
    return lastTemperature >= tempWarningThreshold;
}

bool SensorManager::isIdleTimeout(unsigned long timeoutMs) {
    if (!pir) return false;
    return (millis() - pir->getLastTriggerTime()) >= timeoutMs;
}

// 阈值设置函数
void SensorManager::setTempWarningThreshold(float temp) {
    tempWarningThreshold = temp;
}

void SensorManager::setTempCriticalThreshold(float temp) {
    tempCriticalThreshold = temp;
}

void SensorManager::setMotionTimeout(unsigned long ms) {
    motionTimeout = ms;
}

void SensorManager::setPirDebounce(unsigned long ms) {
    pirDebounce = ms;
}

// 回调注册函数
void SensorManager::setOnTempWarning(SensorCallback callback) {
    onTempWarning = callback;
}

void SensorManager::setOnTempCritical(SensorCallback callback) {
    onTempCritical = callback;
}

void SensorManager::setOnMotionDetected(SensorCallback callback) {
    onMotionDetected = callback;
}

void SensorManager::setOnMotionTimeout(SensorCallback callback) {
    onMotionTimeout = callback;
}

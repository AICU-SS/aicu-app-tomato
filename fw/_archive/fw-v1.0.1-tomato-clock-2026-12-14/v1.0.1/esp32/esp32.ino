#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#include "config.h"
#include "StateManager.h"
#include "LEDManager.h"
#include "WiFiManager.h"
#include "WebManager.h"
#include "ButtonManager.h"
#include "DemoManager.h"
#include "SensorManager.h"
#include "BuzzerManager.h"
#include "PowerButtonManager.h"
#include "html.h"

#ifdef SSD1306_ENABLE
#include "DisplayManager.h"
#include "mySSD1306.h"
#include "ScreenSaver.h"
#endif

// ==================== 传感器回调函数 ====================

void onTemperatureWarning() {
    Serial.println("Temperature warning callback triggered");
    if (SensorManager::isOccupied()) {
        BuzzerManager::playWarningSound();
        LEDManager::setWarningColor(LEDManager::COLOR_YELLOW);
    }
}

void onTemperatureCritical() {
    Serial.println("Temperature critical callback triggered");
    if (SensorManager::isOccupied()) {
        BuzzerManager::playAlarmSound();
        LEDManager::startAlarm();
    }
}

void onMotionDetected() {
    Serial.println("Motion detected callback triggered");
    
    if (SensorManager::isHotAndOccupied()) {
        Serial.println("Hot and occupied - Reminding user to take a break");
        BuzzerManager::playNotificationSound();
        LEDManager::setBreathingColor(LEDManager::COLOR_ORANGE);
    }
}

void onMotionTimeout() {
    Serial.println("Motion timeout callback triggered");
    LEDManager::stopAlarm();
}

// ==================== 设置 ====================
void setup() {
    Serial.begin(115200);
    delay(100);

    Serial.println("\n=== TomatoLight " + String(FIRMWARE_VERSION) + " ===");
    Serial.println("Hardware: " + String(HARDWARE_VERSION));

    // 初始化各模块
    LEDManager::init(LED_PIN, NUM_LEDS);
    BuzzerManager::init(BUZZER_PIN);
    SensorManager::init(DHT11_PIN, PIR_PIN);
    ButtonManager::init(BUTTON_PIN);
    PowerButtonManager::init(POWER_BUTTON_PIN);
    WiFiManager::init();
    WebManager::init();

    // 加载保存的配置
    Preferences pref;
    pref.begin("system", true);
    if (pref.getInt("pirDebounce", 0) > 0) {
        SensorManager::setPirDebounce(pref.getInt("pirDebounce", PIR_DEBOUNCE_MS));
    }
    pref.end();

    // 注册传感器回调函数
    SensorManager::setOnTempWarning(onTemperatureWarning);
    SensorManager::setOnTempCritical(onTemperatureCritical);
    SensorManager::setOnMotionDetected(onMotionDetected);
    SensorManager::setOnMotionTimeout(onMotionTimeout);

#ifdef SSD1306_ENABLE
    // 初始化 SSD1306 显示屏 (使用Adafruit_SSD1306库软件SPI模式)
    if (display.begin(SSD1306_SWITCHCAPVCC)) {
        Serial.println("SSD1306 initialized (Software SPI mode)");
        display.clearDisplay();
        display.setTextColor(SSD1306_WHITE);
        display.setTextSize(1);
        display.setCursor(0, 0);
        display.println("TomatoLight");
        display.println("Starting...");
        display.display();
        delay(1000);
        DisplayManager::init();
        
        // 初始化屏保
        screenSaver = new ScreenSaver();
        screenSaver->init();
        Serial.println("ScreenSaver initialized");
    } else {
        Serial.println("SSD1306 initialization failed");
    }
#endif

    // 开机音效
    BuzzerManager::playMarioPipeSound();

    Serial.println("=== Setup Complete ===");
}

// ==================== 主循环 ====================
void loop() {
    WebManager::handleClient();
    ButtonManager::update();
    PowerButtonManager::update();
    StateManager::update();
    LEDManager::update();
    SensorManager::update();

#ifdef SSD1306_ENABLE
    DisplayManager::update();
#endif

    delay(10);
}

#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <ArduinoJson.h>
#include <Preferences.h>

#include "config.h"
#include "StateManager.h"
#include "LEDManager.h"
#include "WiFiManager.h"
#include "WebManager.h"
#include "ButtonManager.h"
#include "DemoManager.h"
#include "SensorManager.h"
#include "BuzzerManager.h"
#include "html.h"

#ifdef SSD1306_ENABLE
#include "SSD1306.h"
#include "ScreenSaver.h"

SSD1306* display;
ScreenSaver* screenSaver;
#endif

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
    WiFiManager::init();
    WebManager::init();

#ifdef SSD1306_ENABLE
    // 初始化 SSD1306 显示屏
    display = new SSD1306(SSD1306_SCK_PIN, SSD1306_SDA_PIN, 
                          SSD1306_DC_PIN, SSD1306_RST_PIN, SSD1306_CS_PIN);
    if (display->init()) {
        Serial.println("SSD1306 initialized");
        screenSaver = new ScreenSaver(display);
        screenSaver->init();
        screenSaver->setEnabled(true);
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
    StateManager::update();
    LEDManager::update();
    SensorManager::update();

#ifdef SSD1306_ENABLE
    if (screenSaver) {
        screenSaver->update();
    }
#endif

    delay(10);
}

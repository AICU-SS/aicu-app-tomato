#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
//#include <driver/ledc.h>
#include "ConfigManager.h"
#include "Sensor.h"

#define BUTTON_PIN 9
#define BUZZER_PIN 19
#define BUZZER_CHANNEL 0

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64

#define RESET_WIFI_HOLD_TIME 5000
#define SOFT_RESET_TIME 7000

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT);
Adafruit_NeoPixel* pixels = nullptr;

bool screenEnabled = true;
bool displayOn = false;
bool buttonPressed = false;
unsigned long lastButtonTime = 0;
unsigned long lastScreenOnTime = 0;
const unsigned long SCREEN_TIMEOUT = 60000;

void buzzerTone(uint16_t freq, uint16_t duration) {
    ledcWriteTone(0, freq);
    delay(duration);
    ledcWriteTone(0, 0);
}

void buzzerOff() {
    ledcWriteTone(0, 0);
}

void playHelloSound() {
    int notes[] = {523, 659, 659, 698, 659, 622, 523};
    int durations[] = {200, 100, 100, 200, 100, 100, 200};
    for(int i = 0; i < 7; i++) {
        buzzerTone(notes[i], durations[i]);
        delay(30);
    }
}

void playBeep() {
    buzzerTone(800, 100);
}

#define BREATHE_FREQUENCY 0.3  // 呼吸频率 0.3Hz
#define BREATHE_PERIOD (1000.0 / BREATHE_FREQUENCY)

void breatheLED() {
    static unsigned long startTime = 0;
    static bool breatheActive = false;
    
    if(Sensor::hasMotion()) {
        if(!breatheActive) {
            startTime = millis();
            breatheActive = true;
        }
        
        unsigned long elapsed = millis() - startTime;
        float phase = (elapsed / BREATHE_PERIOD) * 2 * PI;
        float brightness = (1.0 + cos(phase)) * 127.5;  // 0-255 范围
        
        if(pixels) {
            pixels->fill(pixels->Color(0, (uint8_t)brightness, 0));
            pixels->setBrightness(Config::led.brightness);
            pixels->show();
        }
    } else {
        breatheActive = false;
        if(pixels) {
            pixels->clear();
            pixels->show();
        }
    }
}

void updateDisplay() {
    if(!screenEnabled) return;
    
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);

    if(Sensor::hasMotion()) {
        display.setCursor(45, 5);
        display.print("Hello!");
        
        display.setCursor(10, 20);
        display.print("^^");
        
        display.setCursor(20, 35);
        display.print("Temp: ");
        display.print(Sensor::getTemperature());
        display.print("C");
        
        display.setCursor(20, 50);
        display.print("Humid: ");
        display.print(Sensor::getHumidity());
        display.print("%");
        
        displayOn = true;
        lastScreenOnTime = millis();
    } else {
        if(displayOn && millis() - lastScreenOnTime < SCREEN_TIMEOUT) {
            display.setCursor(35, 25);
            display.print("Standby...");
        } else {
            displayOn = false;
            display.clearDisplay();
        }
    }
    
    display.display();
}

void handleRoot() {
    String html = "<!DOCTYPE html><html><head><meta charset='utf-8'><title>Tomato Light</title></head><body>";
    html += "<h1>🍅 Tomato Light v0.1.1</h1>";
    html += "<p>IP: " + WiFi.localIP().toString() + "</p>";
    html += "<p>Temperature: " + String(Sensor::getTemperature()) + "C</p>";
    html += "<p>Humidity: " + String(Sensor::getHumidity()) + "%</p>";
    html += "<p>Motion: " + String(Sensor::hasMotion() ? "Detected" : "None") + "</p>";
    html += "</body></html>";
    server.send(200, "text/html", html);
}

void setup() {
    Serial.begin(115200);
    Serial.println("\n=== Tomato Light v0.1.1 ===");

    Config::load();
    Sensor::init();

    pinMode(BUTTON_PIN, INPUT_PULLUP);
    ledcAttach(BUZZER_PIN, 5000, 8);
    buzzerOff();

    if(Config::led.count > 0) {
        pixels = new Adafruit_NeoPixel(Config::led.count, Config::led.pin, NEO_GRB + NEO_KHZ800);
        pixels->begin();
        pixels->clear();
        pixels->show();
    }

    // 先初始化硬件功能（独立于网络）
    if(!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
        Serial.println("OLED init failed");
    } else {
        Serial.println("OLED init OK");
        display.clearDisplay();
        display.display();
    }

    playHelloSound();
    delay(500);
    Sensor::dht11Read();
    updateDisplay();
    
    // 然后处理网络（非阻塞）
    WiFiManager::init();
    if(WiFiManager::isConnected()) {
        server.on("/", handleRoot);
        server.begin();
        Serial.println("Web Server Started");
        Serial.println(WiFi.localIP());
    }
    
    Serial.println("=== Setup Complete ===");
}

void loop() {
    WiFiManager::handleClient();
    if(WiFiManager::isConnected()) {
        server.handleClient();
    }

    Sensor::update();

    int btn = digitalRead(BUTTON_PIN);
    static bool isLongPressHandled = false;
    
    if(btn == LOW) {
        if(!buttonPressed) {
            buttonPressed = true;
            lastButtonTime = millis();
            isLongPressHandled = false;
        } else if(!isLongPressHandled) {
            unsigned long pressDuration = millis() - lastButtonTime;
            // 长按5秒：重置WiFi
            if(pressDuration >= RESET_WIFI_HOLD_TIME && pressDuration < SOFT_RESET_TIME) {
                isLongPressHandled = true;
                Serial.println("\n!!! WiFi Reset !!!");
                buzzerTone(1000, 200);
                delay(250);
                buzzerTone(1500, 200);
                delay(250);
                buzzerTone(2000, 300);
                
                display.clearDisplay();
                display.setTextSize(1);
                display.setCursor(20, 25);
                display.print("WiFi Reset!");
                display.display();
                
                delay(1000);
                Config::reset();
                WiFi.disconnect(true);
                ESP.restart();
            }
            // 长按7秒：软复位
            else if(pressDuration >= SOFT_RESET_TIME) {
                isLongPressHandled = true;
                Serial.println("\n!!! Soft Reset !!!");
                buzzerTone(800, 100);
                delay(100);
                buzzerTone(800, 100);
                delay(100);
                buzzerTone(800, 100);
                ESP.restart();
            }
        }
    } else if(buttonPressed) {
        buttonPressed = false;
        if(millis() - lastButtonTime < RESET_WIFI_HOLD_TIME) {
            screenEnabled = !screenEnabled;
            if(!screenEnabled) {
                display.clearDisplay();
                display.display();
            }
        }
    }

    static unsigned long lastSensorRead = 0;
    if(millis() - lastSensorRead >= 5000) {
        lastSensorRead = millis();
        playBeep();
        Sensor::dht11Read();
        updateDisplay();
    }

    breatheLED();
}

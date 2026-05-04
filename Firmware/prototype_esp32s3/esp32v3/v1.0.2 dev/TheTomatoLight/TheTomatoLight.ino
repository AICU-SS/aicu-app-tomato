#include <Arduino.h>
#include <Adafruit_NeoPixel.h>
#include <WiFi.h>
#include <WebServer.h>
#include <ArduinoJson.h>

// ====================== CONFIG ======================
#define LED_PIN             48
#define BUTTON_PIN          0
#define NUM_LEDS            30

#define FOCUS_DURATION      (25UL * 60 * 1000)
#define BREAK_DURATION      (5UL * 60 * 1000)
#define WARNING_DURATION    (15UL * 1000)
#define FLASHING_DURATION   (10UL * 1000)

#define WIFI_SSID     "Hi_juice"
#define WIFI_PASS     "aa555888"

// ====================== LED ======================
Adafruit_NeoPixel strip(NUM_LEDS, LED_PIN, NEO_GRB + NEO_KHZ800);

void led_init() {
  strip.begin();
  strip.clear();
  strip.show();
}

void led_off() {
  strip.clear();
  strip.show();
}

void led_breath() {
  static unsigned long last = 0;
  static int val = 50;
  static bool up = true;

  if (millis() - last > 12) {
    last = millis();
    if (up) { val++; if (val >= 255) up = false; }
    else   { val--; if (val <= 50) up = true; }
    strip.fill(strip.Color(0,255,0));
    strip.setBrightness(val);
    strip.show();
  }
}

void led_solid(uint32_t color, uint8_t bright) {
  strip.fill(color);
  strip.setBrightness(bright);
  strip.show();
}

// ====================== KEY ======================
void key_init() {
  pinMode(BUTTON_PIN, INPUT_PULLUP);
}

bool key_pressed() {
  static int last = HIGH;
  static unsigned long deb = 0;
  int now = digitalRead(BUTTON_PIN);

  if (now != last) { deb = millis(); last = now; }
  if (millis() - deb > 50 && now == LOW) {
    while(digitalRead(BUTTON_PIN)==LOW) delay(10);
    return true;
  }
  return false;
}

// ====================== STATE MACHINE ======================
enum {
  STATE_IDLE,
  STATE_FOCUS,
  STATE_FOCUS_WARN,
  STATE_BREAK,
  STATE_BREAK_WARN,
  STATE_FINISH
};

int current_state = STATE_IDLE;
unsigned long state_start = 0;

void state_start_focus() {
  current_state = STATE_FOCUS;
  state_start = millis();
}

bool state_is_idle() {
  return current_state == STATE_IDLE;
}

void state_update() {
  unsigned long elp = millis() - state_start;

  switch(current_state) {
    case STATE_IDLE: led_off(); break;

    case STATE_FOCUS:
      led_breath();
      if (elp > FOCUS_DURATION - WARNING_DURATION) {
        current_state = STATE_FOCUS_WARN; state_start = millis();
      }
      break;

    case STATE_FOCUS_WARN:
      led_solid(0x00FF00,200);
      if (elp > WARNING_DURATION) {
        current_state = STATE_BREAK; state_start = millis();
      }
      break;

    case STATE_BREAK:
      led_solid(0xFFFF00,200);
      if (elp > BREAK_DURATION - WARNING_DURATION) {
        current_state = STATE_BREAK_WARN; state_start = millis();
      }
      break;

    case STATE_BREAK_WARN:
      led_solid(0xFFFF00,200);
      if (elp > WARNING_DURATION) {
        current_state = STATE_FINISH; state_start = millis();
      }
      break;

    case STATE_FINISH:
      led_solid(0xFFFF00, (millis()/500)%2 ? 255 : 80);
      if (elp > FLASHING_DURATION) {
        current_state = STATE_IDLE;
      }
      break;
  }
}

// ====================== WIFI ======================
void wifi_init() {
  Serial.print("Connecting WiFi: ");
  Serial.println(WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) { delay(500); Serial.print("."); }
  Serial.println("\nWiFi OK IP: " + WiFi.localIP().toString());
}

// ====================== WEB SERVER ======================
WebServer server(80);

void handle_root() {
  server.send(200, "text/plain", "Tomato Light V1.0.1 Running");
}

void handle_api_status() {
  JsonDocument doc;
  doc["state"] = current_state;
  doc["running"] = current_state != STATE_IDLE;
  String s;
  serializeJson(doc, s);
  server.send(200, "application/json", s);
}

void handle_api_start() {
  if (current_state == STATE_IDLE) {
    state_start_focus();
    server.send(200, "text/plain", "STARTED");
  } else {
    server.send(403, "text/plain", "BUSY");
  }
}

void web_init() {
  server.on("/", handle_root);
  server.on("/api/status", handle_api_status);
  server.on("/api/start", handle_api_start);
  server.begin();
}

void web_handle() {
  server.handleClient();
}

// ====================== MAIN ======================
void setup() {
  Serial.begin(115200);
  led_init();
  key_init();
  wifi_init();
  web_init();
  Serial.println("System Ready!");
}

void loop() {
  web_handle();
  state_update();

  if (key_pressed() && state_is_idle()) {
    state_start_focus();
    Serial.println("Key -> Focus Start");
  }

  delay(10);
}
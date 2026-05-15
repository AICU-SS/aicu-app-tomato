#include "led_module.h"
#include <Arduino.h>  // 必须包含这个！


Adafruit_NeoPixel strip(NUM_LEDS, LED_PIN, NEO_GRB + NEO_KHZ800);

static unsigned long breath_timer = 0;
static int brightness = 50;
static bool dir = true;

void led_init() {
  strip.begin();
  strip.clear();
  strip.show();
}

void led_off() {
  strip.clear();
  strip.show();
}

void led_update() {
  extern int currentState;
  extern unsigned long state_start;

  strip.clear();
  uint32_t color;

  switch (currentState) {
    case 0: // IDLE
      strip.show();
      return;

    case 1: // FOCUS
      color = strip.Color(0, 255, 0);
      if (millis() - breath_timer > 20) {
        breath_timer = millis();
        brightness += dir ? 2 : -2;
        if (brightness >= 200) dir = false;
        if (brightness <= 50) dir = true;
      }
      strip.fill(color);
      strip.setBrightness(brightness);
      break;

    case 3: // BREAK
      color = strip.Color(255, 255, 0);
      strip.fill(color);
      strip.setBrightness(200);
      break;

    case 2: // FOCUS WARN
    case 4: // BREAK WARN
      color = (currentState == 2) ? strip.Color(0,255,0) : strip.Color(255,255,0);
      strip.fill(color);
      strip.setBrightness(100 + 155 * sin(millis() / 150.0));
      break;

    case 5: // FINISH
      color = strip.Color(255, 255, 0);
      strip.fill(color);
      strip.setBrightness((millis() / 300) % 2 ? 255 : 0);
      break;
  }
  strip.show();
}
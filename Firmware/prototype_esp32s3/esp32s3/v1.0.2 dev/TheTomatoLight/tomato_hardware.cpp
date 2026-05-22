#include "tomato_hardware.h"

// ==================== 呼吸效果参数 ====================
#define BREATHE_FREQUENCY 0.3f  // 呼吸频率 0.3Hz
#define BREATHE_PERIOD (1000.0f / BREATHE_FREQUENCY)

// ==================== 内部变量 ====================
static unsigned long lastGreenBlinkTime = 0;
static unsigned long lastYellowBlinkTime = 0;
static unsigned long greenBlinkInterval = 0;
static unsigned long yellowBlinkInterval = 0;
static bool greenLedState = LOW;
static bool yellowLedState = LOW;

// 呼吸效果变量
static unsigned long greenBreathStartTime = 0;
static bool greenBreathActive = false;
static unsigned long yellowBreathStartTime = 0;
static bool yellowBreathActive = false;

// ==================== 硬件初始化 ====================
void tomato_hardware_init() {
  // 设置LED引脚为输出模式
  pinMode(GREEN_LED_PIN, OUTPUT);
  pinMode(YELLOW_LED_PIN, OUTPUT);
  
  // 初始状态关闭
  digitalWrite(GREEN_LED_PIN, LOW);
  digitalWrite(YELLOW_LED_PIN, LOW);
  
  Serial.println("[硬件] LED控制引脚初始化完成");
  Serial.printf("[硬件] 绿灯引脚: %d\n", GREEN_LED_PIN);
  Serial.printf("[硬件] 黄灯引脚: %d\n", YELLOW_LED_PIN);
}

// ==================== 绿灯控制 ====================
void tomato_green_led_on() {
  greenLedState = HIGH;
  digitalWrite(GREEN_LED_PIN, HIGH);
  greenBlinkInterval = 0; // 停止闪烁
}

void tomato_green_led_off() {
  greenLedState = LOW;
  digitalWrite(GREEN_LED_PIN, LOW);
  greenBlinkInterval = 0; // 停止闪烁
}

void tomato_green_led_toggle() {
  greenLedState = !greenLedState;
  digitalWrite(GREEN_LED_PIN, greenLedState);
}

void tomato_green_led_blink(unsigned long interval) {
  greenBlinkInterval = interval;
  lastGreenBlinkTime = millis();
  greenBreathActive = false;
}

void tomato_green_led_breath() {
  greenBreathActive = true;
  greenBreathStartTime = millis();
  greenBlinkInterval = 0;
}

void tomato_green_led_breath_stop() {
  greenBreathActive = false;
}

// ==================== 黄灯控制 ====================
void tomato_yellow_led_on() {
  yellowLedState = HIGH;
  digitalWrite(YELLOW_LED_PIN, HIGH);
  yellowBlinkInterval = 0; // 停止闪烁
}

void tomato_yellow_led_off() {
  yellowLedState = LOW;
  digitalWrite(YELLOW_LED_PIN, LOW);
  yellowBlinkInterval = 0; // 停止闪烁
}

void tomato_yellow_led_toggle() {
  yellowLedState = !yellowLedState;
  digitalWrite(YELLOW_LED_PIN, yellowLedState);
}

void tomato_yellow_led_blink(unsigned long interval) {
  yellowBlinkInterval = interval;
  lastYellowBlinkTime = millis();
  yellowBreathActive = false;
}

void tomato_yellow_led_breath() {
  yellowBreathActive = true;
  yellowBreathStartTime = millis();
  yellowBlinkInterval = 0;
}

void tomato_yellow_led_breath_stop() {
  yellowBreathActive = false;
}

// ==================== 更新闪烁逻辑 ====================
static void tomato_update_blinking() {
  unsigned long now = millis();
  
  // 绿灯呼吸效果
  if (greenBreathActive) {
    unsigned long elapsed = now - greenBreathStartTime;
    float phase = (elapsed / BREATHE_PERIOD) * 2 * PI;
    float brightness = (1.0f + cos(phase)) * 127.5f;
    
    if (brightness > 127) {
      digitalWrite(GREEN_LED_PIN, HIGH);
    } else {
      digitalWrite(GREEN_LED_PIN, LOW);
    }
    return;
  }
  
  // 绿灯闪烁
  if (greenBlinkInterval > 0) {
    if (now - lastGreenBlinkTime >= greenBlinkInterval) {
      lastGreenBlinkTime = now;
      tomato_green_led_toggle();
    }
  }
  
  // 黄灯呼吸效果
  if (yellowBreathActive) {
    unsigned long elapsed = now - yellowBreathStartTime;
    float phase = (elapsed / BREATHE_PERIOD) * 2 * PI;
    float brightness = (1.0f + cos(phase)) * 127.5f;
    
    if (brightness > 127) {
      digitalWrite(YELLOW_LED_PIN, HIGH);
    } else {
      digitalWrite(YELLOW_LED_PIN, LOW);
    }
    return;
  }
  
  // 黄灯闪烁
  if (yellowBlinkInterval > 0) {
    if (now - lastYellowBlinkTime >= yellowBlinkInterval) {
      lastYellowBlinkTime = now;
      tomato_yellow_led_toggle();
    }
  }
}

// ==================== 同步LED状态到系统状态 ====================
void tomato_update_leds_from_state(int systemState) {
  switch (systemState) {
    case 0: // STATE_IDLE_OFF
      tomato_green_led_off();
      tomato_yellow_led_off();
      break;
      
    case 2: // STATE_GREEN_FOCUS
    case 3: // STATE_GREEN_WARNING
      tomato_green_led_on();
      tomato_yellow_led_off();
      break;
      
    case 4: // STATE_YELLOW_BREAK
    case 5: // STATE_YELLOW_WARNING
    case 6: // STATE_YELLOW_FLASHING
      tomato_green_led_off();
      tomato_yellow_led_on();
      break;
      
    case 1: // STATE_DEMO_MODE
      tomato_green_led_blink(200);
      tomato_yellow_led_blink(300);
      break;
  }
  
  // 更新闪烁
  tomato_update_blinking();
}

// ==================== 硬件更新循环（在主循环中调用） ====================
void tomato_hardware_update() {
  tomato_update_blinking();
}
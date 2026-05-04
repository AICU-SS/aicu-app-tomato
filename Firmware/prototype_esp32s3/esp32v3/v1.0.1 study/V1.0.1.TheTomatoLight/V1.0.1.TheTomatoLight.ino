#include <Arduino.h>
#include "config.h"
#include "led_module.h"
#include "key_module.h"
#include "wifi_module.h"
#include "web_server.h"
#include "state_machine.h"

void setup() {
  // 1. 基础初始化
  Serial.begin(115200);
  delay(100);
  Serial.println("=================== V1.0.1 番茄灯启动 ===================");

  // 2. 硬件初始化
  led_init();
  key_init();

  // 3. WiFi 初始化（必须等待连接成功！）
  wifi_init();  // 这里会卡住，直到连上 WiFi

  // 4. 最后初始化 Web 服务器
  web_server_init();

  Serial.println("系统初始化完成！");
}

void loop() {
  // ========== 顺序绝对不能乱 ==========
  web_server_handle();   // Web服务
  state_machine_update(); // 状态机
  led_update();           // 灯光

  // 按键检测（只在待机时有效）
  if (key_pressed() && state_is_idle()) {
    state_start_focus();
  }

  delay(10);
}
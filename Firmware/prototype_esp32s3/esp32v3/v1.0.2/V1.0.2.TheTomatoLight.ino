/* 
 * 番茄专注灯 - 主程序文件
 * 作者：[YinHarmony]
 * 日期：2026/4/28
 * 功能：ESP32控制的番茄工作法计时器，通过网页控制WS2812B灯带
 */

// 1. 包含必要的库文件
#include "TomatoStateMachine.h"  // 番茄钟状态机
#include "LightController.h"     // 灯光控制模块
#include "NetworkManager.h"      // 网络管理模块

// 2. 创建全局对象实例
// 这些对象会在整个程序中共享使用
TomatoStateMachine stateMachine;  // 番茄钟状态机
LightController lightController;  // 灯光控制器
NetworkManager networkManager;    // 网络管理器

// 3. Arduino的setup()函数 - 程序启动时只运行一次
void setup() {
  // 初始化串口通信，用于调试信息输出
  Serial.begin(115200);
  Serial.println("\n\n🍅 番茄灯启动中...");
  
  // 初始化各个模块
  lightController.begin();      // 启动灯光控制
  networkManager.begin();       // 启动网络连接
  
  Serial.println("✅ 系统初始化完成");
  Serial.print("🌐 设备IP地址: ");
  Serial.println(WiFi.localIP());
  Serial.println("🍅 番茄灯就绪！");
}

// 4. Arduino的loop()函数 - 循环运行，类似游戏的主循环
void loop() {
  // 处理网络请求（如网页按钮点击）
  networkManager.handleClient();
  
  // 更新状态机（检查时间，自动切换状态）
  stateMachine.update();
  
  // 更新灯光显示（根据当前状态控制灯带）
  lightController.update(stateMachine.getCurrentState());
  
  // 短暂延时，避免CPU占用过高
  delay(10);
}
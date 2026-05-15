#include "wifi_module.h"
#include <WiFi.h>
#include "config.h"

void wifi_init() {
  Serial.print("正在连接 WiFi: ");
  Serial.println(WIFI_SSID);

  WiFi.begin(WIFI_SSID, WIFI_PASS);

  // 【关键】阻塞在这里，直到连接成功
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println("\nWiFi 连接成功！");
  Serial.print("IP 地址: ");
  Serial.println(WiFi.localIP().toString());
}
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "tomato_config.h"
#include "tomato_state.h"
#include "tomato_light.h"
#include "tomato_button.h"
#include "tomato_wifi.h"
#include "tomato_web.h"

static const char *TAG = "tomato_main";

static void app_main_task(void *arg) {
    ESP_LOGI(TAG, "=====================================");
    ESP_LOGI(TAG, "   FocusGuard Tomato Light");
    ESP_LOGI(TAG, "   Version: %s", TOMATO_VERSION);
    ESP_LOGI(TAG, "=====================================");

    ESP_ERROR_CHECK(tomato_state_init(NULL));
    ESP_ERROR_CHECK(tomato_light_init());
    ESP_ERROR_CHECK(tomato_button_init(NULL));
    ESP_ERROR_CHECK(tomato_wifi_init());

    while (!tomato_wifi_is_connected()) {
        vTaskDelay(pdMS_TO_TICKS(500));
    }

    ESP_ERROR_CHECK(tomato_web_init());

    ESP_LOGI(TAG, "系统初始化完成，等待操作...");

    while (1) {
        tomato_web_handle_client();
        tomato_state_update();
        tomato_light_update();
        tomato_button_update();
        vTaskDelay(pdMS_TO_TICKS(10));
    }
}

void app_main(void) {
    xTaskCreate(app_main_task, "tomato_main_task", 8192, NULL, 5, NULL);
}
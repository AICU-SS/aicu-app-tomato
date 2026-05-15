#include "tomato_button.h"
#include "esp_log.h"
#include "driver/gpio.h"

static const char *TAG = "tomato_button";

static int last_button_state = 1;
static unsigned long last_debounce_time = 0;
static tomato_button_callback_t button_callback = NULL;

unsigned long millis(void) {
    return (unsigned long)(esp_timer_get_time() / 1000);
}

esp_err_t tomato_button_init(tomato_button_callback_t callback) {
    gpio_config_t io_conf = {
        .pin_bit_mask = (1ULL << TOMATO_BUTTON_PIN),
        .mode = GPIO_MODE_INPUT,
        .pull_up_en = GPIO_PULLUP_ENABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    gpio_config(&io_conf);
    
    button_callback = callback;
    last_button_state = gpio_get_level(TOMATO_BUTTON_PIN);
    ESP_LOGI(TAG, "按钮模块初始化完成");
    return ESP_OK;
}

esp_err_t tomato_button_update(void) {
    int current_state = gpio_get_level(TOMATO_BUTTON_PIN);
    unsigned long current_time = millis();

    if (current_state != last_button_state) {
        last_debounce_time = current_time;
    }

    if ((current_time - last_debounce_time) > TOMATO_DEBOUNCE_DELAY) {
        if (current_state == 0 && last_button_state == 1) {
            ESP_LOGI(TAG, "按钮按下");
            if (button_callback != NULL) {
                button_callback();
            }
        }
    }
    
    last_button_state = current_state;
    return ESP_OK;
}
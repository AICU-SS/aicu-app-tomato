#include <stdio.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"

// ===================== CONFIG =====================
// 你懂的全局配置
#define LED_PIN     GPIO_NUM_12    // 你的LED引脚
#define KEY_PIN     GPIO_NUM_0     // 你的按键引脚

#define LED_ON      1
#define LED_OFF     0

// ================ 初始化 LED 和 按键 ================
void io_init(void)
{
    // LED 设置为输出
    gpio_reset_pin(LED_PIN);
    gpio_set_direction(LED_PIN, GPIO_MODE_OUTPUT);

    // 按键设置为输入 + 上拉
    gpio_reset_pin(KEY_PIN);
    gpio_set_direction(KEY_PIN, GPIO_MODE_INPUT);
    gpio_set_pull_mode(KEY_PIN, GPIO_PULLUP_ONLY);
}

// ===================== 主函数 =====================
void app_main(void)
{
    io_init();
    int led_state = LED_OFF;

    printf("System start\n");

    while (1) {
        // 读取按键（按下 = 低电平）
        int key = gpio_get_level(KEY_PIN);

        if (key == 0) {
            vTaskDelay(pdMS_TO_TICKS(20)); // 防抖
            if (key == 0) {
                led_state = !led_state; // 翻转状态
                printf("LED toggle: %d\n", led_state);
            }
            while (gpio_get_level(KEY_PIN) == 0) {
                vTaskDelay(pdMS_TO_TICKS(10));
            }
        }

        // 输出 LED
        gpio_set_level(LED_PIN, led_state);

        vTaskDelay(pdMS_TO_TICKS(10));
    }
}
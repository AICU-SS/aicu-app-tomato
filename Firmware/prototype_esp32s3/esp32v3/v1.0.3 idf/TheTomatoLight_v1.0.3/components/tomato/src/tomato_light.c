#include "tomato_light.h"
#include "esp_log.h"
#include "driver/rmt_tx.h"
#include "driver/gpio.h"

static const char *TAG = "tomato_light";

#define RMT_CHANNEL RMT_CHANNEL_0

static rmt_channel_handle_t rmt_tx_channel = NULL;
static rmt_encoder_handle_t led_encoder = NULL;

static uint8_t led_buffer[TOMATO_NUM_LEDS * 3] = {0};
static unsigned long last_breath_update = 0;
static int breath_brightness = 0;
static bool breath_direction = true;
static int breath_step = 5;
static unsigned long last_frequency_update = 0;

static bool demo_mode = false;
static int demo_step = 0;
static unsigned long demo_start_time = 0;

static void ws2812_encode(uint8_t *buffer, size_t length, rmt_symbol_word_t *symbols, size_t *symbol_count) {
    size_t j = 0;
    for (size_t i = 0; i < length; i++) {
        for (int bit = 7; bit >= 0; bit--) {
            if (buffer[i] & (1 << bit)) {
                symbols[j].level0 = 1;
                symbols[j].duration0 = 8;
                symbols[j].level1 = 0;
                symbols[j].duration1 = 4;
            } else {
                symbols[j].level0 = 1;
                symbols[j].duration0 = 4;
                symbols[j].level1 = 0;
                symbols[j].duration1 = 8;
            }
            j++;
        }
    }
    *symbol_count = j;
}

static esp_err_t tomato_light_send(void) {
    if (rmt_tx_channel == NULL || led_encoder == NULL) {
        return ESP_ERR_INVALID_STATE;
    }
    
    rmt_transmit_config_t tx_config = {
        .loop_count = 0,
        .flags = {
            .eot_level = 0
        }
    };
    
    rmt_symbol_word_t symbols[TOMATO_NUM_LEDS * 24];
    size_t symbol_count = 0;
    
    ws2812_encode(led_buffer, sizeof(led_buffer), symbols, &symbol_count);
    
    return rmt_transmit(rmt_tx_channel, symbols, symbol_count, &tx_config);
}

static void tomato_light_clear(void) {
    memset(led_buffer, 0, sizeof(led_buffer));
}

static void tomato_light_set_pixel(int index, uint8_t r, uint8_t g, uint8_t b) {
    if (index >= 0 && index < TOMATO_NUM_LEDS) {
        led_buffer[index * 3] = g;
        led_buffer[index * 3 + 1] = r;
        led_buffer[index * 3 + 2] = b;
    }
}

static void tomato_light_fill(uint8_t r, uint8_t g, uint8_t b) {
    for (int i = 0; i < TOMATO_NUM_LEDS; i++) {
        tomato_light_set_pixel(i, r, g, b);
    }
}

static void tomato_light_set_brightness(uint8_t brightness) {
    for (int i = 0; i < TOMATO_NUM_LEDS; i++) {
        led_buffer[i * 3] = (led_buffer[i * 3] * brightness) / 255;
        led_buffer[i * 3 + 1] = (led_buffer[i * 3 + 1] * brightness) / 255;
        led_buffer[i * 3 + 2] = (led_buffer[i * 3 + 2] * brightness) / 255;
    }
}

static void tomato_light_update_breath_frequency(void) {
    unsigned long current_time = (unsigned long)(esp_timer_get_time() / 1000);
    unsigned long elapsed = current_time - ((unsigned long)(esp_timer_get_time() / 1000) - (TOMATO_FOCUS_DURATION - tomato_state_remaining()));
    
    if (current_time - last_frequency_update > 5 * 60 * 1000) {
        last_frequency_update = current_time;
        int intervals = elapsed / (5 * 60 * 1000);
        breath_step = (intervals > 4) ? 1 : (5 - intervals);
        ESP_LOGI(TAG, "呼吸频率更新: 步长 = %d", breath_step);
    }
}

esp_err_t tomato_light_init(void) {
    rmt_tx_channel_config_t tx_channel_config = {
        .clk_src = RMT_CLK_SRC_DEFAULT,
        .gpio_num = TOMATO_LED_PIN,
        .mem_block_symbols = 64,
        .resolution_hz = 8000000,
        .trans_queue_depth = 4,
    };
    
    ESP_ERROR_CHECK(rmt_new_tx_channel(&tx_channel_config, &rmt_tx_channel));
    
    rmt_encoder_config_t encoder_config = {
        .encode_type = RMT_ENCODER_TYPE_USER,
        .flags = {
            .internal = 0
        }
    };
    
    ESP_ERROR_CHECK(rmt_new_encoder(&encoder_config, &led_encoder));
    ESP_ERROR_CHECK(rmt_enable(rmt_tx_channel));
    
    tomato_light_clear();
    tomato_light_send();
    
    ESP_LOGI(TAG, "灯光模块初始化完成");
    return ESP_OK;
}

esp_err_t tomato_light_update(void) {
    if (demo_mode) {
        return tomato_light_demo_update();
    }

    unsigned long current_time = (unsigned long)(esp_timer_get_time() / 1000);

    switch (tomato_state_get()) {
        case TOMATO_STATE_IDLE_OFF:
            tomato_light_clear();
            tomato_light_send();
            return ESP_OK;

        case TOMATO_STATE_GREEN_FOCUS:
            tomato_light_update_breath_frequency();
            if (current_time - last_breath_update > 20) {
                last_breath_update = current_time;
                if (breath_direction) {
                    breath_brightness += breath_step;
                    if (breath_brightness >= TOMATO_BRIGHTNESS_MAX) {
                        breath_brightness = TOMATO_BRIGHTNESS_MAX;
                        breath_direction = false;
                    }
                } else {
                    breath_brightness -= breath_step;
                    if (breath_brightness <= TOMATO_BRIGHTNESS_MIN) {
                        breath_brightness = TOMATO_BRIGHTNESS_MIN;
                        breath_direction = true;
                    }
                }
            }
            tomato_light_fill(0, breath_brightness, 0);
            for (int i = TOMATO_ACTIVE_LEDS; i < TOMATO_NUM_LEDS; i++) {
                tomato_light_set_pixel(i, 0, 0, 0);
            }
            tomato_light_send();
            break;

        case TOMATO_STATE_GREEN_WARNING:
        case TOMATO_STATE_YELLOW_WARNING: {
            uint8_t r = (tomato_state_get() == TOMATO_STATE_GREEN_WARNING) ? 0 : 255;
            uint8_t g = (tomato_state_get() == TOMATO_STATE_GREEN_WARNING) ? 255 : 255;
            uint8_t b = 0;
            
            unsigned long now = current_time;
            unsigned long elapsed = now - ((unsigned long)(esp_timer_get_time() / 1000) - tomato_state_remaining());
            int cycle_duration = 2000;
            int total_effect_time = cycle_duration * 3;
            
            if (elapsed >= total_effect_time) {
                tomato_light_fill(r, g, b);
            } else {
                int pos_in_cycle = elapsed % cycle_duration;
                int led_pos = (pos_in_cycle * TOMATO_NUM_LEDS * 2) / cycle_duration;
                tomato_light_clear();
                
                for (int i = 0; i < TOMATO_NUM_LEDS; i++) {
                    int distance = abs(i - (led_pos % TOMATO_NUM_LEDS));
                    if (distance < 3) {
                        int brightness = 255 - distance * 85;
                        tomato_light_set_pixel(i, (r * brightness) / 255, (g * brightness) / 255, (b * brightness) / 255);
                    }
                }
            }
            tomato_light_send();
            return ESP_OK;
        }

        case TOMATO_STATE_YELLOW_BREAK:
            tomato_light_fill(255, 255, 0);
            tomato_light_send();
            break;

        case TOMATO_STATE_YELLOW_FLASHING: {
            uint8_t brightness = ((current_time / 500) % 2) ? 255 : 0;
            if (brightness > 0) {
                tomato_light_fill(255, 255, 0);
            } else {
                tomato_light_clear();
            }
            tomato_light_send();
            break;
        }
    }
    
    return ESP_OK;
}

esp_err_t tomato_light_demo_update(void) {
    unsigned long current_time = (unsigned long)(esp_timer_get_time() / 1000);
    unsigned long elapsed = current_time - demo_start_time;
    int extinguished = 0;

    switch (demo_step) {
        case 0:
            tomato_light_fill(0, 255, 0);
            tomato_light_send();
            if (elapsed > 1000) {
                demo_step = 1;
                demo_start_time = current_time;
                ESP_LOGI(TAG, "展示步骤1: 开始分段熄灭");
            }
            break;

        case 1:
            tomato_light_fill(0, 255, 0);
            extinguished = (elapsed / 500) * 5;
            if (extinguished > TOMATO_NUM_LEDS) extinguished = TOMATO_NUM_LEDS;
            for (int i = TOMATO_NUM_LEDS - extinguished; i < TOMATO_NUM_LEDS; i++) {
                tomato_light_set_pixel(i, 0, 0, 0);
            }
            tomato_light_send();
            if (elapsed > 3000) {
                demo_step = 2;
                demo_start_time = current_time;
                ESP_LOGI(TAG, "展示步骤2: 跑马灯效果");
            }
            break;

        case 2: {
            unsigned long now = current_time;
            unsigned long effect_elapsed = now - demo_start_time;
            int cycle_duration = 2000;
            int pos_in_cycle = effect_elapsed % cycle_duration;
            int led_pos = (pos_in_cycle * TOMATO_NUM_LEDS * 2) / cycle_duration;
            tomato_light_clear();
            
            for (int i = 0; i < TOMATO_NUM_LEDS; i++) {
                int distance = abs(i - (led_pos % TOMATO_NUM_LEDS));
                if (distance < 3) {
                    int brightness = 200;
                    tomato_light_set_pixel(i, 0, brightness, 0);
                }
            }
            tomato_light_send();
            if (effect_elapsed > 3000) {
                demo_step = 3;
                demo_start_time = current_time;
                ESP_LOGI(TAG, "展示步骤3: 切换黄灯");
            }
            break;
        }

        case 3:
            tomato_light_fill(255, 255, 0);
            tomato_light_send();
            if (elapsed > 1000) {
                demo_step = 4;
                demo_start_time = current_time;
                ESP_LOGI(TAG, "展示步骤4: 全灭");
            }
            break;

        case 4:
            tomato_light_clear();
            tomato_light_send();
            if (elapsed > 500) {
                demo_step = 5;
                demo_start_time = current_time;
                ESP_LOGI(TAG, "展示步骤5: 结束展示");
            }
            break;

        case 5:
            demo_mode = false;
            demo_step = 0;
            tomato_state_set(TOMATO_STATE_GREEN_FOCUS);
            break;
    }
    
    return ESP_OK;
}

esp_err_t tomato_light_set_demo_mode(bool enable) {
    demo_mode = enable;
    if (enable) {
        demo_step = 0;
        demo_start_time = (unsigned long)(esp_timer_get_time() / 1000);
    }
    return ESP_OK;
}

bool tomato_light_is_demo_mode(void) {
    return demo_mode;
}
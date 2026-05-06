#include "tomato_state.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

static const char *TAG = "tomato_state";

static tomato_state_t current_state = TOMATO_STATE_IDLE_OFF;
static unsigned long state_start_time = 0;
static bool is_running = false;
static tomato_state_callback_t state_callback = NULL;

unsigned long millis(void) {
    return (unsigned long)(esp_timer_get_time() / 1000);
}

esp_err_t tomato_state_init(tomato_state_callback_t callback) {
    current_state = TOMATO_STATE_IDLE_OFF;
    state_start_time = 0;
    is_running = false;
    state_callback = callback;
    ESP_LOGI(TAG, "状态机初始化完成");
    return ESP_OK;
}

esp_err_t tomato_state_set(tomato_state_t state) {
    current_state = state;
    state_start_time = millis();
    is_running = (state != TOMATO_STATE_IDLE_OFF && state != TOMATO_STATE_DEMO_MODE);
    
    ESP_LOGI(TAG, "状态切换: %d, 运行状态: %s", state, is_running ? "运行中" : "待机");
    
    if (state_callback != NULL) {
        state_callback(state);
    }
    
    return ESP_OK;
}

tomato_state_t tomato_state_get(void) {
    return current_state;
}

unsigned long tomato_state_remaining(void) {
    unsigned long elapsed = millis() - state_start_time;
    unsigned long total_duration = 0;
    
    switch (current_state) {
        case TOMATO_STATE_GREEN_FOCUS:
            total_duration = TOMATO_FOCUS_DURATION;
            break;
        case TOMATO_STATE_YELLOW_BREAK:
            total_duration = TOMATO_BREAK_DURATION;
            break;
        case TOMATO_STATE_GREEN_WARNING:
        case TOMATO_STATE_YELLOW_WARNING:
            total_duration = TOMATO_WARNING_DURATION;
            break;
        case TOMATO_STATE_YELLOW_FLASHING:
            total_duration = TOMATO_FLASHING_DURATION;
            break;
        default:
            return 0;
    }
    
    return (elapsed > total_duration) ? 0 : (total_duration - elapsed);
}

bool tomato_state_is_running(void) {
    return is_running;
}

const char* tomato_state_text(tomato_state_t state) {
    switch (state) {
        case TOMATO_STATE_IDLE_OFF: return "待机";
        case TOMATO_STATE_DEMO_MODE: return "展示中";
        case TOMATO_STATE_GREEN_FOCUS: return "专注中";
        case TOMATO_STATE_GREEN_WARNING: return "专注中（即将切换）";
        case TOMATO_STATE_YELLOW_BREAK: return "休息中";
        case TOMATO_STATE_YELLOW_WARNING: return "休息中（即将切换）";
        case TOMATO_STATE_YELLOW_FLASHING: return "即将结束";
        default: return "未知";
    }
}

bool tomato_state_is_focus_phase(void) {
    return (current_state == TOMATO_STATE_GREEN_FOCUS || 
            current_state == TOMATO_STATE_GREEN_WARNING);
}

bool tomato_state_is_break_phase(void) {
    return (current_state == TOMATO_STATE_YELLOW_BREAK || 
            current_state == TOMATO_STATE_YELLOW_WARNING || 
            current_state == TOMATO_STATE_YELLOW_FLASHING);
}

esp_err_t tomato_state_update(void) {
    unsigned long current_time = millis();
    unsigned long elapsed = current_time - state_start_time;
    
    switch (current_state) {
        case TOMATO_STATE_GREEN_FOCUS:
            if (elapsed > (TOMATO_FOCUS_DURATION - TOMATO_WARNING_DURATION)) {
                tomato_state_set(TOMATO_STATE_GREEN_WARNING);
            } else if (elapsed > TOMATO_FOCUS_DURATION) {
                tomato_state_set(TOMATO_STATE_YELLOW_BREAK);
            }
            break;

        case TOMATO_STATE_GREEN_WARNING:
            if (elapsed > TOMATO_WARNING_DURATION) {
                tomato_state_set(TOMATO_STATE_YELLOW_BREAK);
            }
            break;

        case TOMATO_STATE_YELLOW_BREAK:
            if (elapsed > (TOMATO_BREAK_DURATION - TOMATO_WARNING_DURATION)) {
                tomato_state_set(TOMATO_STATE_YELLOW_WARNING);
            } else if (elapsed > TOMATO_BREAK_DURATION) {
                tomato_state_set(TOMATO_STATE_YELLOW_FLASHING);
            }
            break;

        case TOMATO_STATE_YELLOW_WARNING:
            if (elapsed > TOMATO_WARNING_DURATION) {
                tomato_state_set(TOMATO_STATE_YELLOW_FLASHING);
            }
            break;

        case TOMATO_STATE_YELLOW_FLASHING:
            if (elapsed > TOMATO_FLASHING_DURATION) {
                tomato_state_set(TOMATO_STATE_IDLE_OFF);
            }
            break;

        case TOMATO_STATE_DEMO_MODE:
        case TOMATO_STATE_IDLE_OFF:
            break;
    }
    
    return ESP_OK;
}
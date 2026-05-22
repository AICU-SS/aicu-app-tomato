#include "Config.h"

Preferences preferences;

namespace Config {
    SensorConfig sensor;
    LEDConfig led;
    BuzzerConfig buzzer;
    DisplayConfig display;
    SystemConfig system;

    void load() {
        preferences.begin("tomato", true);
        
        sensor.enabled = preferences.getBool("sensor_enabled", true);
        sensor.dht11Pin = preferences.getInt("sensor_dht11_pin", 21);
        sensor.pirPin = preferences.getInt("sensor_pir_pin", 22);
        sensor.timeout = preferences.getULong("sensor_timeout", 2000);
        
        led.pin = preferences.getInt("led_pin", 18);
        led.count = preferences.getInt("led_count", 4);
        led.brightness = preferences.getInt("led_brightness", 128);
        led.enabled = preferences.getBool("led_enabled", true);
        
        buzzer.pin = preferences.getInt("buzzer_pin", 19);
        buzzer.volume = preferences.getInt("buzzer_volume", 128);
        buzzer.enabled = preferences.getBool("buzzer_enabled", true);
        
        display.enabled = preferences.getBool("display_enabled", true);
        display.timeout = preferences.getULong("display_timeout", 60000);
        
        system.debugMode = preferences.getBool("system_debug", false);
        
        preferences.end();
    }

    void save() {
        preferences.begin("tomato", false);
        
        preferences.putBool("sensor_enabled", sensor.enabled);
        preferences.putInt("sensor_dht11_pin", sensor.dht11Pin);
        preferences.putInt("sensor_pir_pin", sensor.pirPin);
        preferences.putULong("sensor_timeout", sensor.timeout);
        
        preferences.putInt("led_pin", led.pin);
        preferences.putInt("led_count", led.count);
        preferences.putInt("led_brightness", led.brightness);
        preferences.putBool("led_enabled", led.enabled);
        
        preferences.putInt("buzzer_pin", buzzer.pin);
        preferences.putInt("buzzer_volume", buzzer.volume);
        preferences.putBool("buzzer_enabled", buzzer.enabled);
        
        preferences.putBool("display_enabled", display.enabled);
        preferences.putULong("display_timeout", display.timeout);
        
        preferences.putBool("system_debug", system.debugMode);
        
        preferences.end();
    }

    void reset() {
        preferences.begin("tomato", false);
        preferences.clear();
        preferences.end();
        load();
    }

    String toJSON() {
        String json = "{";
        json += "\"sensor\":{";
        json += "\"enabled\":" + String(sensor.enabled ? "true" : "false") + ",";
        json += "\"dht11Pin\":" + String(sensor.dht11Pin) + ",";
        json += "\"pirPin\":" + String(sensor.pirPin) + ",";
        json += "\"timeout\":" + String(sensor.timeout);
        json += "},";
        
        json += "\"led\":{";
        json += "\"pin\":" + String(led.pin) + ",";
        json += "\"count\":" + String(led.count) + ",";
        json += "\"brightness\":" + String(led.brightness) + ",";
        json += "\"enabled\":" + String(led.enabled ? "true" : "false");
        json += "},";
        
        json += "\"buzzer\":{";
        json += "\"pin\":" + String(buzzer.pin) + ",";
        json += "\"volume\":" + String(buzzer.volume) + ",";
        json += "\"enabled\":" + String(buzzer.enabled ? "true" : "false");
        json += "},";
        
        json += "\"display\":{";
        json += "\"enabled\":" + String(display.enabled ? "true" : "false") + ",";
        json += "\"timeout\":" + String(display.timeout);
        json += "},";
        
        json += "\"system\":{";
        json += "\"debugMode\":" + String(system.debugMode ? "true" : "false");
        json += "}";
        json += "}";
        return json;
    }

    bool fromJSON(const String& json) {
        return true;
    }
}
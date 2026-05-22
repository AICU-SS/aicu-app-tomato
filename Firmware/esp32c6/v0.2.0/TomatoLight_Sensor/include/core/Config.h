#pragma once
#include <Preferences.h>

extern Preferences preferences;

namespace Config {
    struct LEDConfig {
        int pin = 18;
        int count = 4;
        int brightness = 128;
        bool enabled = true;
    };

    struct SensorConfig {
        bool enabled = true;
        int dht11Pin = 21;
        int pirPin = 22;
        unsigned long timeout = 2000;
    };

    struct BuzzerConfig {
        int pin = 19;
        bool enabled = true;
        int volume = 128;
    };

    struct DisplayConfig {
        bool enabled = true;
        unsigned long timeout = 60000;
    };

    struct SystemConfig {
        bool debugMode = false;
    };

    extern LEDConfig led;
    extern SensorConfig sensor;
    extern BuzzerConfig buzzer;
    extern DisplayConfig display;
    extern SystemConfig system;

    void load();
    void save();
    void reset();
}
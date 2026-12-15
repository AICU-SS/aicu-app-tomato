// ISensor.h — 传感器抽象基类
// ========================================================================
// 🎯 跨平台抽象：所有硬件传感器实现此接口。
//
//   ESP32 C6/S3 → ISensor* sensor = new PirSensor(pin)
//   全志 Linux  → ISensor* sensor = new PirSensor("/dev/gpiochip0", pin)
//   mock        → ISensor* sensor = new MockSensor(delay_ms=10000)
//
// ✅ 跨平台共用内容（shared/ 层）：
//   - 接口签名 read() / tick() / getMetadata()
//   - source 枚举 → 协议 source_id 映射
//   - thresholdDetect() 契约
//   - 功耗等级 / 材质接口分类
//
// ❌ 平台专属内容（c6/ s3/ linux/）：
//   - GPIO read / ADC read / i²c read 的具体实现
//
// 🔗 协议：specs/aicu_bus_protocol.h (aicu_source_t)
// ========================================================================

#pragma once

#include <stdint.h>
#include <stdbool.h>
#include <aicu_bus_protocol.h>

namespace AICU {

// 功耗等级（通用化分级，不受具体硬件影响）
enum class PowerLevel : uint8_t {
    NANOWATT  = 0,   // 静态电流 < 1µA（几乎可以永远开）
    LOW       = 1,   // 静态电流 < 100µA（可以常亮）
    MEDIUM    = 2,   // 电流 1-50mA（需要控制占空比）
    HIGH      = 3,   // 电流 > 50mA（需要外部电源或继电器）
};

// 材质/接口分类（通用化，不绑定具体型号）
enum class SensorClass : uint8_t {
    // 传感器
    DIGITAL_GPIO = 0,    // 数字 GPIO（按键 / PIR / 霍尔开关）
    ANALOG_ADC   = 1,    // 模拟 ADC（麦克风 / 光敏电阻 / 通用电压）
    CAPACITIVE   = 2,    // 电容触摸 / 触控板
    ONE_WIRE     = 3,    // 单总线（DHT11 / DS18B20）
    I2C          = 4,    // I²C（BH1750 / BMP280 / INA219）
    SPI          = 5,    // SPI（高精度传感器）
    // 执行器
    PWM          = 10,   // PWM 输出（蜂鸣器 / 舵机 / 直流电机）
    WS2812       = 11,   // WS2812 数字串行 RGB LED
    DIGITAL_OUT  = 12,   // 数字 GPIO 输出（继电器 / MOSFET / LED）
    // 显示
    I2C_DISPLAY  = 20,   // I²C 屏（SSD1306 OLED / SH1106）
    SPI_DISPLAY  = 21,   // SPI 屏（ST7789 TFT / GDEY 墨水屏）
    // 通信
    BLE          = 30,
    WIFI         = 31,
};

// 传感器通用编号（通用化分级，不受平台影响）
// 格式：S-{大类前缀}-{材质接口}-{序号}
//  例子：S-PIR-D-01 = PIR 类 + 数字 GPIO + 第 1 种
//        S-TOUCH-C-01 = 触摸类 + 电容 + 第 1 种
//        A-LED-W-01 = 执行器 + LED WS2812 + 第 1 种
struct DeviceId {
    uint16_t major_class : 4;   // 大类：1=Sensor 2=Actuator 3=Display 4=Comm
    uint16_t sub_class   : 6;   // 子类：PIR=1, MIC=2, TOUCH=3, LED=10, ...
    uint16_t variant     : 6;   // 材质/接口变体：D=Digital, A=Analog, C=Capacitive, W=WS2812, ...
};

// 传感器元数据（跨平台，不绑定具体硬件）
struct SensorMeta {
    const char*    display_name;   // "PIR 人体红外"
    const char*    generic_id;     // "S-PIR-D-01"（通用编号）
    aicu_source_t  source_id;      // PIR / MIC / TOUCH / ...（协议 source 枚举）
    SensorClass    sensor_class;   // 材质/接口分类
    PowerLevel     power_level;    // 功耗等级
    float          sample_rate_hz; // 典型采样频率
    float          default_thresh; // 默认阈值（归一化 0-1）
    const char*    notes;          // 备注
};

// ==================== 传感器抽象基类 ====================

class ISensor {
public:
    virtual ~ISensor() = default;

    // 初始化（平台专属：GPIO 配置 / ADC 通道 / I²C 扫地址）
    virtual bool begin() = 0;

    // 采样并返回归一化原始值（0.0-1.0）
    // 🕒 快系统调用（RC 积分 tick 内）→ 必须 < 10µs！
    virtual float read() = 0;

    // 可选：高频 tick（模拟积分器 / 消抖在硬件级完成）
    // 默认空实现——大部分传感器不需要
    virtual void tick() {}

    // 获取元数据（通用编号 / 功耗 / source 枚举）
    virtual const SensorMeta& getMeta() const = 0;

    // 便捷：协议 source_id（直接从元数据取）
    aicu_source_t sourceId() const { return getMeta().source_id; }
    PowerLevel    power()    const { return getMeta().power_level; }
    const char*   genericId() const { return getMeta().generic_id; }
};

// ==================== 执行器抽象基类 ====================

class IActuator {
public:
    virtual ~IActuator() = default;

    virtual bool begin() = 0;

    // 写入值（归一化 0.0-1.0，含义因执行器而异）
    //   LED: 亮度比例   蜂鸣器: tone 比例   继电器: 0/1
    virtual void write(float value) = 0;

    virtual const SensorMeta& getMeta() const = 0;
};

// ==================== 快速查表：通用编号 → 协议 source ====================

// 这个表在所有固件仓共用——HTML 业务代码可以通过通用编号查询 source
struct SourceTable {
    const char*    generic_id;
    aicu_source_t  source_id;
    SensorClass    sensor_class;
    PowerLevel     power_level;
};

static const SourceTable kSourceTable[] = {
    // 通用编号            → source 枚举      → 材质接口         → 功耗
    { "S-PIR-D-01",       SRC_PIR,                SensorClass::DIGITAL_GPIO, PowerLevel::LOW },
    { "S-TOUCH-C-01",     SRC_TOUCH,              SensorClass::CAPACITIVE,   PowerLevel::LOW },
    { "S-MIC-A-01",       SRC_MIC,                SensorClass::ANALOG_ADC,   PowerLevel::MEDIUM },
<<<<<<< HEAD
    { "S-DHT-D-01",       SRC_DHT,                SensorClass::ONE_WIRE,     PowerLevel::LOW },
=======
    { "S-DHT-D-01",       SRC_GPIO_N,             SensorClass::ONE_WIRE,     PowerLevel::LOW },
>>>>>>> origin/master
    { "S-ADC-A-01",       SRC_GPIO_N,             SensorClass::ANALOG_ADC,   PowerLevel::MEDIUM },
    { "S-BTN-D-01",       SRC_BUTTON,             SensorClass::DIGITAL_GPIO, PowerLevel::NANOWATT },
    // 执行器（source_id 为 0——执行器不上报 DISTURBANCE）
    { "A-LED-W-01",       (aicu_source_t)0,   SensorClass::WS2812,       PowerLevel::MEDIUM },
    { "A-BZR-D-01",       (aicu_source_t)0,   SensorClass::PWM,          PowerLevel::LOW },
    { "A-REL-D-01",       (aicu_source_t)0,   SensorClass::DIGITAL_OUT,  PowerLevel::HIGH },
    { "D-OLED-I-01",      (aicu_source_t)0,   SensorClass::I2C_DISPLAY,  PowerLevel::LOW },
    { "D-EPD-S-01",       (aicu_source_t)0,   SensorClass::SPI_DISPLAY,  PowerLevel::LOW },
};
static const uint16_t kSourceTableSize = sizeof(kSourceTable) / sizeof(kSourceTable[0]);

} // namespace AICU

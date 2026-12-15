// MockSensors.h — 扩展模拟器：CSV 回放 + 通信渠道 Mock
// 继承 ISensor，从 CSV 文件读取数据逐行喂入判决核
//
// CSV 格式（两列，第一行 header 自动跳过）：
//   time,temp_c
//   2026-11-01 00:00,14.2
//   2026-11-01 01:00,13.8
//
// 归一化：°C → [0,1]，通过 norm_min_c / norm_max_c 参数指定物理量区间
//   默认 min=-10, max=40 覆盖大多数环境温度

#pragma once

#include <stdint.h>
#include <stdbool.h>
#include <stdio.h>
#include <vector>
#include <string>
#include "../shared/ISensor.h"

namespace AICU {

// CSV 回放传感器：从文件逐行读，每次 read() 返回归一化值
class CSVBackedSensor : public ISensor {
public:
    // source 是 aicu_source_t（区分硬件 DHT=0x11 vs WiFi API=0x20）
    // 物理量归一化到 [0,1]：(temp_c - norm_min) / (norm_max - norm_min)，截断
    CSVBackedSensor(const char* name, const char* generic_id,
                    aicu_source_t source, SensorClass cls,
                    const char* csv_path,
                    float norm_min = -10.0f, float norm_max = 40.0f,
                    uint32_t column_index = 1);  // 1=第二列(室内), 2=第三列(室外)

    ~CSVBackedSensor() override;

    bool begin() override;
    float read() override;
    const SensorMeta& getMeta() const override { return _meta; }

    // 调试接口
    size_t totalRows() const { return _rows.size(); }
    size_t currentIndex() const { return _idx; }
    float lastRawC() const { return _last_raw_c; }
    bool isValid() const { return _valid; }

private:
    SensorMeta _meta;
    std::string _csv_path;
    float _norm_min;
    float _norm_max;
    uint32_t _column_index;       // 0=第一列, 1=第二列, 2=第三列...（默认 1）
    std::vector<float> _rows;     // 物理温度（°C）
    size_t _idx;                  // 当前行指针
    bool _valid;                  // CSV 是否成功加载
    float _last_raw_c;            // 最近一次的物理值（调试用）

    bool _loadCSV();
    float _normalize(float temp_c) const;
};

} // namespace AICU

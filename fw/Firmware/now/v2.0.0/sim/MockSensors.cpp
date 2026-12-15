// MockSensors.cpp — CSVBackedSensor 实现

#include "MockSensors.h"
#include <cstdlib>
#include <cstring>
#include <cctype>

namespace AICU {

CSVBackedSensor::CSVBackedSensor(const char* name, const char* generic_id,
                                 aicu_source_t source, SensorClass cls,
                                 const char* csv_path,
                                 float norm_min, float norm_max,
                                 uint32_t column_index)
    : _csv_path(csv_path ? csv_path : ""),
      _norm_min(norm_min), _norm_max(norm_max),
      _column_index(column_index),
      _idx(0), _valid(false), _last_raw_c(0.0f)
{
    SensorMeta m = {};
    m.display_name   = name;
    m.generic_id     = generic_id;
    m.source_id      = source;
    m.sensor_class   = cls;
    m.power_level    = (source >= SRC_WIFI_API) ? PowerLevel::MEDIUM : PowerLevel::LOW;
    m.sample_rate_hz = 0.25f;  // 典型 4 秒 1 次（模拟一小时一帧 × 15x 加速）
    m.default_thresh = 0.5f;
    m.notes          = csv_path;
    _meta = m;
}

CSVBackedSensor::~CSVBackedSensor() {}

bool CSVBackedSensor::begin() {
    return _loadCSV();
}

float CSVBackedSensor::read() {
    if (!_valid || _rows.empty()) {
        // CSV 没加载成功：返回中间值（0.5），判决核不会触发
        return 0.5f;
    }
    // 循环：读完回到第 0 行
    if (_idx >= _rows.size()) _idx = 0;
    float raw = _rows[_idx++];
    _last_raw_c = raw;
    return _normalize(raw);
}

float CSVBackedSensor::_normalize(float temp_c) const {
    float range = _norm_max - _norm_min;
    if (range <= 0.0f) return 0.5f;
    float n = (temp_c - _norm_min) / range;
    if (n < 0.0f) n = 0.0f;
    if (n > 1.0f) n = 1.0f;
    return n;
}

// ===== CSV 解析 =====
// 跳过注释行（# 或 // 开头）和 header 行；每行读第二个字段（温度 °C）
bool CSVBackedSensor::_loadCSV() {
    if (_csv_path.empty()) {
        fprintf(stderr, "[CSVBackedSensor] csv_path 为空\n");
        return false;
    }

    FILE* f = fopen(_csv_path.c_str(), "r");
    if (!f) {
        fprintf(stderr, "[CSVBackedSensor] 打不开 %s\n", _csv_path.c_str());
        return false;
    }

    char line[256];
    bool header_seen = false;

    while (fgets(line, sizeof(line), f)) {
        // 去掉末尾换行
        size_t len = strlen(line);
        while (len > 0 && (line[len-1] == '\n' || line[len-1] == '\r')) {
            line[--len] = '\0';
        }
        if (len == 0) continue;

        // 跳过注释
        if (line[0] == '#' || (len >= 2 && line[0] == '/' && line[1] == '/')) continue;

        // 找到第一个逗号分割点
        const char* comma = strchr(line, ',');
        if (!comma) {
            // 单行单值 CSV
            char* end = nullptr;
            float val = (float)strtod(line, &end);
            if (end != line) {
                // 第一行如果不是数字，视作 header
                if (!header_seen) {
                    char c = line[0];
                    if (std::isalpha((unsigned char)c)) { header_seen = true; continue; }
                    header_seen = true;  // 有数字也标记跳过（第一个数值是数据）
                }
                _rows.push_back(val);
            }
            continue;
        }

        // 按列索引取值：支持 time,indoor,outdoor 三列格式
        const char* val_start = line;
        uint32_t cur_col = 0;
        while (cur_col < _column_index) {
            const char* c = strchr(val_start, ',');
            if (!c) break;  // 列数不够
            val_start = c + 1;
            cur_col++;
        }
        char* end = nullptr;
        float val = (float)strtod(val_start, &end);
        if (end != val_start) {
            if (!header_seen) {
                char c = line[0];
                if (std::isalpha((unsigned char)c)) { header_seen = true; continue; }
                header_seen = true;
            }
            _rows.push_back(val);
        }
    }

    fclose(f);
    _valid = !_rows.empty();
    if (_valid) {
        printf("[CSVBackedSensor] %s 加载 %zu 行\n", _csv_path.c_str(), _rows.size());
    } else {
        fprintf(stderr, "[CSVBackedSensor] %s 有效数据 0 行\n", _csv_path.c_str());
    }
    return _valid;
}

} // namespace AICU

// EventSeal.h — AICU-SS v2.0.0 物理事件封印层
// 定位：快系统产生事件 → 就地封印（hash 链式锚点）→ NVS
// 设计：
//   - 环形缓冲区：最多 SEAL_RING_SIZE 条，满了覆盖最旧
//   - hash 链式：每条事件 hash = SHA-256(prev_hash + event_fields)
//   - 对账：reconcile(since_ts) → 返回所有 device_ts > since 的事件
//
// 🔗 协议：specs/aicu_bus_protocol.h 的 aicu_evt_record_t

#pragma once

#include <Arduino.h>
#include <Preferences.h>
#include "../c6/config.h"
#include "../../../aicu-ss/specs/aicu_bus_protocol.h"

namespace AICU {

// NVS 环形缓冲容量
static constexpr uint16_t SEAL_RING_SIZE = 256;
// 每条事件在 NVS 里的字节数（aicu_evt_record_t 按 32 字节 hash 算约 48 字节 + 32 字节 key）
static constexpr uint16_t SEAL_RECORD_SIZE = sizeof(aicu_evt_record_t);  // 约 56 bytes

class EventSeal {
public:
    EventSeal();

    // NVS 初始化（检查上次残留，恢复 lastHash）
    void begin();

    // ========== 快系统调用 ==========
    // 封印一个事件（device_ts 由外部传入，保持与快系统时钟同步）
    // 返回 true = 成功写入 NVS
    bool sealEvent(const aicu_evt_record_t& evt);

    // 便捷方法：产生 DISTURBANCE 并封印
    bool sealDisturbance(aicu_source_t source, float intensity, uint32_t device_ts);

    // 便捷方法：产生 STATE_CHANGE 并封印
    bool sealStateChange(uint8_t from, uint8_t to, uint32_t device_ts);

    // 便捷方法：产生 HEARTBEAT 并封印
    bool sealHeartbeat(uint32_t device_ts);

    // ========== 对账接口 ==========
    // 把所有 device_ts >= since_ts 的事件填入 out_buf，最多 max_events 条
    // 返回实际填入的数量
    uint16_t reconcile(uint32_t since_ts, aicu_evt_record_t* out_buf, uint16_t max_events);

    // 已封印事件总数（用于 sealed_count 对账）
    uint32_t sealedCount() const { return _totalSealed; }

    // 设备事件总数（包含被覆盖的）
    uint32_t totalCount() const { return _totalSealed; }

    // 最新事件的 device_ts
    uint32_t latestDeviceTs() const { return _latestTs; }

    // ========== 内部测试辅助 ==========
    // 环形缓冲当前有效条目
    uint16_t ringValidCount() const { return (_totalSealed < SEAL_RING_SIZE) ? _totalSealed : SEAL_RING_SIZE; }

private:
    Preferences _prefs;
    uint16_t    _writeIdx;      // 下次写入位置
    uint32_t    _totalSealed;   // 历史累计封印数（单调递增）
    uint32_t    _latestTs;      // 最新事件 device_ts（对账锚点）
    uint8_t     _lastHash[32];  // 链式 hash 锚点（上一条事件的 hash）
    uint8_t     _initialHash[32]; // 初始化时的固定种子

    void _loadMeta();
    void _saveMeta();
    void _computeHash(const aicu_evt_record_t& evt, uint8_t out_hash[32]);
    void _zeroHash(uint8_t h[32]);

    // NVS 存储结构（简化：每个事件一个 key）
    // Key 格式："evt_XXX"，XXX = _writeIdx % SEAL_RING_SIZE（3 位十进制，左补零）
    static String _makeKey(uint16_t idx) {
        char buf[16]; snprintf(buf, sizeof(buf), "evt_%03u", idx % SEAL_RING_SIZE);
        return String(buf);
    }
};

} // namespace AICU

// MockConfigStorage.h — 内存版 IConfigStorage（C 模拟器平台实现）

#pragma once

#include <stdint.h>
#include <stdbool.h>
#include "../shared/IConfigStorage.h"

namespace AICU {

// 固定容量的键值对表（ConfigManager 实际只用 ~10 个 key）
#define MOCK_CFG_MAX_KEYS 32
#define MOCK_CFG_KEY_LEN  32

struct MockCfgEntry {
    char   key[MOCK_CFG_KEY_LEN];
    uint8_t type;   // 0=empty 1=uchar 2=uint 3=float 4=bool
    union {
        uint8_t  uchar_val;
        uint32_t uint_val;
        float    float_val;
        bool     bool_val;
    };
};

class MockConfigStorage : public IConfigStorage {
public:
    MockConfigStorage();
    void begin() override;
    void reset() override;

    uint8_t  getUChar(const char* key, uint8_t def)   override;
    uint32_t getUInt (const char* key, uint32_t def)  override;
    float    getFloat(const char* key, float def)     override;
    bool     getBool (const char* key, bool def)      override;

    void putUChar(const char* key, uint8_t val)   override;
    void putUInt (const char* key, uint32_t val)  override;
    void putFloat(const char* key, float val)     override;
    void putBool (const char* key, bool val)      override;

    void dump() const;

private:
    MockCfgEntry _table[MOCK_CFG_MAX_KEYS];
    int _findOrCreate(const char* key);
};

} // namespace AICU

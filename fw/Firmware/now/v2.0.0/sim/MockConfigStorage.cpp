// MockConfigStorage.cpp — 内存版 IConfigStorage 实现

#include "MockConfigStorage.h"
#include <cstdio>
#include <cstring>

namespace AICU {

MockConfigStorage::MockConfigStorage() {
    memset(_table, 0, sizeof(_table));
}

// 🐛 sim: begin() 不应擦数据——真机 NVSConfigStorage::begin() 是 Preferences.begin()
// （打开命名空间，不清空）。旧版 begin() 调 reset() 导致 ConfigManager 重载永远
// 读到默认值，"持久化"无法验证。构造时已 memset 清零，新建对象天然空状态。
void MockConfigStorage::begin() { /* no-op：打开后端，不擦除 */ }

void MockConfigStorage::reset() {
    memset(_table, 0, sizeof(_table));
}

int MockConfigStorage::_findOrCreate(const char* key) {
    for (int i = 0; i < MOCK_CFG_MAX_KEYS; i++) {
        if (_table[i].type == 0) {
            // 空槽
            strncpy(_table[i].key, key, MOCK_CFG_KEY_LEN - 1);
            return i;
        }
        if (strcmp(_table[i].key, key) == 0) {
            return i;
        }
    }
    return -1;  // 满了
}

uint8_t MockConfigStorage::getUChar(const char* key, uint8_t def) {
    for (int i = 0; i < MOCK_CFG_MAX_KEYS; i++) {
        if (_table[i].type == 1 && strcmp(_table[i].key, key) == 0)
            return _table[i].uchar_val;
    }
    return def;
}

uint32_t MockConfigStorage::getUInt(const char* key, uint32_t def) {
    for (int i = 0; i < MOCK_CFG_MAX_KEYS; i++) {
        if (_table[i].type == 2 && strcmp(_table[i].key, key) == 0)
            return _table[i].uint_val;
    }
    return def;
}

float MockConfigStorage::getFloat(const char* key, float def) {
    for (int i = 0; i < MOCK_CFG_MAX_KEYS; i++) {
        if (_table[i].type == 3 && strcmp(_table[i].key, key) == 0)
            return _table[i].float_val;
    }
    return def;
}

bool MockConfigStorage::getBool(const char* key, bool def) {
    for (int i = 0; i < MOCK_CFG_MAX_KEYS; i++) {
        if (_table[i].type == 4 && strcmp(_table[i].key, key) == 0)
            return _table[i].bool_val;
    }
    return def;
}

void MockConfigStorage::putUChar(const char* key, uint8_t val) {
    int i = _findOrCreate(key);
    if (i >= 0) { _table[i].type = 1; _table[i].uchar_val = val; }
}
void MockConfigStorage::putUInt(const char* key, uint32_t val) {
    int i = _findOrCreate(key);
    if (i >= 0) { _table[i].type = 2; _table[i].uint_val = val; }
}
void MockConfigStorage::putFloat(const char* key, float val) {
    int i = _findOrCreate(key);
    if (i >= 0) { _table[i].type = 3; _table[i].float_val = val; }
}
void MockConfigStorage::putBool(const char* key, bool val) {
    int i = _findOrCreate(key);
    if (i >= 0) { _table[i].type = 4; _table[i].bool_val = val; }
}

void MockConfigStorage::dump() const {
    printf("[MockConfigStorage]\n");
    for (int i = 0; i < MOCK_CFG_MAX_KEYS; i++) {
        if (_table[i].type == 0) continue;
        printf("  %s = ", _table[i].key);
        switch (_table[i].type) {
            case 1: printf("%u (uchar)\n", _table[i].uchar_val); break;
            case 2: printf("%u (uint)\n", _table[i].uint_val); break;
            case 3: printf("%f (float)\n", _table[i].float_val); break;
            case 4: printf("%d (bool)\n", _table[i].bool_val); break;
        }
    }
}

} // namespace AICU

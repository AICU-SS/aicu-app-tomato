// NVSConfigStorage.cpp — ESP32 C6/S3 的 IConfigStorage 实现

#include "NVSConfigStorage.h"

namespace AICU {

void NVSConfigStorage::begin() {
    if (_prefs) delete _prefs;
    _prefs = new Preferences();
    _prefs->begin(NS, false);
}

void NVSConfigStorage::reset() {
    if (_prefs) _prefs->clear();
}

} // namespace AICU

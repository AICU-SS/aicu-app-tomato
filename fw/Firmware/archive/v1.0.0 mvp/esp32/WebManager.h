#pragma once
#include <WebServer.h>

namespace WebManager {
    extern WebServer server;

    void init();
    void handleClient();
}

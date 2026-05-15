include($ENV{IDF_PATH}/tools/cmake/version.cmake)

set(srcs
    "src/tomato_state.c"
    "src/tomato_light.c"
    "src/tomato_button.c"
    "src/tomato_web.c"
    "src/tomato_wifi.c"
)

if("${IDF_VERSION_MAJOR}.${IDF_VERSION_MINOR}" VERSION_GREATER_EQUAL "5.0")
    list(APPEND public_requires "esp_driver_rmt")
else()
    list(APPEND public_requires "driver")
endif()

idf_component_register(SRCS ${srcs}
    INCLUDE_DIRS "include"
    REQUIRES
        ${public_requires}
        esp_wifi
        esp_http_server
        nvs_flash
        esp_event
)
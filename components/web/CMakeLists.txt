idf_component_register(
    SRCS
        "web.cpp"
        "web_assets.cpp"
    INCLUDE_DIRS
        "include"
    REQUIRES
        esp_http_server
        esp_system
        vesc_can
        bms_can
        motor_control
        nvs_flash
        esp_timer
)

set(WEB_WWW_DIR ${CMAKE_CURRENT_SOURCE_DIR}/www)
set(WEB_ASSETS_CPP ${CMAKE_CURRENT_SOURCE_DIR}/web_assets.cpp)

file(GLOB_RECURSE WEB_FILES
    ${WEB_WWW_DIR}/*
)

add_custom_command(
    OUTPUT ${WEB_ASSETS_CPP}

    COMMAND
        ${PYTHON}
        ${CMAKE_SOURCE_DIR}/tools/embed_assets.py
        ${WEB_WWW_DIR}
        ${WEB_ASSETS_CPP}
        web

    DEPENDS
        ${WEB_FILES}
        ${CMAKE_SOURCE_DIR}/tools/embed_assets.py

    COMMENT "Generating embedded web assets"
)

add_custom_target(generate_web_assets
    DEPENDS ${WEB_ASSETS_CPP}
)

add_dependencies(${COMPONENT_LIB} generate_web_assets)
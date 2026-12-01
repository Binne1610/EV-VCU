idf_component_register(
    SRCS "bms_can.cpp"
    INCLUDE_DIRS "include"
    REQUIRES can_core web esp_timer freertos
)

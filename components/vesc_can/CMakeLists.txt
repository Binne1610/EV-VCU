idf_component_register(
    SRCS "vesc_can.cpp" "vesc_parser.cpp"
    INCLUDE_DIRS "include"
    REQUIRES can_core web esp_timer
)
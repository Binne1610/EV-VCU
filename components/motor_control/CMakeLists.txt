idf_component_register(SRCS "throttle_control.cpp" "vesc_control_cmd.cpp" "motor_app.cpp"
                    INCLUDE_DIRS "include"
                    REQUIRES can_core esp_adc driver esp_timer vesc_can safety_monitor)

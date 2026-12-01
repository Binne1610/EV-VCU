idf_component_register(SRCS "main.cpp"
                    INCLUDE_DIRS "."
                    REQUIRES can_core vesc_can bms_can web wifi nvs_flash motor_control)
target_compile_features(${COMPONENT_LIB} PRIVATE cxx_std_17)

idf_component_register(
    SRCS "current_measure.cpp"
    INCLUDE_DIRS "include"
    REQUIRES config driver esp_adc
    PRIV_REQUIRES freertos log
)
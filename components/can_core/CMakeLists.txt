idf_component_register(
    SRCS "can_driver.cpp" "can_router.cpp"
    INCLUDE_DIRS "include"
    REQUIRES driver freertos esp_timer
)

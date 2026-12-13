idf_component_register(
    SRCS "wifi.cpp" "dns_server.cpp"
    INCLUDE_DIRS "include"
    REQUIRES esp_wifi esp_event esp_netif nvs_flash lwip
)

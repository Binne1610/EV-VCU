#pragma once

#include <stddef.h>

typedef struct
{
    const char *uri;
    const char *mime;
    const char *content;
    size_t length;
} web_asset_t;

extern const web_asset_t web_assets[];
extern const size_t web_asset_count;

extern const char asset_index_html[];
extern const char asset_css_app_bundle_css[];
extern const char asset_css_bms_css[];
extern const char asset_css_can_css[];
extern const char asset_css_chart_css[];
extern const char asset_css_dashboard_css[];
extern const char asset_css_diagnostics_css[];
extern const char asset_css_gauge_css[];
extern const char asset_css_login_css[];
extern const char asset_css_sidebar_css[];
extern const char asset_css_style_css[];
extern const char asset_img__gitkeep[];
extern const char asset_js_api_js[];
extern const char asset_js_app_bundle_js[];
extern const char asset_js_app_js[];
extern const char asset_js_auth_js[];
extern const char asset_js_bms_js[];
extern const char asset_js_canDatabase_js[];
extern const char asset_js_canDispatcher_js[];
extern const char asset_js_canMonitor_js[];
extern const char asset_js_canRegistry_js[];
extern const char asset_js_chartChannel_js[];
extern const char asset_js_chartController_js[];
extern const char asset_js_chartToolbar_js[];
extern const char asset_js_charts_js[];
extern const char asset_js_csvExporter_js[];
extern const char asset_js_dashboard_js[];
extern const char asset_js_datastore_js[];
extern const char asset_js_diagnostics_js[];
extern const char asset_js_dispatcher_js[];
extern const char asset_js_gauge_js[];
extern const char asset_js_logBuffer_js[];
extern const char asset_js_logger_js[];
extern const char asset_js_loggerToolbar_js[];
extern const char asset_js_motorState_js[];
extern const char asset_js_objectPath_js[];
extern const char asset_js_optionBuilder_js[];
extern const char asset_js_pid_js[];
extern const char asset_js_protocol_js[];
extern const char asset_js_realtimeChart_js[];
extern const char asset_js_ringBuffer_js[];
extern const char asset_js_router_js[];
extern const char asset_js_seriesBuilder_js[];
extern const char asset_js_settings_js[];
extern const char asset_js_ui_js[];
extern const char asset_js_websocket_js[];
extern const char asset_lib_bootstrap_min_css[];
extern const char asset_lib_echarts_min_js[];

/******************************************************************************
 * File        : router.js
 * Description : Page Router Manager
 ******************************************************************************/

const Router = {

    /* Current page */

    currentPage: null,

    /* All pages */

    pages: {},

    /* Initialized flag */

    initialized: false

};

/******************************************************************************
 * Cache Pages
 ******************************************************************************/

Router.cachePages = function () {

    this.pages = {

        dashboard: document.getElementById("dashboardPage"),

        realtime: document.getElementById("realtimePage"),

        bms: document.getElementById("bmsPage"),

        can: document.getElementById("canPage"),

        pid: document.getElementById("pidPage"),

        logger: document.getElementById("loggerPage"),

        setting: document.getElementById("settingPage"),

        diagnostic: document.getElementById("diagnosticPage")

    };

};

/******************************************************************************
 * Hide All Pages
 ******************************************************************************/

Router.hideAll = function () {

    Object.values(this.pages).forEach(page => {

        if (page) {

            page.classList.remove("active");

        }

    });

};

/******************************************************************************
 * Show Page
 ******************************************************************************/

Router.show = function (pageName) {

    if (!this.pages[pageName]) {

        console.warn("Router: Page not found ->", pageName);

        return;

    }

    this.hideAll();

    this.pages[pageName].classList.add("active");

    this.currentPage = pageName;

    /* Chart trên trang Realtime được khởi tạo (echarts.init)
       ngay lúc app tải, nhưng lúc đó trang này đang bị ẩn
       (display:none) nên ECharts đo được kích thước 0x0.
       Mỗi lần chuyển sang trang Realtime, cần resize() lại
       để ECharts đo đúng kích thước thật của container.

       Dùng "double rAF" vì đôi khi 1 lần requestAnimationFrame
       chưa đủ để trình duyệt hoàn tất layout sau khi chuyển
       display:none -> hiện ra (đặc biệt với layout flex phức
       tạp). Thêm setTimeout dự phòng cho chắc chắn. */

    if (pageName === "realtime" &&
        typeof RealtimeChart !== "undefined" &&
        RealtimeChart.chart) {

        const doResize = () => {

            requestAnimationFrame(() => {

                requestAnimationFrame(() => {

                    RealtimeChart.chart.resize();

                    if (RealtimeChart.resizeMiniCharts) {

                        RealtimeChart.resizeMiniCharts();

                    }

                });

            });

        };

        doResize();

        setTimeout(doResize, 100);

    }

    console.log("Current Page :", pageName);

};

/******************************************************************************
 * Toggle Page
 ******************************************************************************/

Router.toggle = function (pageName) {

    if (this.currentPage === pageName)

        return;

    this.show(pageName);

};

/******************************************************************************
 * Get Current Page
 ******************************************************************************/

Router.getCurrentPage = function () {

    return this.currentPage;

};

/******************************************************************************
 * Refresh Current Page
 ******************************************************************************/

Router.refresh = function () {

    if (!this.currentPage)

        return;

    this.show(this.currentPage);

};

/******************************************************************************
 * Dashboard Shortcut
 ******************************************************************************/

Router.showDashboard = function () {

    this.show("dashboard");

};

/******************************************************************************
 * Realtime Shortcut
 ******************************************************************************/

Router.showRealtime = function () {

    this.show("realtime");

};

/******************************************************************************
 * BMS Shortcut
 ******************************************************************************/

Router.showBMS = function () {

    this.show("bms");

};

/******************************************************************************
 * CAN Shortcut
 ******************************************************************************/

Router.showCAN = function () {

    this.show("can");

};

/******************************************************************************
 * PID Shortcut
 ******************************************************************************/

Router.showPID = function () {

    this.show("pid");

};

/******************************************************************************
 * Logger Shortcut
 ******************************************************************************/

Router.showLogger = function () {

    this.show("logger");

};

/******************************************************************************
 * Setting Shortcut
 ******************************************************************************/

Router.showSetting = function () {

    this.show("setting");

};

Router.showDiagnostic = function () {

    this.show("diagnostic");

};

/******************************************************************************
 * Initialize Router
 ******************************************************************************/

Router.init = function () {

    if (this.initialized)

        return;

    this.cachePages();

    this.showDashboard();

    this.initialized = true;

    console.log("--------------------------------");

    console.log("Router Initialized");

    console.log("--------------------------------");

};

/******************************************************************************
 * Destroy Router
 ******************************************************************************/

Router.destroy = function () {

    this.hideAll();

    this.currentPage = null;

    this.initialized = false;

};

/******************************************************************************
 * Router Ready
 ******************************************************************************/

console.log("router.js loaded");
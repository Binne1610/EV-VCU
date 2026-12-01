/* Khởi tạo toàn bộ */

const App = {
    version: "1.0.0",

    started: false
}

/******************************************************************************
 * Register WebSocket Events
 ******************************************************************************/

App.bindWebSocket = function () {

    WebSocketManager.on(

        "connected",

        () => {

            UI.updateConnection(true);

        }

    );

    WebSocketManager.on(

        "disconnected",

        () => {

            UI.updateConnection(false);

        }

    );

}

/******************************************************************************
 * Initialize Application
 ******************************************************************************/

App.init = function () {

    console.log("--------------------------------");

    console.log("ESP32 Motor Controller Dashboard");

    console.log("Version :", this.version);

    console.log("--------------------------------");

    this.initModules();

    this.bindEvents();

    this.bindWebSocket();

    WebSocketManager.init();

};

/******************************************************************************
 * Initialize All Modules
 ******************************************************************************/

App.initModules = function () {

    console.log("Initialize Dashboard...");
    Dashboard.init();

    console.log("Initialize BMS...");
    if (typeof BMS !== "undefined") {
        BMS.init();
    }

    console.log("Initialize Realtime Chart...");
    RealtimeChart.init();

    console.log("Initialize CAN Monitor...");
    CANMonitor.init();

    console.log("Initialize Logger...");
      if (typeof Auth !== "undefined" && Auth.role === "admin") {
          API.logger.start();
      }

    console.log("Initialize Logger Toolbar...");
    LoggerToolbar.init();

    console.log("Initialize API...");
    API.init();

    console.log("Initialize UI...");
    UI.init();
    
    if (typeof MotorLimitsUI !== "undefined") {
        console.log("Initialize MotorLimitsUI...");
        MotorLimitsUI.init();
    }

    console.log("Initialize Router...");
    Router.init();

};

/******************************************************************************
 * Bind Browser Events
 ******************************************************************************/

App.bindEvents = function () {

    // window.addEventListener("resize", () => {

    //     RealtimeChart.bindResize();

    // });

    RealtimeChart.bindResize();

};

/******************************************************************************
 * Start Application
 ******************************************************************************/

App.start = function () {

    if (this.started)

        return;

    this.started = true;

    console.log("Application Started");

};

/******************************************************************************
 * Stop Application
 ******************************************************************************/

App.stop = function () {

    if (!this.started)

        return;

    this.started = false;

    console.log("Application Stopped");

};

/******************************************************************************
 * Restart Application
 ******************************************************************************/

App.restart = function () {

    this.stop();

    this.start();

};

/******************************************************************************
 * Show Version
 ******************************************************************************/

App.showVersion = function () {

    console.log(

        "Dashboard Version :",

        this.version

    );

};

/******************************************************************************
 * DOM Ready
 ******************************************************************************/

window.addEventListener("DOMContentLoaded", () => {

    App.init();

    App.start();

});
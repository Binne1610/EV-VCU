/******************************************************************************
 *
 * dispatcher.js
 *
 * Central Message Dispatcher
 *
 ******************************************************************************/

const Dispatcher = {

    initialized: false

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

Dispatcher.init = function () {

    if (this.initialized)
        return;

    this.initialized = true;

    console.log("Dispatcher Initialized");

};

/******************************************************************************
 * Dispatch Message
 ******************************************************************************/

Dispatcher.dispatch = function (message) {

    if (!message.type && !message.cmd) {

        console.warn("Unknown Message");

        return;

    }

    if (message.cmd === "pong" || message.type === "pong") {

        return;

    }

    switch (message.type) {

        case MessageType.TELEMETRY:

            this.handleTelemetry(message);

            break;

        case MessageType.CAN:

            this.handleCAN(message);

            break;

        case MessageType.FAULT:

            this.handleFault(message);

            break;

        case MessageType.LOGGER:

            this.handleLogger(message);

            break;

        case MessageType.SYSTEM:

            this.handleSystem(message);

            break;

        case MessageType.BMS:

            this.handleBMS(message);

            break;

        case MessageType.PID:

            this.handlePID(message);

            break;

        case "motor_limits":

            if (typeof MotorLimitsUI !== "undefined") {
                MotorLimitsUI.update(message);
            }

            break;

        default:

            console.warn("Unsupported:", message.type);

    }

};

/******************************************************************************
 * Telemetry
 ******************************************************************************/

Dispatcher.handleTelemetry = function (message) {

    MotorState.update(message);

}

/******************************************************************************
 * CAN
 ******************************************************************************/

Dispatcher.handleCAN = function (msg) {

    CANDispatcher.dispatch(msg);

}

/******************************************************************************
 * Fault
 ******************************************************************************/

Dispatcher.handleFault = function (message) {

    MotorState.updateFault({

        code: message.code,

        text: message.text,

        warning: true

    });

}

/******************************************************************************
 * Logger
 ******************************************************************************/

Dispatcher.handleLogger = function (message) {

    /*
        Logger.add(message);

    */

}

/******************************************************************************
 * System
 ******************************************************************************/

Dispatcher.handleSystem = function (message) {

    MotorState.updateSystem({

        websocket: true,

        wifiRSSI: message.rssi,

        heap: message.heap,

        uptime: message.uptime

    });

}

/******************************************************************************
 * BMS
 ******************************************************************************/

Dispatcher.handleBMS = function (message) {

    MotorState.updateBMS(message);

}

/******************************************************************************
 * PID
 *
 * ESP32 tra loi { type:"pid", kp, ki, kd } sau khi client gui
 * { type:"pid", action:"read" } -- nối sang PIDTuner.update()
 * de tu dien lai 3 o nhap Kp/Ki/Kd tren giao dien.
 *
 * Neu message co "action" (do la message CLIENT tu gui di bi
 * echo lai, hoac message khong phai response doc) thi bo qua,
 * chi xu ly khi co du ca kp/ki/kd.
 ******************************************************************************/

Dispatcher.handlePID = function (message) {

    if (typeof message.kp === "number" &&
        typeof message.ki === "number" &&
        typeof message.kd === "number") {

        if (typeof PIDTuner !== "undefined" && PIDTuner.update) {

            PIDTuner.update(message.kp, message.ki, message.kd);

        }

    }

}

/******************************************************************************
 * Print Message
 ******************************************************************************/

Dispatcher.print = function (message) {

    console.group("Dispatcher");

    console.log(message);

    console.groupEnd();

}

Dispatcher.init();
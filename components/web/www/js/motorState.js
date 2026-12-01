/******************************************************************************
 *
 * motorState.js
 *
 * Global Motor State
 *
 * This module stores every decoded signal from ESP32.
 *
 * WebSocket
 *      ↓
 * Message Dispatcher
 *      ↓
 * MotorState
 *      ↓
 * DataStore.notify()
 *      ↓
 * Dashboard
 * RealtimeChart
 * CAN Monitor
 * Logger
 *
 ******************************************************************************/

const MotorState = {

    state: {},

    initialized: false

};

/******************************************************************************
 * Default State
 ******************************************************************************/

MotorState.defaultState = function () {

    return {

        /* ==========================================================
         * Motor
         * ======================================================== */

        motor: {

            rpm: 0,

            erpm: 0,

            duty: 0,

            torque: 0,

            throttle: 0,

            power: 0,

            motorCurrent: 0,

            inputCurrent: 0,

            phaseCurrent: 0,

            iq: 0,

            id: 0,
            
            pidPos: 0

        },

        /* ==========================================================
         * Battery
         * ======================================================== */

        battery: {

            voltage: 0,

            current: 0,

            power: 0,

            soc: 100

        },

        /* ==========================================================
         * BMS
         * ======================================================== */

        bms: {

            connected: false,

            voltage: 0,

            current: 0,

            soc: 0,

            state: 0,

            flags: 0,

            aliveCounter: 0

        },

        /* ==========================================================
         * Temperature
         * ======================================================== */

        temperature: {

            mos: 0,

            motor: 0,

            pcb: 0

        },

        /* ==========================================================
         * Hall
         * ======================================================== */

        hall: {

            state: 0,

            electricalAngle: 0,

            mechanicalAngle: 0

        },

        /* ==========================================================
         * CAN
         * ======================================================== */

        can: {

            connected: false,

            id: 0,

            bitrate: 500000,

            frameCounter: 0,

            errorCounter: 0,

            lastFrameTime: 0

        },

        /* ==========================================================
         * Fault
         * ======================================================== */

        fault: {

            code: 0,

            text: "NONE",

            warning: false

        },

        /* ==========================================================
         * System
         * ======================================================== */

        system: {

            websocket: false,

            wifiRSSI: 0,

            heap: 0,

            uptime: 0,

            timestamp: 0

        }

    };

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

MotorState.init = function () {

    if (this.initialized)
        return;

    this.state = this.defaultState();

    this.initialized = true;

    console.log("MotorState Initialized");

};

/******************************************************************************
 * Listeners
 ******************************************************************************/

MotorState.listeners = [];

/******************************************************************************
 * Subscribe
 ******************************************************************************/

MotorState.subscribe = function (callback) {
    this.listeners.push(callback);
};

/******************************************************************************
 * Notify
 ******************************************************************************/

MotorState.notify = function () {
    this.listeners.forEach(callback => {

        callback(this.state);

    });
};

/******************************************************************************
 * Reset
 ******************************************************************************/

MotorState.reset = function () {

    this.state = this.defaultState();

    this.notify();

    DataStore.notify(

        this.clone()

    );

};

/******************************************************************************
 * Get Entire State
 ******************************************************************************/

MotorState.getState = function () {

    return this.state;

};

/******************************************************************************
 * Get Value 
 ******************************************************************************/

MotorState.get = function (path) {

    const keys = path.split(".");

    let value = this.state;

    for (const key of keys) {

        if (value[key] === undefined)
            return null;

        value = value[key];

    }

    return value;

};

/******************************************************************************
 * Set Value
 ******************************************************************************/

MotorState.set = function (path, value) {

    const keys = path.split(".");

    let object = this.state;

    for (let i = 0; i < keys.length - 1; i++) {

        if (object[keys[i]] === undefined) {

            object[keys[i]] = {};

        }

        object = object[keys[i]];

    }

    object[keys[keys.length - 1]] = value;

}

/******************************************************************************
 * Deep Merge
 ******************************************************************************/

MotorState.merge = function (source, target = this.state) {

    Object.keys(source).forEach(key => {

        if (source[key] !== null &&
            typeof source[key] === "object" &&
            !Array.isArray(source[key])) {

            if (!target[key])

                target[key] = {};

            this.merge(

                source[key],

                target[key]

            );

        }
        else {

            target[key] = source[key];

        }

    });

}

/******************************************************************************
 * Update State
 ******************************************************************************/

MotorState.update = function (data) {

    // Prefer BMS battery telemetry when connected (higher accuracy than VESC estimate)
    if (this.state.bms && this.state.bms.connected && data.battery) {
        delete data.battery;
    }

    this.merge(data);

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update Motor
 ******************************************************************************/

MotorState.updateMotor = function (data) {

    this.merge({

        motor: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update Battery
 ******************************************************************************/

MotorState.updateBattery = function (data) {

    this.merge({

        battery: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update BMS
 ******************************************************************************/

MotorState.updateBMS = function (data) {

    this.merge({

        bms: data

    });

    // Overwrite the general battery state with BMS data if connected
    if (data.connected) {
        this.merge({
            battery: {
                voltage: data.voltage,
                current: data.current,
                power: data.voltage * data.current,
                soc: data.soc
            }
        });
    }

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update Temperature
 ******************************************************************************/

MotorState.updateTemperature = function (data) {

    this.merge({

        temperature: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update CAN
 ******************************************************************************/

MotorState.updateCAN = function (data) {

    this.merge({

        can: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update Fault
 ******************************************************************************/

MotorState.updateFault = function (data) {

    this.merge({

        fault: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update System
 ******************************************************************************/

MotorState.updateSystem = function (data) {

    this.merge({

        system: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Exists
 ******************************************************************************/

MotorState.exists = function (path) {

    return this.get(path) !== null;

};

/******************************************************************************
 * Clone
 ******************************************************************************/

MotorState.clone = function () {

    return structuredClone(this.state);

};

/******************************************************************************
 * Print
 ******************************************************************************/

MotorState.print = function () {

    console.table(this.state.motor);

    console.table(this.state.battery);

    console.table(this.state.temperature);

};

/******************************************************************************
 * Clear Fault
 ******************************************************************************/

MotorState.clearFault = function () {

    this.state.fault.code = 0;

    this.state.fault.text = "NONE";

    this.state.fault.warning = false;

};

/******************************************************************************
 * WebSocket Status — notify subscribers immediately on connection state change
 ******************************************************************************/

MotorState.setWebSocket = function (status) {

    this.state.system.websocket = status;

    this.notify();

    DataStore.notify(

        this.clone()

    );

};

/******************************************************************************
 * WiFi RSSI
 ******************************************************************************/

MotorState.setRSSI = function (rssi) {

    this.state.system.wifiRSSI = rssi;

    this.notify();

    DataStore.notify(

        this.clone()

    );

};

/******************************************************************************
 * Initialize Automatically
 ******************************************************************************/

MotorState.init();
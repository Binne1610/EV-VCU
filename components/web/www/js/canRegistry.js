/******************************************************************************
 *
 * canRegistry.js
 *
 * CAN Message Registry
 *
 * Mô tả toàn bộ CAN ID của hệ thống.
 * Không thực hiện giải mã byte.
 *
 ******************************************************************************/

const CANRegistry = {

    messages: {}

};

/******************************************************************************
 * Register CAN Message
 ******************************************************************************/

CANRegistry.register = function(id, config)
{
    this.messages[id] = config;
};

/******************************************************************************
 * Get Config
 ******************************************************************************/

CANRegistry.get = function(id)
{
    return this.messages[id] || null;
};

/******************************************************************************
 * Has CAN ID
 ******************************************************************************/

CANRegistry.has = function(id)
{
    return id in this.messages;
};

/******************************************************************************
 * Get Name
 ******************************************************************************/

CANRegistry.getName = function(idStr)
{
    const msg = this.get(idStr);
    if (msg) return msg.name;

    // Fallback: Check if it's a VESC message by parsing the 29-bit EID
    // Format: (command << 8) | (node_id)
    const eid = parseInt(idStr, 16);
    if (!isNaN(eid)) {
        const cmd = (eid >> 8) & 0xFF;
        const node = eid & 0xFF;
        switch(cmd) {
            case 5: return `VESC (Node ${node}): FILL_RX_BUFFER (Fault Code Data)`;
            case 7: return `VESC (Node ${node}): PROCESS_RX_BUFFER (Fault Code CRC)`;
            case 8: return `VESC (Node ${node}): PROCESS_SHORT_BUFFER (Reply)`;
            case 9: return `VESC (Node ${node}): STATUS_1 (RPM, Current, Duty)`;
            case 14: return `VESC (Node ${node}): STATUS_2 (Ah, Ah Chg)`;
            case 15: return `VESC (Node ${node}): STATUS_3 (Wh, Wh Chg)`;
            case 16: return `VESC (Node ${node}): STATUS_4 (Temp, PID, Current In)`;
            case 27: return `VESC (Node ${node}): STATUS_5 (Tacho, Volts In)`;
            case 58: return `VESC (Node ${node}): STATUS_6 (ADC, PPM)`;
            case 10: return `ESP32 -> VESC (Node ${node}): GET_VALUES_SELECTIVE`;
        }
    }

    return "Unknown";
};

/******************************************************************************
 * Get Signals
 ******************************************************************************/

CANRegistry.getSignals = function(id)
{
    const msg = this.get(id);

    return msg ? msg.signals : [];
};

/******************************************************************************
 * Get Unit
 ******************************************************************************/

CANRegistry.getUnit = function(id, signalName)
{
    const signals = this.getSignals(id);

    const signal = signals.find(s => s.name === signalName);

    return signal ? signal.unit : "";
};

/******************************************************************************
 * Register Default CAN IDs
 ******************************************************************************/

CANRegistry.registerDefault = function()
{

    /**********************************************************************
     * Motor Status
     **********************************************************************/

    this.register("0x101",{

        name : "Motor Status",

        category : "motor",

        interval : 10,

        signals : [

            {
                name : "rpm",
                label : "Motor Speed",
                unit : "rpm"
            },

            {
                name : "motorCurrent",
                label : "Motor Current",
                unit : "A"
            },

            {
                name : "power",
                label : "Motor Power",
                unit : "W"
            },

            {
                name : "duty",
                label : "Duty Cycle",
                unit : "%"
            }

        ]

    });

    /**********************************************************************
     * Battery Status
     **********************************************************************/

    this.register("0x102",{

        name : "Battery Status",

        category : "battery",

        interval : 50,

        signals : [

            {
                name : "voltage",
                label : "Battery Voltage",
                unit : "V"
            },

            {
                name : "current",
                label : "Battery Current",
                unit : "A"
            },

            {
                name : "soc",
                label : "State Of Charge",
                unit : "%"
            }

        ]

    });

    /**********************************************************************
     * Temperature
     **********************************************************************/

    this.register("0x103",{

        name : "Temperature",

        category : "temperature",

        interval : 100,

        signals : [

            {
                name : "motor",
                label : "Motor Temp",
                unit : "°C"
            },

            {
                name : "controller",
                label : "Controller Temp",
                unit : "°C"
            }

        ]

    });

    /**********************************************************************
     * VESC Status (Target VESC ID = 5)
     **********************************************************************/

    this.register("0x00000905", {
        name: "VESC: STATUS_1 (RPM, Current, Duty)",
        category: "motor",
        interval: 10,
        signals: []
    });

    this.register("0x00000E05", {
        name: "VESC: STATUS_2 (Ah, Ah Chg)",
        category: "battery",
        interval: 10,
        signals: []
    });

    this.register("0x00000F05", {
        name: "VESC: STATUS_3 (Wh, Wh Chg)",
        category: "battery",
        interval: 10,
        signals: []
    });

    this.register("0x00001005", {
        name: "VESC: STATUS_4 (Temp, PID, Current In)",
        category: "temperature",
        interval: 10,
        signals: []
    });

    this.register("0x00001B05", {
        name: "VESC: STATUS_5 (Tacho, Volts In)",
        category: "motor",
        interval: 10,
        signals: []
    });

    this.register("0x00003A05", {
        name: "VESC: STATUS_6 (ADC, PPM)",
        category: "motor",
        interval: 10,
        signals: []
    });

    // Custom commands for fault codes
    this.register("0x00000505", {
        name: "VESC: FILL_RX_BUFFER (Fault Code Data)",
        category: "motor",
        interval: 1000,
        signals: []
    });

    this.register("0x00000705", {
        name: "VESC: PROCESS_RX_BUFFER (Fault Code CRC)",
        category: "motor",
        interval: 1000,
        signals: []
    });

    this.register("0x00000805", {
        name: "VESC: PROCESS_SHORT_BUFFER (Reply)",
        category: "motor",
        interval: 1000,
        signals: []
    });

    // Request from ESP32 to VESC
    this.register("0x0000080A", {
        name: "ESP32 -> VESC: GET_VALUES_SELECTIVE",
        category: "motor",
        interval: 1000,
        signals: []
    });

    /**********************************************************************
     * BMS Status
     **********************************************************************/

    this.register("0x00000200", {
        name: "BMS: General Status",
        category: "battery",
        interval: 100,
        signals: []
    });

    this.register("0x00000201", {
        name: "BMS: Pack Status",
        category: "battery",
        interval: 100,
        signals: []
    });

};

/******************************************************************************
 * Get All Messages
 ******************************************************************************/

CANRegistry.getAll = function()
{
    return this.messages;
};

/******************************************************************************
 * Initialize
 ******************************************************************************/

CANRegistry.init = function()
{
    this.registerDefault();

    console.log("CAN Registry Initialized");
};

/******************************************************************************
 * Auto Initialize
 ******************************************************************************/

window.addEventListener("DOMContentLoaded", () => {

    CANRegistry.init();

});
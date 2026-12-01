/******************************************************************************
 * chartChannel.js
 *
 * Channel Configuration
 ******************************************************************************/

const ChartChannel = {

    channels: {

        rpm: {

            name: "RPM",

            unit: "RPM",

            color: "#4fc3f7",

            visible: true,

            path: "motor.rpm"

        },

        batCurrent: {
            name: "Battery Current",
            unit: "A",
            color: "#f44336",
            visible: false,
            path: "battery.current"
        },

        motCurrent: {
            name: "Motor Current",
            unit: "A",
            color: "#ff9800",
            visible: false,
            path: "motor.motorCurrent"
        },

        voltage: {

            name: "Voltage",

            unit: "V",

            color: "#4caf50",

            visible: false,

            path: "battery.voltage"

        },



        temperature: {

            name: "Motor Temp",

            color: "#9c27b0",

            visible: false,

            path: "temperature.motor"

        },

        controllerTemp: {

            name: "MOS Temp",

            color: "#e91e63",

            visible: false,

            path: "temperature.mos"

        },

        duty: {

            name: "Duty",

            color: "#00bcd4",

            visible: false,

            path: "motor.duty"

        },
        
        pidPos: {
            
            name: "PID Pos",
            
            unit: "°",
            
            color: "#ffc107",
            
            visible: false,
            
            path: "motor.pidPos"
            
        }

    }

};
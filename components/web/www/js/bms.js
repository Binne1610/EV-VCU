/******************************************************************************
 *
 * bms.js
 *
 * BMS Page UI Controller
 *
 * Updates all Murata EV BMS UI elements from DataStore.
 *
 ******************************************************************************/

const BMS = {

    elements: {},

    initialized: false,

    startTime: Date.now()

};

/******************************************************************************
 * Cache DOM Elements
 ******************************************************************************/

BMS.cacheDOM = function () {

    this.elements = {

        bmsUptime: document.getElementById("bmsUptime"),
        bmsPower: document.getElementById("bmsPower"),
        bmsSystemStatus: document.getElementById("bmsSystemStatus"),
        bmsBatteryState: document.getElementById("bmsBatteryState"),

        bmsTotalVoltage: document.getElementById("bmsTotalVoltage"),
        bmsTotalCurrent: document.getElementById("bmsTotalCurrent"),

        bmsPowerW: document.getElementById("bmsPowerW"),
        bmsSOC: document.getElementById("bmsSOC"),
        bmsRemainAh: document.getElementById("bmsRemainAh"),
        bmsVoltDiff: document.getElementById("bmsVoltDiff"),

        bmsMainRelay: document.getElementById("bmsMainRelay"),
        bmsSlavesActive: document.getElementById("bmsSlavesActive"),

        packs: []

    };

    for (let i = 1; i <= 5; i++) {

        this.elements.packs[i] = {

            voltage: document.getElementById("pack" + i + "Voltage"),
            temp: document.getElementById("pack" + i + "Temp"),
            error: document.getElementById("pack" + i + "Error"),
            status: document.getElementById("pack" + i + "Status")

        };

    }

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

BMS.init = function () {

    if (this.initialized)
        return;

    this.cacheDOM();

    this.subscribe();

    this.startClock();

    this.initialized = true;

    console.log("BMS UI Controller Initialized");

};

/******************************************************************************
 * Subscribe to DataStore
 ******************************************************************************/

BMS.subscribe = function () {

    DataStore.subscribe(

        this.update.bind(this)

    );

};

/******************************************************************************
 * Start Uptime Clock
 ******************************************************************************/

BMS.startClock = function () {

    setInterval(() => {

        if (!this.elements.bmsUptime) return;

        const diffSec = Math.floor((Date.now() - this.startTime) / 1000);

        const h = String(Math.floor(diffSec / 3600)).padStart(2, '0');

        const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');

        const s = String(diffSec % 60).padStart(2, '0');

        this.elements.bmsUptime.textContent = `${h}:${m}:${s}`;

    }, 1000);

};

/******************************************************************************
 * Update UI
 ******************************************************************************/

BMS.update = function (state) {

    if (!state || !state.bms)
        return;

    const bms = state.bms;

    /* --- Status Header Chips --- */

    if (this.elements.bmsPower) {

        this.elements.bmsPower.textContent = bms.connected ? "ON" : "OFF";

        this.elements.bmsPower.className = bms.connected ? "chip-ok" : "chip-danger";

    }

    if (this.elements.bmsSystemStatus) {

        if (!bms.connected) {

            this.elements.bmsSystemStatus.textContent = "OFFLINE";

            this.elements.bmsSystemStatus.className = "chip-danger";

        } else if (bms.state === 4) {

            this.elements.bmsSystemStatus.textContent = "FAULT";

            this.elements.bmsSystemStatus.className = "chip-danger";

        } else {

            this.elements.bmsSystemStatus.textContent = "OK";

            this.elements.bmsSystemStatus.className = "chip-ok";

        }

    }

    if (this.elements.bmsBatteryState) {

        const stateNames = ["INIT", "IDLE", "DISCHARGE", "CHARGE", "FAULT"];

        const stateText = stateNames[bms.state] || "INIT";

        this.elements.bmsBatteryState.textContent = stateText;

        if (bms.state === 4) {

            this.elements.bmsBatteryState.className = "chip-danger";

        } else if (bms.state === 2 || bms.state === 3) {

            this.elements.bmsBatteryState.className = "chip-ok";

        } else {

            this.elements.bmsBatteryState.className = "chip-warn";

        }

    }

    /* --- Big Stats --- */

    if (this.elements.bmsTotalVoltage) {

        this.elements.bmsTotalVoltage.textContent = (bms.voltage || 0).toFixed(2);

    }

    if (this.elements.bmsTotalCurrent) {

        this.elements.bmsTotalCurrent.textContent = (bms.current || 0).toFixed(2);

    }

    /* --- Sub Stats --- */

    if (this.elements.bmsPowerW) {

        const p = ((bms.voltage || 0) * (bms.current || 0)).toFixed(1);

        this.elements.bmsPowerW.textContent = `${p} W`;

    }

    if (this.elements.bmsSOC) {

        const socVal = (bms.soc >= 0 && bms.soc <= 100) ? bms.soc : 0;

        this.elements.bmsSOC.textContent = `${socVal} %`;

    }

    if (this.elements.bmsRemainAh) {

        /* 30 Ah nominal capacity assumed */

        const socVal = (bms.soc >= 0 && bms.soc <= 100) ? bms.soc : 0;

        const remain = (30.0 * socVal / 100.0).toFixed(1);

        this.elements.bmsRemainAh.textContent = `${remain} Ah`;

    }

    if (this.elements.bmsMainRelay) {
        // Assume flags bit 0 is main relay for now, or just some other flag
        // if bms data has it. Adjust based on your CAN structure.
        this.elements.bmsMainRelay.checked = ((bms.flags || 0) & 0x01) !== 0;
    }

    if (this.elements.bmsSlavesActive) {
        this.elements.bmsSlavesActive.checked = ((bms.flags || 0) & 0x02) !== 0;
    }

    /* --- Battery Packs --- */

    const packs = bms.packs || [];

    let minV = 999.0, maxV = 0.0, hasOnlinePack = false;

    for (let i = 1; i <= 5; i++) {

        const packData = packs.find(p => (p.index === i || p.index === i - 1)) || packs[i - 1];

        const el = this.elements.packs[i];

        if (!el) continue;

        if (packData && packData.online) {

            hasOnlinePack = true;

            const v = packData.voltage || 0;

            if (v < minV) minV = v;

            if (v > maxV) maxV = v;

            if (el.voltage) {

                el.voltage.innerHTML = `${v.toFixed(2)}<span>V</span>`;

            }

            if (el.temp) {

                const t = (packData.temp !== undefined && packData.temp > -100) ? packData.temp : 0;

                el.temp.textContent = `${t}°C`;

            }

            if (el.error) {

                const errCode = "0x" + (packData.flags || 0).toString(16).padStart(2, '0').toUpperCase();

                el.error.textContent = errCode;

            }

            if (el.status) {

                el.status.textContent = "ONLINE";

                el.status.className = "bms-pack-status online";

            }

        } else {

            if (el.voltage) {

                el.voltage.innerHTML = `0.00<span>V</span>`;

            }

            if (el.temp) {

                el.temp.textContent = `0°C`;

            }

            if (el.error) {

                el.error.textContent = `0x00`;

            }

            if (el.status) {

                el.status.textContent = "OFFLINE";

                el.status.className = "bms-pack-status offline";

            }

        }

    }

    if (this.elements.bmsVoltDiff) {

        const diff = hasOnlinePack ? (maxV - minV).toFixed(3) : "0.000";

        this.elements.bmsVoltDiff.textContent = `${diff} V`;

    }

};

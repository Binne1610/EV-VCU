/******************************************************************************
 * dashboard.js
 *
 * Dashboard UI Controller
 * Update HTML from DataStore only.
 ******************************************************************************/

const Dashboard = {

    elements: {},

    initialized: false

};

/******************************************************************************
 * Cache DOM Elements
 ******************************************************************************/

Dashboard.cacheDOM = function () {

    this.elements = {

        /* Sidebar */
        wifiStatus: document.getElementById("wifiStatus"),
        canStatus: document.getElementById("canStatus"),
        wifiDot: document.getElementById("wifiDot"),
        canDot: document.getElementById("canDot"),

        /* Status Cards / Overview */
        ovRPM: document.getElementById("ovRPM"),
        ovVoltage: document.getElementById("ovVoltage"),
        ovBatCurrent: document.getElementById("ovBatCurrent"),
        ovBatPower: document.getElementById("ovBatPower"),
        ovMotorTemp: document.getElementById("ovMotorTemp"),
        
        ovCurrent: document.getElementById("ovCurrent"),
        ovMotPower: document.getElementById("ovMotPower"),
        ovMotTemp: document.getElementById("ovMotTemp"),
        
        ovDuty: document.getElementById("ovDuty"),
        ovDutyGaugeText: document.getElementById("ovDutyGaugeText"),
        ovThrottleVolt: document.getElementById("ovThrottleVolt"),
        ovMosTempCard: document.getElementById("ovMosTempCard"),
        
        ovSysController: document.getElementById("ovSysController"),
        ovSysMotor: document.getElementById("ovSysMotor"),
        ovSysFault: document.getElementById("ovSysFault"),
        ovSysCan: document.getElementById("ovSysCan"),

        ovBatCardPill: document.getElementById("ovBatCardPill"),
        ovMotCardPill: document.getElementById("ovMotCardPill"),
        ovCtrlCardPill: document.getElementById("ovCtrlCardPill"),

        /* Mobile HUD Elements */
        hudRpmVal: document.getElementById("hudRpmVal"),
        hudStatePill: document.getElementById("hudStatePill"),
        hudBatteryVal: document.getElementById("hudBatteryVal"),
        hudDutyVal: document.getElementById("hudDutyVal"),
        hudMotorTempVal: document.getElementById("hudMotorTempVal"),
        hudConnDot: document.getElementById("hudConnDot"),
        hudConnText: document.getElementById("hudConnText"),
        hudArcActive: document.getElementById("hudArcActive"),
        hudArcKnob: document.getElementById("hudArcKnob"),

        /* Indicators */
        indForward: document.getElementById("indForward"),
        indReverse: document.getElementById("indReverse"),
        btnBrake: document.getElementById("btnBrake"),
        
        /* Motor Control */
        btnEnable: document.getElementById("btnEnable"),
        btnDisable: document.getElementById("btnDisable")
    };

};

/******************************************************************************
 * Initialize Dashboard
 ******************************************************************************/

Dashboard.init = function () {

    if (this.initialized)

        return;

    this.cacheDOM();

    this.subscribe();

    this.initialized = true;

    console.log("Dashboard Initialized");

}

/******************************************************************************
 * Dashboard Subscribe
 ******************************************************************************/

Dashboard.subscribe = function () {

    DataStore.subscribe(

        this.update.bind(this)

    );

}

/******************************************************************************
 * Update Dashboard
 ******************************************************************************/

Dashboard.update = function (state) {

    /* ===============================
       Overview Tab Cards
    ================================ */

    if (this.elements.ovRPM) this.elements.ovRPM.textContent = state.motor.rpm.toFixed(0);

    if (this.elements.ovVoltage) this.elements.ovVoltage.textContent = state.battery.voltage.toFixed(1);
    if (this.elements.ovBatCurrent) this.elements.ovBatCurrent.textContent = state.battery.current.toFixed(1) + " A";
    if (this.elements.ovBatPower) this.elements.ovBatPower.textContent = (state.battery.voltage * state.battery.current).toFixed(1) + " W";
    if (this.elements.ovMotorTemp) this.elements.ovMotorTemp.textContent = state.temperature.motor.toFixed(1) + " °C";

    if (this.elements.ovCurrent) this.elements.ovCurrent.textContent = state.motor.motorCurrent.toFixed(1) + " A";
    if (this.elements.ovMotPower) this.elements.ovMotPower.textContent = state.motor.power.toFixed(1) + " W";
    if (this.elements.ovMotTemp) this.elements.ovMotTemp.textContent = state.temperature.motor.toFixed(1) + " °C";

    if (this.elements.ovDuty) this.elements.ovDuty.textContent = state.motor.duty.toFixed(1);
    if (this.elements.ovDutyGaugeText) this.elements.ovDutyGaugeText.textContent = state.motor.duty.toFixed(1) + "%";
    
    if (this.elements.ovThrottleVolt) this.elements.ovThrottleVolt.textContent = (state.motor.throttle || 0).toFixed(2) + " V";
    
    if (this.elements.ovCtrlTemp) this.elements.ovCtrlTemp.textContent = state.temperature.mos.toFixed(1) + " °C";
    if (this.elements.ovMosTempCard) this.elements.ovMosTempCard.textContent = state.temperature.mos.toFixed(1) + " °C";

    /* ===============================
       System Status & Card Badges
    ================================ */

    const isCanActive = Boolean(state.can && state.can.connected);
    const hasFault = Boolean(state.fault && state.fault.text && state.fault.text !== "NONE");
    const isRunning = isCanActive && Math.abs(state.motor ? state.motor.rpm : 0) > 10;

    /* ===============================
       Mobile HUD Update
    ================================ */
    if (this.elements.hudRpmVal) this.elements.hudRpmVal.textContent = state.motor.rpm.toFixed(0);
    
    if (this.elements.hudStatePill) {
        if (!isCanActive) {
            this.elements.hudStatePill.textContent = "Offline";
            this.elements.hudStatePill.style.background = "rgba(239, 68, 68, 0.2)";
            this.elements.hudStatePill.style.color = "#ef4444";
        } else if (hasFault) {
            this.elements.hudStatePill.textContent = "Fault";
            this.elements.hudStatePill.style.background = "rgba(239, 68, 68, 0.2)";
            this.elements.hudStatePill.style.color = "#ef4444";
        } else if (isRunning) {
            this.elements.hudStatePill.textContent = "Running";
            this.elements.hudStatePill.style.background = "rgba(16, 185, 129, 0.2)";
            this.elements.hudStatePill.style.color = "#10b981";
        } else {
            this.elements.hudStatePill.textContent = "Idle";
            this.elements.hudStatePill.style.background = "rgba(56, 189, 248, 0.2)";
            this.elements.hudStatePill.style.color = "#38bdf8";
        }
    }
    
    if (this.elements.hudBatteryVal) {
        const soc = (state.bms && state.bms.soc !== undefined && state.bms.soc !== null) ? state.bms.soc.toFixed(0) : "0";
        this.elements.hudBatteryVal.textContent = soc + "%";
    }
    
    if (this.elements.hudDutyVal) this.elements.hudDutyVal.textContent = state.motor.duty.toFixed(1) + "%";
    if (this.elements.hudMotorTempVal) this.elements.hudMotorTempVal.textContent = state.temperature.motor.toFixed(1) + " °C";
    
    if (this.elements.hudConnDot && this.elements.hudConnText) {
        this.elements.hudConnDot.className = "status-dot " + (isCanActive ? "online" : "offline");
        this.elements.hudConnText.textContent = isCanActive ? "Connected" : "Disconnected";
    }

    if (this.elements.hudArcActive && this.elements.hudArcKnob) {
        // Calculate arc for RPM. Assuming max RPM is 5000 for display
        const maxRpm = 5000;
        const rpm = Math.min(Math.abs(state.motor.rpm), maxRpm);
        const percent = rpm / maxRpm;
        const maxDashoffset = 320;
        const offset = maxDashoffset - (percent * maxDashoffset);
        this.elements.hudArcActive.style.strokeDashoffset = offset;
    }

    /* --- Controller --- */
    if (this.elements.ovSysController) {
        this.elements.ovSysController.textContent = isCanActive ? "Online" : "Offline";
        this.elements.ovSysController.className = "ov-sys-val " + (isCanActive ? "success" : "danger");
    }
    if (this.elements.ovCtrlCardPill) {
        this.elements.ovCtrlCardPill.textContent = isCanActive ? (hasFault ? "Fault" : "Normal") : "Offline";
        this.elements.ovCtrlCardPill.style.background = isCanActive ? (hasFault ? "rgba(239, 68, 68, 0.2)" : "rgba(168, 85, 247, 0.2)") : "rgba(239, 68, 68, 0.2)";
        this.elements.ovCtrlCardPill.style.color = isCanActive ? (hasFault ? "#ef4444" : "#a855f7") : "#ef4444";
    }

    /* --- Motor --- */
    if (this.elements.ovSysMotor) {
        if (!isCanActive) {
            this.elements.ovSysMotor.textContent = "Offline";
            this.elements.ovSysMotor.className = "ov-sys-val danger";
        } else if (hasFault) {
            this.elements.ovSysMotor.textContent = "Fault";
            this.elements.ovSysMotor.className = "ov-sys-val danger";
        } else if (isRunning) {
            this.elements.ovSysMotor.textContent = "Running";
            this.elements.ovSysMotor.className = "ov-sys-val success";
        } else {
            this.elements.ovSysMotor.textContent = "Idle";
            this.elements.ovSysMotor.className = "ov-sys-val normal";
        }
    }
    if (this.elements.ovMotCardPill) {
        if (!isCanActive) {
            this.elements.ovMotCardPill.textContent = "Offline";
            this.elements.ovMotCardPill.style.background = "rgba(239, 68, 68, 0.2)";
            this.elements.ovMotCardPill.style.color = "#ef4444";
        } else if (hasFault) {
            this.elements.ovMotCardPill.textContent = "Fault";
            this.elements.ovMotCardPill.style.background = "rgba(239, 68, 68, 0.2)";
            this.elements.ovMotCardPill.style.color = "#ef4444";
        } else if (isRunning) {
            this.elements.ovMotCardPill.textContent = "Running";
            this.elements.ovMotCardPill.style.background = "rgba(59, 130, 246, 0.2)";
            this.elements.ovMotCardPill.style.color = "#3b82f6";
        } else {
            this.elements.ovMotCardPill.textContent = "Idle";
            this.elements.ovMotCardPill.style.background = "rgba(56, 189, 248, 0.2)";
            this.elements.ovMotCardPill.style.color = "#38bdf8";
        }
    }

    /* --- Battery --- */
    if (this.elements.ovBatCardPill) {
        const isBmsConnected = Boolean(state.bms && state.bms.connected);
        if (!isCanActive && !isBmsConnected) {
            this.elements.ovBatCardPill.textContent = "Offline";
            this.elements.ovBatCardPill.style.background = "rgba(239, 68, 68, 0.2)";
            this.elements.ovBatCardPill.style.color = "#ef4444";
        } else {
            this.elements.ovBatCardPill.textContent = "Normal";
            this.elements.ovBatCardPill.style.background = "rgba(16, 185, 129, 0.2)";
            this.elements.ovBatCardPill.style.color = "#10b981";
        }
    }

    /* --- CAN Bus --- */
    if (this.elements.ovSysCan) {
        this.elements.ovSysCan.textContent = isCanActive ? "Active" : "Offline";
        this.elements.ovSysCan.className = "ov-sys-val " + (isCanActive ? "success" : "danger");
    }

    /* --- Fault --- */
    if (this.elements.ovSysFault) {
        if (!isCanActive) {
            this.elements.ovSysFault.textContent = "Offline";
            this.elements.ovSysFault.title = "CAN Bus disconnected";
            this.elements.ovSysFault.className = "ov-sys-val danger";
        } else {
            const rawFault = (state.fault && state.fault.text) ? state.fault.text : "NONE";
            if (rawFault === "NONE") {
                this.elements.ovSysFault.textContent = "None";
                this.elements.ovSysFault.title = "No faults detected";
                this.elements.ovSysFault.className = "ov-sys-val success";
            } else {
                let cleanFault = rawFault.replace(/^FAULT_CODE_/, "").replace(/_/g, " ");
                this.elements.ovSysFault.textContent = cleanFault;
                this.elements.ovSysFault.title = rawFault;
                this.elements.ovSysFault.className = "ov-sys-val danger fault-badge";
            }
        }
    }

    /* ===============================
       Indicators
    ================================ */
    if (this.elements.indForward && this.elements.indReverse) {
        const isReverse = (state.motor.reverse === true || state.motor.reverse === "true");
        if (isReverse) {
            this.elements.indReverse.classList.add("active");
            this.elements.indForward.classList.remove("active");
        } else {
            this.elements.indForward.classList.add("active");
            this.elements.indReverse.classList.remove("active");
        }
    }

    if (this.elements.btnBrake) {
        if (state.motor.brake === true || state.motor.brake === "true") {
            this.elements.btnBrake.classList.add("active-brake");
            this.elements.btnBrake.style.background = "#ef4444"; // Red
            this.elements.btnBrake.style.color = "#fff";
        } else {
            this.elements.btnBrake.classList.remove("active-brake");
            this.elements.btnBrake.style.background = ""; 
            this.elements.btnBrake.style.color = "";
        }
    }

    if (this.elements.btnEnable && this.elements.btnDisable) {
        const isVirtual = (state.motor.virtualMode === true || state.motor.virtualMode === "true");
        if (isVirtual) {
            this.elements.btnEnable.classList.add("active");
            this.elements.btnDisable.classList.remove("active");
        } else {
            this.elements.btnEnable.classList.remove("active");
            this.elements.btnDisable.classList.add("active");
        }
    }

    /* ===============================
       Drive Mode Status
    ================================ */
    if (state.motor.driveMode !== undefined) {
        const mode = state.motor.driveMode;
        const modeBtns = document.querySelectorAll(".mode-btn");
        modeBtns.forEach(btn => {
            if (parseInt(btn.getAttribute("data-mode")) === mode) {
                btn.classList.add("active");
                if(mode === 0) {
                    btn.style.background = "#22c55e"; // Eco green
                } else if (mode === 1) {
                    btn.style.background = "#3b82f6"; // Normal blue
                } else if (mode === 2) {
                    btn.style.background = "#ef4444"; // Sport red
                }
            } else {
                btn.classList.remove("active");
                btn.style.background = "#0f172a"; // Inactive
            }
        });
    }

    /* ===============================
       WiFi / WebSocket Status
    ================================ */

    const isWsConnected = Boolean(state && state.system && state.system.websocket);
    if (typeof UI !== "undefined" && typeof UI.updateConnection === "function") {
        UI.updateConnection(isWsConnected);
    }


    /* ===============================
       CAN Status
    ================================ */

    if (this.elements.canStatus) {

        if (state.can.connected) {

            this.elements.canStatus.textContent = "Online";
            this.elements.canStatus.style.color = "#00d26a";

        }
        else {

            this.elements.canStatus.textContent = "Offline";
            this.elements.canStatus.style.color = "#ff5555";

        }

    }

    if (this.elements.canDot) {

        this.elements.canDot.classList.toggle(
            "online",
            state.can.connected
        );

        this.elements.canDot.classList.toggle(
            "offline",
            !state.can.connected
        );

    }


    /* ===============================
       Fault Color
    ================================ */

    if (this.elements.fault) {

        if (state.fault.text === "NONE") {

            this.elements.fault.style.color = "#00d26a";

        }
        else {

            this.elements.fault.style.color = "#ff4444";

        }

    }

};

/******************************************************************************
 * Dashboard Clear
 ******************************************************************************/

Dashboard.clear = function () {

    if (this.elements.power) this.elements.power.textContent = "0 W";

    if (this.elements.voltage) this.elements.voltage.textContent = "0 V";

    if (this.elements.current) this.elements.current.textContent = "0 A";

    if (this.elements.rpm) this.elements.rpm.textContent = "0";

    if (this.elements.temperature) this.elements.temperature.textContent = "0 °C";

    if (this.elements.duty) this.elements.duty.textContent = "0 %";

    if (this.elements.fault) this.elements.fault.textContent = "NONE";

}

// /******************************************************************************
//  * Dashboard Ready
//  ******************************************************************************/

// console.log("Dashboard Initialized");
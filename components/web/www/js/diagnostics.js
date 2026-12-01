/******************************************************************************
 * diagnostics.js
 *
 * Diagnostics UI Controller - Engineering Dashboard Mode
 ******************************************************************************/

const Diagnostics = {
    elements: {},
    initialized: false,
    latchedFaults: [], // Store faults so they don't disappear instantly
    historyFaults: [], // Permanent history
    
    // VESC Fault Code Database
    faultDB: [
        { id: 0, name: "NONE", type: "INFO", meaning: "No active fault", details: ["System is operating normally.", "No action required."] },
        { id: 1, name: "OVER_VOLTAGE", type: "HW", meaning: "DC bus voltage exceeded max threshold", details: ["Check battery voltage, it might be fully charged and regenerative braking pushed it over the limit.", "Verify 'Max Input Voltage' setting in VESC Tool.", "Check if battery BMS is disconnecting during regen."] },
        { id: 2, name: "UNDER_VOLTAGE", type: "HW", meaning: "DC bus voltage dropped below cutoff", details: ["Battery is depleted. Please recharge.", "Check 'Min Input Voltage' (Battery Cutoff) setting.", "Inspect battery connections for high resistance or loose wires."] },
        { id: 3, name: "DRV", type: "HW", meaning: "Gate-driver chip (DRV83xx) reported a hardware fault", details: ["Critical Hardware Fault: Gate driver error.", "Check for shorted MOSFETs.", "Check motor phase wires for shorts.", "May require hardware repair if the error persists."] },
        { id: 4, name: "ABS_OVER_CURRENT", type: "HW", meaning: "Instantaneous current exceeded Absolute Maximum Current", details: ["Motor might be stalled or shorted.", "Check phase wire insulation.", "Increase Absolute Max Current in settings if hardware supports it."] },
        { id: 5, name: "OVER_TEMP_FET", type: "HW", meaning: "MOSFET/FET temperature exceeded threshold", details: ["Controller MOSFETs are overheating.", "Reduce continuous current limit.", "Improve cooling/airflow around the controller."] },
        { id: 6, name: "OVER_TEMP_MOTOR", type: "HW", meaning: "Motor temperature (NTC) exceeded threshold", details: ["Motor is overheating.", "Reduce motor current limit.", "Check if motor is overloaded or stalled.", "Verify motor temperature sensor configuration."] },
        { id: 7, name: "GATE_DRIVER_OVER_VOLTAGE", type: "HW", meaning: "Gate driver supply voltage too high", details: ["Internal 12V/5V buck converter issue.", "Check hardware power supply circuit."] },
        { id: 8, name: "GATE_DRIVER_UNDER_VOLTAGE", type: "HW", meaning: "Gate driver supply voltage too low", details: ["Internal 12V/5V buck converter issue.", "Check for shorts on the 5V/3.3V rail."] },
        { id: 9, name: "MCU_UNDER_VOLTAGE", type: "HW", meaning: "MCU supply voltage too low", details: ["3.3V rail dropped below safe threshold.", "Possible short circuit on 3.3V external accessories."] },
        { id: 10, name: "BOOTING_FROM_WATCHDOG_RESET", type: "INFO", meaning: "MCU restarted due to Watchdog Timer", details: ["Firmware crashed or froze, causing a watchdog reset.", "Check for firmware bugs or electrical noise on CAN/USB lines."] },
        { id: 11, name: "ENCODER_SPI", type: "SENSOR", meaning: "SPI communication error with encoder", details: ["Check wiring to SPI encoder.", "Verify SPI interference or loose connectors."] },
        { id: 12, name: "ENCODER_SINCOS_BELOW_MIN_AMPLITUDE", type: "SENSOR", meaning: "SIN/COS encoder signal amplitude too low", details: ["Check encoder magnet distance.", "Inspect analog wiring for SIN/COS encoder."] },
        { id: 13, name: "ENCODER_SINCOS_ABOVE_MAX_AMPLITUDE", type: "SENSOR", meaning: "SIN/COS encoder signal amplitude too high", details: ["Check encoder magnet distance.", "Check for electrical noise on analog lines."] },
        { id: 14, name: "FLASH_CORRUPTION", type: "HW", meaning: "Flash memory corruption detected", details: ["App configuration or firmware is corrupted.", "Reflash firmware using VESC Tool."] },
        { id: 15, name: "HIGH_OFFSET_CURRENT_SENSOR_1", type: "SENSOR", meaning: "Current sensor 1 offset too high", details: ["Hardware issue with current shunt amplifier 1.", "May require controller replacement."] },
        { id: 16, name: "HIGH_OFFSET_CURRENT_SENSOR_2", type: "SENSOR", meaning: "Current sensor 2 offset too high", details: ["Hardware issue with current shunt amplifier 2.", "May require controller replacement."] },
        { id: 17, name: "HIGH_OFFSET_CURRENT_SENSOR_3", type: "SENSOR", meaning: "Current sensor 3 offset too high", details: ["Hardware issue with current shunt amplifier 3.", "May require controller replacement."] },
        { id: 18, name: "UNBALANCED_CURRENTS", type: "HW", meaning: "Currents on phases are unbalanced", details: ["Check motor phase connections.", "Possible damaged MOSFET or current sensor."] },
        { id: 100, name: "BMS_OVER_VOLTAGE", source: "BMS", type: "HW", meaning: "BMS reported Over Voltage", details: ["Battery voltage exceeded safe limits."] },
        { id: 101, name: "BMS_UNDER_VOLTAGE", source: "BMS", type: "HW", meaning: "BMS reported Under Voltage", details: ["Battery voltage dropped below safe limits."] },
        { id: 102, name: "BMS_OVER_TEMP", source: "BMS", type: "HW", meaning: "BMS reported Over Temperature", details: ["Battery temperature exceeded safe limits."] },
        { id: 103, name: "BMS_OVER_CURRENT", source: "BMS", type: "HW", meaning: "BMS reported Over Current", details: ["Battery current exceeded safe limits."] },
        { id: 104, name: "BMS_SLAVE_LOST", source: "BMS", type: "HW", meaning: "BMS lost communication with a slave", details: ["Check slave BMS wiring."] },
        { id: 105, name: "BMS_RELAY_OPEN", source: "BMS", type: "INFO", meaning: "BMS main relay is open", details: ["Relay opened, possibly due to a fault or manual command."] },
        { id: 106, name: "BMS_INTERNAL_ERROR", source: "BMS", type: "HW", meaning: "BMS reported an internal error", details: ["Internal BMS fault detected."] }
    ]
};

Diagnostics.cacheDOM = function () {
    this.elements = {
        activeFaultsList: document.getElementById("activeFaultsList"),
        activeFaultCount: document.getElementById("activeFaultCount"),
        referenceFaultsList: document.getElementById("referenceFaultsList"),
        diagSearchInput: document.getElementById("diagSearchInput"),
        diagDetailsContent: document.getElementById("diagDetailsContent"),
        faultHistoryList: document.getElementById("faultHistoryList"),
        btnClearFaultHistory: document.getElementById("btnClearFaultHistory")
    };
};

Diagnostics.getFaultByName = function(name) {
    return this.faultDB.find(f => f.name === name) || { 
        id: "?", name: name, type: "HW", meaning: "Unknown fault", details: ["No information available for this fault code."] 
    };
};

Diagnostics.renderReferenceTable = function(filterText = "") {
    if (!this.elements.referenceFaultsList) return;
    
    this.elements.referenceFaultsList.innerHTML = "";
    
    const lowerFilter = filterText.toLowerCase();
    const filtered = this.faultDB.filter(f => 
        f.name.toLowerCase().includes(lowerFilter) || 
        f.meaning.toLowerCase().includes(lowerFilter)
    );
    
    filtered.forEach(fault => {
        const tr = document.createElement("tr");
        
        let typeClass = "badge-type-info";
        if (fault.type === "HW") typeClass = "badge-type-hw";
        if (fault.type === "SENSOR") typeClass = "badge-type-sensor";
        
        tr.innerHTML = `
            <td>${fault.id}</td>
            <td style="font-weight: 500;">${fault.name}</td>
            <td>${fault.meaning}</td>
            <td><span class="badge ${typeClass}">${fault.type}</span></td>
        `;
        
        tr.addEventListener("click", () => {
            // Remove selection from all
            Array.from(this.elements.referenceFaultsList.querySelectorAll("tr")).forEach(el => el.classList.remove("selected"));
            tr.classList.add("selected");
            this.showDetails(fault);
        });
        
        this.elements.referenceFaultsList.appendChild(tr);
    });
};

Diagnostics.showDetails = function(fault) {
    if (!this.elements.diagDetailsContent) return;
    
    let typeClass = "badge-type-info";
    if (fault.type === "HW") typeClass = "badge-type-hw";
    if (fault.type === "SENSOR") typeClass = "badge-type-sensor";
    
    let detailsHtml = fault.details.map(d => `<li>${d}</li>`).join("");
    
    this.elements.diagDetailsContent.innerHTML = `
        <div class="diag-details-view">
            <div>
                <h4>${fault.name}</h4>
                <div style="margin-top: 10px;">
                    <span class="badge badge-source" style="margin-right: 10px;">${fault.source || "VESC"}</span>
                    <span class="badge ${typeClass}">TYPE: ${fault.type}</span>
                </div>
            </div>
            
            <div class="diag-details-section">
                <h5>Meaning</h5>
                <p>${fault.meaning}</p>
            </div>
            
            <div class="diag-details-section" style="border-left-color: var(--primary-color, #ffaa00);">
                <h5>Troubleshooting Guide</h5>
                <ul>
                    ${detailsHtml}
                </ul>
            </div>
            
            <div style="margin-top: 20px;">
                <button class="btn btn-warning" id="btnResetDiagFault">Reset Faults (Clear)</button>
            </div>
        </div>
    `;
    
    document.getElementById("btnResetDiagFault").addEventListener("click", () => {
        // Clear latched faults in UI
        this.latchedFaults = [];
        this.renderLatchedFaults();
        
        if (typeof API !== 'undefined' && API.motor) {
            API.motor.clearFaults();
        }
    });
};

Diagnostics.renderLatchedFaults = function() {
    if (!this.elements.activeFaultsList) return;
    
    this.elements.activeFaultsList.innerHTML = "";
    
    if (this.latchedFaults.length === 0) {
        this.elements.activeFaultCount.textContent = "0";
        this.elements.activeFaultsList.innerHTML = `
            <tr>
                <td colspan="4" class="text-center" style="padding: 20px; color: var(--text-muted);">
                    <span class="status-dot green"></span> No active faults
                </td>
            </tr>
        `;
    } else {
        this.elements.activeFaultCount.textContent = this.latchedFaults.length.toString();
        
        this.latchedFaults.forEach(faultData => {
            const fault = this.getFaultByName(faultData.name);
            const tr = document.createElement("tr");
            tr.style.cursor = "pointer";
            tr.innerHTML = `
                <td style="width: 40px; text-align: center;"><span class="status-dot red"></span></td>
                <td style="width: 100px;"><span class="badge badge-source">${fault.source || "VESC"}</span></td>
                <td><span style="font-weight: 600; color: #ff3b30;">${faultData.name}</span></td>
                <td style="text-align: right; width: 150px;">
                    <span class="badge badge-status-confirmed" style="margin-right: 15px;">LATCHED</span>
                    <span style="color: var(--text-muted); font-family: monospace;">${faultData.time}</span>
                </td>
            `;
            
            tr.addEventListener("click", () => {
                this.showDetails(fault);
            });
            
            this.elements.activeFaultsList.appendChild(tr);
        });
    }
};

Diagnostics.renderFaultHistory = function() {
    if (!this.elements.faultHistoryList) return;
    
    this.elements.faultHistoryList.innerHTML = "";
    
    if (this.historyFaults.length === 0) {
        this.elements.faultHistoryList.innerHTML = `
            <tr>
                <td colspan="3" class="text-center" style="padding: 20px; color: var(--text-muted);">
                    No faults recorded yet.
                </td>
            </tr>
        `;
    } else {
        // Render in reverse chronological order
        [...this.historyFaults].reverse().forEach(faultData => {
            const fault = this.getFaultByName(faultData.name);
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td style="color: var(--text-muted); font-family: monospace;">${faultData.time}</td>
                <td><span class="badge badge-source">${fault.id}</span></td>
                <td><span style="font-weight: 600; color: #ff3b30;">${faultData.name}</span></td>
            `;
            
            tr.addEventListener("click", () => {
                this.showDetails(fault);
            });
            
            this.elements.faultHistoryList.appendChild(tr);
        });
    }
};

Diagnostics.updateActiveFaults = function(state) {
    if (state.type !== "telemetry") {
        return;
    }

    const faultsToLatch = [];

    if (state.fault && state.fault.text && state.fault.text !== "NONE") {
        faultsToLatch.push(state.fault.text);
    }
    
    if (state.bms && state.bms.flags) {
        if (state.bms.flags & 0x01) faultsToLatch.push("BMS_OVER_VOLTAGE");
        if (state.bms.flags & 0x02) faultsToLatch.push("BMS_UNDER_VOLTAGE");
        if (state.bms.flags & 0x04) faultsToLatch.push("BMS_OVER_TEMP");
        if (state.bms.flags & 0x08) faultsToLatch.push("BMS_OVER_CURRENT");
        if (state.bms.flags & 0x10) faultsToLatch.push("BMS_SLAVE_LOST");
        if (state.bms.flags & 0x20) faultsToLatch.push("BMS_RELAY_OPEN");
        if (state.bms.flags & 0x80) faultsToLatch.push("BMS_INTERNAL_ERROR");
    }

    let changed = false;

    faultsToLatch.forEach(faultName => {
        const exists = this.latchedFaults.find(f => f.name === faultName);
        if (!exists) {
            const now = new Date();
            const timeStr = String(now.getHours()).padStart(2, '0') + ":" + 
                           String(now.getMinutes()).padStart(2, '0') + ":" + 
                           String(now.getSeconds()).padStart(2, '0');
                           
            this.latchedFaults.push({ name: faultName, time: timeStr });
            
            // Add to history and save
            this.historyFaults.push({ name: faultName, time: timeStr });
            if (this.historyFaults.length > 50) this.historyFaults.shift(); // Keep last 50
            
            changed = true;
        }
    });

    if (changed) {
        this.renderLatchedFaults();
        localStorage.setItem("faultHistory", JSON.stringify(this.historyFaults));
        this.renderFaultHistory();
    } else if (this.latchedFaults.length === 0) {
        // Just make sure it says no faults if list is empty
        this.renderLatchedFaults();
    }
};

Diagnostics.bindEvents = function () {
    if (this.elements.diagSearchInput) {
        this.elements.diagSearchInput.addEventListener("input", (e) => {
            this.renderReferenceTable(e.target.value);
        });
    }
};

Diagnostics.init = function () {
    if (this.initialized) return;
    this.cacheDOM();
    this.bindEvents();
    
    // Load history
    try {
        const stored = localStorage.getItem("faultHistory");
        if (stored) this.historyFaults = JSON.parse(stored);
    } catch (e) {}
    
    if (this.elements.btnClearFaultHistory) {
        this.elements.btnClearFaultHistory.addEventListener("click", () => {
            this.historyFaults = [];
            localStorage.removeItem("faultHistory");
            this.renderFaultHistory();
        });
    }
    
    this.renderReferenceTable();
    this.renderFaultHistory();
    
    DataStore.subscribe(this.updateActiveFaults.bind(this));
    
    this.initialized = true;
    console.log("Diagnostics Initialized");
};

window.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => Diagnostics.init(), 500);
});

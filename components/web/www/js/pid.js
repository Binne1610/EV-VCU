/******************************************************************************
 * pid.js
 *
 * PID Tuning Module
 ******************************************************************************/

const PIDTuner = {

    initialized: false

};

/******************************************************************************
 * Initialize PID Tuner
 ******************************************************************************/

PIDTuner.init = function () {

    if (this.initialized) return;

    this.cacheDOM();

    this.bindEvents();

    this.initialized = true;

    console.log("PID Tuner Initialized");

};

/******************************************************************************
 * Cache DOM Elements
 ******************************************************************************/

PIDTuner.cacheDOM = function () {

    this.elements = {
        kpInput: document.getElementById("kpInput"),
        kiInput: document.getElementById("kiInput"),
        kdInput: document.getElementById("kdInput"),
        btnWritePID: document.getElementById("btnWritePID"),
        btnReadPID: document.getElementById("btnReadPID"),
        btnResetPID: document.getElementById("btnResetPID")
    };

};

/******************************************************************************
 * Bind Events
 ******************************************************************************/

PIDTuner.bindEvents = function () {

    if (this.elements.btnWritePID) {
        this.elements.btnWritePID.onclick = () => this.writePID();
    }

    if (this.elements.btnReadPID) {
        this.elements.btnReadPID.onclick = () => this.readPID();
    }

    if (this.elements.btnResetPID) {
        this.elements.btnResetPID.onclick = () => this.resetPID();
    }

};

/******************************************************************************
 * Read PID Values
 ******************************************************************************/

PIDTuner.readPID = function () {

    console.log("Reading PID values...");

    WebSocketManager.send({
        type: MessageType.PID,
        action: "read"
    });

};

/******************************************************************************
 * Write PID Values
 ******************************************************************************/

PIDTuner.writePID = function () {

    const kp = parseFloat(this.elements.kpInput?.value || 0);
    const ki = parseFloat(this.elements.kiInput?.value || 0);
    const kd = parseFloat(this.elements.kdInput?.value || 0);

    console.log("Writing PID values:", { kp, ki, kd });

    WebSocketManager.send({
        type: MessageType.PID,
        action: "write",
        kp: kp,
        ki: ki,
        kd: kd
    });

};

/******************************************************************************
 * Reset PID Values
 ******************************************************************************/

PIDTuner.resetPID = function () {

    console.log("Resetting PID values to default...");

    this.elements.kpInput.value = 0.01;
    this.elements.kiInput.value = 0.01;
    this.elements.kdInput.value = 0.01;

};

/******************************************************************************
 * Update Display
 ******************************************************************************/

PIDTuner.update = function (kp, ki, kd) {

    if (this.elements.kpInput) this.elements.kpInput.value = kp.toFixed(4);
    if (this.elements.kiInput) this.elements.kiInput.value = ki.toFixed(4);
    if (this.elements.kdInput) this.elements.kdInput.value = kd.toFixed(4);

};

// Initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => PIDTuner.init());
} else {
    PIDTuner.init();
}

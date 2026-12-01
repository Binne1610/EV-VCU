/******************************************************************************
 *
 * gauge.js
 *
 * Vẽ đồng hồ tròn (speedometer style) bằng Canvas 2D,
 * kiểu giống RT Data trong VESC Tool / mobile app.
 *
 ******************************************************************************/

/******************************************************************************
 * Class Gauge
 * Vẽ 1 đồng hồ tròn trên 1 canvas cụ thể.
 ******************************************************************************/

class Gauge {

    constructor(canvas, options = {}) {

        this.canvas = canvas;

        this.ctx = canvas.getContext("2d");

        this.min = options.min ?? 0;

        this.max = options.max ?? 100;

        this.value = options.value ?? 0;

        this.color = options.color ?? "#ff6b00";

        this.gradientColors = options.gradientColors || [];

        /* Góc quét kiểu speedometer cổ điển:
           bắt đầu -225°, kết thúc 45° (tổng 270°) */

        this.startAngle = (135 * Math.PI) / 180;

        this.endAngle = (405 * Math.PI) / 180;

    }

    /**************************************************************************
     * Set Value
     **************************************************************************/

    setValue(value) {

        if (!Number.isFinite(value)) {
            value = 0;
        }

        this.value = Math.max(

            this.min,

            Math.min(this.max, value)

        );

        this.draw();

    }

    /**************************************************************************
     * Resize (đo lại kích thước canvas theo CSS + devicePixelRatio
     * để nét vẽ luôn sắc, không bị mờ trên màn hình Retina/HiDPI)
     **************************************************************************/

    resize() {

        const dpr = window.devicePixelRatio || 1;

        const rect = this.canvas.getBoundingClientRect();

        if (rect.width === 0 || rect.height === 0) {
            return;
        }

        this.canvas.width = rect.width * dpr;

        this.canvas.height = rect.height * dpr;

        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        this.width = rect.width;

        this.height = rect.height;

        this.draw();

    }

    /**************************************************************************
     * Draw
     **************************************************************************/

    draw() {
        const ctx = this.ctx;
        const w = this.width || this.canvas.clientWidth;
        const h = this.height || this.canvas.clientHeight;
        if (!w || !h) return;

        const cx = w / 2;
        const cy = h / 2 + 15; 
        const radius = Math.min(w, h) / 2 - 15;
        const trackWidth = 10;
        const totalAngle = this.endAngle - this.startAngle;

        ctx.clearRect(0, 0, w, h);

        let gradient;
        if (this.gradientColors && this.gradientColors.length > 0) {
            gradient = ctx.createLinearGradient(0, 0, w, 0);
            this.gradientColors.forEach((col, i) => {
                gradient.addColorStop(i / (this.gradientColors.length - 1), col);
            });
        } else {
            gradient = this.color;
        }

        /* ---------- Background Track ---------- */
        ctx.beginPath();
        ctx.arc(cx, cy, radius, this.startAngle, this.endAngle);
        ctx.strokeStyle = gradient; 
        ctx.lineWidth = trackWidth;
        ctx.lineCap = "round";
        ctx.globalAlpha = 0.15;
        ctx.stroke();

        /* ---------- Active Track with Glow ---------- */
        const pct = Math.max(0, Math.min(1, (this.value - this.min) / (this.max - this.min)));
        const needleAngle = this.startAngle + totalAngle * pct;
        
        ctx.globalAlpha = 1.0;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, this.startAngle, needleAngle);
        ctx.strokeStyle = gradient;
        ctx.lineWidth = trackWidth;
        ctx.lineCap = "round";
        ctx.shadowBlur = 15;
        ctx.shadowColor = this.color || "#0ea5e9";
        ctx.stroke();
        
        ctx.shadowBlur = 0;

        /* ---------- Ticks and Numbers ---------- */
        const majorTicks = 6; 
        const minorTicks = 5;  
        const tickStartRadius = radius - trackWidth / 2 - 6;
        const tickEndRadiusMajor = tickStartRadius - 6;
        const tickEndRadiusMinor = tickStartRadius - 3;
        
        const textRadius = radius - trackWidth / 2 - 28;

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "bold 11px sans-serif";
        ctx.fillStyle = "#94a3b8";

        for (let i = 0; i <= majorTicks; i++) {
            let t = i / majorTicks;
            let angle = this.startAngle + totalAngle * t;

            /* Major Tick */
            ctx.beginPath();
            ctx.moveTo(cx + tickStartRadius * Math.cos(angle), cy + tickStartRadius * Math.sin(angle));
            ctx.lineTo(cx + tickEndRadiusMajor * Math.cos(angle), cy + tickEndRadiusMajor * Math.sin(angle));
            ctx.strokeStyle = "#cbd5e1";
            ctx.lineWidth = 2;
            ctx.stroke();

            /* Number */
            let val = Math.round(this.min + (this.max - this.min) * t);
            ctx.fillText(val.toString(), cx + textRadius * Math.cos(angle), cy + textRadius * Math.sin(angle));

            /* Minor Ticks */
            if (i < majorTicks) {
                for (let j = 1; j < minorTicks; j++) {
                    let mt = t + (j / minorTicks) * (1 / majorTicks);
                    let mangle = this.startAngle + totalAngle * mt;
                    ctx.beginPath();
                    ctx.moveTo(cx + tickStartRadius * Math.cos(mangle), cy + tickStartRadius * Math.sin(mangle));
                    ctx.lineTo(cx + tickEndRadiusMinor * Math.cos(mangle), cy + tickEndRadiusMinor * Math.sin(mangle));
                    ctx.strokeStyle = "#475569";
                    ctx.lineWidth = 1;
                    ctx.stroke();
                }
            }
        }

        /* ---------- Needle ---------- */
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(needleAngle);

        ctx.shadowBlur = 20;
        ctx.shadowColor = this.color || "#0ea5e9";

        ctx.beginPath();
        ctx.moveTo(0, -2);
        ctx.lineTo(tickStartRadius + 4, -1);
        ctx.lineTo(tickStartRadius + 4, 1);
        ctx.lineTo(0, 2);
        ctx.fillStyle = this.color || "#0ea5e9";
        ctx.fill();

        ctx.restore();

    }

}

/******************************************************************************
 * GaugePanel
 * Quản lý toàn bộ các đồng hồ trên Dashboard: khởi tạo,
 * ẩn/hiện, nối dữ liệu thật từ DataStore.
 ******************************************************************************/

const GaugePanel = {

    gauges: {},

    initialized: false

};

/******************************************************************************
 * Cấu hình từng đồng hồ: path lấy dữ liệu trong MotorState,
 * khoảng min/max hiển thị, màu sắc riêng.
 ******************************************************************************/

GaugePanel.configs = {

    rpm: {

        canvasId: "gaugeRPM",

        valueId: "gaugeRPMValue",

        path: "motor.rpm",

        min: 0,

        max: 6000,

        color: "#00b4d8",

        gradientColors: ["#00b4d8", "#0077b6"],

        decimals: 0

    },

    voltage: {

        canvasId: "gaugeVoltage",

        valueId: "gaugeVoltageValue",

        path: "battery.voltage",

        min: 0,

        max: 60,

        color: "#38b000",

        gradientColors: ["#38b000", "#fadd00", "#d00000"],

        decimals: 1

    },

    current: {

        canvasId: "gaugeCurrent",

        valueId: "gaugeCurrentValue",

        path: "motor.motorCurrent",

        min: 0,

        max: 50,

        color: "#ffb703",

        gradientColors: ["#ffb703", "#fb8500", "#d00000"],

        decimals: 1

    },

    duty: {

        canvasId: "gaugeDuty",

        valueId: "gaugeDutyValue",

        path: "motor.duty",

        min: 0,

        max: 100,

        color: "#00f5d4",

        gradientColors: ["#00f5d4", "#00bbf9"],

        decimals: 1

    }

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

GaugePanel.init = function () {

    if (this.initialized)
        return;

    this.createGauges();

    this.bindDashTabs();

    this.bindResize();

    const qsMinVoltage = document.getElementById("qsMinVoltage");
    const gaugeMinVoltLabel = document.getElementById("gaugeMinVoltLabel");
    if (qsMinVoltage && gaugeMinVoltLabel) {
        qsMinVoltage.addEventListener("input", (e) => {
            gaugeMinVoltLabel.textContent = e.target.value + " V";
        });
    }

    const qsMaxVoltage = document.getElementById("qsMaxVoltage");
    const gaugeMaxVoltLabel = document.getElementById("gaugeMaxVoltLabel");
    if (qsMaxVoltage && gaugeMaxVoltLabel) {
        qsMaxVoltage.addEventListener("input", (e) => {
            gaugeMaxVoltLabel.textContent = e.target.value + " V";
        });
    }

    const qsCurrentLimit = document.getElementById("qsCurrentLimit");
    const gaugeCurrentLimitLabel = document.getElementById("gaugeCurrentLimitLabel");
    if (qsCurrentLimit && gaugeCurrentLimitLabel) {
        qsCurrentLimit.addEventListener("change", (e) => {
            gaugeCurrentLimitLabel.textContent = e.target.value;
        });
    }

    const qsRPMLimit = document.getElementById("qsRPMLimit");
    const gaugeTargetRPMLabel = document.getElementById("gaugeTargetRPMLabel");
    if (qsRPMLimit && gaugeTargetRPMLabel) {
        qsRPMLimit.addEventListener("change", (e) => {
            const val = e.target.value.replace(' RPM', '');
            gaugeTargetRPMLabel.innerHTML = `${val} <span style="color:#94a3b8;font-size:11px;font-weight:normal">RPM</span>`;
        });
    }

    const qsPWMFreq = document.getElementById("qsPWMFreq");
    const gaugePWMFreqLabel = document.getElementById("gaugePWMFreqLabel");
    if (qsPWMFreq && gaugePWMFreqLabel) {
        qsPWMFreq.addEventListener("change", (e) => {
            gaugePWMFreqLabel.textContent = e.target.value;
        });
    }

    if (typeof DataStore !== "undefined") {

        DataStore.subscribe(

            this.update.bind(this)

        );

    }

    this.initialized = true;

    console.log("GaugePanel Initialized");

};

/******************************************************************************
 * Create Gauges (1 lần duy nhất lúc khởi tạo)
 ******************************************************************************/

GaugePanel.createGauges = function () {

    Object.keys(this.configs).forEach(key => {

        const config = this.configs[key];

        const canvas = document.getElementById(config.canvasId);

        if (!canvas)
            return;

        const gauge = new Gauge(canvas, {

            min: config.min,

            max: config.max,

            color: config.color,

            gradientColors: config.gradientColors

        });

        this.gauges[key] = gauge;

    });

};

/******************************************************************************
 * Bind Toggle Button
 ******************************************************************************/

GaugePanel.bindDashTabs = function () {

    const tabOverview   = document.getElementById("tabOverview");
    const tabGauge      = document.getElementById("tabGaugeView");
    const tabMobile     = document.getElementById("tabMobileHud");
    const overviewView  = document.getElementById("overviewView");
    const gaugeView     = document.getElementById("gaugeView");
    const mobileHudView = document.getElementById("mobileHudView");
    const viewLabel     = document.getElementById("dashViewLabel");

    if (!tabOverview || !tabGauge) return;

    const switchTo = (view) => {
        tabOverview.classList.toggle("active", view === "overview");
        tabGauge.classList.toggle("active", view === "gauge");
        if (tabMobile) tabMobile.classList.toggle("active", view === "hud");

        if (overviewView)  overviewView.style.display  = (view === "overview") ? "" : "none";
        if (gaugeView)     gaugeView.style.display     = (view === "gauge")    ? "" : "none";
        if (mobileHudView) mobileHudView.style.display = (view === "hud")      ? "" : "none";

        if (viewLabel) {
            if (view === "gauge") viewLabel.textContent = "Gauge View";
            else if (view === "hud") viewLabel.textContent = "Mobile HUD";
            else viewLabel.textContent = "Overview";
        }

        localStorage.setItem("dashboardView", view);

        if (view === "gauge") {
            requestAnimationFrame(() =>
                requestAnimationFrame(() => this.resizeAll())
            );
        }
    };

    tabOverview.onclick = () => switchTo("overview");
    tabGauge.onclick    = () => switchTo("gauge");
    if (tabMobile) tabMobile.onclick = () => switchTo("hud");

    /* Restore saved view (defaulting to mobile view on small screens if not set) */
    let saved = localStorage.getItem("dashboardView");
    if (!saved && window.innerWidth <= 768) {
        saved = "hud";
    } else if (!saved) {
        saved = "overview";
    }
    switchTo(saved);

};

/******************************************************************************
 * Show Panel
 ******************************************************************************/

GaugePanel.show = function () {

    const panel = document.getElementById("gaugePanel");

    const btn = document.getElementById("btnToggleGauges");

    const groups = document.querySelector(".dashboard-groups");

    const control = document.querySelector("#dashboardPage .control-panel");

    if (panel) {

        panel.classList.add("active");

    }

    if (btn) {

        btn.classList.add("active");

        btn.title = "Ẩn đồng hồ";

    }

    /* Chế độ đồng hồ: chỉ hiện mỗi đồng hồ, ẩn hết
       Battery/Controller/Motor lẫn Control. */

    if (groups) {

        groups.style.display = "none";

    }

    if (control) {

        control.style.display = "none";

    }

    localStorage.setItem("gaugePanelVisible", "true");

    requestAnimationFrame(() => {

        requestAnimationFrame(() => {

            this.resizeAll();

        });

    });

};

/******************************************************************************
 * Hide Panel
 ******************************************************************************/

GaugePanel.hide = function () {

    const panel = document.getElementById("gaugePanel");

    const btn = document.getElementById("btnToggleGauges");

    const groups = document.querySelector(".dashboard-groups");

    const control = document.querySelector("#dashboardPage .control-panel");

    if (panel) {

        panel.classList.remove("active");

    }

    if (btn) {

        btn.classList.remove("active");

        btn.title = "Hiện đồng hồ";

    }

    if (groups) {

        groups.style.display = "";

    }

    if (control) {

        control.style.display = "";

    }

    localStorage.setItem("gaugePanelVisible", "false");

};

/******************************************************************************
 * Resize All Gauges
 ******************************************************************************/

GaugePanel.resizeAll = function () {

    Object.values(this.gauges).forEach(gauge => {

        gauge.resize();

    });

};

/******************************************************************************
 * Bind Window Resize
 ******************************************************************************/

GaugePanel.bindResize = function () {

    window.addEventListener("resize", () => {

        const panel = document.getElementById("gaugePanel");

        if (panel && panel.classList.contains("active")) {

            this.resizeAll();

        }

    });

};

/******************************************************************************
 * Update From DataStore (mỗi khi có dữ liệu mới)
 ******************************************************************************/

GaugePanel.update = function (state) {

    const panel = document.getElementById("gaugePanel");

    /* Không cần vẽ nếu panel đang ẩn -- tiết kiệm CPU */

    if (!panel || !panel.classList.contains("active"))
        return;

    Object.keys(this.configs).forEach(key => {

        const config = this.configs[key];

        const gauge = this.gauges[key];

        if (!gauge)
            return;

        const value = ObjectPath.get(state, config.path) || 0;

        gauge.setValue(value);

        const valueEl = document.getElementById(config.valueId);

        if (valueEl) {

            valueEl.textContent = value.toFixed(config.decimals);

        }

    });

};

/******************************************************************************
 * Auto Init
 *
 * Vì script này nằm cuối <body>, sự kiện DOMContentLoaded có
 * thể đã bắn xong trước khi dòng addEventListener kịp chạy
 * (script phía trên đã parse xong toàn bộ HTML rồi). Kiểm tra
 * document.readyState trước để không bị bỏ lỡ mất init().
 ******************************************************************************/

if (document.readyState === "loading") {

    document.addEventListener("DOMContentLoaded", () => {

        GaugePanel.init();

    });

}
else {

    GaugePanel.init();

}
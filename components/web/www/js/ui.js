/* Hàm dùng chung */
const UI = {

    version: "1.0.0",

    elements: {}

};

/******************************************************************************
 * Cache HTML Elements
 ******************************************************************************/

UI.cacheDOM = function () {

    this.elements = {

        /* Buttons */

        btnEnable: document.getElementById("btnEnable"),

        btnDisable: document.getElementById("btnDisable"),

        btnBrake: document.getElementById("btnBrake"),

        btnReset: document.getElementById("btnReset"),

        btnSave: document.getElementById("btnSave"),

        /* Slider */

        speedSlider: document.getElementById("speedSlider"),

        /* Status */

        wifiStatus: document.getElementById("wifiStatus"),

        canStatus: document.getElementById("canStatus"),

        power: document.getElementById("power"),

        voltage: document.getElementById("voltage"),

        current: document.getElementById("current"),

        rpm: document.getElementById("rpm"),

        temperature: document.getElementById("temperature"),

        duty: document.getElementById("duty"),

        fault: document.getElementById("fault")

    };

};

/******************************************************************************
 * Bind Control Buttons
 ******************************************************************************/

UI.bindControls = function () {

    /* Enable */

    const btnEnable = document.getElementById("btnEnable");
    const hudBtnStart = document.getElementById("hudBtnStart");

    if (btnEnable) {
        btnEnable.addEventListener("click", () => {
            API.motor.enable();
        });
    }
    if (hudBtnStart) {
        hudBtnStart.addEventListener("click", () => {
            API.motor.enable();
        });
    }

    /* Disable */

    const btnDisable = document.getElementById("btnDisable");
    const hudBtnStop = document.getElementById("hudBtnStop");

    const handleDisable = () => {
        const btnSuspend = document.getElementById("btnSuspend");
        if (btnSuspend && btnSuspend.classList.contains("active")) {
            btnSuspend.click();
        }
        API.motor.disable();
    };

    if (btnDisable) {
        btnDisable.addEventListener("click", handleDisable);
    }
    if (hudBtnStop) {
        hudBtnStop.addEventListener("click", handleDisable);
    }

    /* Suspend (Tune Mode) */
    const btnSuspend = document.getElementById("btnSuspend");
    if (btnSuspend) {
        let isSuspended = false;
        btnSuspend.addEventListener("click", function() {
            isSuspended = !isSuspended;
            if (isSuspended) {
                this.classList.add("active");
                this.style.background = "#ffc107"; // warning yellow
                this.style.color = "#000";
            } else {
                this.classList.remove("active");
                this.style.background = ""; // reset
                this.style.color = "";
            }
            API.motor.setSuspended(isSuspended);
        });
    }

    /* Brake */

    const btnBrake = document.getElementById("btnBrake");
    const hudBtnBrake = document.getElementById("hudBtnBrake");

    let isBraking = false;
    const toggleBrake = function() {
        isBraking = !isBraking;
        [btnBrake, hudBtnBrake].forEach(b => {
            if (b) {
                if (isBraking) {
                    b.classList.add("active");
                    b.style.background = "#ff4d4f";
                    b.style.color = "#fff";
                } else {
                    b.classList.remove("active");
                    b.style.background = "";
                    b.style.color = "";
                }
            }
        });
        API.motor.brake(isBraking);
    };

    if (btnBrake) btnBrake.addEventListener("click", toggleBrake);
    if (hudBtnBrake) hudBtnBrake.addEventListener("click", toggleBrake);

    /* Reset Fault */
    const btnReset = document.getElementById("btnReset");
    if (btnReset) {
        btnReset.addEventListener("click", () => {
            API.motor.resetFault();
        });
    }

    /* Reverse/Forward Toggle */
    const toggleBtns = document.querySelectorAll(".toggle-btn");
    toggleBtns.forEach(btn => {
        btn.addEventListener("click", function() {
            if (this.classList.contains("disabled") || this.disabled) return;
            const isReverse = this.textContent.toLowerCase().includes("reverse");
            
            // Sync all direction toggle button pairs
            document.querySelectorAll(".toggle-btn").forEach(b => {
                const bIsRev = b.textContent.toLowerCase().includes("reverse");
                if (bIsRev === isReverse) {
                    b.classList.add("active");
                } else {
                    b.classList.remove("active");
                }
            });

            API.motor.setReverse(isReverse);
        });
    });

    /* Drive Mode Toggle */
    const modeBtns = document.querySelectorAll(".mode-btn");
    modeBtns.forEach(btn => {
        btn.addEventListener("click", function() {
            if (this.classList.contains("disabled") || this.disabled) return;
            
            modeBtns.forEach(b => b.classList.remove("active"));
            this.classList.add("active");

            const mode = parseInt(this.getAttribute("data-mode"));
            API.motor.setDriveMode(mode);
        });
    });

};

/******************************************************************************
 * RPM Slider Timer
 ******************************************************************************/

UI.rpmTimer = null;

/******************************************************************************
 * Bind RPM Slider
 ******************************************************************************/

UI.bindRPMSlider = function () {

    const slider = document.getElementById("rpmSlider");

    if (!slider)
        return;

    slider.addEventListener("input", () => {

        clearTimeout(UI.rpmTimer);

        UI.rpmTimer = setTimeout(() => {

            API.setRPM(

                Number(slider.value)

            );

        }, 40);

    });

};

/******************************************************************************
 * Bind VESC Inputs
 ******************************************************************************/

UI.bindVescInputs = function () {
    const playDuty = document.getElementById("playDuty");
    const valDuty = document.getElementById("valDuty");
    if (playDuty && valDuty) {
        playDuty.addEventListener("click", () => {
            API.motor.setDuty(Number(valDuty.value));
        });
    }

    const playRpm = document.getElementById("playRpm");
    const valRpm = document.getElementById("valRpm");
    if (playRpm && valRpm) {
        playRpm.addEventListener("click", () => {
            if(API.motor.setRPM) API.motor.setRPM(Number(valRpm.value));
            else API.setRPM(Number(valRpm.value));
        });
    }

    const playCurrent = document.getElementById("playCurrent");
    const valCurrent = document.getElementById("valCurrent");
    if (playCurrent && valCurrent) {
        playCurrent.addEventListener("click", () => {
            API.motor.setCurrent(Number(valCurrent.value));
        });
    }

    const btnBrake = document.getElementById("btnBrake");
    if (btnBrake) {
        btnBrake.addEventListener("mousedown", () => {
            API.send({ type: MessageType.COMMAND, command: "motor_brake", value: 1 });
        });
        btnBrake.addEventListener("mouseup", () => {
            API.send({ type: MessageType.COMMAND, command: "motor_brake", value: 0 });
        });
        btnBrake.addEventListener("mouseleave", () => {
            API.send({ type: MessageType.COMMAND, command: "motor_brake", value: 0 });
        });
        btnBrake.addEventListener("touchstart", () => {
            API.send({ type: MessageType.COMMAND, command: "motor_brake", value: 1 });
        });
        btnBrake.addEventListener("touchend", () => {
            API.send({ type: MessageType.COMMAND, command: "motor_brake", value: 0 });
        });
    }

    const indReverse = document.getElementById("indReverse");
    const indForward = document.getElementById("indForward");
    
    if (indReverse && indForward) {
        indReverse.addEventListener("click", () => {
            API.motor.setReverse(true);
        });
        indForward.addEventListener("click", () => {
            API.motor.setReverse(false);
        });
    }
};

/******************************************************************************
 * Bind Logger
 ******************************************************************************/

UI.bindLogger = function () {

    const btn = document.getElementById("btnSave");

    if (!btn)
        return;

    btn.onclick = () => {

        API.saveLogger();

    };

};

/******************************************************************************
 * Bind CAN Scan
 ******************************************************************************/

UI.bindCAN = function () {

    const btn = document.getElementById("btnScanCAN");

    if (!btn)
        return;

    btn.onclick = () => {

        API.scanCAN();

    };

};

/******************************************************************************
 * Sidebar Menu
 ******************************************************************************/

UI.bindSidebar = function () {

    const menus = document.querySelectorAll(".sidebar-menu .menu-item");

    menus.forEach(menu => {

        const labelSpan = menu.querySelector("span:not(.menu-icon)");

        if (labelSpan && !menu.hasAttribute("data-tooltip")) {

            menu.setAttribute("data-tooltip", labelSpan.textContent.trim());

        }

        menu.onclick = () => {

            menus.forEach(m => m.classList.remove("active"));

            menu.classList.add("active");

            switch (menu.id) {

                case "menuDashboard":

                    Router.showDashboard();

                    break;

                case "menuRealtime":

                    Router.showRealtime();

                    break;

                case "menuBMS":

                    Router.showBMS();

                    break;

                case "menuCAN":

                    Router.showCAN();

                    break;

                case "menuPID":
                    Router.showPID();
                    break;
                case "menuLogger":
                    Router.showLogger();
                    break;

                case "menuDiagnostic":

                    Router.showDiagnostic();

                    break;

                case "menuSetting":

                    Router.showSetting();

                    break;

            }

        };

    });

};

/******************************************************************************
 * Top Tabs
 ******************************************************************************/

UI.bindTabs = function () {

    const tabs = document.querySelectorAll(".tab");

    tabs.forEach(tab => {

        tab.onclick = () => {

            tabs.forEach(t =>

                t.classList.remove("active")

            );

            tab.classList.add("active");

            const tabName = tab.textContent.trim();

            if (typeof RealtimeChart !== "undefined" && RealtimeChart.showGroup) {
                RealtimeChart.showGroup(tabName);
            }
        };

    });

};

/******************************************************************************
 * Keyboard Shortcut
 ******************************************************************************/

UI.bindKeyboard = function () {

    document.addEventListener("keydown", (event) => {

        switch (event.code) {

            case "Space":

                event.preventDefault();

                API.motor.brake();

                break;

            case "KeyE":

                API.motor.enable();

                break;

            case "KeyD":

                API.motor.disable();

                break;

        }

    });

};

/******************************************************************************
 * Motor Limits UI
 ******************************************************************************/

const MotorLimitsUI = {
    init: function() {
        const tabContainers = document.querySelectorAll('.vesc-tabs');
        tabContainers.forEach(container => {
            const btns = container.querySelectorAll('.vesc-tab-btn');
            btns.forEach(btn => {
                btn.addEventListener('click', () => {
                    btns.forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    
                    const target = btn.getAttribute('data-target');
                    if (target) {
                        // Find sibling contents (assuming they share a parent page/section)
                        const parent = container.parentElement;
                        if (parent) {
                            parent.querySelectorAll('.vesc-tab-content').forEach(c => c.classList.remove('active'));
                        }
                        if (document.getElementById(target)) {
                            document.getElementById(target).classList.add('active');
                        }
                    }
                });
            });
        });

        const btnSave = document.getElementById("btnSaveMotorLimits");
        if (btnSave) {
            btnSave.addEventListener("click", () => {
                const limits = {
                    fwd: document.getElementById("limForward").value,
                    rev: document.getElementById("limReverse").value,
                    brk: document.getElementById("limBrake").value,
                    slew: document.getElementById("limSlew").value,
                    v_alarm: document.getElementById("limVAlarm") ? document.getElementById("limVAlarm").value : 0,
                    v_start: document.getElementById("limVStart").value,
                    v_end: document.getElementById("limVEnd").value,
                    erpm: document.getElementById("limERPM").value,
                    t_alarm: document.getElementById("limTAlarm") ? document.getElementById("limTAlarm").value : 0,
                    t_start: document.getElementById("limTStart").value,
                    t_end: document.getElementById("limTEnd").value,
                    v_in_min: document.getElementById("limVMin").value,
                    v_in_max: document.getElementById("limVMax").value,
                    duty_min: document.getElementById("limDutyMin").value,
                    duty_max: document.getElementById("limDutyMax").value,
                    fault_t: document.getElementById("limFaultT").value
                };
                API.motor.setLimits(limits);
                
                const span = btnSave.querySelector('span');
                if (span) {
                    const originalText = span.textContent;
                    const originalClass = btnSave.className;
                    
                    span.textContent = "Saved ✓";
                    btnSave.className = "btn btn-success";
                    btnSave.disabled = true;
                    
                    setTimeout(() => {
                        span.textContent = originalText;
                        btnSave.className = originalClass;
                        btnSave.disabled = false;
                    }, 1200);
                }
            });
        }
        
        // Fetch limits when settings page is opened
        const navSettings = document.getElementById("navSettings");
        if (navSettings) {
            navSettings.addEventListener("click", () => {
                API.motor.getLimits();
            });
        }
        
        // Fetch limits automatically when WebSocket connects (on page load or reconnect)
        if (typeof WebSocketManager !== "undefined") {
            WebSocketManager.on("connected", () => {
                API.motor.getLimits();
            });
        }
    },
    
    update: function(data) {
        if (document.getElementById("limForward")) {
            document.getElementById("limForward").value = data.fwd;
            document.getElementById("limReverse").value = data.rev;
            document.getElementById("limBrake").value = data.brk;
            document.getElementById("limSlew").value = data.slew;
            if (document.getElementById("limVAlarm")) document.getElementById("limVAlarm").value = data.v_alarm !== undefined ? data.v_alarm : 45.0;
            document.getElementById("limVStart").value = data.v_start;
            document.getElementById("limVEnd").value = data.v_end;
            document.getElementById("limERPM").value = data.erpm;
            if (document.getElementById("limTAlarm")) document.getElementById("limTAlarm").value = data.t_alarm !== undefined ? data.t_alarm : 65.0;
            document.getElementById("limTStart").value = data.t_start;
            document.getElementById("limTEnd").value = data.t_end;
            if (document.getElementById("limVMin")) document.getElementById("limVMin").value = data.v_in_min !== undefined ? data.v_in_min : 8.0;
            if (document.getElementById("limVMax")) document.getElementById("limVMax").value = data.v_in_max !== undefined ? data.v_in_max : 57.0;
            if (document.getElementById("limDutyMin")) document.getElementById("limDutyMin").value = data.duty_min !== undefined ? data.duty_min : 0.5;
            if (document.getElementById("limDutyMax")) document.getElementById("limDutyMax").value = data.duty_max !== undefined ? data.duty_max : 95.0;
            if (document.getElementById("limFaultT")) document.getElementById("limFaultT").value = data.fault_t !== undefined ? data.fault_t : 500;
        }
    }
};

/******************************************************************************
 * Initialize UI
 ******************************************************************************/

UI.init = function () {

    console.log("--------------------------------");

    console.log("UI Initialized");

    console.log("--------------------------------");

    this.cacheDOM();

    // this.bindButtons();

    this.bindControls();

    this.bindRPMSlider();

    this.bindVescInputs();

    this.bindLogger();

    this.bindCAN();

    this.bindSidebar();

    this.bindSidebarToggle();

    this.bindTabs();

    this.bindKeyboard();

    this.startClock();

};

/******************************************************************************
 * Clock Timer
 ******************************************************************************/

UI.startClock = function () {
    const clockEl = document.getElementById("topbarClock");
    if (!clockEl) return;

    const update = () => {
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const ss = String(now.getSeconds()).padStart(2, '0');
        clockEl.textContent = `${hh}:${mm}:${ss}`;
    };

    update();
    setInterval(update, 1000);
};

/******************************************************************************
 * Sidebar Collapse Toggle
 ******************************************************************************/

UI.bindSidebarToggle = function () {

    const btn = document.getElementById("btnSidebarToggle");
    const sidebar = document.querySelector(".sidebar");

    if (!btn || !sidebar)
        return;

    /* Khôi phục trạng thái đã lưu từ lần trước */

    if (localStorage.getItem("sidebarCollapsed") === "true") {

        sidebar.classList.add("collapsed");

    }

    btn.onclick = () => {

        sidebar.classList.toggle("collapsed");

        localStorage.setItem(

            "sidebarCollapsed",

            sidebar.classList.contains("collapsed")

        );

        /* Sidebar đổi width có transition (.25s), nên đợi
           transition kết thúc rồi mới bắn sự kiện resize --
           để chart/mini-chart đo đúng kích thước CUỐI CÙNG
           thay vì kích thước lúc đang chạy animation dở dang.
           window "resize" đã có sẵn listener trong
           RealtimeChart.bindResize() nên chỉ cần dispatch,
           không cần gọi trực tiếp RealtimeChart ở đây. */

        const onTransitionEnd = (e) => {

            if (e.propertyName === "width") {

                window.dispatchEvent(new Event("resize"));

                sidebar.removeEventListener(

                    "transitionend",

                    onTransitionEnd

                );

            }

        };

        sidebar.addEventListener("transitionend", onTransitionEnd);

    };

};

/******************************************************************************
 * Update Connection Status
 ******************************************************************************/

UI.updateConnection = function (connected) {

    if (this.elements.wifiStatus) {

        this.elements.wifiStatus.textContent =
            connected ? "Connected" : "Disconnected";

        this.elements.wifiStatus.style.color =
            connected ? "#00d26a" : "#ff3b30";
    }

    /* Đổi luôn chấm tròn trạng thái và badge trên Topbar & Sidebar */

    const topbarBadge = document.getElementById("topbarBadge");
    const topbarDot = document.getElementById("topbarDot");
    const topbarStatusText = document.getElementById("topbarStatusText");

    if (topbarBadge && topbarDot && topbarStatusText) {
        topbarDot.classList.toggle("online", connected);
        topbarDot.classList.toggle("offline", !connected);
        topbarStatusText.textContent = connected ? "Connected" : "Disconnected";
        
        if (connected) {
            topbarBadge.style.color = "var(--success)";
            topbarBadge.style.borderColor = "rgba(39, 201, 63, 0.2)";
            topbarBadge.style.background = "rgba(39, 201, 63, 0.1)";
        } else {
            topbarBadge.style.color = "var(--danger)";
            topbarBadge.style.borderColor = "rgba(255, 77, 79, 0.2)";
            topbarBadge.style.background = "rgba(255, 77, 79, 0.1)";
        }
    }

    const wifiDot = document.getElementById("wifiDot");

    if (wifiDot) {

        wifiDot.classList.toggle("online", connected);
        wifiDot.classList.toggle("offline", !connected);

    }

};
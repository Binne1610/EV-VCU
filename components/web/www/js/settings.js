/******************************************************************************
 *
 * settings.js
 *
 * Trang Settings: lưu/đọc cấu hình ESP32 IP, WebSocket Port,
 * Theme (Dark/Light) vào localStorage và áp dụng thực tế.
 *
 ******************************************************************************/

const Settings = {

    elements: {},

    initialized: false,

    defaults: {

        ipAddress: "",

        wsPort: 80,

        theme: "Dark"

    }

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

Settings.init = function () {

    if (this.initialized)
        return;

    this.cacheDOM();

    this.bindEvents();

    this.load();

    this.initialized = true;

    console.log("Settings Initialized");

};

/******************************************************************************
 * Cache DOM
 ******************************************************************************/

Settings.cacheDOM = function () {

    this.elements = {

        ipAddress: document.getElementById("ipAddress"),
        wsPort: document.getElementById("wsPort"),
        themeSelect: document.getElementById("themeSelect"),

        btnSave: document.getElementById("btnSaveSetting"),
        
        oldPassword: document.getElementById("oldPassword"),
        
        newPassword: document.getElementById("newPassword"),
        
        changePasswordMessage: document.getElementById("changePasswordMessage"),
        
        btnChangePassword: document.getElementById("btnChangePassword"),
        
        confirmPassword: document.getElementById("confirmPassword"),
        
        adminModal: document.getElementById("adminModal"),
        
        userAvatarIcon: document.getElementById("userAvatarIcon"),
        
        btnCancelModal: document.getElementById("btnCancelModal"),
        
        btnCancelModalTop: document.getElementById("btnCancelModalTop")

    };

};

/******************************************************************************
 * Bind Events
 ******************************************************************************/

Settings.bindEvents = function () {

    if (this.elements.btnSave) {

        this.elements.btnSave.onclick = () => {

            this.save();

        };

    }

    if (this.elements.btnChangePassword) {

        this.elements.btnChangePassword.onclick = () => {

            this.changePassword();

        };

    }
    
    if (this.elements.userAvatarIcon) {
        this.elements.userAvatarIcon.onclick = () => {
            if (typeof Auth !== 'undefined' && Auth.role !== 'admin') {
                return;
            }
            if (this.elements.adminModal) {
                this.elements.adminModal.classList.add('active');
                if(this.elements.changePasswordMessage) this.elements.changePasswordMessage.textContent = "";
                if(this.elements.oldPassword) this.elements.oldPassword.value = "";
                if(this.elements.newPassword) this.elements.newPassword.value = "";
                if(this.elements.confirmPassword) this.elements.confirmPassword.value = "";
            }
        };
    }
    
    const closeModal = () => {
        if (this.elements.adminModal) {
            this.elements.adminModal.classList.remove('active');
        }
    };
    
    if (this.elements.adminModal) {
        this.elements.adminModal.addEventListener('click', (e) => {
            if (e.target === this.elements.adminModal) {
                closeModal();
            }
        });
    }
    
    if (this.elements.btnCancelModal) {
        this.elements.btnCancelModal.onclick = closeModal;
    }
    
    if (this.elements.btnCancelModalTop) {
        this.elements.btnCancelModalTop.onclick = closeModal;
    }

    /* Đổi Theme áp dụng ngay lập tức khi chọn, không cần
       đợi bấm Save Settings mới thấy hiệu ứng. */

    if (this.elements.themeSelect) {

        this.elements.themeSelect.onchange = () => {

            this.applyTheme(this.elements.themeSelect.value);

        };

    }

};

/******************************************************************************
 * Load Settings (từ localStorage, hoặc mặc định)
 ******************************************************************************/

Settings.load = function () {

    const ipAddress =
        localStorage.getItem("esp32IpAddress") ||
        this.defaults.ipAddress;

    const wsPort =
        localStorage.getItem("esp32WsPort") ||
        this.defaults.wsPort;

    const theme =
        localStorage.getItem("appTheme") ||
        this.defaults.theme;

    if (this.elements.ipAddress) {
        this.elements.ipAddress.value = ipAddress;
    }

    if (this.elements.wsPort) {
        this.elements.wsPort.value = wsPort;
    }

    if (this.elements.themeSelect) {
        this.elements.themeSelect.value = theme;
    }

    this.applyTheme(theme);

};

/******************************************************************************
 * Save Settings
 ******************************************************************************/

Settings.save = function () {

    const ipAddress = this.elements.ipAddress
        ? this.elements.ipAddress.value.trim()
        : "";

    const wsPort = this.elements.wsPort
        ? this.elements.wsPort.value.trim()
        : "";

    const theme = this.elements.themeSelect
        ? this.elements.themeSelect.value
        : "Dark";

    localStorage.setItem("esp32IpAddress", ipAddress);
    localStorage.setItem("esp32WsPort", wsPort);
    localStorage.setItem("appTheme", theme);

    this.applyTheme(theme);

    this.reconnectWebSocket(ipAddress, wsPort);

    this.showSavedFeedback();

};

/******************************************************************************
 * Apply Theme (Dark / Light)
 ******************************************************************************/

Settings.applyTheme = function (theme) {

    if (theme === "Light") {

        document.body.classList.add("light-theme");

    }
    else {

        document.body.classList.remove("light-theme");

    }

    /* Chart đang vẽ (ECharts) không tự đổi màu nền theo CSS
       variable -- cần rebuild lại option khi đổi theme để
       chart không bị lệch tông màu với giao diện. */

    if (typeof OptionBuilder !== "undefined") {

        if (theme === "Light") {

            OptionBuilder.setLight();

        }
        else {

            OptionBuilder.setDark();

        }

    }

    if (typeof RealtimeChart !== "undefined" &&
        RealtimeChart.refresh) {

        RealtimeChart.refresh();

    }

};

/******************************************************************************
 * Reconnect WebSocket Với IP/Port Mới (nếu có đổi)
 ******************************************************************************/

Settings.reconnectWebSocket = function (ipAddress, wsPort) {

    if (typeof WebSocketManager === "undefined")
        return;

    if (!ipAddress) {

        /* Không nhập IP -> dùng lại host mặc định của trang
           (window.location.host), không cần reconnect thủ công. */

        return;

    }

    const port = wsPort || 80;

    const newUrl = `ws://${ipAddress}:${port}/ws`;

    if (newUrl === WebSocketManager.url)
        return;

    console.log("Reconnecting WebSocket to:", newUrl);

    WebSocketManager.disconnect();

    WebSocketManager.url = newUrl;

    WebSocketManager.connect();

};

/******************************************************************************
 * Show Saved Feedback (đổi tạm chữ nút Save)
 ******************************************************************************/

Settings.showSavedFeedback = function () {

    const btn = this.elements.btnSave;

    if (!btn)
        return;

    const original = btn.textContent;

    btn.textContent = "Đã lưu ✓";

    btn.disabled = true;

    setTimeout(() => {

        btn.textContent = original;

        btn.disabled = false;

    }, 1200);

};

/******************************************************************************
 * Change Password
 ******************************************************************************/

Settings.changePassword = async function () {

    const oldPassword = this.elements.oldPassword.value;

    const newPassword = this.elements.newPassword.value;
    
    const confirmPassword = this.elements.confirmPassword ? this.elements.confirmPassword.value : newPassword;

    const msgEl = this.elements.changePasswordMessage;

    if (!oldPassword || !newPassword || !confirmPassword) {

        msgEl.style.color = "#ff4d4f";

        msgEl.textContent = "Vui lòng nhập đầy đủ thông tin";

        return;

    }
    
    if (newPassword !== confirmPassword) {
        msgEl.style.color = "#ff4d4f";
        msgEl.textContent = "Mật khẩu xác nhận không khớp.";
        return;
    }

    if (newPassword.length < 4) {

        msgEl.style.color = "#ff4d4f";

        msgEl.textContent = "Mật khẩu mới phải có ít nhất 4 ký tự.";

        return;

    }

    const btn = this.elements.btnChangePassword;

    btn.disabled = true;

    btn.textContent = "Đang đổi...";

    try {

        const response = await fetch("/api/change-password", {

            method: "POST",

            headers: {

                "Content-Type": "application/json",

                ...(typeof Auth !== "undefined" ? Auth.getAuthHeader() : {})

            },

            body: JSON.stringify({

                old_password: oldPassword,

                new_password: newPassword

            })

        });

        if (!response.ok) {

            const data = await response.json();

            throw new Error(data.message || "Lỗi khi đổi mật khẩu");

        }

        msgEl.style.color = "#52c41a";

        msgEl.textContent = "Đổi mật khẩu thành công!";

        this.elements.oldPassword.value = "";

        this.elements.newPassword.value = "";
        
        if(this.elements.confirmPassword) this.elements.confirmPassword.value = "";

        setTimeout(() => { 
            msgEl.textContent = ""; 
            if (this.elements.adminModal) this.elements.adminModal.classList.remove('active');
        }, 1500);

    }
    catch (err) {

        console.error("Change password error:", err);

        msgEl.style.color = "#ff4d4f";

        msgEl.textContent = err.message;

    }
    finally {

        btn.disabled = false;

        btn.textContent = "Change Password";

    }

};

/******************************************************************************
 * Auto Init
 ******************************************************************************/

if (document.readyState === "loading") {

    document.addEventListener("DOMContentLoaded", () => {

        Settings.init();

    });

}
else {

    Settings.init();

}
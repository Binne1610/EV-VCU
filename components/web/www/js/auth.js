/******************************************************************************
 *
 * auth.js
 *
 * Đăng nhập + phân quyền User/Admin -- BẢO MẬT THẬT qua ESP32.
 *
 * Luồng hoạt động:
 *   1. Admin nhập mật khẩu -> POST /api/login -> ESP32 kiểm tra
 *      trong NVS -> trả về { token, role, expiresIn }.
 *   2. User (không cần mật khẩu) -> POST /api/guest -> ESP32 cấp
 *      token role="user" (chỉ đọc, không điều khiển được).
 *   3. Token lưu trong sessionStorage, đính kèm vào MỌI request
 *      điều khiển (Authorization: Bearer <token>) và vào
 *      WebSocket handshake (?token=...).
 *   4. ESP32 là nơi QUYẾT ĐỊNH cuối cùng token có hợp lệ hay
 *      không -- JS chỉ là lớp UI thuận tiện, không phải nơi
 *      xác thực thật.
 *
 ******************************************************************************/

const Auth = {

    role: null,

    token: null,

    expiresAt: null,

    elements: {}

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

Auth.init = function () {

    this.cacheDOM();

    this.bindEvents();

    const savedToken = sessionStorage.getItem("authToken");
    const savedRole = sessionStorage.getItem("userRole");
    const savedExpiry = sessionStorage.getItem("authExpiresAt");

    if (savedToken && savedRole && savedExpiry &&
        Date.now() < Number(savedExpiry)) {

        this.applySession(savedToken, savedRole, Number(savedExpiry), true);

    }
    else {

        /* Token hết hạn hoặc không có -> dọn sạch, bắt đăng
           nhập lại. */

        sessionStorage.removeItem("authToken");
        sessionStorage.removeItem("userRole");
        sessionStorage.removeItem("authExpiresAt");

    }

};

/******************************************************************************
 * Cache DOM
 ******************************************************************************/

Auth.cacheDOM = function () {

    this.elements = {

        screen: document.getElementById("loginScreen"),
        roleList: document.getElementById("loginRoleList"),
        passwordBox: document.getElementById("loginPasswordBox"),
        passwordInput: document.getElementById("loginPasswordInput"),
        errorEl: document.getElementById("loginError"),
        btnSubmit: document.getElementById("btnLoginSubmit"),
        btnBack: document.getElementById("btnLoginBack"),
        roleLabel: document.getElementById("currentRoleLabel"),
        btnLogout: document.getElementById("btnLogout")

    };

};

/******************************************************************************
 * Bind Events
 ******************************************************************************/

Auth.bindEvents = function () {

    const el = this.elements;

    if (el.roleList) {

        el.roleList.querySelectorAll(".login-role-btn").forEach(btn => {

            btn.onclick = () => {

                const role = btn.dataset.role;

                if (role === "admin") {

                    el.roleList.style.display = "none";

                    el.passwordBox.classList.add("active");

                    el.passwordInput.value = "";

                    el.passwordInput.focus();

                }
                else {

                    this.loginGuest();

                }

            };

        });

    }

    if (el.btnBack) {

        el.btnBack.onclick = () => {

            el.passwordBox.classList.remove("active");

            el.roleList.style.display = "flex";

            el.errorEl.classList.remove("active");

            el.passwordInput.value = "";

        };

    }

    if (el.btnSubmit) {

        el.btnSubmit.onclick = () => {

            this.loginAdmin();

        };

    }

    if (el.passwordInput) {

        el.passwordInput.addEventListener("keydown", (e) => {

            if (e.key === "Enter") {

                this.loginAdmin();

            }

        });

    }

    if (el.btnLogout) {

        el.btnLogout.onclick = () => {

            this.logout();

        };

    }

};

/******************************************************************************
 * Login Admin (gọi API thật trên ESP32)
 ******************************************************************************/

Auth.loginAdmin = async function () {

    const password = this.elements.passwordInput.value;

    this.elements.btnSubmit.disabled = true;

    this.elements.btnSubmit.textContent = "Đang kiểm tra...";

    try {

        const response = await fetch("/api/login", {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({

                username: "admin",

                password: password

            })

        });

        if (!response.ok) {

            throw new Error("Sai mật khẩu");

        }

        const data = await response.json();

        /* ESP32 trả về: { token: "...", role: "admin", expiresIn: 1800 }
           expiresIn tính bằng giây. */

        const expiresAt = Date.now() + (data.expiresIn || 1800) * 1000;

        this.applySession(data.token, data.role || "admin", expiresAt);

    }
    catch (err) {

        console.error("Login failed:", err);

        this.elements.errorEl.classList.add("active");

    }
    finally {

        this.elements.btnSubmit.disabled = false;

        this.elements.btnSubmit.textContent = "Đăng nhập";

    }

};

/******************************************************************************
 * Login Guest (User -- không cần mật khẩu, chỉ xem)
 ******************************************************************************/

Auth.loginGuest = async function () {

    try {

        const response = await fetch("/api/guest", {

            method: "POST"

        });

        if (!response.ok) {

            throw new Error("Không lấy được guest token");

        }

        const data = await response.json();

        const expiresAt = Date.now() + (data.expiresIn || 1800) * 1000;

        this.applySession(data.token, data.role || "user", expiresAt);

    }
    catch (err) {

        console.error("Guest login failed:", err);

        if (this.elements.errorEl) {
            this.elements.errorEl.textContent = "Không thể kết nối đến ESP32. Vui lòng kiểm tra Wi-Fi 'Motor Monitor'.";
            this.elements.errorEl.classList.add("active");
        }

    }

};

/******************************************************************************
 * Apply Session (dùng chung cho cả login mới và khôi phục
 * session cũ từ sessionStorage)
 ******************************************************************************/

Auth.applySession = function (token, role, expiresAt, silent) {

    this.token = token;

    this.role = role;

    this.expiresAt = expiresAt;

    sessionStorage.setItem("authToken", token || "");
    sessionStorage.setItem("userRole", role);
    sessionStorage.setItem("authExpiresAt", String(expiresAt));

    if (this.elements.screen) {

        this.elements.screen.classList.add("hidden");
        this.elements.screen.style.display = "none";

    }

    const appEl = document.querySelector(".app");

    if (appEl) {
        appEl.style.display = "flex";
    }

    if (this.elements.roleList) {
        this.elements.roleList.style.display = "flex";
    }

    if (this.elements.passwordBox) {
        this.elements.passwordBox.classList.remove("active");
    }

    if (this.elements.errorEl) {
        this.elements.errorEl.classList.remove("active");
    }

    this.applyRolePermissions();

    this.scheduleExpiryCheck();

    if (!silent) {

        requestAnimationFrame(() => {

            window.dispatchEvent(new Event("resize"));

        });

    }

    // Bắt buộc WebSocket kết nối lại NGAY LẬP TỨC để sử dụng Token mới
    if (typeof WebSocketManager !== "undefined") {
        WebSocketManager.connectNow();
    }

};

/******************************************************************************
 * Get Token (dùng bởi api.js / websocket.js khi gửi lệnh)
 ******************************************************************************/

Auth.getToken = function () {

    return this.token;

};

/******************************************************************************
 * Get Auth Header (dùng cho fetch() các API điều khiển)
 ******************************************************************************/

Auth.getAuthHeader = function () {

    if (!this.token)
        return {};

    return {

        "Authorization": "Bearer " + this.token

    };

};

/******************************************************************************
 * Schedule Expiry Check
 * Tự động đăng xuất khi token hết hạn, không cần đợi F5.
 ******************************************************************************/

Auth.scheduleExpiryCheck = function () {

    if (this._expiryTimer) {

        clearTimeout(this._expiryTimer);

    }

    if (!this.expiresAt)
        return;

    const msLeft = this.expiresAt - Date.now();

    if (msLeft <= 0) {

        this.logout("Phiên đăng nhập đã hết hạn.");

        return;

    }

    this._expiryTimer = setTimeout(() => {

        this.logout("Phiên đăng nhập đã hết hạn.");

    }, msLeft);

};

/******************************************************************************
 * Logout
 * Gọi cả API /api/logout để ESP32 huỷ token phía server --
 * không chỉ xoá phía client, vì token cũ vẫn có thể dùng lại
 * được nếu server không biết nó đã bị logout.
 ******************************************************************************/

Auth.logout = function (message) {

    const oldToken = this.token;

    this.role = null;

    this.token = null;

    this.expiresAt = null;

    sessionStorage.removeItem("authToken");
    sessionStorage.removeItem("userRole");
    sessionStorage.removeItem("authExpiresAt");

    if (this._expiryTimer) {

        clearTimeout(this._expiryTimer);

    }

    if (oldToken) {

        fetch("/api/logout", {

            method: "POST",

            headers: {
                "Authorization": "Bearer " + oldToken
            }

        }).catch(() => {

            /* Không sao nếu request logout thất bại (ví dụ
               mất mạng) -- token sẽ tự hết hạn theo thời gian. */

        });

    }

    if (this.elements.screen) {

        this.elements.screen.classList.remove("hidden");
        this.elements.screen.style.display = "";

    }

    if (this.elements.roleList) {
        this.elements.roleList.style.display = "flex";
    }

    if (this.elements.passwordBox) {
        this.elements.passwordBox.classList.remove("active");
    }

    if (this.elements.passwordInput) {
        this.elements.passwordInput.value = "";
    }

    if (message) {

        console.warn(message);

    }

};

/******************************************************************************
 * Apply Role Permissions (UI-level, chỉ để tiện UX --
 * việc chặn THẬT nằm ở ESP32 khi kiểm tra token)
 ******************************************************************************/

Auth.applyRolePermissions = function () {

    const isAdmin = (this.role === "admin");

    if (this.elements.roleLabel) {

        this.elements.roleLabel.textContent =
            isAdmin ? "Admin" : "User";
    }

    const menuPID = document.getElementById("menuPID");

    if (menuPID) {
        menuPID.style.display = isAdmin ? "" : "none";
    }

    const adminPasswordSection = document.getElementById("adminPasswordSection");
    
    if (adminPasswordSection) {
        adminPasswordSection.style.display = isAdmin ? "" : "none";
    }

    document.querySelectorAll('.admin-only').forEach(el => {
        el.disabled = !isAdmin;
    });

    const avatar = document.getElementById("userAvatarIcon");
    if (avatar) {
        if (isAdmin) {
            avatar.classList.add("admin");
            avatar.classList.remove("user");
            avatar.style.cursor = "pointer";
        } else {
            avatar.classList.add("user");
            avatar.classList.remove("admin");
            avatar.style.cursor = "default";
        }
    }

};

/******************************************************************************
 * Auto Init
 ******************************************************************************/

if (document.readyState === "loading") {

    document.addEventListener("DOMContentLoaded", () => {

        Auth.init();

    });

}
else {

    Auth.init();

}
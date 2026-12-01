/* --- auth.js --- */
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

/* --- ringBuffer.js --- */
/******************************************************************************
 * ringBuffer.js
 ******************************************************************************/

class RingBuffer {

    /**************************************************************************
     * Constructor
     **************************************************************************/
    constructor(size = 200) {

        // Maximum number of samples
        this.size = size;

        // Allocate memory
        this.buffer = new Array(size);

        // Next write position
        this.head = 0;

        // Current number of valid samples
        this.count = 0;
    }

    /**************************************************************************
     * Clear Buffer
     **************************************************************************/
    clear() {

        this.head = 0;

        this.count = 0;

        this.buffer.fill(null);

    }

    /**************************************************************************
     * Push New Sample
     *
     * When buffer is full:
     * overwrite the oldest sample.
     **************************************************************************/
    push(sample) {

        this.buffer[this.head] = sample;

        this.head++;

        if (this.head >= this.size) {

            this.head = 0;

        }

        if (this.count < this.size) {

            this.count++;

        }

    }

    /**************************************************************************
     * Is Buffer Empty
     **************************************************************************/
    isEmpty() {

        return this.count === 0;

    }

    /**************************************************************************
     * Is Buffer Full
     **************************************************************************/
    isFull() {

        return this.count === this.size;

    }

    /**************************************************************************
     * Number Of Samples
     **************************************************************************/
    length() {

        return this.count;

    }

    /**************************************************************************
     * Maximum Buffer Size
     **************************************************************************/
    capacity() {

        return this.size;

    }

    /**************************************************************************
     * Get Oldest Sample
     **************************************************************************/
    first() {

        if (this.isEmpty()) {

            return null;

        }

        const index =

            (this.head - this.count + this.size) % this.size;

        return this.buffer[index];

    }

    /**************************************************************************
     * Get Newest Sample
     **************************************************************************/
    last() {

        if (this.isEmpty()) {

            return null;

        }

        const index =

            (this.head - 1 + this.size) % this.size;

        return this.buffer[index];

    }

    /**************************************************************************
     * Convert Buffer To Array
     *
     * Returned order:
     * oldest ---------------> newest
     **************************************************************************/
    toArray() {

        let result = [];

        for (let i = 0; i < this.count; i++) {

            const index =

                (this.head - this.count + i + this.size)

                % this.size;

            result.push(this.buffer[index]);

        }

        return result;

    }

    /**************************************************************************
     * Iterate Every Sample
     **************************************************************************/
    forEach(callback) {

        const data = this.toArray();

        data.forEach(callback);

    }

    /**************************************************************************
     * Debug
     **************************************************************************/
    print() {

        console.table(

            this.toArray()

        );

    }

}

/* --- objectPath.js --- */
/******************************************************************************
 *
 * objectPath.js
 *
 * Read Nested Object By Path
 *
 ******************************************************************************/

const ObjectPath = {};

/******************************************************************************
 * Get Value
 ******************************************************************************/

ObjectPath.get = function (object, path)
{

    if (!object || !path)
        return undefined;

    const keys = path.split(".");

    let result = object;

    for (const key of keys)
    {

        if (result == null)
            return undefined;

        result = result[key];

    }

    return result;

};

/* --- canRegistry.js --- */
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

/* --- canDatabase.js --- */
/******************************************************************************
 *
 * canDatabase.js
 *
 ******************************************************************************/

const CANDatabase={

    frames:new Map(),

    listeners:[]

};

/******************************************************************************
 * Update
 ******************************************************************************/

CANDatabase.update=function(frame)
{

    this.frames.set(

        frame.id,

        frame

    );

    this.notify(frame);

}

/******************************************************************************
 * Get Frame
 ******************************************************************************/

CANDatabase.get=function(id)
{

    return this.frames.get(id);

}

/******************************************************************************
 * Get All
 ******************************************************************************/

CANDatabase.getAll=function()
{

    return [...this.frames.values()];

}

CANDatabase.has=function(id)
{

    return this.frames.has(id);

}

CANDatabase.clear=function()
{

    this.frames.clear();

}

CANDatabase.subscribe=function(callback)
{

    this.listeners.push(callback);

}

CANDatabase.notify=function(frame)
{

    this.listeners.forEach(callback=>{

        callback(frame);

    });

}

/* --- canDispatcher.js --- */
/******************************************************************************
 *
 * canDispatcher.js
 *
 ******************************************************************************/

const CANDispatcher={

    /* Nếu không nhận frame mới trong khoảng thời gian này (ms),
       tự động coi CAN bus là mất kết nối. */

    timeoutMs: 3000,

    timeoutHandle: null

};

/******************************************************************************
 * Dispatch CAN Frame
 ******************************************************************************/

CANDispatcher.dispatch = function(frame)
{

    const config = CANRegistry.get(frame.id);

    if(config)
    {
        frame.name = config.name;

        frame.category = config.category;

        frame.interval = config.interval;

        frame.signals = config.signals;
    }
    else
    {
        frame.name = "Unknown";

        frame.category = "unknown";

        frame.interval = 0;

        frame.signals = [];
    }

    if (!frame.timestamp) {
        const now = new Date();
        frame.timestamp = String(now.getHours()).padStart(2, '0') + ":" + 
                          String(now.getMinutes()).padStart(2, '0') + ":" + 
                          String(now.getSeconds()).padStart(2, '0') + "." +
                          String(now.getMilliseconds()).padStart(3, '0');
    }

    CANDatabase.update(frame);

    CANMonitor.addFrame(frame);

    /* Cập nhật MotorState.can để:
       - Sidebar biết CAN đang Online (chấm tròn + chữ trạng thái)
       - Chart channel "can" (frameCounter) có dữ liệu thật để vẽ */

    MotorState.updateCAN({

        connected: true,

        id: frame.id,

        frameCounter: MotorState.get("can.frameCounter") + 1,

        lastFrameTime: Date.now()

    });

    this.resetTimeout();

}

/******************************************************************************
 * Reset Timeout
 * Mỗi lần có frame mới, huỷ đồng hồ cũ và đặt lại từ đầu.
 ******************************************************************************/

CANDispatcher.resetTimeout = function ()
{

    clearTimeout(this.timeoutHandle);

    this.timeoutHandle = setTimeout(() => {

        this.markOffline();

    }, this.timeoutMs);

}

/******************************************************************************
 * Mark CAN as Offline
 * Gọi khi quá thời gian timeoutMs mà không có frame nào đến.
 ******************************************************************************/

CANDispatcher.markOffline = function ()
{

    console.warn("CAN Bus: no frame received for",
        this.timeoutMs / 1000, "seconds -> Offline");

    MotorState.updateCAN({

        connected: false

    });

}

/* --- chartChannel.js --- */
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

/* --- seriesBuilder.js --- */
/******************************************************************************
 *
 * seriesBuilder.js
 *
 * Build ECharts Series Automatically
 *
 ******************************************************************************/

const SeriesBuilder = {

    /**
     * Build all visible channels
     */
    build() {

        const series = [];

        const channels = ChartChannel.channels;

        Object.keys(channels).forEach(key => {

            const channel = channels[key];

            if (!channel.visible)
                return;

            series.push({

                id: key,

                name: channel.name,

                type: "line",

                showSymbol: false,

                symbol: "none",

                smooth: true,

                animation: false,

                connectNulls: true,

                lineStyle: {

                    width: 2,

                    color: channel.color

                },

                itemStyle: {

                    color: channel.color

                },

                emphasis: {

                    focus: "series"

                },

                data: []

            });

        });

        return series;

    }

};

/******************************************************************************
 * Refresh Series
 ******************************************************************************/

SeriesBuilder.refresh = function () {

    return this.build();

};

/******************************************************************************
 * Get Visible Channels
 ******************************************************************************/

SeriesBuilder.getVisibleChannels = function () {

    const list = [];

    const channels = ChartChannel.channels;

    Object.keys(channels).forEach(key => {

        if (channels[key].visible)
            list.push(key);

    });

    return list;

};

/******************************************************************************
 * Get Channel Color
 ******************************************************************************/

SeriesBuilder.getColor = function(name)
{

    if(!ChartChannel.channels[name])

        return "#ffffff";

    return ChartChannel.channels[name].color;

}

/******************************************************************************
 * Get Channel Name
 ******************************************************************************/

SeriesBuilder.getName = function(name)
{

    if(!ChartChannel.channels[name])

        return name;

    return ChartChannel.channels[name].name;

}

/* --- optionBuilder.js --- */
/******************************************************************************
 *
 * optionBuilder.js
 *
 * ECharts Option Builder
 *
 ******************************************************************************/

const OptionBuilder = {};

/******************************************************************************
 * Theme
 ******************************************************************************/

OptionBuilder.theme = {

    background: "#262a2f",

    textColor: "#d0d0d0",

    gridColor: "#444",

    axisColor: "#888"

};

/******************************************************************************
 * Build Chart Option
 ******************************************************************************/

OptionBuilder.build = function ()
{

    return {

        backgroundColor: this.theme.background,

        animation: false,

        tooltip: this.buildTooltip(),

        legend: this.buildLegend(),

        toolbox: this.buildToolbox(),

        grid: this.buildGrid(),

        xAxis: this.buildXAxis(),

        yAxis: this.buildYAxis(),

        dataZoom: this.buildZoom(),

        series: SeriesBuilder.build()

    };

};

/******************************************************************************
 * Grid
 ******************************************************************************/

OptionBuilder.buildGrid = function ()
{

    return {

        left: "1%",

        right: "2%",

        top: "6%",

        bottom: "6%",

        containLabel: true

    };

};

/******************************************************************************
 * Tooltip
 ******************************************************************************/

OptionBuilder.buildTooltip = function ()
{

    return {

        trigger: "axis",

        axisPointer: {

            type: "cross"

        }

    };

};

/******************************************************************************
 * Legend
 ******************************************************************************/

OptionBuilder.buildLegend = function ()
{

    return {

        top: 10,

        textStyle: {

            color: this.theme.textColor

        }

    };

};

/******************************************************************************
 * Toolbox
 ******************************************************************************/

OptionBuilder.buildToolbox = function ()
{

    return {

        show: true,

        right: 20,

        feature: {

            saveAsImage: {}

        }

    };

};

/******************************************************************************
 * X Axis
 ******************************************************************************/

OptionBuilder.buildXAxis = function ()
{

    return {

        type: "category",

        boundaryGap: false,

        data: [],

        name: "Seconds (s)",

        nameLocation: "middle",

        nameGap: 28,

        nameTextStyle: {

            color: this.theme.textColor

        },

        axisLine: {

            lineStyle: {

                color: this.theme.axisColor

            }

        },

        axisLabel: {

            color: this.theme.textColor

        }

    };

};

/******************************************************************************
 * Y Axis
 ******************************************************************************/

OptionBuilder.buildYAxis = function ()
{

    return {

        type: "value",

        scale: true,

        min: 0,

        axisLine: {

            lineStyle: {

                color: this.theme.axisColor

            }

        },

        splitLine: {

            lineStyle: {

                color: this.theme.gridColor

            }

        },

        axisLabel: {

            color: this.theme.textColor

        }

    };

};

/******************************************************************************
 * Data Zoom
 ******************************************************************************/

OptionBuilder.buildZoom = function ()
{

    return [

        {

            type: "inside",

            xAxisIndex: 0,

            filterMode: "none",

            zoomOnMouseWheel: true,

            moveOnMouseMove: true

        },

        {

            type: "inside",

            yAxisIndex: 0,

            filterMode: "none",

            zoomOnMouseWheel: true,

            moveOnMouseMove: true

        }

    ];

};

/******************************************************************************
 * Dark Mode
 ******************************************************************************/

OptionBuilder.setDark = function ()
{

    this.theme.background = "#262a2f";

    this.theme.textColor = "#dddddd";

    this.theme.gridColor = "#444";

};

/******************************************************************************
 * Light Mode
 ******************************************************************************/

OptionBuilder.setLight = function ()
{

    this.theme.background = "#ffffff";

    this.theme.textColor = "#111";

    this.theme.gridColor = "#cccccc";

};

/******************************************************************************
 * Rebuild
 ******************************************************************************/

OptionBuilder.refresh = function ()
{

    return this.build();

};

/* --- datastore.js --- */
/******************************************************************************
 *
 * datastore.js
 *
 * Publish / Subscribe Event Bus
 *
 ******************************************************************************/

const DataStore = {

    subscribers: []

};

/******************************************************************************
 * Subscribe
 ******************************************************************************/

DataStore.subscribe = function(callback)
{

    if(typeof callback !== "function")
        return;

    this.subscribers.push(callback);

};

/******************************************************************************
 * Unsubscribe
 ******************************************************************************/

DataStore.unsubscribe = function(callback)
{

    this.subscribers = this.subscribers.filter(

        fn => fn !== callback

    );

};

/******************************************************************************
 * Notify All
 ******************************************************************************/

DataStore.notify = function(state)
{

    this.subscribers.forEach(callback=>{

        callback(state);

    });

};

/******************************************************************************
 * Remove All Subscribers
 ******************************************************************************/

DataStore.clear = function()
{

    this.subscribers = [];

};

/******************************************************************************
 * Number Of Subscribers
 ******************************************************************************/

DataStore.count = function()
{

    return this.subscribers.length;

};

console.log("DataStore Initialized");

/* --- motorState.js --- */
/******************************************************************************
 *
 * motorState.js
 *
 * Global Motor State
 *
 * This module stores every decoded signal from ESP32.
 *
 * WebSocket
 *      ↓
 * Message Dispatcher
 *      ↓
 * MotorState
 *      ↓
 * DataStore.notify()
 *      ↓
 * Dashboard
 * RealtimeChart
 * CAN Monitor
 * Logger
 *
 ******************************************************************************/

const MotorState = {

    state: {},

    initialized: false

};

/******************************************************************************
 * Default State
 ******************************************************************************/

MotorState.defaultState = function () {

    return {

        /* ==========================================================
         * Motor
         * ======================================================== */

        motor: {

            rpm: 0,

            erpm: 0,

            duty: 0,

            torque: 0,

            throttle: 0,

            power: 0,

            motorCurrent: 0,

            inputCurrent: 0,

            phaseCurrent: 0,

            iq: 0,

            id: 0,
            
            pidPos: 0

        },

        /* ==========================================================
         * Battery
         * ======================================================== */

        battery: {

            voltage: 0,

            current: 0,

            power: 0,

            soc: 100

        },

        /* ==========================================================
         * BMS
         * ======================================================== */

        bms: {

            connected: false,

            voltage: 0,

            current: 0,

            soc: 0,

            state: 0,

            flags: 0,

            aliveCounter: 0

        },

        /* ==========================================================
         * Temperature
         * ======================================================== */

        temperature: {

            mos: 0,

            motor: 0,

            pcb: 0

        },

        /* ==========================================================
         * Hall
         * ======================================================== */

        hall: {

            state: 0,

            electricalAngle: 0,

            mechanicalAngle: 0

        },

        /* ==========================================================
         * CAN
         * ======================================================== */

        can: {

            connected: false,

            id: 0,

            bitrate: 500000,

            frameCounter: 0,

            errorCounter: 0,

            lastFrameTime: 0

        },

        /* ==========================================================
         * Fault
         * ======================================================== */

        fault: {

            code: 0,

            text: "NONE",

            warning: false

        },

        /* ==========================================================
         * System
         * ======================================================== */

        system: {

            websocket: false,

            wifiRSSI: 0,

            heap: 0,

            uptime: 0,

            timestamp: 0

        }

    };

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

MotorState.init = function () {

    if (this.initialized)
        return;

    this.state = this.defaultState();

    this.initialized = true;

    console.log("MotorState Initialized");

};

/******************************************************************************
 * Listeners
 ******************************************************************************/

MotorState.listeners = [];

/******************************************************************************
 * Subscribe
 ******************************************************************************/

MotorState.subscribe = function (callback) {
    this.listeners.push(callback);
};

/******************************************************************************
 * Notify
 ******************************************************************************/

MotorState.notify = function () {
    this.listeners.forEach(callback => {

        callback(this.state);

    });
};

/******************************************************************************
 * Reset
 ******************************************************************************/

MotorState.reset = function () {

    this.state = this.defaultState();

    this.notify();

    DataStore.notify(

        this.clone()

    );

};

/******************************************************************************
 * Get Entire State
 ******************************************************************************/

MotorState.getState = function () {

    return this.state;

};

/******************************************************************************
 * Get Value 
 ******************************************************************************/

MotorState.get = function (path) {

    const keys = path.split(".");

    let value = this.state;

    for (const key of keys) {

        if (value[key] === undefined)
            return null;

        value = value[key];

    }

    return value;

};

/******************************************************************************
 * Set Value
 ******************************************************************************/

MotorState.set = function (path, value) {

    const keys = path.split(".");

    let object = this.state;

    for (let i = 0; i < keys.length - 1; i++) {

        if (object[keys[i]] === undefined) {

            object[keys[i]] = {};

        }

        object = object[keys[i]];

    }

    object[keys[keys.length - 1]] = value;

}

/******************************************************************************
 * Deep Merge
 ******************************************************************************/

MotorState.merge = function (source, target = this.state) {

    Object.keys(source).forEach(key => {

        if (source[key] !== null &&
            typeof source[key] === "object" &&
            !Array.isArray(source[key])) {

            if (!target[key])

                target[key] = {};

            this.merge(

                source[key],

                target[key]

            );

        }
        else {

            target[key] = source[key];

        }

    });

}

/******************************************************************************
 * Update State
 ******************************************************************************/

MotorState.update = function (data) {

    // Prefer BMS battery telemetry when connected (higher accuracy than VESC estimate)
    if (this.state.bms && this.state.bms.connected && data.battery) {
        delete data.battery;
    }

    this.merge(data);

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update Motor
 ******************************************************************************/

MotorState.updateMotor = function (data) {

    this.merge({

        motor: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update Battery
 ******************************************************************************/

MotorState.updateBattery = function (data) {

    this.merge({

        battery: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update BMS
 ******************************************************************************/

MotorState.updateBMS = function (data) {

    this.merge({

        bms: data

    });

    // Overwrite the general battery state with BMS data if connected
    if (data.connected) {
        this.merge({
            battery: {
                voltage: data.voltage,
                current: data.current,
                power: data.voltage * data.current,
                soc: data.soc
            }
        });
    }

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update Temperature
 ******************************************************************************/

MotorState.updateTemperature = function (data) {

    this.merge({

        temperature: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update CAN
 ******************************************************************************/

MotorState.updateCAN = function (data) {

    this.merge({

        can: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update Fault
 ******************************************************************************/

MotorState.updateFault = function (data) {

    this.merge({

        fault: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Update System
 ******************************************************************************/

MotorState.updateSystem = function (data) {

    this.merge({

        system: data

    });

    this.notify();

    DataStore.notify(

        this.clone()

    );

}

/******************************************************************************
 * Exists
 ******************************************************************************/

MotorState.exists = function (path) {

    return this.get(path) !== null;

};

/******************************************************************************
 * Clone
 ******************************************************************************/

MotorState.clone = function () {

    return structuredClone(this.state);

};

/******************************************************************************
 * Print
 ******************************************************************************/

MotorState.print = function () {

    console.table(this.state.motor);

    console.table(this.state.battery);

    console.table(this.state.temperature);

};

/******************************************************************************
 * Clear Fault
 ******************************************************************************/

MotorState.clearFault = function () {

    this.state.fault.code = 0;

    this.state.fault.text = "NONE";

    this.state.fault.warning = false;

};

/******************************************************************************
 * WebSocket Status — notify subscribers immediately on connection state change
 ******************************************************************************/

MotorState.setWebSocket = function (status) {

    this.state.system.websocket = status;

    this.notify();

    DataStore.notify(

        this.clone()

    );

};

/******************************************************************************
 * WiFi RSSI
 ******************************************************************************/

MotorState.setRSSI = function (rssi) {

    this.state.system.wifiRSSI = rssi;

    this.notify();

    DataStore.notify(

        this.clone()

    );

};

/******************************************************************************
 * Initialize Automatically
 ******************************************************************************/

MotorState.init();

/* --- dispatcher.js --- */
/******************************************************************************
 *
 * dispatcher.js
 *
 * Central Message Dispatcher
 *
 ******************************************************************************/

const Dispatcher = {

    initialized: false

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

Dispatcher.init = function () {

    if (this.initialized)
        return;

    this.initialized = true;

    console.log("Dispatcher Initialized");

};

/******************************************************************************
 * Dispatch Message
 ******************************************************************************/

Dispatcher.dispatch = function (message) {

    if (!message.type && !message.cmd) {

        console.warn("Unknown Message");

        return;

    }

    if (message.cmd === "pong" || message.type === "pong") {

        return;

    }

    switch (message.type) {

        case MessageType.TELEMETRY:

            this.handleTelemetry(message);

            break;

        case MessageType.CAN:

            this.handleCAN(message);

            break;

        case MessageType.FAULT:

            this.handleFault(message);

            break;

        case MessageType.LOGGER:

            this.handleLogger(message);

            break;

        case MessageType.SYSTEM:

            this.handleSystem(message);

            break;

        case MessageType.BMS:

            this.handleBMS(message);

            break;

        case MessageType.PID:

            this.handlePID(message);

            break;

        case "motor_limits":

            if (typeof MotorLimitsUI !== "undefined") {
                MotorLimitsUI.update(message);
            }

            break;

        default:

            console.warn("Unsupported:", message.type);

    }

};

/******************************************************************************
 * Telemetry
 ******************************************************************************/

Dispatcher.handleTelemetry = function (message) {

    MotorState.update(message);

}

/******************************************************************************
 * CAN
 ******************************************************************************/

Dispatcher.handleCAN = function (msg) {

    CANDispatcher.dispatch(msg);

}

/******************************************************************************
 * Fault
 ******************************************************************************/

Dispatcher.handleFault = function (message) {

    MotorState.updateFault({

        code: message.code,

        text: message.text,

        warning: true

    });

}

/******************************************************************************
 * Logger
 ******************************************************************************/

Dispatcher.handleLogger = function (message) {

    /*
        Logger.add(message);

    */

}

/******************************************************************************
 * System
 ******************************************************************************/

Dispatcher.handleSystem = function (message) {

    MotorState.updateSystem({

        websocket: true,

        wifiRSSI: message.rssi,

        heap: message.heap,

        uptime: message.uptime

    });

}

/******************************************************************************
 * BMS
 ******************************************************************************/

Dispatcher.handleBMS = function (message) {

    MotorState.updateBMS(message);

}

/******************************************************************************
 * PID
 *
 * ESP32 tra loi { type:"pid", kp, ki, kd } sau khi client gui
 * { type:"pid", action:"read" } -- nối sang PIDTuner.update()
 * de tu dien lai 3 o nhap Kp/Ki/Kd tren giao dien.
 *
 * Neu message co "action" (do la message CLIENT tu gui di bi
 * echo lai, hoac message khong phai response doc) thi bo qua,
 * chi xu ly khi co du ca kp/ki/kd.
 ******************************************************************************/

Dispatcher.handlePID = function (message) {

    if (typeof message.kp === "number" &&
        typeof message.ki === "number" &&
        typeof message.kd === "number") {

        if (typeof PIDTuner !== "undefined" && PIDTuner.update) {

            PIDTuner.update(message.kp, message.ki, message.kd);

        }

    }

}

/******************************************************************************
 * Print Message
 ******************************************************************************/

Dispatcher.print = function (message) {

    console.group("Dispatcher");

    console.log(message);

    console.groupEnd();

}

Dispatcher.init();

/* --- websocket.js --- */
/* Giao tiếp với ESP32 qua WebSocket */

const WebSocketManager = {

    socket: null,

    url: "",

    connected: false,

    reconnectTimer: null,

    reconnectInterval: 3000,

    initialized: false,

};

/******************************************************************************
 * Initialize WebSocket Manager
 ******************************************************************************/

WebSocketManager.init = function () {

    if (this.initialized) return;

    this.url = this.buildURL();

    this.connect();

    this.initialized = true;

    console.log("WebSocket Manager Initialized");

};

/******************************************************************************
 * Build WebSocket URL
 *
 * Đính kèm token xác thực (nếu có) vào query string, vì
 * WebSocket API của trình duyệt KHÔNG cho set custom header
 * như "Authorization" lúc bắt tay -- query string là cách
 * chuẩn để truyền token trong handshake.
 *
 * ESP32 phía server đọc query string này khi client kết nối
 * (httpd_req_get_url_query_str trong ESP-IDF) để xác định
 * fd nào tương ứng quyền admin, không tin bất kỳ điều gì
 * client tự khai báo SAU khi đã kết nối.
 ******************************************************************************/

WebSocketManager.buildURL = function () {

    if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
        return `ws://${window.location.hostname}:8081/ws`;
    }

    const savedIp = localStorage.getItem("esp32IpAddress");

    const savedPort = localStorage.getItem("esp32WsPort");

    const host = savedIp
        ? `${savedIp}:${savedPort || 80}`
        : window.location.host;

    let url = `ws://${host}/ws`;

    if (typeof Auth !== "undefined" && Auth.getToken && Auth.getToken()) {

        url += `?token=${encodeURIComponent(Auth.getToken())}`;

    }

    return url;

};

/******************************************************************************
 * Event Callback
 ******************************************************************************/

WebSocketManager.callbacks = {

    connected: [],

    disconnected: [],

    message: []

};

/******************************************************************************
 * Connect
 ******************************************************************************/

WebSocketManager.connect = function () {

    console.log("Connecting...");

    /* Rebuild URL mỗi lần connect() -- phòng trường hợp
       token vừa được cấp (đăng nhập Admin) sau khi
       WebSocketManager đã init() từ trước với URL cũ
       chưa có token. */

    this.url = this.buildURL();

    this.socket = new WebSocket(this.url);

    this.registerEvents();

};

/******************************************************************************
 * Register Socket Events
 ******************************************************************************/

WebSocketManager.registerEvents = function () {

    this.socket.onopen = () => {

        this.onOpen();

    };

    this.socket.onclose = (event) => {

        this.onClose(event);

    };

    this.socket.onerror = (error) => {

        this.onError(error);

    };

    this.socket.onmessage = (event) => {

        this.onmessage(event);

    };

};

/******************************************************************************
 * On Event
 ******************************************************************************/

WebSocketManager.on = function (event, callback) {

    if (!this.callbacks[event]) return;
    this.callbacks[event].push(callback);
}

/******************************************************************************
 * Emit Event
 ******************************************************************************/

WebSocketManager.emit = function (event, data = null) {

    if (!this.callbacks[event])

        return;

    this.callbacks[event].forEach(callback => {

        callback(data);

    });
}

/******************************************************************************
 * Socket Open
 ******************************************************************************/

WebSocketManager.onOpen = function () {

    console.log("WebSocket Connected");

    this.connected = true;

    if (this.pingIntervalId) {
        clearInterval(this.pingIntervalId);
        this.pingIntervalId = null;
    }

    MotorState.setWebSocket(true);

    this.emit("connected");
    
    // Bắt đầu gửi ping mỗi 3 giây để giữ kết nối không bị ESP32 timeout (mặc định 5s)
    this.pingIntervalId = setInterval(() => {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ cmd: "ping" }));
        }
    }, 3000);

};

/******************************************************************************
 * Socket Close
 *
 * Nếu ESP32 đóng kết nối ngay với mã lỗi 4401 (tự định nghĩa)
 * nghĩa là token không hợp lệ -- coi như phiên Admin đã bị
 * server từ chối, tự động đăng xuất về User trên giao diện
 * để không gây hiểu lầm "vẫn đang là Admin" trong khi server
 * đã không còn công nhận quyền đó nữa.
 ******************************************************************************/

WebSocketManager.onClose = function (event) {

    console.log("WebSocket Closed", event ? event.code : "");

    this.connected = false;

    MotorState.setWebSocket(false);

    this.emit("disconnected");

    if (event && event.code === 4401 &&
        typeof Auth !== "undefined" && Auth.logout) {

        console.warn("Token bị ESP32 từ chối -- đăng xuất về User.");

        Auth.logout("Phiên đăng nhập không còn hợp lệ.");

    }

    this.reconnect();

};

/******************************************************************************
 * Socket Error
 ******************************************************************************/

WebSocketManager.onError = function (error) {

    console.error("WebSocket Error", error);

};

/******************************************************************************
 * Receive Json
 ******************************************************************************/

WebSocketManager.onmessage = (event) => {

    try {
        if (!WebSocketManager.connected) {
            WebSocketManager.connected = true;
            if (typeof MotorState !== "undefined") {
                MotorState.setWebSocket(true);
            }
        }

        const message = JSON.parse(event.data);

        if (message.ok === false && message.message === "Khong co quyen dieu khien") {
            if (typeof UI !== "undefined") {
                UI.showNotification("Bạn không có quyền thực hiện thao tác này", "error");
            } else {
                console.warn("Unauthorized action blocked by server.");
            }
            return;
        }

        Dispatcher.dispatch(message);
    }
    catch (error) {

        console.error(error);

    }

};

/******************************************************************************
 * Disconnect
 ******************************************************************************/

WebSocketManager.disconnect = function () {

    if (this.socket) {
        
        // Ngắt sự kiện của socket cũ ĐỂ TRÁNH NHẬN LỖI PHẢN HỒI KHI ĐANG ĐÓNG
        this.socket.onmessage = null;
        this.socket.onclose = null;
        this.socket.onerror = null;

        this.socket.close();
        this.socket = null;
    }
    
    if (this.pingIntervalId) {
        clearInterval(this.pingIntervalId);
        this.pingIntervalId = null;
    }

    if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
    }

    this.connected = false;

};

WebSocketManager.connectNow = function () {
    this.disconnect();
    this.connect();
};

/******************************************************************************
 * Reconnect
 ******************************************************************************/

WebSocketManager.reconnect = function () {

    if (this.reconnectTimer != null) return;

    console.log("Reconnecting in " + this.reconnectInterval / 1000 + " seconds...");

    this.reconnectTimer = setTimeout(() => {

        this.reconnectTimer = null;

        this.connect();

    },

        this.reconnectInterval);
};

/******************************************************************************
 * Send JSON
 *
 * LƯU Ý: đây chỉ là gửi message thông thường (telemetry đã
 * subscribe, request refresh...). Với các lệnh ĐIỀU KHIỂN
 * (enable/disable/brake/pid/...), dùng API.send() trong
 * api.js -- nơi đó cần đảm bảo có token hợp lệ trước khi gửi,
 * còn ở đây KHÔNG tự thêm token vào từng message vì message
 * "auth" xác thực chỉ cần làm 1 lần lúc handshake (đã nằm
 * trong URL), không cần lặp lại mỗi message.
 ******************************************************************************/

WebSocketManager.send = function (message) {

    if (!this.connected) {

        console.warn("Socket not connected");

        return false;

    }

    try {

        this.socket.send(

            JSON.stringify(message)

        );

        return true;

    }
    catch (error) {

        console.error(error);

        return false;

    }

}

/******************************************************************************
 * Get Status
 ******************************************************************************/

WebSocketManager.isConnected = function () {

    return this.connected;

};

/* --- api.js --- */
const API = {
  version: "1.0.0",
}

/******************************************************************************
 * Send JSON Packet
 ******************************************************************************/

API.send = function(packet){

    if(!WebSocketManager){

        console.error("WebSocketManager not found.");

        return;

    }

    WebSocketManager.send(packet);

}

/******************************************************************************
 * Motor API
 ******************************************************************************/

API.motor = {};

API.motor.enable = function(){

    API.send({

        type: MessageType.COMMAND,

        command:"motor_enable"

    });

};

API.motor.disable = function(){

    API.send({

        type: MessageType.COMMAND,

        command:"motor_disable"

    });

}

API.motor.brake = function(active = true){

    API.send({

        type: MessageType.COMMAND,

        command:"motor_brake",
        
        value: active ? 1 : 0

    });

}

API.motor.setSuspended = function(suspended){
    API.send({
        type: MessageType.COMMAND,
        command: "motor_suspend",
        value: suspended ? 1 : 0
    });
}

API.motor.setReverse = function(is_reverse){

    API.send({

        type: MessageType.COMMAND,

        command: "set_reverse",

        value: is_reverse ? 1 : 0

    });

}

API.motor.resetFault = function(){
    API.send({

        type: MessageType.COMMAND,

        command:"motor_reset_fault"

    });
};

API.motor.setRPM = function(rpm){

    API.send({

        type: MessageType.COMMAND,

        command: "set_rpm",
        
        value: rpm

    });

}

API.motor.setDuty = function(duty){

    API.send({

        type: MessageType.COMMAND,

        command:"set_duty",

        value:duty

    });

}

API.motor.setCurrent = function(current){

    API.send({

        type: MessageType.COMMAND,

        command:"set_current",

        value:current

    });

}

API.motor.setReverse = function(active){
    API.send({
        type: MessageType.COMMAND,
        command: "set_reverse",
        value: active ? 1 : 0
    });
}

API.motor.clearFaults = function(){
    API.send({
        type: MessageType.COMMAND,
        command: "clear_faults"
    });
}

API.motor.setLimits = function(limits){
    API.send({
        type: MessageType.COMMAND,
        command:"set_motor_limits",
        fwd: parseFloat(limits.fwd),
        rev: parseFloat(limits.rev),
        brk: parseFloat(limits.brk),
        slew: parseFloat(limits.slew),
        v_alarm: parseFloat(limits.v_alarm),
        v_start: parseFloat(limits.v_start),
        v_end: parseFloat(limits.v_end),
        erpm: parseFloat(limits.erpm),
        t_alarm: parseFloat(limits.t_alarm),
        t_start: parseFloat(limits.t_start),
        t_end: parseFloat(limits.t_end),
        v_in_min: parseFloat(limits.v_in_min),
        v_in_max: parseFloat(limits.v_in_max),
        duty_min: parseFloat(limits.duty_min),
        duty_max: parseFloat(limits.duty_max),
        fault_t: parseFloat(limits.fault_t)
    });
}

API.motor.getLimits = function(){
    API.send({
        type: MessageType.COMMAND,
        command:"get_motor_limits"
    });
}

API.motor.setDriveMode = function(mode){
    API.send({
        type: MessageType.COMMAND,
        command:"set_drive_mode",
        value: mode
    });
}

API.motor.stop = function(){

    API.send({

        cmd:"motor_stop"

    });

}

API.saveLogger=function()
{

    API.send({

        type:MessageType.LOGGER,

        command:"save"

    });

}

/******************************************************************************
 * CAN API
 ******************************************************************************/

API.can = {};

API.can.scan = function(){

    API.send({

        type:MessageType.CAN,

        command:"scan_can"

    });

}

API.can.ping = function() {

    API.send({

        type:MessageType.HEARTBEAT,

    });

}

API.can.connect = function(id){

    API.send({

        cmd:"connect_can",

        id:id

    });

}

API.can.disconnect = function(){

    API.send({

        cmd:"disconnect_can"

    });

}

/******************************************************************************
 * Logger API
 ******************************************************************************/

API.logger={};

API.logger.start=function(){

    API.send({

        cmd:"logger_start"

    });

}

API.logger.stop=function(){

    API.send({

        cmd:"logger_stop"

    });

}

API.logger.download=function(){

    API.send({

        cmd:"logger_download"

    });

}

/******************************************************************************
 * System API
 ******************************************************************************/

API.system={};

API.system.save=function(){

    API.send({

        cmd:"save_config"

    });

}

API.system.load=function(){

    API.send({

        cmd:"load_config"

    });

}

API.system.restart=function(){

    API.send({

        cmd:"restart"

    });

}

API.system.resetFault=function(){

    API.send({

        cmd:"reset_fault"

    });

}

/******************************************************************************
 * Initialize API
 ******************************************************************************/

API.init=function(){

    console.log("--------------------------------");

    console.log("API Initialized");

    console.log("Version :",this.version);

    console.log("--------------------------------");

}

/* --- router.js --- */
/******************************************************************************
 * File        : router.js
 * Description : Page Router Manager
 ******************************************************************************/

const Router = {

    /* Current page */

    currentPage: null,

    /* All pages */

    pages: {},

    /* Initialized flag */

    initialized: false

};

/******************************************************************************
 * Cache Pages
 ******************************************************************************/

Router.cachePages = function () {

    this.pages = {

        dashboard: document.getElementById("dashboardPage"),

        realtime: document.getElementById("realtimePage"),

        bms: document.getElementById("bmsPage"),

        can: document.getElementById("canPage"),

        pid: document.getElementById("pidPage"),

        logger: document.getElementById("loggerPage"),

        setting: document.getElementById("settingPage"),

        diagnostic: document.getElementById("diagnosticPage")

    };

};

/******************************************************************************
 * Hide All Pages
 ******************************************************************************/

Router.hideAll = function () {

    Object.values(this.pages).forEach(page => {

        if (page) {

            page.classList.remove("active");

        }

    });

};

/******************************************************************************
 * Show Page
 ******************************************************************************/

Router.show = function (pageName) {

    if (!this.pages[pageName]) {

        console.warn("Router: Page not found ->", pageName);

        return;

    }

    this.hideAll();

    this.pages[pageName].classList.add("active");

    this.currentPage = pageName;

    /* Chart trên trang Realtime được khởi tạo (echarts.init)
       ngay lúc app tải, nhưng lúc đó trang này đang bị ẩn
       (display:none) nên ECharts đo được kích thước 0x0.
       Mỗi lần chuyển sang trang Realtime, cần resize() lại
       để ECharts đo đúng kích thước thật của container.

       Dùng "double rAF" vì đôi khi 1 lần requestAnimationFrame
       chưa đủ để trình duyệt hoàn tất layout sau khi chuyển
       display:none -> hiện ra (đặc biệt với layout flex phức
       tạp). Thêm setTimeout dự phòng cho chắc chắn. */

    if (pageName === "realtime" &&
        typeof RealtimeChart !== "undefined" &&
        RealtimeChart.chart) {

        const doResize = () => {

            requestAnimationFrame(() => {

                requestAnimationFrame(() => {

                    RealtimeChart.chart.resize();

                    if (RealtimeChart.resizeMiniCharts) {

                        RealtimeChart.resizeMiniCharts();

                    }

                });

            });

        };

        doResize();

        setTimeout(doResize, 100);

    }

    console.log("Current Page :", pageName);

};

/******************************************************************************
 * Toggle Page
 ******************************************************************************/

Router.toggle = function (pageName) {

    if (this.currentPage === pageName)

        return;

    this.show(pageName);

};

/******************************************************************************
 * Get Current Page
 ******************************************************************************/

Router.getCurrentPage = function () {

    return this.currentPage;

};

/******************************************************************************
 * Refresh Current Page
 ******************************************************************************/

Router.refresh = function () {

    if (!this.currentPage)

        return;

    this.show(this.currentPage);

};

/******************************************************************************
 * Dashboard Shortcut
 ******************************************************************************/

Router.showDashboard = function () {

    this.show("dashboard");

};

/******************************************************************************
 * Realtime Shortcut
 ******************************************************************************/

Router.showRealtime = function () {

    this.show("realtime");

};

/******************************************************************************
 * BMS Shortcut
 ******************************************************************************/

Router.showBMS = function () {

    this.show("bms");

};

/******************************************************************************
 * CAN Shortcut
 ******************************************************************************/

Router.showCAN = function () {

    this.show("can");

};

/******************************************************************************
 * PID Shortcut
 ******************************************************************************/

Router.showPID = function () {

    this.show("pid");

};

/******************************************************************************
 * Logger Shortcut
 ******************************************************************************/

Router.showLogger = function () {

    this.show("logger");

};

/******************************************************************************
 * Setting Shortcut
 ******************************************************************************/

Router.showSetting = function () {

    this.show("setting");

};

Router.showDiagnostic = function () {

    this.show("diagnostic");

};

/******************************************************************************
 * Initialize Router
 ******************************************************************************/

Router.init = function () {

    if (this.initialized)

        return;

    this.cachePages();

    this.showDashboard();

    this.initialized = true;

    console.log("--------------------------------");

    console.log("Router Initialized");

    console.log("--------------------------------");

};

/******************************************************************************
 * Destroy Router
 ******************************************************************************/

Router.destroy = function () {

    this.hideAll();

    this.currentPage = null;

    this.initialized = false;

};

/******************************************************************************
 * Router Ready
 ******************************************************************************/

console.log("router.js loaded");

/* --- protocol.js --- */
/******************************************************************************
 * protocol.js
 *
 * Message Types
 ******************************************************************************/

const MessageType = {

    TELEMETRY : "telemetry",

    CAN       : "can",

    COMMAND   : "command",

    PID       : "pid",

    LOGGER    : "logger",

    ACK       : "ack",

    FAULT     : "fault",

    HEARTBEAT : "heartbeat",

    SYSTEM:"system",

    BMS: "bms"

};

/* --- dashboard.js --- */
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

/* --- bms.js --- */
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


/* --- realtimeChart.js --- */
/******************************************************************************
 * realtimeChart.js
 *
 * Realtime Chart Controller
 ******************************************************************************/

const RealtimeChart = {

    chart: null,

    buffers: {},

    timeBuffer: null,

    initialized: false,

    paused: false,

    maxPoints: 300,

    /* Mốc thời gian bắt đầu -- dùng để tính "số giây trôi qua"
       cho trục X, giống VESC Tool (Seconds (s): 0,1,2,3...)
       thay vì hiển thị giờ thực (HH:MM:SS). */

    startTime: null,

    /* Số điểm mồi (baseline = 0) để chart hiện lưới/trục
       ngay từ đầu, giống VESC Tool, thay vì trống trơn
       cho tới khi có dữ liệu thật từ ESP32. */

    seedCount: 30,

    /* Chế độ Split View: mỗi channel được tick chọn sẽ
       có 1 mini-chart riêng thay vì gộp chung 1 chart. */

    splitMode: false,

    miniCharts: {}

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

RealtimeChart.init = function () {

    if (this.initialized)
        return;

    this.startTime = Date.now();

    this.createBuffers();

    this.seedBuffers();

    this.createChart();

    this.buildChannelSelector();

    this.subscribe();

    this.bindToolbar();

    this.bindResize();

    this.initialized = true;

    /* Vẽ ngay baseline (dữ liệu mồi) thay vì chờ
       tới khi có dữ liệu thật mới hiện lưới/trục. */

    this.render();

    this.showGroup("Xe");

    console.log("RealtimeChart Initialized");

};

/******************************************************************************
 * Bind Toolbar
 ******************************************************************************/

RealtimeChart.bindToolbar = function () {
    const btnPause = document.getElementById("btnPause");
    const btnClear = document.getElementById("btnClear");
    const btnPNG = document.getElementById("btnPNG");
    const btnResetZoom = document.getElementById("btnResetZoom");

    if (btnPause) {
        btnPause.onclick = () => {

            this.paused = !this.paused;

            btnPause.textContent =
                this.paused ? "Resume" : "Pause";

            /* Phòng hờ: nếu toolbar bị xuống dòng trên
               màn hình hẹp khi đổi chữ, resize lại chart
               để không bị lệch/tràn khung. */

            requestAnimationFrame(() => {

                if (this.chart) {

                    this.chart.resize();

                }

            });

        };
    }

    if (btnClear) {
        btnClear.onclick = () => {

            this.clear();

        };
    }

    if (btnPNG) {
        btnPNG.onclick = () => {

            this.exportPNG();

        };
    }

    if (btnResetZoom) {
        btnResetZoom.onclick = () => {

            this.resetZoom();

        };
    }

    const btnSplitView = document.getElementById("btnSplitView");

    if (btnSplitView) {
        btnSplitView.onclick = () => {

            this.toggleSplitView();

            btnSplitView.classList.toggle("active", this.splitMode);

        };
    }

};

/******************************************************************************
 * Build Channel Selector (checkbox chọn tuỳ ý nhiều đường)
 ******************************************************************************/

RealtimeChart.buildChannelSelector = function () {

    const container = document.getElementById("channelSelector");

    if (!container)
        return;

    container.innerHTML = "";

    Object.keys(ChartChannel.channels).forEach(key => {

        const channel = ChartChannel.channels[key];

        const label = document.createElement("label");

        label.className = "channel-checkbox";

        label.innerHTML =
            `<input type="checkbox" data-channel="${key}" ${channel.visible ? "checked" : ""}>` +
            `<span class="channel-dot" style="background:${channel.color}"></span>` +
            `${channel.name}`;

        container.appendChild(label);

    });

    container.querySelectorAll("input[type=checkbox]").forEach(input => {

        input.onchange = () => {

            const key = input.dataset.channel;

            ChartChannel.channels[key].visible = input.checked;

            /* Chọn checkbox thủ công không còn khớp với
               1 tab cụ thể nào nữa -> bỏ active hết tab. */

            document.querySelectorAll(".tab").forEach(t =>

                t.classList.remove("active")

            );

            if (this.splitMode) {

                if (input.checked) {

                    this.addMiniChart(key);

                }
                else {

                    this.removeMiniChart(key);

                }

            }
            else {

                this.refresh();

                this.render();

            }

        };

    });

};

/******************************************************************************
 * Sync Channel Selector
 * Cập nhật lại trạng thái checkbox mỗi khi visible bị đổi
 * bằng đường khác (bấm tab, gọi showChannel/showAll...).
 ******************************************************************************/

RealtimeChart.syncChannelSelector = function () {

    const container = document.getElementById("channelSelector");

    if (!container)
        return;

    container.querySelectorAll("input[type=checkbox]").forEach(input => {

        const key = input.dataset.channel;

        input.checked = ChartChannel.channels[key].visible;

    });

};

/******************************************************************************
 * Toggle Split View
 * Bật: mỗi channel đang tick chọn có 1 mini-chart riêng.
 * Tắt: quay lại 1 chart gộp chung như bình thường.
 ******************************************************************************/

RealtimeChart.toggleSplitView = function () {

    this.splitMode = !this.splitMode;

    const gridEl = document.getElementById("chartGrid");
    const singleEl = document.getElementById("realtimeChart");

    if (!gridEl || !singleEl)
        return;

    if (this.splitMode) {

        singleEl.style.display = "none";

        gridEl.classList.add("active");

        Object.keys(ChartChannel.channels).forEach(key => {

            if (ChartChannel.channels[key].visible) {

                this.addMiniChart(key);

            }

        });

    }
    else {

        singleEl.style.display = "block";

        gridEl.classList.remove("active");

        this.destroyAllMiniCharts();

        this.refresh();

        this.render();

        requestAnimationFrame(() => {

            if (this.chart) {

                this.chart.resize();

            }

        });

    }

};

/******************************************************************************
 * Add Mini Chart (Split View)
 ******************************************************************************/

RealtimeChart.addMiniChart = function (key) {

    if (this.miniCharts[key])
        return;

    const channel = ChartChannel.channels[key];

    if (!channel)
        return;

    const gridEl = document.getElementById("chartGrid");

    if (!gridEl)
        return;

    const tile = document.createElement("div");

    tile.className = "mini-chart-tile";

    tile.dataset.channel = key;

    tile.innerHTML =
        `<div class="mini-chart-header">` +
        `<span class="mini-chart-dot" style="background:${channel.color}"></span>` +
        `<span class="mini-chart-title">${channel.name}</span>` +
        `</div>` +
        `<div class="mini-chart-canvas"></div>`;

    gridEl.appendChild(tile);

    const canvasEl = tile.querySelector(".mini-chart-canvas");

    const chart = echarts.init(canvasEl);

    chart.setOption(this.buildMiniOption(key));

    this.miniCharts[key] = chart;

    /* Thêm 1 ô mới làm số cột lưới của TẤT CẢ các ô thay đổi,
       không chỉ riêng ô vừa tạo -- nên phải resize lại hết,
       không chỉ resize ô này. Dùng double-rAF để chắc chắn
       trình duyệt đã tính xong layout mới trước khi đo. */

    this.resizeMiniChartsDeferred();

};

/******************************************************************************
 * Remove Mini Chart (Split View)
 ******************************************************************************/

RealtimeChart.removeMiniChart = function (key) {

    const chart = this.miniCharts[key];

    if (!chart)
        return;

    const tile = document.querySelector(

        `.mini-chart-tile[data-channel="${key}"]`

    );

    if (tile) {

        tile.remove();

    }

    chart.dispose();

    delete this.miniCharts[key];

    /* Xoá 1 ô cũng làm layout của các ô còn lại thay đổi
       (chúng giãn ra lấp khoảng trống) -- resize lại hết. */

    this.resizeMiniChartsDeferred();

};

/******************************************************************************
 * Destroy All Mini Charts
 ******************************************************************************/

RealtimeChart.destroyAllMiniCharts = function () {

    Object.keys(this.miniCharts).forEach(key => {

        this.removeMiniChart(key);

    });

};

/******************************************************************************
 * Build Option For 1 Mini Chart
 ******************************************************************************/

/******************************************************************************
 * Tính khoảng cách bỏ bớt nhãn trục X cho mini-chart
 * (chỉ hiện khoảng 6 nhãn, bất kể buffer có bao nhiêu điểm,
 * để không bị chồng chữ khi khung quá hẹp)
 ******************************************************************************/

RealtimeChart.computeLabelInterval = function (length) {

    return Math.max(0, Math.ceil(length / 6) - 1);

};

RealtimeChart.buildMiniOption = function (key) {

    const channel = ChartChannel.channels[key];

    const timeData = this.timeBuffer.toArray();

    return {

        backgroundColor: "transparent",

        animation: false,

        grid: {

            left: 8,

            right: 8,

            top: 10,

            bottom: 8,

            containLabel: true

        },

        tooltip: {

            trigger: "axis",

            confine: true

        },

        xAxis: {

            type: "category",

            boundaryGap: false,

            data: timeData,

            axisTick: {

                show: false

            },

            axisLabel: {

                color: "#777",

                fontSize: 9,

                hideOverlap: true,

                interval: this.computeLabelInterval(timeData.length)

            },

            axisLine: {

                lineStyle: {

                    color: "#444"

                }

            }

        },

        yAxis: {

            type: "value",

            scale: true,

            min: 0,

            splitNumber: 3,

            axisTick: {

                show: false

            },

            axisLabel: {

                color: "#777",

                fontSize: 9,

                hideOverlap: true

            },

            splitLine: {

                lineStyle: {

                    color: "#333"

                }

            }

        },

        series: [{

            type: "line",

            showSymbol: false,

            smooth: true,

            lineStyle: {

                color: channel.color,

                width: 2

            },

            itemStyle: {

                color: channel.color

            },

            areaStyle: {

                color: channel.color,

                opacity: 0.08

            },

            data: this.buffers[key].toArray()

        }]

    };

};

/******************************************************************************
 * Update All Mini Charts With Latest Buffer Data
 ******************************************************************************/

RealtimeChart.updateMiniCharts = function () {

    if (!this.splitMode)
        return;

    const timeData = this.timeBuffer.toArray();

    const interval = this.computeLabelInterval(timeData.length);

    Object.keys(this.miniCharts).forEach(key => {

        this.miniCharts[key].setOption({

            xAxis: {

                data: timeData,

                axisLabel: {

                    interval: interval

                }

            },

            series: [{

                data: this.buffers[key].toArray()

            }]

        });

    });

};

/******************************************************************************
 * Resize All Mini Charts
 ******************************************************************************/

RealtimeChart.resizeMiniCharts = function () {

    Object.values(this.miniCharts).forEach(chart => {

        chart.resize();

    });

};

/******************************************************************************
 * Resize All Mini Charts (Deferred)
 * Dùng double requestAnimationFrame để đảm bảo trình duyệt
 * đã hoàn tất tính toán layout CSS Grid mới (số cột, độ rộng
 * từng ô) trước khi đo lại kích thước và resize từng chart.
 * 1 lần rAF đôi khi chưa đủ vì thay đổi display:none -> grid
 * hoặc thêm/xoá phần tử cần thêm 1 chu kỳ paint mới ổn định.
 ******************************************************************************/

RealtimeChart.resizeMiniChartsDeferred = function () {

    requestAnimationFrame(() => {

        requestAnimationFrame(() => {

            this.resizeMiniCharts();

        });

    });

};

/******************************************************************************
 * Create Ring Buffers
 ******************************************************************************/

RealtimeChart.createBuffers = function () {

    this.buffers = {};

    Object.keys(ChartChannel.channels).forEach(name => {

        this.buffers[name] = new RingBuffer(this.maxPoints);

    });

    this.timeBuffer = new RingBuffer(this.maxPoints);

};

/******************************************************************************
 * Seed Buffers With Placeholder Data
 *
 * Mồi sẵn baseline = 0 với nhãn số giây âm (-30..-1) để chart
 * hiện lưới/trục ngay từ đầu -- giống VESC Tool -- thay vì
 * trống trơn trong lúc chờ ESP32 gửi dữ liệu thật. Khi dữ liệu
 * thật bắt đầu đến (tính từ mốc 0s = lúc mở trang), các điểm
 * mồi này sẽ tự bị đẩy ra khỏi ring buffer theo đúng cơ chế
 * ghi đè, không cần dọn dẹp gì thêm.
 ******************************************************************************/

RealtimeChart.seedBuffers = function () {

    for (let i = this.seedCount - 1; i >= 0; i--) {

        this.timeBuffer.push(String(-i));

        Object.keys(this.buffers).forEach(name => {

            this.buffers[name].push(0);

        });

    }

};

/******************************************************************************
 * Create ECharts
 ******************************************************************************/

RealtimeChart.createChart = function () {

    const dom = document.getElementById("realtimeChart");

    if (!dom) {

        console.error("Chart DOM not found");

        return;

    }

    this.chart = echarts.init(dom);

    this.chart.setOption(

        OptionBuilder.build()

    );

    /* Ép resize lại sau khi layout đã ổn định hoàn toàn.
       Cần thiết vì echarts.init() đo kích thước container
       ngay tại thời điểm gọi -- nếu CSS/font chưa load xong
       hoặc màn hình có DPI khác nhau, canvas ban đầu có thể
       bị sai kích thước cho đến khi có sự kiện resize. */

    requestAnimationFrame(() => {

        if (this.chart) {

            this.chart.resize();

        }

    });

    window.addEventListener("load", () => {

        if (this.chart) {

            this.chart.resize();

        }

    });

};

/******************************************************************************
 * Subscribe DataStore
 ******************************************************************************/

RealtimeChart.subscribe = function () {

    DataStore.subscribe(

        this.update.bind(this)

    );

};

/******************************************************************************
 * Resize Window
 ******************************************************************************/

RealtimeChart.bindResize = function () {

    window.addEventListener("resize", () => {

        if (this.chart) {

            this.chart.resize();

        }

        this.resizeMiniCharts();

    });

};

/******************************************************************************
 * Ready
 ******************************************************************************/

RealtimeChart.isReady = function () {

    return this.initialized;

};

/******************************************************************************
 * Get Chart Instance
 ******************************************************************************/

RealtimeChart.getChart = function () {

    return this.chart;

};

/******************************************************************************
 * Get Buffer
 ******************************************************************************/

RealtimeChart.getBuffer = function (name) {

    return this.buffers[name];

};

/******************************************************************************
 * Get Time Buffer
 ******************************************************************************/

RealtimeChart.getTimeBuffer = function () {

    return this.timeBuffer;

};

/******************************************************************************
 * Update Chart
 ******************************************************************************/

RealtimeChart.update = function (state) {

    if (!this.initialized)
        return;

    if (this.paused)
        return;

    this.appendData(state);

    this.updateTime();

    this.render();

    this.updateMiniCharts();

}

/******************************************************************************
 * Append Data
 ******************************************************************************/

RealtimeChart.appendData = function (state) {

    Object.keys(ChartChannel.channels).forEach(name => {

        const channel = ChartChannel.channels[name];

        const buffer = this.buffers[name];

        if (!buffer) return;

        const value = ObjectPath.get(state, channel.path);

        buffer.push(Number.isFinite(value) ? value : 0);

    });

};

/******************************************************************************
 * Update Time Axis
 *
 * Hiển thị số giây trôi qua kể từ lúc mở trang (0, 1, 2, 3...)
 * giống trục "Seconds (s)" của VESC Tool, thay vì giờ thực.
 ******************************************************************************/

RealtimeChart.updateTime = function () {

    const elapsed = (Date.now() - this.startTime) / 1000;

    this.timeBuffer.push(elapsed.toFixed(1));

}

/******************************************************************************
 * Render
 ******************************************************************************/

RealtimeChart.render = function () {

    if (!this.chart)
        return;

    const option = {

        xAxis: {

            data: this.timeBuffer.toArray()

        },

        series: []

    };

    const channels = ChartChannel.channels;

    Object.keys(channels).forEach(channel => {

        if (!channels[channel].visible)
            return;

        option.series.push({

            id: channel,

            data: this.buffers[channel].toArray()

        });

    });

    this.chart.setOption(option, false);

}

/******************************************************************************
 * Show Only One Channel
 * (dùng khi bấm tab Current / Temperature / RPM / Voltage...)
 ******************************************************************************/

RealtimeChart.showChannel = function (key) {

    if (!ChartChannel.channels[key]) {

        console.warn("RealtimeChart: channel not found ->", key);

        return;

    }

    Object.keys(ChartChannel.channels).forEach(name => {

        ChartChannel.channels[name].visible = (name === key);

    });

    /* Rebuild toàn bộ option (notMerge = true) để xoá series cũ
       không còn hiển thị, sau đó render() để đổ lại dữ liệu
       đã có sẵn trong buffer cho channel mới. */

    this.refresh();

    this.render();

    this.syncChannelSelector();

};

/******************************************************************************
 * Show Multiple Channels At Once
 ******************************************************************************/

RealtimeChart.showChannels = function (keys) {

    Object.keys(ChartChannel.channels).forEach(name => {

        ChartChannel.channels[name].visible = keys.includes(name);

    });

    this.refresh();

    this.render();

    this.syncChannelSelector();

};

/******************************************************************************
 * Show Group of Channels in Split View
 ******************************************************************************/

RealtimeChart.showGroup = function (groupName) {

    const groups = {
        "Xe": ["rpm", "can"],
        "Pin": ["voltage", "batCurrent"],
        "Motor": ["rpm", "motCurrent", "temperature"],
        "Controller": ["power", "duty", "controllerTemp"],
        "Rotor Position": ["pidPos"]
    };

    const activeChannels = groups[groupName] || [];

    // Force Split View if not enabled
    if (!this.splitMode) {
        this.toggleSplitView();
    }

    // Toggle channels visibility and mini charts
    Object.keys(ChartChannel.channels).forEach(key => {
        const visible = activeChannels.includes(key);
        ChartChannel.channels[key].visible = visible;

        if (visible) {
            this.addMiniChart(key);
        } else {
            this.removeMiniChart(key);
        }
    });

    this.syncChannelSelector();
};

/******************************************************************************
 * Clear Chart
 ******************************************************************************/

RealtimeChart.clear = function () {
    this.timeBuffer.clear();

    Object.values(this.buffers).forEach(buffer => {

        buffer.clear();

    });

    /* Mồi lại baseline = 0 ngay sau khi xoá, để trục/lưới
       không bị biến mất -- chỉ có đường dữ liệu được
       reset về 0, giống bấm Clear trên VESC Tool. */

    this.seedBuffers();

    this.render();

    this.updateMiniCharts();

};

/******************************************************************************
 * Export PNG
 ******************************************************************************/

RealtimeChart.exportPNG = function () {
    if (!this.chart)
        return;

    const url = this.chart.getDataURL({
        type: "png",
        pixelRatio: 2,
        backgroundColor: "#262a2f"
    });

    fetch(url)
        .then(res => res.blob())
        .then(blob => {
            const blobUrl = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = blobUrl;
            link.download = "chart.png";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        })
        .catch(err => console.error("Export PNG Error: ", err));

};

/******************************************************************************
 * Reset Zoom
 ******************************************************************************/

RealtimeChart.resetZoom = function () {
    if (!this.chart)
        return;

    this.chart.dispatchAction({

        type: "dataZoom",

        start: 0,

        end: 100

    });

};

/******************************************************************************
 * Refresh
 ******************************************************************************/

RealtimeChart.refresh = function () {

    if (!this.chart)
        return;

    this.chart.setOption(

        OptionBuilder.build(),

        true

    );

}

/******************************************************************************
 * Force Render
 ******************************************************************************/

RealtimeChart.forceRender = function () {

    this.render();

}

/* --- canMonitor.js --- */
/******************************************************************************
 *
 * canMonitor.js
 *
 ******************************************************************************/

const CANMonitor={

    frames:[],

    tbody:null,

    maxFrames:1000,

    paused:false,

    initialized:false

};

/******************************************************************************
 * Initialize
 ******************************************************************************/

CANMonitor.init=function(){

    if(this.initialized)
        return;

    this.cacheDOM();

    this.bindEvents();

    this.initialized=true;

    console.log("CAN Monitor Initialized");

}

/******************************************************************************
 * Cache DOM
 ******************************************************************************/

CANMonitor.cacheDOM=function(){

    this.tbody=document.getElementById("canTableBody");

    this.search=document.getElementById("canSearch");

    this.btnPause=document.getElementById("btnPauseCAN");

    this.btnClear=document.getElementById("btnClearCAN");

}

/******************************************************************************
 * Bind Events
 ******************************************************************************/

CANMonitor.bindEvents=function(){

    if(this.btnPause){

        this.btnPause.onclick=()=>{

            this.paused=!this.paused;

            this.btnPause.textContent=

                this.paused?

                "Resume":

                "Pause";

        };

    }

    if(this.btnClear){

        this.btnClear.onclick=()=>{

            this.clear();

        };

    }

    if(this.search){

        this.search.oninput=()=>{

            this.filter(

                this.search.value

            );

        };

    }

}

/******************************************************************************
 * Add CAN Frame
 ******************************************************************************/

CANMonitor.addFrame=function(frame){

    if(this.paused)
        return;

    this.frames.push(frame);

    if(this.frames.length>this.maxFrames)

        this.frames.shift();

    this.renderRow(frame);

}

/******************************************************************************
 * Render Row
 ******************************************************************************/

CANMonitor.renderRow=function(frame){

    if(!this.tbody)
        return;

    const row=document.createElement("tr");

    row.dataset.id=frame.id;

    row.innerHTML=`

    <td>${frame.timestamp}</td>

    <td>${frame.id}</td>

    <td>${frame.name}</td>

    <td>${frame.dlc}</td>

    <td>${frame.raw}</td>

    <td>${this.decodeText(frame.decode)}</td>

    `;

    this.tbody.prepend(row);

    while(this.tbody.rows.length>this.maxFrames)

        this.tbody.deleteRow(

            this.tbody.rows.length-1

        );

}

/******************************************************************************
 * Decode Text
 ******************************************************************************/

CANMonitor.decodeText=function(obj){

    if(!obj)
        return "";

    return Object.entries(obj)

        .map(

            ([k,v])=>`${k}: ${v}`

        )

        .join(" | ");

}

/******************************************************************************
 * Filter Rows
 ******************************************************************************/

CANMonitor.filter=function(id){

    id=id.toLowerCase();

    [...this.tbody.rows].forEach(row=>{

        row.style.display=

            row.dataset.id

            .toLowerCase()

            .includes(id)

            ?

            ""

            :

            "none";

    });

}

/******************************************************************************
 * Clear
 ******************************************************************************/

CANMonitor.clear=function(){

    this.frames=[];

    if(this.tbody)

        this.tbody.innerHTML="";

}

/* --- gauge.js --- */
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

/* --- logBuffer.js --- */
/******************************************************************************
 *
 * logBuffer.js
 *
 ******************************************************************************/

const LogBuffer={

    rows:[],

    maxRows:100000,

    listeners:[]

};

/******************************************************************************
 * Add Row
 ******************************************************************************/

LogBuffer.add=function(row)
{

    this.rows.push(row);

    if(this.rows.length>this.maxRows)

        this.rows.shift();

    this.notify(row);

}

/******************************************************************************
 * Clear
 ******************************************************************************/

LogBuffer.clear=function()
{

    this.rows=[];

}

/******************************************************************************
 * Get All
 ******************************************************************************/

LogBuffer.getAll=function()
{

    return this.rows;

}

/******************************************************************************
 * Size
 ******************************************************************************/

LogBuffer.size=function()
{

    return this.rows.length;

}

/******************************************************************************
 * Subscribe
 ******************************************************************************/

LogBuffer.subscribe=function(callback)
{

    this.listeners.push(callback);

}

/******************************************************************************
 * Notify
 ******************************************************************************/

LogBuffer.notify=function(row)
{

    this.listeners.forEach(callback=>{

        callback(row);

    });

}

/* --- logger.js --- */
/******************************************************************************
 *
 * logger.js
 *
 ******************************************************************************/

const Logger = {

    logging: false,

};

/******************************************************************************
 * Initialize Logging
 ******************************************************************************/

Logger.init = function () {

    MotorState.subscribe(

        this.capture.bind(this)

    );

};

/******************************************************************************
 * Start Logging
 ******************************************************************************/

Logger.start = function () {

    this.logging = true;

};

/******************************************************************************
 * Stop Logging
 ******************************************************************************/

Logger.stop = function () {

    this.logging = false;

};

/******************************************************************************
 * Capture
 ******************************************************************************/

Logger.capture = function (state) {

    if (!this.logging)

        return;

    LogBuffer.add({

        time: performance.now(),

        rpm: state.motor.rpm,

        voltage: state.battery.voltage,

        current: state.motor.motorCurrent,

        power: state.motor.power,

        temperature: state.temperature.motor,

        duty: state.motor.duty,

        fault: state.fault.text

    });

};

/******************************************************************************
 * Clear Logger
 ******************************************************************************/

Logger.clear = function () {

    LogBuffer.clear();

};

/******************************************************************************
 * Sample Count
 ******************************************************************************/

Logger.count = function () {

    return LogBuffer.size();

};

/******************************************************************************
 * Is Logging
 ******************************************************************************/

Logger.isLogging = function () {

    return this.logging;

};

/******************************************************************************
 * Set Sampling Interval
 ******************************************************************************/

Logger.setInterval = function (ms) {

    if (ms < 10)
        ms = 10;

    this.interval = ms;

};

/******************************************************************************
 * Get Sampling Interval
 ******************************************************************************/

Logger.getInterval = function () {

    return this.interval;

};

/******************************************************************************
 * Get Logger Status
 ******************************************************************************/

Logger.getStatus = function () {

    return {

        logging: this.logging,

        interval: this.interval,

        samples: this.count()

    };

};

/* --- csvExporter.js --- */
/******************************************************************************
 *
 * csvExporter.js
 *
 ******************************************************************************/

const CSVExporter = {};

/******************************************************************************
 * Create Header
 ******************************************************************************/

CSVExporter.createHeader = function ()
{

    return [

        "Time (s)",
 
        "RPM",

        "Voltage (V)",

        "Current",

        "Power (W)",

        "Motor Temperature (°C)",

        "Duty Cycle (%)",

        "Fault"

    ];

};

/******************************************************************************
 * Create Row
 ******************************************************************************/

CSVExporter.createRow = function (row)
{

    return [

        row.time,

        row.rpm,

        row.voltage,

        row.current,

        row.power,

        row.temperature,

        row.duty,

        row.fault

    ];

};

/******************************************************************************
 * Build CSV
 ******************************************************************************/

CSVExporter.build = function ()
{

    const rows = LogBuffer.getAll();

    const csv = [];

    csv.push(

        this.createHeader().join(",")

    );

    rows.forEach(row=>{

        csv.push(

            this.createRow(row).join(",")

        );

    });

    return csv.join("\n");

};

/******************************************************************************
 * Download CSV
 ******************************************************************************/

CSVExporter.download = function ()
{

    const csv = this.build();

    const blob = new Blob(

        [csv],

        {

            type:"text/csv"

        }

    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download =

        "motor_log.csv";

    link.click();

    URL.revokeObjectURL(url);

};

/* --- loggerToolbar.js --- */
/******************************************************************************
 *
 * loggerToolbar.js
 *
 ******************************************************************************/

const LoggerToolbar = {

    initialized:false,

    elements:{}

};

/******************************************************************************
 * Cache DOM Elements
 ******************************************************************************/

LoggerToolbar.cacheDOM=function(){

    this.elements={

        start:document.getElementById("btnStartLog"),

        stop:document.getElementById("btnStopLog"),

        clear:document.getElementById("btnClearLog"),

        export:document.getElementById("btnExportCSV"),

        counter:document.getElementById("logCounter")

    };

}

/******************************************************************************
 * Initialize Logger Toolbar
 ******************************************************************************/

LoggerToolbar.init=function(){

    if(this.initialized)

        return;

    this.cacheDOM();

    this.bindEvents();

    this.subscribe();

    this.initialized=true;

}

/******************************************************************************
 * Bind Events
 ******************************************************************************/

LoggerToolbar.bindEvents=function(){

    this.elements.start.onclick=()=>{

        Logger.start();

    };

    this.elements.stop.onclick=()=>{

        Logger.stop();

    };

    this.elements.clear.onclick=()=>{

        Logger.clear();

        this.updateCounter();

    };

    this.elements.export.onclick=()=>{

        CSVExporter.download();

    };

}

/******************************************************************************
 * Subscribe to LogBuffer Updates
 ******************************************************************************/

LoggerToolbar.subscribe=function(){

    LogBuffer.subscribe(()=>{

        this.updateCounter();

    });

}

/******************************************************************************
 * Update Log Counter
 ******************************************************************************/

LoggerToolbar.updateCounter=function(){

    this.elements.counter.textContent=

        Logger.count()+" Samples";

}

/* --- pid.js --- */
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


/* --- settings.js --- */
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

/* --- ui.js --- */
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

/* --- app.js --- */
/* Khởi tạo toàn bộ */

const App = {
    version: "1.0.0",

    started: false
}

/******************************************************************************
 * Register WebSocket Events
 ******************************************************************************/

App.bindWebSocket = function () {

    WebSocketManager.on(

        "connected",

        () => {

            UI.updateConnection(true);

        }

    );

    WebSocketManager.on(

        "disconnected",

        () => {

            UI.updateConnection(false);

        }

    );

}

/******************************************************************************
 * Initialize Application
 ******************************************************************************/

App.init = function () {

    console.log("--------------------------------");

    console.log("ESP32 Motor Controller Dashboard");

    console.log("Version :", this.version);

    console.log("--------------------------------");

    this.initModules();

    this.bindEvents();

    this.bindWebSocket();

    WebSocketManager.init();

};

/******************************************************************************
 * Initialize All Modules
 ******************************************************************************/

App.initModules = function () {

    console.log("Initialize Dashboard...");
    Dashboard.init();

    console.log("Initialize BMS...");
    if (typeof BMS !== "undefined") {
        BMS.init();
    }

    console.log("Initialize Realtime Chart...");
    RealtimeChart.init();

    console.log("Initialize CAN Monitor...");
    CANMonitor.init();

    console.log("Initialize Logger...");
      if (typeof Auth !== "undefined" && Auth.role === "admin") {
          API.logger.start();
      }

    console.log("Initialize Logger Toolbar...");
    LoggerToolbar.init();

    console.log("Initialize API...");
    API.init();

    console.log("Initialize UI...");
    UI.init();
    
    if (typeof MotorLimitsUI !== "undefined") {
        console.log("Initialize MotorLimitsUI...");
        MotorLimitsUI.init();
    }

    console.log("Initialize Router...");
    Router.init();

};

/******************************************************************************
 * Bind Browser Events
 ******************************************************************************/

App.bindEvents = function () {

    // window.addEventListener("resize", () => {

    //     RealtimeChart.bindResize();

    // });

    RealtimeChart.bindResize();

};

/******************************************************************************
 * Start Application
 ******************************************************************************/

App.start = function () {

    if (this.started)

        return;

    this.started = true;

    console.log("Application Started");

};

/******************************************************************************
 * Stop Application
 ******************************************************************************/

App.stop = function () {

    if (!this.started)

        return;

    this.started = false;

    console.log("Application Stopped");

};

/******************************************************************************
 * Restart Application
 ******************************************************************************/

App.restart = function () {

    this.stop();

    this.start();

};

/******************************************************************************
 * Show Version
 ******************************************************************************/

App.showVersion = function () {

    console.log(

        "Dashboard Version :",

        this.version

    );

};

/******************************************************************************
 * DOM Ready
 ******************************************************************************/

window.addEventListener("DOMContentLoaded", () => {

    App.init();

    App.start();

});

/* --- diagnostics.js --- */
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


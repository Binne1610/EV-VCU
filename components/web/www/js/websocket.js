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
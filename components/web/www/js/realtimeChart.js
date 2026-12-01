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
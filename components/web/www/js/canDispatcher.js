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
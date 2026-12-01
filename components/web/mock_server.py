import asyncio
import json
import math
import time
import os
import random
from aiohttp import web

frame_counter = 0

async def login_handler(request):
    try:
        data = await request.json()
        if data.get("password") == "12345678":
            return web.json_response({"ok": True, "token": "admin_mock_token"})
        else:
            return web.json_response({"ok": False, "message": "Sai mat khau"})
    except:
        return web.json_response({"ok": False, "message": "Invalid request"})

async def guest_handler(request):
    return web.json_response({"ok": True, "token": "guest_mock_token"})

async def logout_handler(request):
    return web.json_response({"ok": True})

async def ws_receiver(ws):
    async for msg in ws:
        if msg.type == web.WSMsgType.TEXT:
            try:
                data = json.loads(msg.data)
                print(f"Received WS: {data}")
                
                # Mock Ping
                if data.get("type") == "heartbeat":
                    pass # Ignore
                    
                # Mock PID response
                if data.get("type") == "pid" and data.get("action") == "read":
                    await ws.send_json({
                        "type": "pid",
                        "kp": 0.005,
                        "ki": 0.001,
                        "kd": 0.0001
                    })
                    
            except Exception as e:
                print(f"Error parsing WS message: {e}")
        elif msg.type == web.WSMsgType.ERROR:
            print('ws connection closed with exception %s' % ws.exception())

async def ws_sender(ws):
    global frame_counter
    start_time = time.time()
    faults = ["NONE", "OVER_VOLTAGE", "NONE", "ABS_OVER_CURRENT", "NONE", "OVER_TEMP_MOTOR", "NONE"]
    
    try:
        while True:
            t = time.time() - start_time
            
            rpm = 2500 + 1500 * math.sin(t * 0.5)
            current = 10 + 20 * abs(math.sin(t * 0.5))
            voltage = 48.0 - (current * 0.05)
            duty = abs(math.sin(t * 0.5)) * 100
            throttle = abs(math.sin(t * 0.5)) * 3.3
            temp_motor = 30 + (t * 0.1) % 50
            temp_mos = 35 + (t * 0.15) % 60
            
            fault_idx = int(t / 5) % len(faults)
            current_fault = faults[fault_idx]
            
            frame_counter += 1

            payload = {
                "type": "telemetry",
                "motor": {
                    "rpm": round(rpm, 2),
                    "motorCurrent": round(current, 2),
                    "power": round(voltage * current, 2),
                    "duty": round(duty, 2),
                    "throttle": round(throttle, 2)
                },
                "battery": {
                    "voltage": round(voltage, 2),
                    "current": round(current, 2),
                    "soc": round(min(100, max(0, (voltage - 40) / 10 * 100)), 1)
                },
                "temperature": {
                    "motor": round(temp_motor, 1),
                    "mos": round(temp_mos, 1)
                },
                "fault": {
                    "code": fault_idx,
                    "text": current_fault,
                    "warning": current_fault != "NONE"
                },
                "can": {
                    "connected": True,
                    "frameCounter": frame_counter
                }
            }

            await ws.send_json(payload)
            
            if frame_counter % 10 == 0:
                timestamp = time.strftime('%H:%M:%S', time.localtime())
                
                can_frames = [
                    {
                        "type": "can", "id": "0x00000905", "dlc": 8, "raw": "00 00 0F A0 00 00 00 00", "timestamp": timestamp,
                        "decode": { "ERPM": round(rpm * 7, 0), "Current": f"{round(current, 1)}A", "Duty Cycle": f"{round(duty, 1)}%" }
                    },
                    {
                        "type": "can", "id": "0x00000E05", "dlc": 8, "raw": "00 00 00 00 00 00 00 00", "timestamp": timestamp,
                        "decode": { "Ah Used": "12.5 Ah", "Ah Charged": "2.1 Ah" }
                    },
                    {
                        "type": "can", "id": "0x00000F05", "dlc": 8, "raw": "00 00 00 00 00 00 00 00", "timestamp": timestamp,
                        "decode": { "Wh Used": "600 Wh", "Wh Charged": "100 Wh" }
                    },
                    {
                        "type": "can", "id": "0x00001005", "dlc": 8, "raw": "00 00 00 00 00 00 00 00", "timestamp": timestamp,
                        "decode": { "Temp Fet": f"{round(temp_mos, 1)}C", "Temp Motor": f"{round(temp_motor, 1)}C", "Current In": f"{round(current, 1)}A", "PID position": "0.0" }
                    },
                    {
                        "type": "can", "id": "0x00001B05", "dlc": 8, "raw": "00 00 00 00 00 00 00 00", "timestamp": timestamp,
                        "decode": { "Tachometer": "123456", "Voltage In": f"{round(voltage, 1)}V" }
                    },
                    {
                        "type": "can", "id": "0x00003A05", "dlc": 8, "raw": "00 00 00 00 00 00 00 00", "timestamp": timestamp,
                        "decode": { "ADC1": "1.2V", "ADC2": "0.0V", "ADC3": "0.0V", "PPM": "50%" }
                    },
                    {
                        "type": "can", "id": "0x00000505", "dlc": 8, "raw": "00 00 00 00 00 00 00 00", "timestamp": timestamp,
                        "decode": { "Node": "VESC", "Info": "Fault Code Chunk (FILL_RX_BUFFER)" }
                    },
                    {
                        "type": "can", "id": "0x00000705", "dlc": 6, "raw": "00 00 00 00 00 00", "timestamp": timestamp,
                        "decode": { "Node": "VESC", "Info": "Fault Code End (PROCESS_RX_BUFFER)" }
                    },
                    {
                        "type": "can", "id": "0x00000200", "dlc": 8, "raw": "00 00 00 00 00 00 00 00", "timestamp": timestamp,
                        "decode": { "Pack Volts": "48.20V", "Current": "15.00A", "SOC": "85%" }
                    },
                    {
                        "type": "can", "id": "0x00000201", "dlc": 5, "raw": "00 00 00 00 00", "timestamp": timestamp,
                        "decode": { "Cell": "0", "Volts": "4.15V", "SOC": "85%", "Temp": "32C" }
                    }
                ]
                
                for f in can_frames:
                    await ws.send_json(f)

            await asyncio.sleep(0.05)
    except asyncio.CancelledError:
        pass
    except Exception as e:
        print(f"WS Sender Error: {e}")

async def websocket_handler(request):
    ws = web.WebSocketResponse()
    await ws.prepare(request)
    print("WebSocket connected")
    
    sender_task = asyncio.create_task(ws_sender(ws))
    receiver_task = asyncio.create_task(ws_receiver(ws))
    
    done, pending = await asyncio.wait(
        [sender_task, receiver_task],
        return_when=asyncio.FIRST_COMPLETED
    )
    
    for task in pending:
        task.cancel()
        
    print("WebSocket disconnected")
    return ws

async def index_handler(request):
    base_dir = os.path.dirname(os.path.abspath(__file__))
    return web.FileResponse(os.path.join(base_dir, 'www', 'index.html'))

app = web.Application()
app.router.add_get('/ws', websocket_handler)
app.router.add_post('/api/login', login_handler)
app.router.add_post('/api/guest', guest_handler)
app.router.add_post('/api/logout', logout_handler)
app.router.add_get('/', index_handler)

base_dir = os.path.dirname(os.path.abspath(__file__))
app.router.add_static('/', os.path.join(base_dir, 'www/'))

if __name__ == '__main__':
    print("=======================================")
    print("Mock Server is running at:")
    print("http://localhost:8081/")
    print("Password Admin: 12345678")
    print("Press Ctrl+C to stop.")
    print("=======================================")
    web.run_app(app, host='0.0.0.0', port=8081)

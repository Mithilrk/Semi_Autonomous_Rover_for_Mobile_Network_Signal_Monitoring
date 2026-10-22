# Mobile Network Monitoring Rover — Dashboard & Firmware Guide

A real-time telemetry, signal quality monitoring, and motor control dashboard for the ESP32 mobile rover.  
**Official Firmware:** `/Dashboard/Rover_Main_Sketch2/Rover_Main_Sketch2.ino` *(All obsolete sketches have been cleaned up; Sketch 2 is the sole active firmware).*

---

## 📋 Hardware & Sensor Pin Mapping

| Component | Function | Pins / Interface |
|---|---|---|
| **ESP32 DevKit** | Master microcontroller & Wi-Fi Access Point (AP) | Wi-Fi 802.11 b/g/n (`192.168.4.1:5000`), USB UART0 |
| **SIMCOM A7670C** | 4G LTE modem (RSRP, RSRQ, CSQ, Band, Cell ID, Net) | UART1 (`RX: GPIO 16`, `TX: GPIO 17`), 115200 baud |
| **NEO-6M GPS** | Satellite positioning (Latitude, Longitude, Sat count) | UART2 (`RX: GPIO 32`, `TX: GPIO 33`), 9600 baud |
| **MPU6050 IMU** | 3-axis Accel (g), 3-axis Gyro (°/s), Temperature (°C) | I2C (`SDA: GPIO 21`, `SCL: GPIO 22`), Address `0x68` |
| **SSD1306 OLED** | 128×64 Dual-Page auto-cycling status display | I2C (`SDA: GPIO 21`, `SCL: GPIO 22`), Address `0x3C` |
| **L298N Motor Driver** | Dual DC motors differential drive (`F`, `B`, `L`, `R`, `S`) | `IN1: 27`, `IN2: 14`, `IN3: 26`, `IN4: 13` |
| **Active Buzzer** | Dead-zone alarm, reverse warning & horn | `GPIO 25` (Signal), `GND` |

---

## 🚗 Rover Movement Statuses

The firmware tracks both the raw 1-byte command (`'F'`, `'B'`, `'L'`, `'R'`, `'S'`) and the human-readable string `roverStatus`:

| Command Byte | Movement Status String | Motor Pin Outputs (L298N) | Direction Action |
|:---:|:---|:---|:---|
| `'S'` | `STOPPED` | `IN1:L, IN2:L, IN3:L, IN4:L` | All motors powered off / idle |
| `'F'` | `MOVING FWD` | `IN1:H, IN2:L, IN3:L, IN4:H` | Left Forward + Right Forward (Drives Straight Forward) |
| `'B'` | `MOVING REV` | `IN1:L, IN2:H, IN3:H, IN4:L` | Left Reverse + Right Reverse (Drives Straight Backward) |
| `'L'` | `TURNING L` | `IN1:L, IN2:H, IN3:L, IN4:H` | Left Reverse + Right Forward (Differential Pivot Turn Left) |
| `'R'` | `TURNING R` | `IN1:H, IN2:L, IN3:H, IN4:L` | Left Forward + Right Reverse (Differential Pivot Turn Right) |

### Where is Rover Status Displayed?
1. **Physical OLED Screen (SSD1306)**:
   - **Page 1 (Motion & GPS)**: `T: 32.4C  ROV: MOVING FWD`
   - **Page 2 (4G LTE Status)**: `RSRQ: -10.0dB  MOVING FWD`
2. **Telemetry JSON Stream**:
   ```json
   {
     "rover": "MOVING FWD",
     "command": "F",
     "csq": 25,
     "rsrp": -92.00,
     "rsrq": -10.00,
     ...
   }
   ```
3. **Web Dashboard**:
   - Status badge in the **Motor Control Card** pulses green (`MOVING FWD`) while moving and grays out when `STOPPED`.
   - The on-screen **SSD1306 OLED Emulator** mirrors the exact text.

---

## 📺 Dual-Page OLED Auto-Cycling (3 Seconds)

The SSD1306 OLED screen automatically switches every 3 seconds (`OLED_PAGE_INTERVAL = 3000ms`):

### Page 1: MPU6050 Motion & GPS Navigation `[P1/2]`
```text
--- MPU6050 & GPS ---
A:-0.1, 0.6, 0.8
G:3, 2, 0
T:32.4C ROV:MOVING FWD
L:19.0760, 72.8774  (or GPS: SEARCHING...)
SAT: 8         [P1/2]
```

### Page 2: 4G LTE Modem & Cellular Status `[P2/2]`
```text
--- 4G LTE STATUS ---
NET: LTE Online
CSQ:25  B:EUTRAN-BAND3
RSRP: -92 dBm
RSRQ: -10.0 dB MOVING FWD
AP:ROVER_ESP32  [P2/2]
```

---

## 🚀 How to Connect & Drive

### Method 1: Wireless via ESP32 Access Point (Recommended)
1. Flash **`Rover_Main_Sketch2.ino`** to your ESP32.
2. The ESP32 starts its own Wi-Fi Access Point in 0.1 seconds:
   - **SSID:** `ROVER_ESP32`
   - **Password:** `rover123`
   - **IP:** `192.168.4.1` (TCP Server Port: `5000`)
3. Connect your laptop Wi-Fi to **`ROVER_ESP32`**.
4. Run the dashboard (`npm run dev`) on your laptop and open `http://localhost:3000`.
5. The dashboard connects to `192.168.4.1:5000` automatically.

### Method 2: Direct USB Cable (WebSerial)
1. Plug the ESP32 into your laptop via USB.
2. **Make sure the Arduino IDE Serial Monitor is closed** (so the COM port is free).
3. Open the dashboard in Google Chrome, Microsoft Edge, or Opera.
4. Click **Connect USB Serial** in the top-right header and select your ESP32 COM port.
5. Live telemetry streams over cable, and WASD controls drive the rover directly over serial at 115200 baud!

---

## 🎮 Driving Controls
- **W** or **↑**: Forward (`'F'`)
- **S** or **↓**: Backward (`'B'`)
- **A** or **←**: Turn Left (`'L'`)
- **D** or **→**: Turn Right (`'R'`)
- **Space** or **Esc**: Emergency Stop (`'S'`)
- **H**: Sound Vehicle Horn / Locator Buzzer (`'H'`)

The dashboard features **Hold-to-Move** with an active 250ms heartbeat, preventing the ESP32 safety timeout (`COMMAND_TIMEOUT = 2500ms`) from halting the rover while holding down keys. Releasing any key immediately halts the rover.

---

## 🔊 Active Buzzer Functional System (GPIO 25)

The hardware buzzer connected to **GPIO 25** provides 3 distinct functions:
1. **Cellular Dead-Zone Audible Alarm**:
   When the rover enters a cellular coverage hole or drop zone (**RSRP $< -110\text{ dBm}$** or **CSQ $< 5$**), the buzzer emits a warning beep so the field operator knows without looking at the screen.
2. **Reverse Safety Warning Beeper**:
   When driving backward (`'B'`), it sounds periodic non-blocking warning pulses (matching AGV robotics safety standards).
3. **Remote Vehicle Locator / Horn (`'H'`)**:
   Press **H** or click the **SOUND HORN** button in the dashboard to locate the rover in outdoor terrain.
4. **Boot Confirmation Chime**:
   Sounds 2 quick chirps during `setup()` to confirm successful firmware initialization.

---

## 🔧 MPU6050 Troubleshooting & Auto-Recovery

If the MPU6050 stops reading or returns 0:
1. **Physical Wiring**:
   - `VCC` -> ESP32 `3.3V` (or `5V` if your GY-521 board has an on-board 3.3V LDO regulator)
   - `GND` -> ESP32 `GND`
   - `SDA` -> ESP32 `GPIO 21`
   - `SCL` -> ESP32 `GPIO 22`
   - `AD0` -> Connect `AD0` to `GND` to lock the address to `0x68`. If left floating or connected to `3.3V`, its address shifts to `0x69`.
2. **Motor Vibration & Power Glitches**:
   - DC motors draw high inrush current spikes when starting, which can cause a momentary voltage sag that resets the MPU6050 into internal sleep mode (Register `0x6B = 0x40`).
   - **Firmware Auto-Recovery**: `Rover_Main_Sketch2.ino` now continuously monitors the I2C bus and auto-detects both `0x68` and `0x69`. If communication is lost, it automatically wakes up and re-initializes the MPU6050 every 3 seconds without needing to reboot the ESP32.


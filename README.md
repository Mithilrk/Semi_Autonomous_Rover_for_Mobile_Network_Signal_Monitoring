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
| **L298N Motor Driver** | Dual DC motors differential drive (`F`, `B`, `L`, `R`, `S`) | `IN1: 27`, `IN2: 18`, `IN3: 26`, `IN4: 19` |
| **Active Buzzer** | Dead-zone alarm, reverse warning & horn | `GPIO 25` (Signal), `GND` |
| **Chassis** | 3-Wheel differential drive (2 Rear DC gearmotors + 1 Front dummy / swivel caster wheel) | Eliminates turning scrub friction; significantly lowers current draw on L298N |

---

## 🚗 Rover Movement Statuses (Differential Drive with Caster)

The firmware tracks both the raw 1-byte command (`'F'`, `'B'`, `'L'`, `'R'`, `'S'`) and the human-readable string `roverStatus`:

| Command Byte | Movement Status String | Motor Pin Outputs | Direction Action |
|:---:|:---|:---|:---|
| `'S'` | `STOPPED` | `IN1:L, IN2:L, IN3:L, IN4:L` | Both motors idle / brake |
| `'F'` | `MOVING FWD` | `IN1:H, IN2:L, IN3:L, IN4:H` | Left Fwd + Right Fwd (Drives straight; caster follows) |
| `'B'` | `MOVING REV` | `IN1:L, IN2:H, IN3:H, IN4:L` | Left Rev + Right Rev (Drives reverse; buzzer beeps) |
| `'L'` | `TURNING L` | `IN1:L, IN2:H, IN3:L, IN4:H` | Left Rev + Right Fwd (Zero-radius pivot spin Left) |
| `'R'` | `TURNING R` | `IN1:H, IN2:L, IN3:H, IN4:L` | Left Fwd + Right Rev (Zero-radius pivot spin Right) |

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

---

## 🗺️ Universal Offline Field Mapping (Zero Internet Required)

### Why standard web maps fail during rover Wi-Fi tests
When your laptop or phone connects to the Rover's Wi-Fi Access Point (`ROVER_ESP32`), there is **no internet connection** (the ESP32 is a standalone local AP without a cellular gateway). Traditional web maps (Leaflet/OpenStreetMap) request raster tiles from external internet servers (`tile.openstreetmap.org`), which fail immediately without internet, rendering an empty black/gray void.

### Our Multi-Layer Offline Solution:
1. **📐 Tactical Offline Field Grid (100% Offline)**:
   - Client-side canvas engine generates high-contrast tactical coordinate tiles with meter gridlines directly from browser memory without any network requests.
   - Dynamic concentric distance range rings (10m, 25m, 50m) centered on the rover's live GPS coordinates.
   - Automatically centers and pans as soon as the NEO-6M GPS acquires a satellite fix.
2. **💾 Pre-cache Local Tiles (IndexedDB / CacheStorage)**:
   - While connected to home Wi-Fi or mobile data, click **"Cache Map Area"** in the map toolbar.
   - It pre-fetches and saves zoom 16–18 OpenStreetMap tiles around your survey location into browser cache.
   - When offline on the rover AP, the custom tile engine serves tiles directly from browser storage!
3. **🚀 Simulate Survey Run (Indoor Viva & Reviewer Demo Mode)**:
   - When demonstrating inside a classroom, seminar hall, or desk where concrete roofs block outdoor GPS satellites (`sat = 0`), click **"Simulate Survey Run"**.
   - It generates a realistic drive-test survey trajectory, demonstrating live thermal aura diffusion, dead-zone buzzer alarms, and 4G/3G/2G handoffs on screen!

---

## ⚡ Motor Driver Upgrade Guide: DRV8833 vs TB6612FNG

Replacing the legacy L298N driver with a modern MOSFET driver solves the under-voltage and floor stalling issue:
- **The Problem with L298N:** Uses old bipolar transistors that drop **1.4V to 2.0V as internal heat**. A 7.4V 2S battery collapses to under 5.4V (and 2.3V under motor load), causing the yellow gearmotors to stall on the floor.
- **The Fix with DRV8833 / TB6612FNG:** Both use modern **MOSFET H-bridges with low $R_{DS(on)}$ (less than $0.2\text{ }\Omega$)**. Voltage drop is virtually **0.1V**, delivering the full 7.4V battery voltage directly to the motors with massive torque!

### Option 1: DRV8833 (Recommended — Easiest Drop-in Replacement)
- **Voltage:** 2.7V to 10.8V (ideal for 2S Li-ion 7.4V).
- **Current:** 1.2A continuous per bridge (2.0A peak).
- **Firmware compatibility:** 100% drop-in identical truth table to L298N! No firmware code changes needed.
- **Wiring to ESP32:**
  - `VM` -> 2S Battery (+) (7.4V nom.)
  - `GND` -> Battery (-) and ESP32 GND (Common Ground)
  - `EEP` / `SLEEP` -> Connect to ESP32 `3.3V` (Must be HIGH to wake the chip)
  - `IN1` -> ESP32 `GPIO 27`
  - `IN2` -> ESP32 `GPIO 14`
  - `IN3` -> ESP32 `GPIO 26`
  - `IN4` -> ESP32 `GPIO 13`
  - `OUT1`, `OUT2` -> Left Motors
  - `OUT3`, `OUT4` -> Right Motors

### Option 2: TB6612FNG (Excellent Performance & Speed Control)
- **Voltage:** `VM` 4.5V to 13.5V, `VCC` 2.7V to 5.5V.
- **Current:** 1.2A continuous (3.2A peak).
- **Wiring to ESP32:**
  - `VM` -> 2S Battery (+) (7.4V nom.)
  - `VCC` -> ESP32 `3.3V` (Logic power)
  - `GND` -> Battery (-) and ESP32 GND
  - `STBY` -> Connect to ESP32 `3.3V` (Enables driver operation; if 0V, motors won't move!)
  - `PWMA` -> Connect to ESP32 `3.3V` (100% speed) or PWM pin
  - `PWMB` -> Connect to ESP32 `3.3V` (100% speed) or PWM pin
  - `AIN1` -> ESP32 `GPIO 27`
  - `AIN2` -> ESP32 `GPIO 14`
  - `BIN1` -> ESP32 `GPIO 26`
  - `BIN2` -> ESP32 `GPIO 13`
  - `AO1`, `AO2` -> Left Motors
  - `BO1`, `BO2` -> Right Motors

---

## 📱 How to Run & Drive the Rover from a Smartphone

**Yes, the dashboard is 100% mobile-ready!** The UI automatically adapts to phone screens with a dedicated touch-friendly D-Pad, touch event listeners (`onPointerDown`/`onPointerUp`), `touch-none` gesture prevention, and full telemetry inspection.

### Step-by-Step Instructions:

#### Scenario A: Direct Outdoor / Field Testing (No External Wi-Fi Router)
1. **Power up the rover:** The ESP32 starts Access Point `ROVER_ESP32` (Password: `rover123`).
2. **Laptop as Web Host:**
   - Connect your laptop to `ROVER_ESP32`. The ESP32 assigns your laptop an IP like `192.168.4.2`.
   - Run the dashboard dev server on your laptop: `npm run dev`.
3. **Connect Your Phone:**
   - On your phone (Android or iPhone), go to **Wi-Fi Settings** and connect to **`ROVER_ESP32`** (`rover123`).
   - ⚠️ **Important:** Android or iOS will display a prompt: *"ROVER_ESP32 has no internet. Stay connected?"* -> **Tap YES / Keep Connection** (if you ignore this, the phone will automatically disconnect!).
4. **Open Dashboard on Phone:**
   - Open Chrome or Safari on your phone.
   - Navigate to `http://<laptop-ip>:3000` (e.g. `http://192.168.4.2:3000`).
   - Drive the rover using the large on-screen touchscreen buttons with real-time haptic/visual feedback!

#### Scenario B: Mobile Hotspot Mode
1. Turn on **Personal Hotspot** on your phone (e.g. SSID: `RoverHotspot`, Password: `password123`).
2. Connect your laptop to your phone hotspot.
3. Open `http://<laptop-ip>:3000` in the phone browser.

#### Scenario C: Cloud Link (Over Cellular Data)
1. Open the hosted cloud URL directly on your phone:
   `https://ais-pre-4nevl67oobsvgc7gci7zvl-393008204095.asia-southeast1.run.app`
2. All touch controls, charts, offline tactical grid, and telemetry views work smoothly right in your mobile browser.

---

## 📊 Reviewer LTE Band & Cellular Propagation Analysis (B3, B5, B40 & 2G)

Designed to fulfill project viva and telecommunication engineering evaluation criteria:

### 1. Cellular Frequency Band Filtering
- Filter survey samples by **[All]**, **[4G LTE]**, **[Band 3 - 1800MHz]**, **[Band 5 - 850MHz]**, **[Band 40 - 2300MHz]**, and **[2G GSM - 900MHz]**.
- The heatmap and charts dynamically update to show signal distribution under each specific carrier frequency.

### 2. Side-by-Side Frequency Propagation Table
- **Band 3 (1800 MHz FDD):** Primary urban LTE backbone for Jio, Airtel, and Vi. Balanced capacity and range.
- **Band 5 (850 MHz FDD):** Sub-1GHz low-frequency carrier with the highest wall penetration into basements and labs.
- **Band 40 (2300 MHz TDD):** High-speed carrier that suffers the highest attenuation through concrete (the main source of indoor dead zones).
- **2G GSM (900 MHz):** Legacy voice fallback supported by Airtel and Vi (Jio is pure 4G and does not support 2G).

### 3. Hardware Modem Mode Control (AT+CNMP)
- **Auto (4G + 2G)**: Sends `'A'` (`AT+CNMP=2`)
- **Force 4G LTE Only**: Sends `'4'` (`AT+CNMP=38`) — *Recommended for Jio 4G*
- **Force 2G GSM Fallback**: Sends `'2'` (`AT+CNMP=13`) — *For Airtel / Vi testing*
- The modem executes the AT command, buzzer sounds a confirmation chirp, and telemetry updates live.


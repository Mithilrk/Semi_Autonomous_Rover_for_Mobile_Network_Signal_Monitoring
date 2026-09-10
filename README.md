# Mobile Network Monitoring Rover — Dashboard & Firmware Guide

A real-time telemetry, signal quality monitoring, and motor control dashboard for the ESP32 mobile rover. The rover analyzes 4G LTE cellular coverage (SIMCOM A7670C), tracks GPS location (TinyGPSPlus), measures 6-DOF inertial dynamics (MPU6050 IMU), displays metrics on a dual-page SSD1306 OLED screen, and operates dual DC motors via an L298N driver.

---

## 📋 What Hardware & Sensors Are Included?

| Component | Function | Pins / Interface |
|---|---|---|
| **ESP32 DevKit** | Dual-core master microcontroller & Wi-Fi AP | Wi-Fi 802.11 b/g/n, UART0 (USB) |
| **SIMCOM A7670C** | 4G LTE modem (RSRP, RSRQ, CSQ, Band, Cell ID, Net) | UART1 (`RX: GPIO 16`, `TX: GPIO 17`), 115200 baud |
| **NEO-6M GPS** | Satellite positioning (Latitude, Longitude, Sat count) | UART2 (`RX: GPIO 32`, `TX: GPIO 33`), 9600 baud |
| **MPU6050 IMU** | 3-axis Accel (g), 3-axis Gyro (°/s), Temperature (°C) | I2C (`SDA: GPIO 21`, `SCL: GPIO 22`), Address `0x68` |
| **SSD1306 OLED** | 128×64 Monochrome dual-page status display | I2C (`SDA: GPIO 21`, `SCL: GPIO 22`), Address `0x3C` |
| **L298N Motor Driver** | Dual DC motors differential drive (`F`, `B`, `L`, `R`, `S`) | `IN1: 27`, `IN2: 14`, `IN3: 26`, `IN4: 13` |

---

## ❓ Frequently Asked Questions

### When I connect to the rover's Wi-Fi, does the browser open automatically?
**No, it does not open automatically.**  
The ESP32 creates an Access Point (`ROVER_ESP32`), but inside its code it runs a **raw TCP socket server on port 5000** (not a captive portal web page). It does not automatically launch a browser.

**What to do instead:**
1. Connect your laptop Wi-Fi to **`ROVER_ESP32`** (password: `rover123`).
2. Run the dashboard (`npm run dev`) on your laptop.
3. Open your browser and navigate to:
   ```
   http://localhost:3000
   ```
4. The dashboard's built-in TCP bridge connects automatically to `192.168.4.1:5000` and streams the rover's live data onto your screen!

---

## 🚀 How to Receive Data

### Method 1: Wirelessly via Wi-Fi (Field Testing)

1. **Power the Rover**: Connect a 2S or 3S Li-Po battery to the rover's power switch.
2. **Connect to Wi-Fi**:
   - On your laptop, search for Wi-Fi networks.
   - Select **`ROVER_ESP32`**.
   - Enter password: **`rover123`**.
   - Your laptop will receive an IP address (like `192.168.4.2`).
3. **Launch the Dashboard**:
   ```bash
   npm run dev
   ```
   *(Note for Windows PowerShell: If you get a script disabled error, run `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned` or use `npm.cmd run dev`)*
4. **Open in Browser**: Navigate to `http://localhost:3000`.
5. **Connect**:
   - In the top right bar, click the connection pill (or settings icon).
   - Verify IP is `192.168.4.1` and Port is `5000`.
   - Turn OFF "Built-in Hardware Simulator".
   - Click **Connect to Rover**.
   - Live telemetry packets will stream every 5 seconds!

---

### Method 2: Through USB Cable (Bench Testing / No Wi-Fi Needed)

1. **Install Driver**: If on Windows, ensure the Silicon Labs CP210x driver is installed (included in `/CP210x_Universal_Windows_Driver (4)`).
2. **Plug In Cable**: Connect the ESP32 to your laptop using a micro-USB / USB-C data cable.
3. **Open in Chrome / Edge / Opera**: Open `http://localhost:3000` (or the AI Studio development URL).
4. **Select Serial Port**:
   - Click the connection button in the top navigation bar.
   - Under **Direct USB Serial (CP210x / 115200)**, click **Select Serial / COM Port**.
   - Choose your ESP32 COM port and click **Connect**.
5. **Enjoy Direct Streaming**: Telemetry and motor commands (`W`, `A`, `S`, `D`, `Space`) will communicate with the ESP32 directly via USB at 115200 baud.

---

### Method 3: Built-in Simulation Mode (Offline / Demo)

If you don't have the physical hardware powered on:
- Open the dashboard.
- Toggle **Hardware Sim** ON in the connection modal.
- Test driving the rover with the D-pad/keyboard, watch real-time GPS trajectory on the map, inspect IMU movements, and view LTE signal charts.

---

## 🎮 Rover Motor Driving Controls

| Key | Action | ESP32 Command Byte |
|---|---|---|
| **W** or **↑** | Drive Forward | `'F'` |
| **S** or **↓** | Drive Backward | `'B'` |
| **A** or **←** | Turn Left | `'L'` |
| **D** or **→** | Turn Right | `'R'` |
| **Space** or **Esc** | Emergency Stop | `'S'` |

---

## 📊 Telemetry Data Packet Format

Every update interval (5000 ms), the ESP32 transmits a JSON payload formatted as:

```json
{
  "lat": 19.076090,
  "lon": 72.877426,
  "sat": 9,
  "network": "LTE",
  "registration": "HOME",
  "mccmnc": "40445",
  "cell_hex": "2E4B",
  "cell_id": "2885471",
  "band": "EUTRAN-BAND 3",
  "earfcn": "1300",
  "csq": 24,
  "rsrp": -85.2,
  "rsrq": -9.5,
  "ax": 0.012,
  "ay": -0.005,
  "az": 0.981,
  "gx": 0.12,
  "gy": -0.04,
  "gz": 0.00,
  "temperature": 32.4,
  "rover": "STOPPED",
  "command": "S"
}
```

You can record and download these readings to a `.csv` spreadsheet at any time using the **Export CSV** button in the header.

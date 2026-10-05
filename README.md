# Mobile Network Monitoring Rover — Dashboard & Firmware Guide (Sketch 2)

A real-time telemetry, signal quality monitoring, and motor control dashboard for the ESP32 mobile rover using firmware **`Rover_Main_Sketch2.ino`**. The rover analyzes 4G LTE cellular coverage (SIMCOM A7670C), tracks GPS location (TinyGPSPlus), measures 6-DOF inertial dynamics (MPU6050 IMU), displays metrics on a dual-page SSD1306 OLED screen, and operates dual DC motors via an L298N driver.

---

## 📋 Hardware & Sensor Pin Mapping

| Component | Function | Pins / Interface |
|---|---|---|
| **ESP32 DevKit** | Master microcontroller & TCP socket server | Wi-Fi Station (STA) mode, UART0 (USB) |
| **SIMCOM A7670C** | 4G LTE modem (RSRP, RSRQ, CSQ, Band, Cell ID, Net) | UART1 (`RX: GPIO 16`, `TX: GPIO 17`), 115200 baud |
| **NEO-6M GPS** | Satellite positioning (Latitude, Longitude, Sat count) | UART2 (`RX: GPIO 32`, `TX: GPIO 33`), 9600 baud |
| **MPU6050 IMU** | 3-axis Accel (g), 3-axis Gyro (°/s), Temperature (°C) | I2C (`SDA: GPIO 21`, `SCL: GPIO 22`), Address `0x68` |
| **SSD1306 OLED** | 128×64 Monochrome status display | I2C (`SDA: GPIO 21`, `SCL: GPIO 22`), Address `0x3C` |
| **L298N Motor Driver** | Dual DC motors differential drive (`F`, `B`, `L`, `R`, `S`) | `IN1: 27`, `IN2: 14`, `IN3: 26`, `IN4: 13` |

---

## 🚀 How to Connect & Run with `Rover_Main_Sketch2.ino`

### Method 1: Wirelessly via Wi-Fi Hotspot

1. **Configure Wi-Fi in Firmware**:
   - In `/Dashboard/Rover_Main_Sketch2/Rover_Main_Sketch2.ino`:
     ```cpp
     const char* WIFI_SSID = "NAANE";       // Set to your phone or router hotspot
     const char* WIFI_PASSWORD = "12345678"; // Hotspot password
     ```
2. **Flash & Check Serial Monitor**:
   - Open Arduino IDE, flash the ESP32, and open the Serial Monitor at **115200 baud**.
   - Note the printed IP address:
     ```
     WiFi connected!
     ESP32 IP address: 192.168.43.120
     Connect dashboard to: 192.168.43.120:5000
     ```
3. **Launch the Dashboard**:
   ```bash
   npm run dev
   ```
4. **Connect**:
   - Open `http://localhost:3000`.
   - Enter your ESP32's IP address (e.g. `192.168.43.120`) in the connection bar or settings modal and click **Connect**.
   - Telemetry packets stream every 5 seconds, and motor commands dispatch in real-time.

---

### Method 2: Direct USB Cable (WebSerial)

1. Connect the ESP32 to your computer with a USB cable.
2. Open the dashboard in Google Chrome, Microsoft Edge, or Opera.
3. Click the **USB Serial** button in the header (or in Connection Settings).
4. Select your ESP32 COM port and click **Connect**.
5. Telemetry streams and WASD controls transmit directly through USB at 115200 baud!

---

## 🎮 Rover Motor Controls & Safety Heartbeat

| Key / Control | Action | ESP32 Command Byte |
|---|---|---|
| **W** or **↑** | Drive Forward | `'F'` |
| **S** or **↓** | Drive Backward | `'B'` |
| **A** or **←** | Turn Left | `'L'` |
| **D** or **→** | Turn Right | `'R'` |
| **Space** or **Esc** | Emergency Halt | `'S'` |

### Why were controls stopping before, and how is it fixed?
- **Heartbeat Protection**: `Rover_Main_Sketch2.ino` includes an automatic safety check (`COMMAND_TIMEOUT = 1500ms`). If no command was received for over 1.5 seconds, the ESP32 automatically halted motors.
- The dashboard now sends a continuous **250ms heartbeat pulse** while holding down WASD or arrow keys, so the rover drives smoothly without stuttering.
- **Two Drive Modes**:
  - **Hold to Move (Default)**: Rover drives while you hold down the key or on-screen button, and stops immediately when you release.
  - **Toggle / Continuous**: Press once to drive continuously; press Space or click STOP to halt.

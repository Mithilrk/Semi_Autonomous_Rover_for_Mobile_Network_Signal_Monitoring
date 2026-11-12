#include <Wire.h>
#include <WiFi.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <TinyGPSPlus.h>

// ============================================================
//                         WIFI (ACCESS POINT MODE)
// ============================================================

const char* AP_SSID = "ROVER_ESP32";
const char* AP_PASSWORD = "rover123";

WiFiServer server(5000);
WiFiClient laptopClient;

// ============================================================
//                         MOTOR PINS
// ============================================================

#define IN1 27
#define IN2 14
#define IN3 26
#define IN4 13

// ============================================================
//                         BUZZER
// ============================================================

#define BUZZER_PIN 25
unsigned long buzzerEndTime = 0;
bool buzzerActive = false;
unsigned long lastReverseBeep = 0;

// Rover state variables (declared before updateBuzzer)
char currentCommand = 'S';
String roverStatus = "STOPPED";

void triggerBuzzer(unsigned long durationMs = 150) {
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, HIGH);
  buzzerEndTime = millis() + durationMs;
  buzzerActive = true;
}

void updateBuzzer() {
  if (buzzerActive && millis() >= buzzerEndTime) {
    digitalWrite(BUZZER_PIN, LOW);
    buzzerActive = false;
  }

  // Reverse warning beep when driving in reverse ('B')
  if (currentCommand == 'B') {
    if (millis() - lastReverseBeep > 500) {
      lastReverseBeep = millis();
      triggerBuzzer(75);
    }
  }
}

void setupBuzzer() {
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  // 2 short boot confirmation chirps
  digitalWrite(BUZZER_PIN, HIGH); delay(80); digitalWrite(BUZZER_PIN, LOW); delay(60);
  digitalWrite(BUZZER_PIN, HIGH); delay(120); digitalWrite(BUZZER_PIN, LOW);
}

// ============================================================
//                         GPS
// ============================================================

HardwareSerial GPSserial(2);

#define GPS_RX 32
#define GPS_TX 33

TinyGPSPlus gps;

// ============================================================
//                         A7670C
// ============================================================

HardwareSerial modem(1);

#define MODEM_RX 16
#define MODEM_TX 17

// ============================================================
//                         MPU6050
// ============================================================

#define MPU6050_ADDR 0x68
uint8_t activeMPUAddr = 0x68;
bool mpuAvailable = false;
unsigned long lastMPUAttempt = 0;

// ============================================================
//                         OLED
// ============================================================

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_ADDR 0x3C

Adafruit_SSD1306 display(
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  &Wire,
  -1
);

// ============================================================
//                         VARIABLES
// ============================================================

// Network
String networkType = "--";
String registration = "--";
String mccmnc = "--";
String cellHex = "--";
String cellID = "--";
String band = "--";
String earfcn = "--";

// Signal
int csq = -1;
float rsrp = 0;
float rsrq = 0;

// MPU6050
float ax = 0;
float ay = 0;
float az = 0;

float gx = 0;
float gy = 0;
float gz = 0;

float temperature = 0;

// Timing
unsigned long lastLTEUpdate = 0;
unsigned long lastJSONSend = 0;
unsigned long lastOLEDUpdate = 0;
unsigned long lastCommandTime = 0;
unsigned long lastOLEDPageSwitch = 0;

int oledPage = 0; // 0 = MPU6050+GPS, 1 = LTE Status
const unsigned long OLED_PAGE_INTERVAL = 3000; // Switch OLED page every 3 seconds

const unsigned long LTE_INTERVAL = 5000;
const unsigned long JSON_INTERVAL = 5000;
const unsigned long OLED_INTERVAL = 1000;

// Safety timeout (2500ms gives reliable Wi-Fi heartbeat window while ensuring deadman safety)
const unsigned long COMMAND_TIMEOUT = 2500;

// Forward declarations for modem routines
String sendATCommand(String command, unsigned long timeout = 1000);
void getCSQ();
void getRegistration();
void getCPSI();
void getCOPS();

// ============================================================
//                         MOTOR FUNCTIONS
// ============================================================

void stopMotors() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);

  currentCommand = 'S';
  roverStatus = "STOPPED";
}


// ------------------------------------------------------------
// Move Forward: Left wheels forward (HIGH, LOW) + Right wheels forward (LOW, HIGH)
// ------------------------------------------------------------

void moveForward() {

  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);

  currentCommand = 'F';
  roverStatus = "MOVING FWD";
}


// ------------------------------------------------------------
// Move Backward: Left wheels reverse (LOW, HIGH) + Right wheels reverse (HIGH, LOW)
// ------------------------------------------------------------

void moveBackward() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);

  currentCommand = 'B';
  roverStatus = "MOVING REV";
}


// ------------------------------------------------------------
// Turn Left: Left wheels reverse (LOW, HIGH) + Right wheels forward (LOW, HIGH)
// ------------------------------------------------------------

void turnLeft() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);

  currentCommand = 'L';
  roverStatus = "TURNING L";
}


// ------------------------------------------------------------
// Turn Right: Left wheels forward (HIGH, LOW) + Right wheels reverse (HIGH, LOW)
// ------------------------------------------------------------

void turnRight() {

  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);

  currentCommand = 'R';
  roverStatus = "TURNING R";
}


// ============================================================
//                    PROCESS ROVER COMMAND
// ============================================================

void processCommand(char cmd) {

  cmd = toupper(cmd);

  Serial.print("ROVER CMD EXECUTED: ");
  Serial.println(cmd);

  switch (cmd) {

    case 'F':
      moveForward();
      lastCommandTime = millis();
      break;

    case 'B':
      moveBackward();
      lastCommandTime = millis();
      break;

    case 'L':
      turnLeft();
      lastCommandTime = millis();
      break;

    case 'R':
      turnRight();
      lastCommandTime = millis();
      break;

    case 'S':
      stopMotors();
      lastCommandTime = millis();
      break;

    case 'H':
      triggerBuzzer(400);
      Serial.println("BUZZER: Horn / Vehicle Locator sounded!");
      break;

    // Modem Network Mode Selection (AT+CNMP)
    case '4':
      Serial.println("MODEM CMD: Force 4G LTE Only (AT+CNMP=38)");
      sendATCommand("AT+CNMP=38", 1500);
      triggerBuzzer(120);
      getRegistration();
      getCPSI();
      break;

    case '2':
      Serial.println("MODEM CMD: Force 2G GSM Only (AT+CNMP=13)");
      sendATCommand("AT+CNMP=13", 1500);
      triggerBuzzer(120);
      getRegistration();
      getCPSI();
      break;

    case 'A':
      Serial.println("MODEM CMD: Auto 4G LTE & 2G GSM (AT+CNMP=2)");
      sendATCommand("AT+CNMP=2", 1500);
      triggerBuzzer(120);
      getRegistration();
      getCPSI();
      break;

    default:
      break;
  }
}


// ============================================================
//                     READ LAPTOP COMMAND
// ============================================================

void readLaptopCommands() {

  if (!laptopClient || !laptopClient.connected()) {
    return;
  }

  while (laptopClient.available()) {

    char cmd = laptopClient.read();

    // Ignore line endings and spaces
    if (cmd == '\n' || cmd == '\r' || cmd == ' ') {
      continue;
    }

    Serial.print("WIFI CMD RECEIVED: ");
    Serial.println(cmd);

    processCommand(cmd);
  }
}


// ============================================================
//               READ USB SERIAL COMMANDS (WebSerial)
// ============================================================

void readSerialCommands() {

  while (Serial.available()) {

    char cmd = Serial.read();

    // Ignore line endings
    if (cmd == '\n' || cmd == '\r') {
      continue;
    }

    processCommand(cmd);
  }
}


// ============================================================
//                    MOTOR SAFETY TIMEOUT
// ============================================================

void motorSafetyCheck() {

  if (currentCommand != 'S') {

    if (millis() - lastCommandTime > COMMAND_TIMEOUT) {

      stopMotors();

      Serial.println("SAFETY: Command timeout -> Motors stopped");
    }
  }
}


// ============================================================
//                         MPU6050
// ============================================================

void initializeMPU6050() {

  // Auto-scan both 0x68 and 0x69 addresses
  Wire.beginTransmission(0x68);
  byte err = Wire.endTransmission();
  if (err == 0) {
    activeMPUAddr = 0x68;
    mpuAvailable = true;
  } else {
    Wire.beginTransmission(0x69);
    err = Wire.endTransmission();
    if (err == 0) {
      activeMPUAddr = 0x69;
      mpuAvailable = true;
    } else {
      mpuAvailable = false;
      Serial.println("MPU6050 not detected at 0x68 or 0x69 (Check VCC/GND/SDA/SCL wiring).");
      return;
    }
  }

  // Wake up MPU6050 from sleep mode (Register 0x6B = 0x00)
  Wire.beginTransmission(activeMPUAddr);
  Wire.write(0x6B);
  Wire.write(0x00);
  Wire.endTransmission(true);

  // Accelerometer ±2g (Register 0x1C = 0x00)
  Wire.beginTransmission(activeMPUAddr);
  Wire.write(0x1C);
  Wire.write(0x00);
  Wire.endTransmission(true);

  // Gyroscope ±250 deg/s (Register 0x1B = 0x00)
  Wire.beginTransmission(activeMPUAddr);
  Wire.write(0x1B);
  Wire.write(0x00);
  Wire.endTransmission(true);

  Serial.print("MPU6050 initialized successfully at 0x");
  Serial.println(activeMPUAddr, HEX);
}


// ------------------------------------------------------------

void readMPU6050() {

  if (!mpuAvailable) {
    // Auto-retry sensor detection every 3 seconds if disconnected or glitched
    if (millis() - lastMPUAttempt > 3000) {
      lastMPUAttempt = millis();
      initializeMPU6050();
    }
    return;
  }

  Wire.beginTransmission(activeMPUAddr);
  Wire.write(0x3B);
  byte err = Wire.endTransmission(false);

  if (err != 0) {
    // Sensor glitched or wire disconnected: mark offline and trigger auto-retry
    mpuAvailable = false;
    lastMPUAttempt = millis();
    return;
  }

  Wire.requestFrom((uint8_t)activeMPUAddr, (size_t)14, true);

  if (Wire.available() < 14) {
    return;
  }

  int16_t rawAx = Wire.read() << 8 | Wire.read();
  int16_t rawAy = Wire.read() << 8 | Wire.read();
  int16_t rawAz = Wire.read() << 8 | Wire.read();

  int16_t rawTemp = Wire.read() << 8 | Wire.read();

  int16_t rawGx = Wire.read() << 8 | Wire.read();
  int16_t rawGy = Wire.read() << 8 | Wire.read();
  int16_t rawGz = Wire.read() << 8 | Wire.read();

  // ±2g => 16384 LSB/g
  ax = rawAx / 16384.0;
  ay = rawAy / 16384.0;
  az = rawAz / 16384.0;

  // ±250 dps => 131 LSB/(deg/s)
  gx = rawGx / 131.0;
  gy = rawGy / 131.0;
  gz = rawGz / 131.0;

  // MPU6050 temperature formula
  temperature = (rawTemp / 340.0) + 36.53;
}


// ============================================================
//                     MODEM AT COMMAND
// ============================================================

String sendATCommand(
  String command,
  unsigned long timeout
) {

  while (modem.available()) {
    modem.read();
  }

  modem.println(command);

  String response = "";

  unsigned long start = millis();

  while (millis() - start < timeout) {

    while (modem.available()) {

      char c = modem.read();

      response += c;
    }

    // Fast-exit immediately when modem finishes response (no 6.5-second blocking delay!)
    if (response.indexOf("OK\r\n") >= 0 ||
        response.indexOf("ERROR\r\n") >= 0 ||
        response.indexOf("+CME ERROR") >= 0) {
      break;
    }

    delay(2);
  }

  return response;
}


// ============================================================
//                         CSQ
// ============================================================

void getCSQ() {

  String response = sendATCommand("AT+CSQ", 1500);

  Serial.println("CSQ:");
  Serial.println(response);

  int index = response.indexOf("+CSQ:");

  if (index >= 0) {

    String line = response.substring(index);

    int comma = line.indexOf(',');

    if (comma > 0) {

      String value = line.substring(5, comma);

      value.trim();

      csq = value.toInt();
    }
  }
}


// ============================================================
//                         CEREG
// ============================================================

void getRegistration() {

  String response = sendATCommand("AT+CEREG?", 1500);

  Serial.println("CEREG:");
  Serial.println(response);

  int index = response.indexOf("+CEREG:");

  if (index >= 0) {

    String line = response.substring(index);

    int colon = line.indexOf(':');

    if (colon >= 0) {

      String value = line.substring(colon + 1);

      value.trim();

      // Example:
      // +CEREG: 0,1

      int comma = value.indexOf(',');

      if (comma >= 0) {

        String stat = value.substring(comma + 1);

        stat.trim();

        int status = stat.toInt();

        switch (status) {

          case 0:
            registration = "NOT_REGISTERED";
            break;

          case 1:
            registration = "REGISTERED";
            break;

          case 2:
            registration = "SEARCHING";
            break;

          case 3:
            registration = "DENIED";
            break;

          case 4:
            registration = "UNKNOWN";
            break;

          case 5:
            registration = "ROAMING";
            break;

          default:
            registration = "--";
            break;
        }
      }
    }
  }
}


// ============================================================
//                         COPS (OPERATOR / SIM)
// ============================================================

void getCOPS() {
  String response = sendATCommand("AT+COPS?", 1500);
  int quote1 = response.indexOf('"');
  if (quote1 >= 0) {
    int quote2 = response.indexOf('"', quote1 + 1);
    if (quote2 > quote1) {
      String op = response.substring(quote1 + 1, quote2);
      op.trim();
      if (op.length() > 0) {
        networkType = op;
      }
    }
  }

  // Fallback: Resolve known Indian carriers from MCC-MNC if generic
  if (networkType == "--" || networkType == "LTE") {
    if (mccmnc.startsWith("405-8") || mccmnc.startsWith("4058") || mccmnc.startsWith("405-86") || mccmnc.startsWith("405-85")) {
      networkType = "JIO 4G";
    } else if (mccmnc == "404-45" || mccmnc == "404-10" || mccmnc == "404-31" || mccmnc == "404-92") {
      networkType = "Airtel";
    } else if (mccmnc == "404-20" || mccmnc == "404-11" || mccmnc == "404-46") {
      networkType = "Vi India";
    } else if (mccmnc == "404-34" || mccmnc == "404-51") {
      networkType = "BSNL";
    }
  }
}


// ============================================================
//                         CPSI
// ============================================================

void getCPSI() {

  String response = sendATCommand("AT+CPSI?", 2500);

  Serial.println("CPSI:");
  Serial.println(response);

  int index = response.indexOf("+CPSI:");

  if (index < 0) {
    return;
  }

  int endIndex = response.indexOf('\n', index);

  if (endIndex < 0) {
    endIndex = response.length();
  }

  String line = response.substring(index, endIndex);

  line.replace("\r", "");
  line.replace("\n", "");

  Serial.println("Parsed CPSI line:");
  Serial.println(line);

  int colon = line.indexOf(':');

  if (colon < 0) {
    return;
  }

  String data = line.substring(colon + 1);

  data.trim();

  // ----------------------------------------------------------
  // Split comma-separated CPSI fields
  // ----------------------------------------------------------

  String fields[20];

  int fieldCount = 0;

  int start = 0;

  for (int i = 0; i <= data.length(); i++) {

    if (i == data.length() || data.charAt(i) == ',') {

      if (fieldCount < 20) {

        fields[fieldCount] =
          data.substring(start, i);

        fields[fieldCount].trim();

        fieldCount++;
      }

      start = i + 1;
    }
  }

  // ----------------------------------------------------------
  // Typical A7670C LTE CPSI response resembles:
  //
  // LTE,Online,xxxx,xxxx,xxxx,xxxx,xxxx,xxxx,xxxx,xxxx
  //
  // Exact fields can vary with modem firmware/operator.
  // ----------------------------------------------------------

  // ----------------------------------------------------------
  // Direct SIMCOM A7670C CPSI field mapping:
  // fields[0]: System Mode (LTE)
  // fields[1]: Operation Mode (Online)
  // fields[2]: MCC-MNC (e.g. 404-45)
  // fields[3]: TAC / Cell Hex (e.g. 0x23DA)
  // fields[4]: Cell ID (e.g. 103510540)
  // fields[6]: Band (e.g. EUTRAN-BAND3)
  // fields[7]: EARFCN (e.g. 1301)
  // ----------------------------------------------------------

  if (fieldCount >= 8) {
    if (fields[0].length() > 0) networkType = fields[0];
    if (fields[1].length() > 0) registration = fields[1];
    if (fields[2].length() > 0) mccmnc = fields[2];
    if (fields[3].length() > 0) cellHex = fields[3];
    if (fields[4].length() > 0) cellID = fields[4];
    if (fields[6].length() > 0) band = fields[6];
    if (fields[7].length() > 0) earfcn = fields[7];
  } else if (fieldCount > 0) {
    networkType = fields[0];
  }

  // ----------------------------------------------------------
  // Try to identify numeric LTE fields.
  // ----------------------------------------------------------

  for (int i = 0; i < fieldCount; i++) {

    String f = fields[i];

    // Cell ID can sometimes be hexadecimal
    if (f.startsWith("0x") ||
        f.startsWith("0X")) {

      cellHex = f;

      String hexValue = f.substring(2);

      unsigned long value =
        strtoul(hexValue.c_str(), NULL, 16);

      cellID = String(value);
    }
  }

  // ----------------------------------------------------------
  // Additional heuristic:
  // If we have a long numeric field, it may be cell ID.
  // ----------------------------------------------------------

  if (cellID == "--") {

    for (int i = 0; i < fieldCount; i++) {

      String f = fields[i];

      bool allDigits = true;

      for (int j = 0; j < f.length(); j++) {

        if (!isDigit(f.charAt(j))) {
          allDigits = false;
          break;
        }
      }

      if (allDigits && f.length() >= 5) {

        unsigned long value = strtoul(
          f.c_str(),
          NULL,
          10
        );

        if (value > 10000) {

          cellID = f;
          break;
        }
      }
    }
  }

  // ----------------------------------------------------------
  // Print all fields for debugging.
  // ----------------------------------------------------------

  Serial.println("CPSI fields:");

  for (int i = 0; i < fieldCount; i++) {

    Serial.print(i);
    Serial.print(" : ");
    Serial.println(fields[i]);
  }
}


// ============================================================
//                         CESQ
// ============================================================

void getCESQ() {

  String response = sendATCommand("AT+CESQ", 1500);

  Serial.println("CESQ:");
  Serial.println(response);

  int index = response.indexOf("+CESQ:");

  if (index < 0) {
    return;
  }

  String line = response.substring(index);

  int colon = line.indexOf(':');

  if (colon < 0) {
    return;
  }

  String data = line.substring(colon + 1);

  data.trim();

  int values[6];

  int valueIndex = 0;

  int start = 0;

  for (int i = 0; i <= data.length(); i++) {

    if (i == data.length() ||
        data.charAt(i) == ',' ||
        data.charAt(i) == '\r' ||
        data.charAt(i) == '\n') {

      if (valueIndex < 6) {

        String value =
          data.substring(start, i);

        value.trim();

        values[valueIndex] = value.toInt();

        valueIndex++;
      }

      start = i + 1;
    }
  }

  // +CESQ:
  //
  // rxlev, ber, rscp, ecno, rsrq, rsrp
  //
  // LTE RSRQ index:
  // 0 = not known
  // 1..34
  //
  // RSRP index:
  // 0 = not known
  // 1..97

  if (valueIndex >= 6) {

    int rsrqIndex = values[4];
    int rsrpIndex = values[5];

    if (rsrqIndex > 0 && rsrqIndex <= 34) {

      rsrq = -20.0 + (0.5 * rsrqIndex);
    }

    if (rsrpIndex > 0 && rsrpIndex <= 97) {

      rsrp = -140.0 + rsrpIndex;
    }
  }
}


// ============================================================
//                     UPDATE LTE DATA
// ============================================================

void updateLTEData() {

  Serial.println();
  Serial.println("================ LTE UPDATE ================");

  getCSQ();

  getRegistration();

  getCPSI();

  getCOPS();

  getCESQ();

  Serial.println("Network: " + networkType);
  Serial.println("Registration: " + registration);
  Serial.println("MCCMNC: " + mccmnc);
  Serial.println("Cell Hex: " + cellHex);
  Serial.println("Cell ID: " + cellID);
  Serial.println("Band: " + band);
  Serial.println("EARFCN: " + earfcn);

  Serial.print("CSQ: ");
  Serial.println(csq);

  Serial.print("RSRP: ");
  Serial.println(rsrp);

  Serial.print("RSRQ: ");
  Serial.println(rsrq);

  // Cellular Dead-Zone Audible Warning
  if ((rsrp < -110 && rsrp != 0) || (csq < 5 && csq >= 0)) {
    Serial.println("ALERT: Cellular Dead Zone detected! Sounding audible warning.");
    triggerBuzzer(220);
  }

  Serial.println("============================================");
}


// ============================================================
//                       GPS UPDATE
// ============================================================

void updateGPS() {

  while (GPSserial.available()) {

    gps.encode(GPSserial.read());
  }
}


// ============================================================
//                      JSON SEND
// ============================================================

void sendJSON() {

  String json = "{";

  // ----------------------------------------------------------
  // GPS
  // ----------------------------------------------------------

  json += "\"lat\":";

  if (gps.location.isValid()) {
    json += String(gps.location.lat(), 6);
  } else {
    json += "0";
  }

  json += ",";

  json += "\"lon\":";

  if (gps.location.isValid()) {
    json += String(gps.location.lng(), 6);
  } else {
    json += "0";
  }

  json += ",";

  json += "\"sat\":";

  if (gps.satellites.isValid()) {
    json += String(gps.satellites.value());
  } else {
    json += "0";
  }

  json += ",";

  // ----------------------------------------------------------
  // NETWORK
  // ----------------------------------------------------------

  json += "\"network\":\"";
  json += networkType;
  json += "\",";

  json += "\"registration\":\"";
  json += registration;
  json += "\",";

  json += "\"mccmnc\":\"";
  json += mccmnc;
  json += "\",";

  json += "\"cell_hex\":\"";
  json += cellHex;
  json += "\",";

  json += "\"cell_id\":\"";
  json += cellID;
  json += "\",";

  json += "\"band\":\"";
  json += band;
  json += "\",";

  json += "\"earfcn\":\"";
  json += earfcn;
  json += "\",";

  // ----------------------------------------------------------
  // SIGNAL
  // ----------------------------------------------------------

  json += "\"csq\":";
  json += String(csq);
  json += ",";

  json += "\"rsrp\":";
  json += String(rsrp, 2);
  json += ",";

  json += "\"rsrq\":";
  json += String(rsrq, 2);
  json += ",";

  // ----------------------------------------------------------
  // MPU6050
  // ----------------------------------------------------------

  json += "\"ax\":";
  json += String(ax, 3);
  json += ",";

  json += "\"ay\":";
  json += String(ay, 3);
  json += ",";

  json += "\"az\":";
  json += String(az, 3);
  json += ",";

  json += "\"gx\":";
  json += String(gx, 3);
  json += ",";

  json += "\"gy\":";
  json += String(gy, 3);
  json += ",";

  json += "\"gz\":";
  json += String(gz, 3);
  json += ",";

  json += "\"temperature\":";
  json += String(temperature, 2);
  json += ",";

  // ----------------------------------------------------------
  // ROVER
  // ----------------------------------------------------------

  json += "\"rover\":\"";
  json += roverStatus;
  json += "\",";

  json += "\"command\":\"";
  json += currentCommand;
  json += "\"";

  json += "}";

  // Send over Wi-Fi TCP if client is connected
  if (laptopClient && laptopClient.connected()) {
    laptopClient.println(json);
  }

  // Also output to Serial for WebSerial / USB Dashboard streaming
  Serial.println(json);
}


// ============================================================
//                         OLED
// ============================================================

void updateOLED() {

  // Auto-switch OLED screen pages every 3 seconds
  if (millis() - lastOLEDPageSwitch >= OLED_PAGE_INTERVAL) {
    lastOLEDPageSwitch = millis();
    oledPage = (oledPage + 1) % 2;
  }

  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  if (oledPage == 0) {
    // --------------------------------------------------------
    // PAGE 1: MPU6050 INERTIAL MOTION & GPS NAVIGATION
    // --------------------------------------------------------
    display.setCursor(0, 0);
    display.println("--- MPU6050 & GPS ---");

    display.setCursor(0, 11);
    display.print("A:");
    display.print(ax, 1);
    display.print(",");
    display.print(ay, 1);
    display.print(",");
    display.println(az, 1);

    display.setCursor(0, 22);
    display.print("G:");
    display.print(gx, 0);
    display.print(",");
    display.print(gy, 0);
    display.print(",");
    display.println(gz, 0);

    display.setCursor(0, 33);
    display.print("T:");
    display.print(temperature, 1);
    display.print("C ");
    display.print("ROV:");
    display.println(roverStatus);

    display.setCursor(0, 44);
    if (gps.location.isValid()) {
      display.print("L:");
      display.print(gps.location.lat(), 4);
      display.print(",");
      display.println(gps.location.lng(), 4);
    } else {
      display.println("GPS: SEARCHING...");
    }

    display.setCursor(0, 55);
    display.print("SAT: ");
    if (gps.satellites.isValid()) {
      display.print(gps.satellites.value());
    } else {
      display.print("0");
    }
    display.println("    [P1/2]");

  } else {
    // --------------------------------------------------------
    // PAGE 2: 4G LTE MODEM & NETWORK STATUS
    // --------------------------------------------------------
    display.setCursor(0, 0);
    display.println("--- 4G LTE STATUS ---");

    display.setCursor(0, 11);
    display.print("NET: ");
    display.print(networkType);
    display.print(" ");
    display.println(registration);

    display.setCursor(0, 22);
    display.print("CSQ:");
    display.print(csq);
    display.print("  B:");
    display.println(band);

    display.setCursor(0, 33);
    display.print("RSRP: ");
    display.print(rsrp, 0);
    display.println(" dBm");

    display.setCursor(0, 44);
    display.print("RSRQ: ");
    display.print(rsrq, 1);
    display.print("dB ");
    display.println(roverStatus);

    display.setCursor(0, 55);
    display.print("AP:ROVER_ESP32  [P2/2]");
  }

  display.display();
}


// ============================================================
//              WIFI AP SETUP (INSTANT & RELIABLE)
// ============================================================

void connectWiFi() {

  Serial.println();
  Serial.println("======================================");
  Serial.println("Starting ESP32 Access Point (AP Mode)...");
  Serial.println("======================================");

  WiFi.mode(WIFI_AP);
  WiFi.softAP(AP_SSID, AP_PASSWORD);

  IPAddress myIP = WiFi.softAPIP();

  Serial.println("WiFi Access Point ACTIVE!");
  Serial.print("SSID: ");
  Serial.println(AP_SSID);
  Serial.print("Password: ");
  Serial.println(AP_PASSWORD);
  Serial.print("Fixed ESP32 IP address: ");
  Serial.println(myIP); // 192.168.4.1

  Serial.println();
  Serial.print(">>> Connect dashboard to: ");
  Serial.print(myIP);
  Serial.println(":5000 <<<");
  Serial.println("======================================");
}


// ============================================================
//                     CHECK WIFI
// ============================================================

void checkWiFi() {
  // In AP Mode, the ESP32 is its own host.
  // No disconnection loops or 20-second blocking delays!
}


// ============================================================
//                   CHECK LAPTOP CLIENT
// ============================================================

void checkLaptopClient() {

  // If client disconnected, cleanly stop it
  if (laptopClient && !laptopClient.connected()) {
    Serial.println("Laptop Wi-Fi client disconnected.");
    laptopClient.stop();
  }

  // Only check for new incoming connection if not already connected
  if (!laptopClient || !laptopClient.connected()) {
    WiFiClient newClient = server.available();

    if (newClient && newClient.connected()) {
      laptopClient = newClient;
      Serial.println();
      Serial.println("==========================================");
      Serial.println("Laptop connected wirelessly via Wi-Fi TCP!");
      Serial.print("Laptop IP: ");
      Serial.println(laptopClient.remoteIP());
      Serial.println("==========================================");
      lastCommandTime = millis();
    }
  }
}


// ============================================================
//                           SETUP
// ============================================================

void setup() {

  Serial.begin(115200);

  delay(1000);

  Serial.println();
  Serial.println();
  Serial.println("======================================");
  Serial.println(" MOBILE NETWORK MONITORING ROVER");
  Serial.println("======================================");

  // ----------------------------------------------------------
  // Motor setup
  // ----------------------------------------------------------

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);

  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  stopMotors();

  // ----------------------------------------------------------
  // Buzzer setup & boot chime
  // ----------------------------------------------------------
  setupBuzzer();

  // ----------------------------------------------------------
  // I2C
  // ----------------------------------------------------------

  Wire.begin();

  // ----------------------------------------------------------
  // OLED
  // ----------------------------------------------------------

  if (!display.begin(
        SSD1306_SWITCHCAPVCC,
        OLED_ADDR
      )) {

    Serial.println("OLED initialization failed!");

  } else {

    Serial.println("OLED initialized.");

    display.clearDisplay();

    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);

    display.setCursor(0, 0);

    display.println("ROVER STARTING...");

    display.display();

    delay(1000);
  }

  // ----------------------------------------------------------
  // MPU6050
  // ----------------------------------------------------------

  initializeMPU6050();

  // ----------------------------------------------------------
  // GPS
  // ----------------------------------------------------------

  GPSserial.begin(
    9600,
    SERIAL_8N1,
    GPS_RX,
    GPS_TX
  );

  Serial.println("GPS initialized.");

  // ----------------------------------------------------------
  // A7670C
  // ----------------------------------------------------------

  modem.begin(
    115200,
    SERIAL_8N1,
    MODEM_RX,
    MODEM_TX
  );

  Serial.println("A7670C serial initialized.");

  delay(1000);

  // ----------------------------------------------------------
  // Basic modem test
  // ----------------------------------------------------------

  String modemTest =
    sendATCommand("AT", 1000);

  Serial.println("Modem response:");

  Serial.println(modemTest);

  // ----------------------------------------------------------
  // WiFi
  // ----------------------------------------------------------

  connectWiFi();

  // ----------------------------------------------------------
  // TCP server
  // ----------------------------------------------------------

  server.begin();

  Serial.println();
  Serial.println("TCP SERVER STARTED");
  Serial.println("PORT: 5000");

  if (WiFi.status() == WL_CONNECTED) {

    Serial.print("Connect dashboard to: ");

    Serial.print(WiFi.localIP());

    Serial.println(":5000");
  }

  // ----------------------------------------------------------
  // Initial values
  // ----------------------------------------------------------

  lastCommandTime = millis();

  lastLTEUpdate = millis();

  lastJSONSend = millis();

  lastOLEDUpdate = millis();

  Serial.println();
  Serial.println("ROVER READY!");
  Serial.println();
}


// ============================================================
//                           LOOP
// ============================================================

void loop() {

  // ----------------------------------------------------------
  // GPS
  // ----------------------------------------------------------

  updateGPS();

  // ----------------------------------------------------------
  // MPU6050
  // ----------------------------------------------------------

  readMPU6050();

  // ----------------------------------------------------------
  // WiFi
  // ----------------------------------------------------------

  checkWiFi();

  // ----------------------------------------------------------
  // Laptop
  // ----------------------------------------------------------

  checkLaptopClient();

  readLaptopCommands();

  // Read commands from USB serial port (WebSerial)
  readSerialCommands();

  // ----------------------------------------------------------
  // Motor safety
  // ----------------------------------------------------------

  motorSafetyCheck();

  // ----------------------------------------------------------
  // Non-blocking buzzer update
  // ----------------------------------------------------------
  updateBuzzer();

  // ----------------------------------------------------------
  // LTE update
  // ----------------------------------------------------------

  if (
    millis() - lastLTEUpdate >=
    LTE_INTERVAL
  ) {

    lastLTEUpdate = millis();

    updateLTEData();
  }

  // ----------------------------------------------------------
  // Send JSON
  // ----------------------------------------------------------

  if (
    millis() - lastJSONSend >=
    JSON_INTERVAL
  ) {

    lastJSONSend = millis();

    sendJSON();
  }

  // ----------------------------------------------------------
  // OLED
  // ----------------------------------------------------------

  if (
    millis() - lastOLEDUpdate >=
    OLED_INTERVAL
  ) {

    lastOLEDUpdate = millis();

    updateOLED();
  }

  delay(5);
}
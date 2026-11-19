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

IPAddress AP_IP(192, 168, 4, 1);
IPAddress AP_GATEWAY(192, 168, 4, 1);
IPAddress AP_SUBNET(255, 255, 255, 0);

WiFiServer server(5000);
WiFiClient laptopClient;
unsigned long lastWiFiCheck = 0;
bool sendJsonPending = false;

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
char pendingRatCmd = 0;
bool inATCommand = false;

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

bool modemOnline = false;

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
String rawRat = "--";        // "LTE", "GSM", "NO SERVICE", etc.
String operatorName = "";    // "Airtel", "JIO 4G", "Vi India", "BSNL", etc.
String networkType = "--";   // Combined RAT + Operator for dashboard & OLED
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
const unsigned long OLED_PAGE_INTERVAL = 3000;

const unsigned long LTE_INTERVAL = 4000;
const unsigned long JSON_INTERVAL = 2000;
const unsigned long OLED_INTERVAL = 1000;

// Safety timeout (2500ms gives reliable Wi-Fi heartbeat window while ensuring deadman safety)
const unsigned long COMMAND_TIMEOUT = 2500;

// Forward declarations
void updateGPS();
void checkLaptopClient();
void readLaptopCommands();
void readSerialCommands();
void motorSafetyCheck();
void sendJSON();
void serviceFastTasks();
String sendATCommand(String command, unsigned long timeout = 1000);
bool initModem();
void applyRatCommand(char cmd);
void getCSQ();
void getRegistration();
void getCPSI();
void getCOPS();
void getCESQ();

// ============================================================
//                      UTILITY HELPERS
// ============================================================

String sanitizeJson(const String& input) {
  String out = "";
  out.reserve(input.length());
  for (unsigned int i = 0; i < input.length(); i++) {
    char c = input.charAt(i);
    if (c >= 32 && c <= 126 && c != '"' && c != '\\') {
      out += c;
    }
  }
  out.trim();
  return out.length() > 0 ? out : "--";
}

float safeFloat(float v) {
  if (isnan(v) || isinf(v)) return 0.0f;
  return v;
}

void resetCellularData(const String& statusLabel) {
  rawRat = "--";
  operatorName = "";
  networkType = "--";
  registration = statusLabel;
  mccmnc = "--";
  cellHex = "--";
  cellID = "--";
  band = "--";
  earfcn = "--";
  csq = -1;
  rsrp = 0;
  rsrq = 0;
}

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

// Move Forward: Left wheels forward (HIGH, LOW) + Right wheels forward (LOW, HIGH)
void moveForward() {
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);

  currentCommand = 'F';
  roverStatus = "MOVING FWD";
}

// Move Backward: Left wheels reverse (LOW, HIGH) + Right wheels reverse (HIGH, LOW)
void moveBackward() {
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);

  currentCommand = 'B';
  roverStatus = "MOVING REV";
}

// Turn Left: Left wheels reverse (LOW, HIGH) + Right wheels forward (LOW, HIGH)
void turnLeft() {
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);

  currentCommand = 'L';
  roverStatus = "TURNING L";
}

// Turn Right: Left wheels forward (HIGH, LOW) + Right wheels reverse (HIGH, LOW)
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

void applyRatCommand(char cmd) {
  if (!modemOnline) {
    initModem();
  }
  if (!modemOnline) {
    Serial.println("MODEM CMD IGNORED: A7670C not responding");
    return;
  }

  if (cmd == '4') {
    Serial.println("MODEM CMD: Force 4G LTE Only (AT+CNMP=38)");
    sendATCommand("AT+CNMP=38", 1200);
  } else if (cmd == '2') {
    Serial.println("MODEM CMD: Force 2G GSM Only (AT+CNMP=13)");
    sendATCommand("AT+CNMP=13", 1200);
  } else if (cmd == 'A') {
    Serial.println("MODEM CMD: Auto 4G LTE & 2G GSM (AT+CNMP=2)");
    sendATCommand("AT+CNMP=2", 1200);
  }

  triggerBuzzer(120);
  getRegistration();
  getCPSI();
  getCOPS();
  getCESQ();
  sendJSON();
}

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
    case '2':
    case 'A':
      if (inATCommand) {
        pendingRatCmd = cmd;
      } else {
        applyRatCommand(cmd);
      }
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

    if (cmd == '\n' || cmd == '\r' || cmd == ' ') {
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
//              COOPERATIVE BACKGROUND TASK RUNNER
// ============================================================

void serviceFastTasks() {
  updateGPS();
  checkLaptopClient();
  readLaptopCommands();
  readSerialCommands();
  motorSafetyCheck();
  updateBuzzer();
  yield();
}

// ============================================================
//                         MPU6050
// ============================================================

void initializeMPU6050() {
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

void readMPU6050() {
  if (!mpuAvailable) {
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

String sendATCommand(String command, unsigned long timeout) {
  inATCommand = true;

  // Flush any leftover unsolicited bytes
  while (modem.available()) {
    modem.read();
  }

  modem.println(command);

  String response = "";
  response.reserve(256);

  unsigned long start = millis();

  while (millis() - start < timeout) {
    while (modem.available()) {
      char c = modem.read();
      response += c;
    }

    if (response.indexOf("\nOK\r") >= 0 ||
        response.indexOf("OK\r\n") >= 0 ||
        response.indexOf("\nERROR\r") >= 0 ||
        response.indexOf("ERROR\r\n") >= 0 ||
        response.indexOf("+CME ERROR") >= 0 ||
        response.indexOf("+CMS ERROR") >= 0) {
      break;
    }

    // Keep Wi-Fi, TCP, GPS, motors, and buzzer responsive while waiting!
    serviceFastTasks();
    delay(2);
  }

  // Drain any trailing newline chars right after OK
  unsigned long drainStart = millis();
  while (millis() - drainStart < 15) {
    while (modem.available()) {
      response += (char)modem.read();
    }
  }

  inATCommand = false;
  return response;
}

// ============================================================
//                   MODEM INITIALIZATION
// ============================================================

bool initModem() {
  for (int attempt = 1; attempt <= 3; attempt++) {
    String resp = sendATCommand("AT", 450);
    if (resp.indexOf("OK") >= 0) {
      modemOnline = true;
      Serial.println("A7670C responded OK! Configuring modem...");
      sendATCommand("ATE0", 500);      // Disable command echo for clean parsing
      sendATCommand("AT+CMEE=2", 500); // Verbose SIM/network errors

      // Ensure RF functionality is enabled (CFUN=1)
      String cfun = sendATCommand("AT+CFUN?", 600);
      if (cfun.indexOf("+CFUN: 0") >= 0 || cfun.indexOf("+CFUN: 4") >= 0) {
        Serial.println("Enabling A7670C RF radio (AT+CFUN=1)...");
        sendATCommand("AT+CFUN=1", 1000);
      }
      return true;
    }
    serviceFastTasks();
  }

  modemOnline = false;
  Serial.println("WARN: A7670C did not respond to AT (Check 9-12V power, GND, TX->16, RX->17).");
  return false;
}

// ============================================================
//                         CSQ
// ============================================================

void getCSQ() {
  String response = sendATCommand("AT+CSQ", 800);

  int index = response.indexOf("+CSQ:");
  if (index >= 0) {
    int endIdx = response.indexOf('\n', index);
    String line = (endIdx > index) ? response.substring(index, endIdx) : response.substring(index);
    line.replace("\r", "");

    int colon = line.indexOf(':');
    int comma = line.indexOf(',', colon + 1);

    if (colon >= 0 && comma > colon) {
      String value = line.substring(colon + 1, comma);
      value.trim();
      int parsed = value.toInt();
      if (parsed >= 0 && parsed <= 31) {
        csq = parsed;
      } else {
        csq = -1; // 99 = unknown / no signal
      }
    }
  }
}

// ============================================================
//                   REGISTRATION (CEREG / CREG)
// ============================================================

int parseRegStatus(const String& response, const String& tag) {
  int index = response.indexOf(tag);
  if (index < 0) return -1;

  int endIdx = response.indexOf('\n', index);
  String line = (endIdx > index) ? response.substring(index, endIdx) : response.substring(index);
  line.replace("\r", "");

  int colon = line.indexOf(':');
  if (colon < 0) return -1;

  String value = line.substring(colon + 1);
  value.trim();

  int comma = value.indexOf(',');
  if (comma < 0) return -1;

  String stat = value.substring(comma + 1);
  // Stop at next comma if extended CEREG format (e.g. 2,1,"23D2","062E23F5",7)
  int nextComma = stat.indexOf(',');
  if (nextComma >= 0) {
    stat = stat.substring(0, nextComma);
  }
  stat.trim();
  return stat.toInt();
}

void applyRegStatusCode(int status) {
  switch (status) {
    case 0: registration = "NOT_REGISTERED"; break;
    case 1: registration = "REGISTERED"; break;
    case 2: registration = "SEARCHING"; break;
    case 3: registration = "DENIED"; break;
    case 4: registration = "UNKNOWN"; break;
    case 5: registration = "ROAMING"; break;
    default: registration = "--"; break;
  }
}

void getRegistration() {
  String ceregResp = sendATCommand("AT+CEREG?", 800);
  int status = parseRegStatus(ceregResp, "+CEREG:");

  // If not registered on 4G LTE, also check 2G GSM registration (AT+CREG?)
  if (status != 1 && status != 5) {
    String cregResp = sendATCommand("AT+CREG?", 800);
    int gsmStatus = parseRegStatus(cregResp, "+CREG:");
    if (gsmStatus == 1 || gsmStatus == 5 || status < 0) {
      status = gsmStatus;
    }
  }

  if (status >= 0) {
    applyRegStatusCode(status);
  }
}

// ============================================================
//                     CPSI (TOWER, BAND, SIGNAL)
// ============================================================

void getCPSI() {
  String response = sendATCommand("AT+CPSI?", 1000);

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

  int colon = line.indexOf(':');
  if (colon < 0) {
    return;
  }

  String data = line.substring(colon + 1);
  data.trim();

  // Split comma-separated CPSI fields
  String fields[20];
  int fieldCount = 0;
  int start = 0;

  for (int i = 0; i <= (int)data.length(); i++) {
    if (i == (int)data.length() || data.charAt(i) == ',') {
      if (fieldCount < 20) {
        fields[fieldCount] = data.substring(start, i);
        fields[fieldCount].trim();
        fieldCount++;
      }
      start = i + 1;
    }
  }

  if (fieldCount == 0) return;

  String mode = fields[0];
  mode.toUpperCase();

  // Handle NO SERVICE cleanly
  if (mode.indexOf("NO SERVICE") >= 0) {
    rawRat = "NO SERVICE";
    registration = "NO_SERVICE";
    band = "--";
    earfcn = "--";
    cellID = "--";
    cellHex = "--";
    rsrp = 0;
    rsrq = 0;
    return;
  }

  rawRat = fields[0];

  // ----------------------------------------------------------
  // SIMCom A7670C LTE CPSI format:
  // +CPSI: LTE,Online,404-45,0x23D2,103683605,235,EUTRAN-BAND40,39275,5,5,-110,-920,-650,15
  //  [0] System Mode   : LTE
  //  [1] Op Mode       : Online
  //  [2] MCC-MNC       : 404-45
  //  [3] TAC (Hex)     : 0x23D2
  //  [4] SCellID (Dec) : 103683605   <-- Real Cell ID! (Do NOT overwrite with TAC)
  //  [5] PCID          : 235
  //  [6] Band          : EUTRAN-BAND40
  //  [7] EARFCN        : 39275
  //  [10] RSRQ         : -110 (0.1 dB) or -11 (dB)
  //  [11] RSRP         : -920 (0.1 dBm) or -92 (dBm)
  // ----------------------------------------------------------
  if (mode.indexOf("LTE") >= 0) {
    if (fieldCount >= 2 && fields[1].length() > 0 && registration == "--") {
      registration = fields[1];
    }
    if (fieldCount >= 3 && fields[2].length() > 0) mccmnc = fields[2];
    if (fieldCount >= 4 && fields[3].length() > 0) cellHex = fields[3];
    if (fieldCount >= 5 && fields[4].length() > 0) cellID = fields[4];
    if (fieldCount >= 7 && fields[6].length() > 0) band = fields[6];
    if (fieldCount >= 8 && fields[7].length() > 0) earfcn = fields[7];

    // Parse RSRQ from fields[10] (handles both tenths like -110 and direct dB like -11)
    if (fieldCount >= 11 && fields[10].length() > 0) {
      float rawRsrq = fields[10].toFloat();
      if (rawRsrq < -30.0 && rawRsrq >= -300.0) {
        rsrq = rawRsrq / 10.0;
      } else if (rawRsrq <= -2.0 && rawRsrq >= -30.0) {
        rsrq = rawRsrq;
      }
    }

    // Parse RSRP from fields[11] (handles both tenths like -920 and direct dBm like -92)
    if (fieldCount >= 12 && fields[11].length() > 0) {
      float rawRsrp = fields[11].toFloat();
      if (rawRsrp < -150.0 && rawRsrp >= -1500.0) {
        rsrp = rawRsrp / 10.0;
      } else if (rawRsrp <= -30.0 && rawRsrp >= -150.0) {
        rsrp = rawRsrp;
      }
    }
  }
  // ----------------------------------------------------------
  // SIMCom A7670C GSM CPSI format:
  // +CPSI: GSM,Online,404-45,0x23D2,12345,102 EGSM 900,-75,0,32-32
  // ----------------------------------------------------------
  else if (mode.indexOf("GSM") >= 0) {
    if (fieldCount >= 2 && fields[1].length() > 0 && registration == "--") {
      registration = fields[1];
    }
    if (fieldCount >= 3 && fields[2].length() > 0) mccmnc = fields[2];
    if (fieldCount >= 4 && fields[3].length() > 0) cellHex = fields[3];
    if (fieldCount >= 5 && fields[4].length() > 0) cellID = fields[4];
    if (fieldCount >= 6 && fields[5].length() > 0) {
      int sp = fields[5].indexOf(' ');
      if (sp > 0) {
        earfcn = fields[5].substring(0, sp);
        band = fields[5].substring(sp + 1);
        band.trim();
      } else {
        band = "GSM";
        earfcn = fields[5];
      }
    }
    // In 2G GSM mode there is no LTE RSRP/RSRQ; dashboard uses CSQ -> RSSI fallback
    rsrp = 0;
    rsrq = 0;
  }
}

// ============================================================
//                    COPS (OPERATOR / SIM)
// ============================================================

String resolveCarrierFromMccMnc(const String& code) {
  String c = code;
  c.trim();
  if (c.startsWith("405-8") || c.startsWith("4058")) {
    return "JIO 4G";
  }
  if (c == "404-45" || c == "404-10" || c == "404-31" || c == "404-92" ||
      c == "404-93" || c == "404-95" || c == "404-96" || c == "404-97" ||
      c == "404-98" || c == "404-40" || c == "404-49" || c == "404-70" ||
      c == "404-90" || c == "404-94" || c == "404-02" || c == "404-03" ||
      c == "404-16") {
    return "Airtel";
  }
  if (c == "404-86" || c == "404-44" || c == "404-20" || c == "404-11" ||
      c == "404-46" || c == "404-13" || c == "404-15" || c == "404-22" ||
      c == "404-27" || c == "404-30" || c == "404-43" || c == "404-60" ||
      c == "404-84" || c == "404-88") {
    return "Vi India";
  }
  if (c == "404-71" || c == "404-34" || c == "404-51" || c == "404-53" ||
      c == "404-54" || c == "404-55" || c == "404-57" || c == "404-58" ||
      c == "404-59" || c == "404-62" || c == "404-64" || c == "404-66" ||
      c == "404-72" || c == "404-73" || c == "404-74" || c == "404-75" ||
      c == "404-76" || c == "404-77" || c == "404-80" || c == "404-81") {
    return "BSNL";
  }
  return "";
}

void getCOPS() {
  String response = sendATCommand("AT+COPS?", 800);
  int quote1 = response.indexOf('"');
  if (quote1 >= 0) {
    int quote2 = response.indexOf('"', quote1 + 1);
    if (quote2 > quote1) {
      String op = response.substring(quote1 + 1, quote2);
      op.trim();
      if (op.length() > 0) {
        operatorName = op;
      }
    }
  }

  if (operatorName.length() == 0) {
    operatorName = resolveCarrierFromMccMnc(mccmnc);
  }

  // Combine RAT + Operator so dashboard can detect BOTH SIM provider AND 4G/2G RAT
  String ratPrefix = "";
  String ratUpper = rawRat;
  ratUpper.toUpperCase();
  if (ratUpper.indexOf("LTE") >= 0) {
    ratPrefix = "LTE";
  } else if (ratUpper.indexOf("GSM") >= 0) {
    ratPrefix = "GSM";
  }

  if (ratPrefix.length() > 0 && operatorName.length() > 0) {
    String opUpper = operatorName;
    opUpper.toUpperCase();
    if ((ratPrefix == "LTE" && (opUpper.indexOf("LTE") >= 0 || opUpper.indexOf("4G") >= 0)) ||
        (ratPrefix == "GSM" && (opUpper.indexOf("GSM") >= 0 || opUpper.indexOf("2G") >= 0))) {
      networkType = operatorName;
    } else {
      networkType = ratPrefix + " - " + operatorName;
    }
  } else if (operatorName.length() > 0) {
    networkType = operatorName;
  } else if (rawRat.length() > 0) {
    networkType = rawRat;
  } else {
    networkType = "--";
  }
}

// ============================================================
//                         CESQ
// ============================================================

void getCESQ() {
  String response = sendATCommand("AT+CESQ", 800);

  int index = response.indexOf("+CESQ:");
  if (index < 0) {
    return;
  }

  // Isolate ONLY the +CESQ: line so "OK" never pollutes value parsing
  int endIdx = response.indexOf('\n', index);
  String line = (endIdx > index) ? response.substring(index, endIdx) : response.substring(index);
  line.replace("\r", "");

  int colon = line.indexOf(':');
  if (colon < 0) {
    return;
  }

  String data = line.substring(colon + 1);
  data.trim();

  int values[6] = {99, 99, 255, 255, 255, 255};
  int valueIndex = 0;
  int start = 0;

  for (int i = 0; i <= (int)data.length(); i++) {
    if (i == (int)data.length() || data.charAt(i) == ',') {
      if (valueIndex < 6) {
        String value = data.substring(start, i);
        value.trim();
        if (value.length() > 0) {
          values[valueIndex] = value.toInt();
        }
        valueIndex++;
      }
      start = i + 1;
    }
  }

  // +CESQ: rxlev, ber, rscp, ecno, rsrq, rsrp
  // Only overwrite rsrq/rsrp if CESQ returned valid LTE indices (not 255/99)
  if (valueIndex >= 6) {
    int rsrqIndex = values[4];
    int rsrpIndex = values[5];

    if (rsrqIndex >= 0 && rsrqIndex <= 34) {
      rsrq = -20.0 + (0.5 * rsrqIndex);
    }

    if (rsrpIndex >= 0 && rsrpIndex <= 97) {
      rsrp = -141.0 + rsrpIndex;
    }
  }
}

// ============================================================
//                     UPDATE LTE DATA
// ============================================================

void updateLTEData() {
  Serial.println();
  Serial.println("================ LTE UPDATE ================");

  // Auto-detect modem if it powered up after ESP32
  if (!modemOnline) {
    if (!initModem()) {
      resetCellularData("NO_MODEM");
      Serial.println("Status: NO_MODEM (A7670C not responding on GPIO 16/17)");
      Serial.println("============================================");
      return;
    }
  }

  // Quick AT liveness check (prevents 8s hang if modem loses power)
  String ping = sendATCommand("AT", 400);
  if (ping.indexOf("OK") < 0) {
    ping = sendATCommand("AT", 400);
  }
  if (ping.indexOf("OK") < 0) {
    modemOnline = false;
    resetCellularData("NO_MODEM");
    Serial.println("Status: NO_MODEM (Lost communication with A7670C)");
    Serial.println("============================================");
    return;
  }

  // Verify SIM card presence before polling network metrics
  String cpin = sendATCommand("AT+CPIN?", 600);
  if (cpin.indexOf("READY") < 0) {
    if (cpin.indexOf("SIM PIN") >= 0 || cpin.indexOf("SIM PUK") >= 0) {
      resetCellularData("SIM_LOCKED");
      Serial.println("Status: SIM_LOCKED (Disable SIM PIN lock)");
    } else {
      resetCellularData("NO_SIM");
      Serial.println("Status: NO_SIM (Check SIM card seating / orientation)");
    }
    Serial.println("============================================");
    return;
  }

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
  Serial.print("CSQ: "); Serial.println(csq);
  Serial.print("RSRP: "); Serial.println(rsrp);
  Serial.print("RSRQ: "); Serial.println(rsrq);

  // Cellular Dead-Zone Audible Warning (only when actively registered on a network)
  bool isReg = (registration == "REGISTERED" || registration == "ROAMING" || registration == "Online");
  if (isReg && ((rsrp < -110.0 && rsrp != 0.0) || (csq < 5 && csq >= 0))) {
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

  // GPS
  json += "\"lat\":";
  json += gps.location.isValid() ? String(gps.location.lat(), 6) : "0";
  json += ",\"lon\":";
  json += gps.location.isValid() ? String(gps.location.lng(), 6) : "0";
  json += ",\"sat\":";
  json += gps.satellites.isValid() ? String(gps.satellites.value()) : "0";

  // NETWORK (sanitized so UART noise can never break JSON.parse)
  json += ",\"network\":\"" + sanitizeJson(networkType) + "\"";
  json += ",\"registration\":\"" + sanitizeJson(registration) + "\"";
  json += ",\"mccmnc\":\"" + sanitizeJson(mccmnc) + "\"";
  json += ",\"cell_hex\":\"" + sanitizeJson(cellHex) + "\"";
  json += ",\"cell_id\":\"" + sanitizeJson(cellID) + "\"";
  json += ",\"band\":\"" + sanitizeJson(band) + "\"";
  json += ",\"earfcn\":\"" + sanitizeJson(earfcn) + "\"";

  // SIGNAL
  json += ",\"csq\":" + String(csq);
  json += ",\"rsrp\":" + String(safeFloat(rsrp), 2);
  json += ",\"rsrq\":" + String(safeFloat(rsrq), 2);

  // MPU6050
  json += ",\"ax\":" + String(safeFloat(ax), 3);
  json += ",\"ay\":" + String(safeFloat(ay), 3);
  json += ",\"az\":" + String(safeFloat(az), 3);
  json += ",\"gx\":" + String(safeFloat(gx), 3);
  json += ",\"gy\":" + String(safeFloat(gy), 3);
  json += ",\"gz\":" + String(safeFloat(gz), 3);
  json += ",\"temperature\":" + String(safeFloat(temperature), 2);

  // ROVER
  json += ",\"rover\":\"" + sanitizeJson(roverStatus) + "\"";
  json += ",\"command\":\"" + String(currentCommand) + "\"";
  json += "}";

  // Send over Wi-Fi TCP if client is connected
  if (laptopClient && laptopClient.connected()) {
    size_t written = laptopClient.println(json);
    if (written == 0) {
      laptopClient.stop();
    }
  }

  // Also output to Serial for WebSerial / USB Dashboard streaming
  Serial.println(json);
}

// ============================================================
//                         OLED
// ============================================================

void updateOLED() {
  if (millis() - lastOLEDPageSwitch >= OLED_PAGE_INTERVAL) {
    lastOLEDPageSwitch = millis();
    oledPage = (oledPage + 1) % 2;
  }

  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  if (oledPage == 0) {
    // PAGE 1: MPU6050 INERTIAL MOTION & GPS NAVIGATION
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
    display.print(gps.satellites.isValid() ? gps.satellites.value() : 0);
    display.println("    [P1/2]");
  } else {
    // PAGE 2: 4G LTE MODEM & NETWORK STATUS
    display.setCursor(0, 0);
    display.println("--- 4G LTE STATUS ---");

    display.setCursor(0, 11);
    display.print("NET: ");
    display.println(networkType.substring(0, 15));

    display.setCursor(0, 22);
    display.print("REG: ");
    display.println(registration.substring(0, 15));

    display.setCursor(0, 33);
    display.print("CSQ:");
    display.print(csq);
    display.print(" RSRP:");
    display.print(rsrp, 0);

    display.setCursor(0, 44);
    display.print("RSRQ:");
    display.print(rsrq, 1);
    display.print(" B:");
    display.println(band.substring(0, 8));

    display.setCursor(0, 55);
    display.print("AP:ROVER_ESP32 [P2/2]");
  }

  display.display();
}

// ============================================================
//              WIFI AP SETUP (STABLE & BROWNOUT-SAFE)
// ============================================================

void connectWiFi() {
  Serial.println();
  Serial.println("======================================");
  Serial.println("Starting ESP32 Access Point (AP Mode)...");
  Serial.println("======================================");

  WiFi.persistent(false);
  WiFi.disconnect(true, true);
  WiFi.mode(WIFI_AP);
  WiFi.setSleep(false); // Prevent AP beacon drops from modem sleep

  WiFi.softAPConfig(AP_IP, AP_GATEWAY, AP_SUBNET);
  bool started = WiFi.softAP(AP_SSID, AP_PASSWORD, 6, 0, 4);

  // Lower TX power slightly (15 dBm vs 19.5 dBm) to prevent brownout resets
  // when A7670C + L298N draw peak current simultaneously
  WiFi.setTxPower(WIFI_POWER_15dBm);

  IPAddress myIP = WiFi.softAPIP();

  Serial.println(started ? "WiFi Access Point ACTIVE!" : "WiFi AP start failed!");
  Serial.print("SSID: ");
  Serial.println(AP_SSID);
  Serial.print("Password: ");
  Serial.println(AP_PASSWORD);
  Serial.print("Fixed ESP32 IP address: ");
  Serial.println(myIP);
  Serial.print(">>> Connect dashboard to: ");
  Serial.print(myIP);
  Serial.println(":5000 <<<");
  Serial.println("======================================");
}

// ============================================================
//                     CHECK WIFI AP HEALTH
// ============================================================

void checkWiFi() {
  if (millis() - lastWiFiCheck < 5000) {
    return;
  }
  lastWiFiCheck = millis();

  if (WiFi.getMode() != WIFI_AP || WiFi.softAPIP() == IPAddress(0, 0, 0, 0)) {
    Serial.println("WARN: WiFi AP dropped! Restarting ROVER_ESP32...");
    connectWiFi();
    server.begin();
  }
}

// ============================================================
//                   CHECK LAPTOP CLIENT
// ============================================================

void checkLaptopClient() {
  // Always accept a newly connecting client (fixes stale half-open socket lockout!)
  WiFiClient newClient = server.available();
  if (newClient) {
    if (laptopClient) {
      Serial.println("Replacing previous TCP client with new dashboard connection.");
      laptopClient.stop();
    }
    laptopClient = newClient;
    laptopClient.setNoDelay(true);

    Serial.println();
    Serial.println("==========================================");
    Serial.println("Laptop connected wirelessly via Wi-Fi TCP!");
    Serial.print("Laptop IP: ");
    Serial.println(laptopClient.remoteIP());
    Serial.println("==========================================");
    lastCommandTime = millis();

    // Immediately push current telemetry snapshot so dashboard populates right away
    if (!inATCommand) {
      sendJSON();
    } else {
      sendJsonPending = true;
    }
    return;
  }

  // Clean up disconnected client
  if (laptopClient && !laptopClient.connected()) {
    Serial.println("Laptop Wi-Fi client disconnected.");
    laptopClient.stop();
  }
}

// ============================================================
//                           SETUP
// ============================================================

void setup() {
  Serial.begin(115200);
  delay(500);

  Serial.println();
  Serial.println("======================================");
  Serial.println(" MOBILE NETWORK MONITORING ROVER");
  Serial.println("======================================");

  // Motor setup
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  stopMotors();

  // Buzzer setup & boot chime
  setupBuzzer();

  // I2C & OLED
  Wire.begin();
  if (!display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
    Serial.println("OLED initialization failed!");
  } else {
    Serial.println("OLED initialized.");
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 0);
    display.println("ROVER STARTING...");
    display.display();
  }

  // Start Wi-Fi AP & TCP server early so laptop can connect right away
  connectWiFi();
  server.begin();
  server.setNoDelay(true);

  Serial.println("TCP SERVER STARTED ON PORT 5000");
  Serial.print("Connect dashboard to: ");
  Serial.print(WiFi.softAPIP());
  Serial.println(":5000");

  // MPU6050
  initializeMPU6050();

  // GPS
  GPSserial.begin(9600, SERIAL_8N1, GPS_RX, GPS_TX);
  Serial.println("GPS initialized.");

  // A7670C Modem (1024-byte RX buffer prevents long CPSI responses from truncating)
  modem.setRxBufferSize(1024);
  modem.begin(115200, SERIAL_8N1, MODEM_RX, MODEM_TX);
  Serial.println("A7670C serial initialized (115200 baud, RX=16, TX=17).");

  // Wait for A7670C boot while keeping Wi-Fi/TCP responsive
  unsigned long waitStart = millis();
  while (millis() - waitStart < 2000) {
    serviceFastTasks();
    delay(10);
  }

  // Initial modem handshake + first LTE poll
  initModem();
  updateLTEData();
  sendJSON();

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
  serviceFastTasks();
  readMPU6050();
  checkWiFi();

  // Run any deferred RAT lock command queued during an AT transaction
  if (!inATCommand && pendingRatCmd != 0) {
    char cmd = pendingRatCmd;
    pendingRatCmd = 0;
    applyRatCommand(cmd);
  }

  if (sendJsonPending && !inATCommand) {
    sendJsonPending = false;
    sendJSON();
  }

  // LTE update
  if (millis() - lastLTEUpdate >= LTE_INTERVAL) {
    lastLTEUpdate = millis();
    updateLTEData();
  }

  // Send JSON telemetry
  if (millis() - lastJSONSend >= JSON_INTERVAL) {
    lastJSONSend = millis();
    sendJSON();
  }

  // OLED update
  if (millis() - lastOLEDUpdate >= OLED_INTERVAL) {
    lastOLEDUpdate = millis();
    updateOLED();
  }

  delay(5);
}
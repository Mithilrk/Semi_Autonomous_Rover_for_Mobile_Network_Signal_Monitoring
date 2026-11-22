#include <Wire.h>
#include <WiFi.h>
#include <esp_system.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <TinyGPSPlus.h>

// Set to 1 to print raw AT responses on Serial Monitor for debugging
#define VERBOSE_MODEM_DEBUG 0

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

// Glitch-free L298N direction pins (avoids boot PWM/strapping glitches on GPIO 14 & 13)
#define IN1 27
#define IN2 18
#define IN3 26
#define IN4 19

// ============================================================
//                         BUZZER
// ============================================================

#define BUZZER_PIN 25
unsigned long buzzerEndTime = 0;
bool buzzerActive = false;
unsigned long lastReverseBeep = 0;

// Rover state variables
char currentCommand = 'S';
String roverStatus = "STOPPED";
char pendingRatCmd = 0;
bool inATCommand = false;

void triggerBuzzer(unsigned long durationMs = 150) {
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, HIGH);
  unsigned long newEnd = millis() + durationMs;
  if (!buzzerActive || newEnd > buzzerEndTime) {
    buzzerEndTime = newEnd;
  }
  buzzerActive = true;
}

void updateBuzzer() {
  if (buzzerActive && (long)(millis() - buzzerEndTime) >= 0) {
    digitalWrite(BUZZER_PIN, LOW);
    buzzerActive = false;
  }

  // Reverse warning beep when driving in reverse ('B') — never cut short an active horn/alarm
  if (currentCommand == 'B' && !buzzerActive) {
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
//                         GPS (UART1 on GPIO 32/33)
// ============================================================

HardwareSerial GPSserial(1);

#define GPS_RX 32
#define GPS_TX 33

TinyGPSPlus gps;

// ============================================================
//                         A7670C (Native UART2 on GPIO 16/17)
// ============================================================

HardwareSerial modem(2);

#define MODEM_RX 16
#define MODEM_TX 17

bool modemOnline = false;
bool modemWarningPrinted = false;
unsigned long activeModemBaud = 115200;

// ============================================================
//                         MPU6050
// ============================================================

#define MPU6050_ADDR 0x68
uint8_t activeMPUAddr = 0x68;
bool mpuAvailable = false;
bool mpuMissingLogged = false;
unsigned long lastMPUAttempt = 0;

// ============================================================
//                         OLED
// ============================================================

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_ADDR 0x3C

bool oledAvailable = false;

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
String modemMode = "A";      // Real AT+CNMP mode: "4" (LTE), "2" (GSM), "A" (Auto)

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

const unsigned long LTE_INTERVAL = 5000;
const unsigned long JSON_INTERVAL = 2500;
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
String sendATCommand(String command, unsigned long timeout = 1200);
bool initModem();
void applyRatCommand(char cmd);
void getCSQ();
void getRegistration();
void getCPSI();
void getCOPS();
void getCESQ();
void getModemMode();

// ============================================================
//                      UTILITY HELPERS
// ============================================================

const char* getResetReasonText() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON:  return "POWERON (Normal)";
    case ESP_RST_SW:       return "SOFTWARE RESET";
    case ESP_RST_PANIC:    return "CRASH / PANIC";
    case ESP_RST_INT_WDT:  return "INTERRUPT WDT";
    case ESP_RST_TASK_WDT: return "TASK WDT";
    case ESP_RST_WDT:      return "OTHER WDT";
    case ESP_RST_BROWNOUT: return "BROWNOUT (Power supply too weak!)";
    case ESP_RST_EXT:      return "EXTERNAL RESET BUTTON";
    default:               return "OTHER";
  }
}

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
    Serial.println("[MODEM] Ignored RAT lock: A7670C offline");
    return;
  }

  if (cmd == '4') {
    Serial.println("[MODEM] Force 4G LTE Only (AT+CNMP=38)");
    sendATCommand("AT+CNMP=38", 1500);
  } else if (cmd == '2') {
    Serial.println("[MODEM] Force 2G GSM Only (AT+CNMP=13)");
    sendATCommand("AT+CNMP=13", 1500);
  } else if (cmd == 'A') {
    Serial.println("[MODEM] Auto 4G LTE & 2G GSM (AT+CNMP=2)");
    sendATCommand("AT+CNMP=2", 1500);
  }

  triggerBuzzer(120);
  getModemMode();
  getRegistration();
  getCPSI();
  if (registration != "NO_SERVICE") {
    getCOPS();
    getCESQ();
  }
  sendJSON();
}

void processCommand(char cmd) {
  cmd = toupper(cmd);

  // Ignore any stray or unrecognized characters
  if (cmd != 'F' && cmd != 'B' && cmd != 'L' && cmd != 'R' &&
      cmd != 'S' && cmd != 'H' && cmd != '4' && cmd != '2' && cmd != 'A') {
    return;
  }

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
      break;

    case '4':
    case '2':
    case 'A':
      if (inATCommand) {
        pendingRatCmd = cmd;
      } else {
        applyRatCommand(cmd);
      }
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

  int count = 0;
  while (laptopClient.available() && count < 32) {
    char cmd = laptopClient.read();
    count++;
    if (cmd == '\n' || cmd == '\r' || cmd == ' ') {
      continue;
    }
    processCommand(cmd);
  }
}

// ============================================================
//               READ USB SERIAL COMMANDS (WebSerial)
// ============================================================

void readSerialCommands() {
  int count = 0;
  while (Serial.available() && count < 32) {
    char cmd = Serial.read();
    count++;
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
    mpuMissingLogged = false;
  } else {
    Wire.beginTransmission(0x69);
    err = Wire.endTransmission();
    if (err == 0) {
      activeMPUAddr = 0x69;
      mpuAvailable = true;
      mpuMissingLogged = false;
    } else {
      mpuAvailable = false;
      if (!mpuMissingLogged) {
        Serial.println("[IMU] MPU6050 not detected at 0x68/0x69 (will auto-retry silently).");
        mpuMissingLogged = true;
      }
      return;
    }
  }

  // Wake up MPU6050 from sleep mode (Register 0x6B = 0x00)
  Wire.beginTransmission(activeMPUAddr);
  Wire.write(0x6B);
  Wire.write(0x00);
  Wire.endTransmission(true);

  // Accelerometer +/-2g (Register 0x1C = 0x00)
  Wire.beginTransmission(activeMPUAddr);
  Wire.write(0x1C);
  Wire.write(0x00);
  Wire.endTransmission(true);

  // Gyroscope +/-250 deg/s (Register 0x1B = 0x00)
  Wire.beginTransmission(activeMPUAddr);
  Wire.write(0x1B);
  Wire.write(0x00);
  Wire.endTransmission(true);

  Serial.print("[IMU] MPU6050 ready at 0x");
  Serial.println(activeMPUAddr, HEX);
}

void readMPU6050() {
  if (!mpuAvailable) {
    if (millis() - lastMPUAttempt > 5000) {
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

  ax = rawAx / 16384.0;
  ay = rawAy / 16384.0;
  az = rawAz / 16384.0;

  gx = rawGx / 131.0;
  gy = rawGy / 131.0;
  gz = rawGz / 131.0;

  temperature = (rawTemp / 340.0) + 36.53;
}

// ============================================================
//                     MODEM AT COMMAND
// ============================================================

String sendATCommand(String command, unsigned long timeout) {
  inATCommand = true;

  // Flush leftover UART bytes (capped so floating pin noise can never lock up)
  int flushLimit = 256;
  while (modem.available() && flushLimit-- > 0) {
    modem.read();
  }

  modem.println(command);

  String response = "";
  response.reserve(256);

  unsigned long start = millis();

  while (millis() - start < timeout) {
    int batch = 0;
    while (modem.available() && batch < 64) {
      char c = (char)modem.read();
      batch++;
      if (response.length() < 512) {
        response += c;
      }
    }

    if (response.indexOf("\nOK\r") >= 0 ||
        response.indexOf("OK\r\n") >= 0 ||
        response.indexOf("\nERROR\r") >= 0 ||
        response.indexOf("ERROR\r\n") >= 0 ||
        response.indexOf("+CME ERROR") >= 0 ||
        response.indexOf("+CMS ERROR") >= 0) {
      break;
    }

    serviceFastTasks();
    delay(2);
  }

  // Brief drain for trailing CR/LF
  unsigned long drainStart = millis();
  while (millis() - drainStart < 15 && response.length() < 512) {
    if (modem.available()) {
      response += (char)modem.read();
    } else {
      delay(1);
    }
  }

  inATCommand = false;

#if VERBOSE_MODEM_DEBUG
  Serial.print("[AT] ");
  Serial.print(command);
  Serial.print(" => ");
  Serial.println(response);
#endif

  return response;
}

// ============================================================
//                   MODEM INITIALIZATION
// ============================================================

bool tryModemHandshakeAtBaud(unsigned long baud, int &bytesSeen, String &sampleResp) {
  if (activeModemBaud != baud) {
    modem.end();
    delay(30);
    modem.begin(baud, SERIAL_8N1, MODEM_RX, MODEM_TX);
    activeModemBaud = baud;
    delay(50);
  }

  for (int attempt = 1; attempt <= 2; attempt++) {
    String resp = sendATCommand("AT", 800);
    bytesSeen += resp.length();
    if (resp.length() > 0 && sampleResp.length() == 0) {
      sampleResp = resp;
    }
    if (resp.indexOf("OK") >= 0) {
      return true;
    }
    serviceFastTasks();
  }
  return false;
}

bool initModem() {
  int totalBytes = 0;
  String sampleResp = "";

  // Try standard A7670C baud (115200), then fallback to 9600 in case AT+IPR was changed
  bool ok = tryModemHandshakeAtBaud(115200, totalBytes, sampleResp);
  if (!ok) {
    ok = tryModemHandshakeAtBaud(9600, totalBytes, sampleResp);
  }

  if (ok) {
    modemOnline = true;
    modemWarningPrinted = false;
    Serial.print("[MODEM] A7670C online at ");
    Serial.print(activeModemBaud);
    Serial.println(" baud! Configuring AT interface...");
    sendATCommand("ATE0", 600);
    sendATCommand("AT+CMEE=2", 600);

    String cfun = sendATCommand("AT+CFUN?", 800);
    if (cfun.indexOf("+CFUN: 0") >= 0 || cfun.indexOf("+CFUN: 4") >= 0) {
      Serial.println("[MODEM] Enabling RF radio (AT+CFUN=1)...");
      sendATCommand("AT+CFUN=1", 1200);
    }

    // Reset to Auto 4G/2G on fresh boot so a previous "Force 2G" demo doesn't stick silently,
    // then read back the actual AT+CNMP? mode for the dashboard
    sendATCommand("AT+CNMP=2", 800);
    getModemMode();
    return true;
  }

  // Restore default 115200 baud for next retry
  if (activeModemBaud != 115200) {
    modem.end();
    delay(20);
    modem.begin(115200, SERIAL_8N1, MODEM_RX, MODEM_TX);
    activeModemBaud = 115200;
  }

  modemOnline = false;
  if (!modemWarningPrinted) {
    if (totalBytes == 0) {
      Serial.println("[MODEM] 0 bytes received on GPIO16/17 -> Check: (1) A7670C 9-12V power & PWRKEY/NET LED, (2) A7670C GND <-> ESP32 GND wire, (3) Swap TX/RX on GPIO16/17.");
    } else {
      Serial.print("[MODEM] Received ");
      Serial.print(totalBytes);
      Serial.print(" bytes but no OK (sample: \"");
      Serial.print(sanitizeJson(sampleResp));
      Serial.println("\") -> Check TX/RX wiring or A7670C TTL level pin.");
    }
    modemWarningPrinted = true;
  }
  return false;
}

void getModemMode() {
  String resp = sendATCommand("AT+CNMP?", 800);
  int idx = resp.indexOf("+CNMP:");
  if (idx < 0) return;

  int endIdx = resp.indexOf('\n', idx);
  String line = (endIdx > idx) ? resp.substring(idx, endIdx) : resp.substring(idx);
  line.replace("\r", "");
  int colon = line.indexOf(':');
  if (colon < 0) return;

  String val = line.substring(colon + 1);
  val.trim();
  int code = val.toInt();
  if (code == 38) {
    modemMode = "4";
  } else if (code == 13) {
    modemMode = "2";
  } else {
    modemMode = "A";
  }
}

// ============================================================
//                         CSQ
// ============================================================

void getCSQ() {
  String response = sendATCommand("AT+CSQ", 1000);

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
        csq = -1;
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
  String ceregResp = sendATCommand("AT+CEREG?", 1000);
  int status = parseRegStatus(ceregResp, "+CEREG:");

  // If not registered on 4G LTE, also check 2G GSM registration (AT+CREG?)
  if (status != 1 && status != 5) {
    String cregResp = sendATCommand("AT+CREG?", 1000);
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
  String response = sendATCommand("AT+CPSI?", 1500);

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

  if (mode.indexOf("NO SERVICE") >= 0) {
    resetCellularData("NO_SERVICE");
    return;
  }

  rawRat = fields[0];

  if (mode.indexOf("LTE") >= 0) {
    if (fieldCount >= 2 && fields[1].length() > 0 && registration == "--") {
      registration = fields[1];
    }
    if (fieldCount >= 3 && fields[2].length() > 0) mccmnc = fields[2];
    if (fieldCount >= 4 && fields[3].length() > 0) cellHex = fields[3];
    if (fieldCount >= 5 && fields[4].length() > 0) cellID = fields[4];
    if (fieldCount >= 7 && fields[6].length() > 0) band = fields[6];
    if (fieldCount >= 8 && fields[7].length() > 0) earfcn = fields[7];

    // Parse RSRQ from fields[10] (supports tenths like -110 or direct dB like -11)
    if (fieldCount >= 11 && fields[10].length() > 0) {
      float rawRsrq = fields[10].toFloat();
      if (rawRsrq < -30.0 && rawRsrq >= -300.0) {
        rsrq = rawRsrq / 10.0;
      } else if (rawRsrq <= -2.0 && rawRsrq >= -30.0) {
        rsrq = rawRsrq;
      }
    }

    // Parse RSRP from fields[11] (supports tenths like -920 or direct dBm like -92)
    if (fieldCount >= 12 && fields[11].length() > 0) {
      float rawRsrp = fields[11].toFloat();
      if (rawRsrp < -150.0 && rawRsrp >= -1500.0) {
        rsrp = rawRsrp / 10.0;
      } else if (rawRsrp <= -30.0 && rawRsrp >= -150.0) {
        rsrp = rawRsrp;
      }
    }
  } else if (mode.indexOf("GSM") >= 0) {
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
  String response = sendATCommand("AT+COPS?", 1000);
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
  String response = sendATCommand("AT+CESQ", 1000);

  int index = response.indexOf("+CESQ:");
  if (index < 0) {
    return;
  }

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
  if (!modemOnline) {
    if (!initModem()) {
      resetCellularData("NO_MODEM");
      return;
    }
  }

  // Quick AT liveness check
  String ping = sendATCommand("AT", 600);
  if (ping.indexOf("OK") < 0) {
    ping = sendATCommand("AT", 600);
  }
  if (ping.indexOf("OK") < 0) {
    modemOnline = false;
    resetCellularData("NO_MODEM");
    return;
  }

  // Check SIM card state (only short-circuit on explicit SIM fault)
  String cpin = sendATCommand("AT+CPIN?", 800);
  String cpinUpper = cpin;
  cpinUpper.toUpperCase();
  if (cpinUpper.indexOf("SIM PIN") >= 0 || cpinUpper.indexOf("SIM PUK") >= 0) {
    resetCellularData("SIM_LOCKED");
    return;
  }
  if (cpinUpper.indexOf("NOT INSERTED") >= 0 || cpinUpper.indexOf("SIM FAILURE") >= 0 ||
      cpinUpper.indexOf("CME ERROR: 10") >= 0) {
    resetCellularData("NO_SIM");
    return;
  }

  getCSQ();
  getRegistration();
  getCPSI();
  if (registration != "NO_SERVICE") {
    getCOPS();
    getCESQ();
  }

  // Cellular Dead-Zone Audible Warning (only when actively registered)
  bool isReg = (registration == "REGISTERED" || registration == "ROAMING" || registration == "Online");
  if (isReg && ((rsrp < -110.0 && rsrp != 0.0) || (csq < 5 && csq >= 0))) {
    triggerBuzzer(220);
  }
}

// ============================================================
//                       GPS UPDATE
// ============================================================

void updateGPS() {
  int count = 0;
  while (GPSserial.available() && count < 128) {
    gps.encode(GPSserial.read());
    count++;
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

  // NETWORK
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
  json += ",\"mode\":\"" + sanitizeJson(modemMode) + "\"";
  json += "}";

  // Send over Wi-Fi TCP if client is connected
  if (laptopClient && laptopClient.connected()) {
    size_t written = laptopClient.println(json);
    if (written == 0) {
      laptopClient.stop();
    }
  }

  // Output single clean JSON line on USB Serial (used by WebSerial & Serial Monitor)
  Serial.println(json);
}

// ============================================================
//                         OLED
// ============================================================

void updateOLED() {
  if (!oledAvailable) {
    return;
  }

  if (millis() - lastOLEDPageSwitch >= OLED_PAGE_INTERVAL) {
    lastOLEDPageSwitch = millis();
    oledPage = (oledPage + 1) % 2;
  }

  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  if (oledPage == 0) {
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
//              WIFI AP SETUP (ESP32 CORE 2.x & 3.x SAFE)
// ============================================================

void connectWiFi() {
  WiFi.persistent(false);
  WiFi.mode(WIFI_AP);
  WiFi.setSleep(false);
  delay(100);

  // Start softAP; ESP32 defaults to 192.168.4.1 so only call softAPConfig if IP differs
  // (avoids unnecessary DHCP server restart on first laptop connection)
  bool started = WiFi.softAP(AP_SSID, AP_PASSWORD, 6, 0, 4);
  delay(100);
  if (WiFi.softAPIP() != AP_IP) {
    WiFi.softAPConfig(AP_IP, AP_GATEWAY, AP_SUBNET);
  }

  // Slightly lower TX power (15 dBm) prevents brownout resets when modem + motors draw spikes
  WiFi.setTxPower(WIFI_POWER_15dBm);

  IPAddress myIP = WiFi.softAPIP();
  Serial.print("[WIFI] AP ");
  Serial.print(started ? "ACTIVE" : "FAILED");
  Serial.print(" | SSID: ");
  Serial.print(AP_SSID);
  Serial.print(" | IP: ");
  Serial.print(myIP);
  Serial.println(":5000");
}

// ============================================================
//                     CHECK WIFI AP HEALTH
// ============================================================

void checkWiFi() {
  if (millis() - lastWiFiCheck < 10000) {
    return;
  }
  lastWiFiCheck = millis();

  if (WiFi.getMode() != WIFI_AP || WiFi.softAPIP() == IPAddress(0, 0, 0, 0)) {
    Serial.println("[WIFI] AP inactive, restarting ROVER_ESP32...");
    connectWiFi();
    server.begin();
  }
}

// ============================================================
//                   CHECK LAPTOP CLIENT
// ============================================================

void checkLaptopClient() {
  WiFiClient newClient = server.available();
  if (newClient) {
    if (laptopClient) {
      laptopClient.stop();
    }
    laptopClient = newClient;
    laptopClient.setNoDelay(true);

    Serial.print("[TCP] Dashboard connected from ");
    Serial.println(laptopClient.remoteIP());
    lastCommandTime = millis();

    if (!inATCommand) {
      sendJSON();
    } else {
      sendJsonPending = true;
    }
    return;
  }

  if (laptopClient && !laptopClient.connected()) {
    Serial.println("[TCP] Dashboard disconnected.");
    laptopClient.stop();
  }
}

// ============================================================
//                           SETUP
// ============================================================

void setup() {
  // Lock all motor pins LOW immediately at boot before anything else runs
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);
  stopMotors();

  Serial.begin(115200);
  delay(800);

  Serial.println();
  Serial.println("======================================");
  Serial.println(" MOBILE NETWORK MONITORING ROVER");
  Serial.print(" Boot Reason: ");
  Serial.println(getResetReasonText());
  Serial.println("======================================");

  // Buzzer setup & boot chime
  setupBuzzer();

  // I2C with 50ms timeout so disconnected/noisy wires never hang the ESP32
  Wire.begin();
  Wire.setTimeOut(50);

  // OLED (check I2C presence first so missing OLED never floods Wire errors)
  Wire.beginTransmission(OLED_ADDR);
  if (Wire.endTransmission() == 0 && display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
    oledAvailable = true;
    Serial.println("[OLED] SSD1306 ready at 0x3C.");
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 0);
    display.println("ROVER STARTING...");
    display.display();
  } else {
    oledAvailable = false;
    Serial.println("[OLED] Not detected at 0x3C (skipping OLED updates).");
  }

  // Start Wi-Fi AP & TCP server early
  connectWiFi();
  server.begin();
  server.setNoDelay(true);

  // MPU6050
  initializeMPU6050();

  // GPS (UART1 remapped to GPIO 32/33)
  GPSserial.begin(9600, SERIAL_8N1, GPS_RX, GPS_TX);
  Serial.println("[GPS] UART1 ready (9600 baud, RX=32, TX=33).");

  // A7670C Modem (Native UART2 on GPIO 16/17)
  modem.begin(115200, SERIAL_8N1, MODEM_RX, MODEM_TX);
  activeModemBaud = 115200;
  Serial.println("[MODEM] UART2 ready (115200 baud, RX=16, TX=17).");

  // Wait for A7670C boot while keeping Wi-Fi/TCP responsive
  unsigned long waitStart = millis();
  while (millis() - waitStart < 2500) {
    serviceFastTasks();
    delay(10);
  }

  initModem();
  updateLTEData();
  sendJSON();

  lastCommandTime = millis();
  lastLTEUpdate = millis();
  lastJSONSend = millis();
  lastOLEDUpdate = millis();

  Serial.println("[SYSTEM] ROVER READY!");
}

// ============================================================
//                           LOOP
// ============================================================

void loop() {
  serviceFastTasks();
  readMPU6050();
  checkWiFi();

  if (!inATCommand && pendingRatCmd != 0) {
    char cmd = pendingRatCmd;
    pendingRatCmd = 0;
    applyRatCommand(cmd);
  }

  if (sendJsonPending && !inATCommand) {
    sendJsonPending = false;
    sendJSON();
  }

  // Send JSON before LTE poll and update LTE timestamp AFTER updateLTEData() completes
  // so a slow modem cycle can never starve JSON telemetry
  if (millis() - lastJSONSend >= JSON_INTERVAL) {
    lastJSONSend = millis();
    sendJSON();
  }

  if (millis() - lastLTEUpdate >= LTE_INTERVAL) {
    updateLTEData();
    lastLTEUpdate = millis();
  }

  if (millis() - lastOLEDUpdate >= OLED_INTERVAL) {
    lastOLEDUpdate = millis();
    updateOLED();
  }

  delay(5);
}
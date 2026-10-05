#include <Wire.h>
#include <WiFi.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <TinyGPSPlus.h>

// ============================================================
//                         WIFI
// ============================================================

const char* WIFI_SSID = "NAANE";
const char* WIFI_PASSWORD = "12345678";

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

// Rover
char currentCommand = 'S';

// Timing
unsigned long lastLTEUpdate = 0;
unsigned long lastJSONSend = 0;
unsigned long lastOLEDUpdate = 0;
unsigned long lastCommandTime = 0;

const unsigned long LTE_INTERVAL = 5000;
const unsigned long JSON_INTERVAL = 5000;
const unsigned long OLED_INTERVAL = 1000;

// Safety timeout (1500ms gives reliable heartbeat window while ensuring deadman safety)
const unsigned long COMMAND_TIMEOUT = 1500;

// ============================================================
//                         MOTOR FUNCTIONS
// ============================================================

void stopMotors() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);

  currentCommand = 'S';
}


// ------------------------------------------------------------

void moveForward() {

  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);

  currentCommand = 'F';
}


// ------------------------------------------------------------

void moveBackward() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);

  currentCommand = 'B';
}


// ------------------------------------------------------------

void turnLeft() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);

  currentCommand = 'L';
}


// ------------------------------------------------------------

void turnRight() {

  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);

  currentCommand = 'R';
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

    // Ignore line endings
    if (cmd == '\n' || cmd == '\r') {
      continue;
    }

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

  Wire.beginTransmission(MPU6050_ADDR);

  Wire.write(0x6B);
  Wire.write(0x00);

  Wire.endTransmission(true);

  // Accelerometer ±2g
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(0x1C);
  Wire.write(0x00);
  Wire.endTransmission(true);

  // Gyroscope ±250 degrees/sec
  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(0x1B);
  Wire.write(0x00);
  Wire.endTransmission(true);

  Serial.println("MPU6050 initialized");
}


// ------------------------------------------------------------

void readMPU6050() {

  Wire.beginTransmission(MPU6050_ADDR);
  Wire.write(0x3B);
  Wire.endTransmission(false);

  Wire.requestFrom(MPU6050_ADDR, 14, true);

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
  unsigned long timeout = 2000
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

  if (fieldCount > 0) {
    networkType = fields[0];
  }

  // ----------------------------------------------------------
  // Search fields for MCC/MNC-like value
  // and LTE-related values.
  // ----------------------------------------------------------

  for (int i = 0; i < fieldCount; i++) {

    String f = fields[i];

    // MCCMNC often appears as 5 or 6 digits
    bool allDigits = true;

    for (int j = 0; j < f.length(); j++) {

      if (!isDigit(f.charAt(j))) {
        allDigits = false;
        break;
      }
    }

    if (allDigits) {

      if (f.length() == 5 || f.length() == 6) {

        if (mccmnc == "--") {
          mccmnc = f;
        }
      }
    }

    // --------------------------------------------------------
    // Look for EARFCN
    // --------------------------------------------------------

    if (f.indexOf("EARFCN") >= 0) {

      int colon2 = f.indexOf(':');

      if (colon2 >= 0) {

        earfcn = f.substring(colon2 + 1);
        earfcn.trim();
      }
    }

    // --------------------------------------------------------
    // Look for BAND
    // --------------------------------------------------------

    if (f.indexOf("BAND") >= 0 ||
        f.indexOf("Band") >= 0 ||
        f.indexOf("band") >= 0) {

      int colon2 = f.indexOf(':');

      if (colon2 >= 0) {

        band = f.substring(colon2 + 1);
        band.trim();
      }
    }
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
  json += currentCommand;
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

  display.clearDisplay();

  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  // ----------------------------------------------------------
  // Line 1 - Network
  // ----------------------------------------------------------

  display.setCursor(0, 0);

  display.print("NET: ");

  display.println(networkType);

  // ----------------------------------------------------------
  // Line 2 - Signal
  // ----------------------------------------------------------

  display.setCursor(0, 10);

  display.print("CSQ:");

  display.print(csq);

  display.print(" R:");

  display.print(rsrp, 0);

  // ----------------------------------------------------------
  // Line 3 - RSRQ
  // ----------------------------------------------------------

  display.setCursor(0, 20);

  display.print("RSRQ:");

  display.print(rsrq, 1);

  display.print(" B:");

  display.println(band);

  // ----------------------------------------------------------
  // Line 4 - GPS
  // ----------------------------------------------------------

  display.setCursor(0, 30);

  display.print("SAT:");

  if (gps.satellites.isValid()) {
    display.print(gps.satellites.value());
  } else {
    display.print("--");
  }

  // ----------------------------------------------------------
  // Line 5 - Rover
  // ----------------------------------------------------------

  display.setCursor(0, 40);

  display.print("ROVER: ");

  display.println(currentCommand);

  // ----------------------------------------------------------
  // Line 6 - WiFi
  // ----------------------------------------------------------

  display.setCursor(0, 50);

  if (WiFi.status() == WL_CONNECTED) {

    display.print("WiFi OK");

  } else {

    display.print("WiFi OFF");
  }

  display.display();
}


// ============================================================
//                    WIFI CONNECTION
// ============================================================

void connectWiFi() {

  Serial.println();
  Serial.println("================================");
  Serial.println("Connecting to phone hotspot...");
  Serial.println("================================");

  WiFi.mode(WIFI_STA);

  WiFi.begin(
    WIFI_SSID,
    WIFI_PASSWORD
  );

  unsigned long start = millis();

  while (
    WiFi.status() != WL_CONNECTED &&
    millis() - start < 20000
  ) {

    delay(500);

    Serial.print(".");
  }

  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {

    Serial.println("WiFi connected!");

    Serial.print("SSID: ");
    Serial.println(WiFi.SSID());

    Serial.print("ESP32 IP address: ");
    Serial.println(WiFi.localIP());

    Serial.print("Gateway: ");
    Serial.println(WiFi.gatewayIP());

    Serial.print("Signal strength: ");
    Serial.print(WiFi.RSSI());
    Serial.println(" dBm");

  } else {

    Serial.println("WiFi connection failed.");
  }
}


// ============================================================
//                     CHECK WIFI
// ============================================================

void checkWiFi() {

  if (WiFi.status() != WL_CONNECTED) {

    Serial.println("WiFi disconnected.");

    stopMotors();

    connectWiFi();

    return;
  }
}


// ============================================================
//                   CHECK LAPTOP CLIENT
// ============================================================

void checkLaptopClient() {

  // ----------------------------------------------------------
  // If old client disconnected
  // ----------------------------------------------------------

  if (laptopClient &&
      !laptopClient.connected()) {

    Serial.println("Laptop disconnected.");

    laptopClient.stop();

    stopMotors();
  }

  // ----------------------------------------------------------
  // Check for new client
  // ----------------------------------------------------------

  WiFiClient newClient = server.available();

  if (newClient) {

    if (!laptopClient ||
        !laptopClient.connected()) {

      laptopClient = newClient;

      Serial.println();
      Serial.println("==============================");
      Serial.println("Laptop connected!");
      Serial.print("Laptop IP: ");
      Serial.println(laptopClient.remoteIP());
      Serial.println("==============================");

      stopMotors();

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
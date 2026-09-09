// ============================================================
//       MOBILE NETWORK MONITORING ROVER
//       ESP32 + GPS + A7670C + MPU6050 + OLED + L298N
//
// GPS:
// GPIO32 = ESP32 RX <- GPS TX
// GPIO33 = ESP32 TX -> GPS RX
//
// A7670C:
// GPIO16 = ESP32 RX <- A7670C TX
// GPIO17 = ESP32 TX -> A7670C RX
//
// I2C:
// GPIO21 = SDA
// GPIO22 = SCL
//
// L298N:
// IN1 -> GPIO27
// IN2 -> GPIO14
// IN3 -> GPIO26
// IN4 -> GPIO13
//
// OLED:
// 0x3C
//
// MPU6050:
// 0x68
// ============================================================

#include <Wire.h>
#include <TinyGPSPlus.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// ============================================================
// UART
// ============================================================

HardwareSerial GPS(2);
HardwareSerial Modem(1);

#define GPS_RX      32
#define GPS_TX      33

#define MODEM_RX    16
#define MODEM_TX    17

#define GPS_BAUD    9600
#define MODEM_BAUD  115200

// ============================================================
// I2C
// ============================================================

#define SDA_PIN 21
#define SCL_PIN 22

#define MPU_ADDR 0x68

// ============================================================
// OLED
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
// GPS
// ============================================================

TinyGPSPlus gps;

// ============================================================
// L298N
// ============================================================

#define IN1 27
#define IN2 14
#define IN3 26
#define IN4 13

// ============================================================
// TIMING
// ============================================================

unsigned long lastLTEUpdate = 0;
unsigned long lastOLEDUpdate = 0;
unsigned long lastMPUUpdate = 0;

const unsigned long LTE_INTERVAL = 5000;
const unsigned long OLED_INTERVAL = 3000;
const unsigned long MPU_INTERVAL = 200;

// ============================================================
// OLED PAGE
// ============================================================

int oledPage = 0;

// 0 = MPU/GPS
// 1 = LTE

// ============================================================
// MPU DATA
// ============================================================

float accelX = 0;
float accelY = 0;
float accelZ = 0;

float gyroX = 0;
float gyroY = 0;
float gyroZ = 0;

float mpuTemp = 0;

bool mpuOK = false;

// ============================================================
// LTE DATA
// ============================================================

int csq = -1;

float rsrq = 999;
int rsrp = 999;

String registration = "ERROR";

String network = "";
String modemStatus = "";
String plmn = "";
String cellHex = "";
String cellID = "";
String band = "";
String earfcn = "";

// ============================================================
// MOTOR FUNCTIONS
// ============================================================

void stopMotors() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
}

// ------------------------------------------------------------

void forward() {

  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
}

// ------------------------------------------------------------

void backward() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
}

// ------------------------------------------------------------

void leftTurn() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
}

// ------------------------------------------------------------

void rightTurn() {

  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
}

// ============================================================
// MPU6050 RAW I2C FUNCTIONS
// ============================================================

void writeMPU(byte reg, byte data) {

  Wire.beginTransmission(MPU_ADDR);

  Wire.write(reg);
  Wire.write(data);

  Wire.endTransmission();
}

// ------------------------------------------------------------

int16_t readMPU16(byte reg) {

  Wire.beginTransmission(MPU_ADDR);

  Wire.write(reg);

  Wire.endTransmission(false);

  Wire.requestFrom(MPU_ADDR, (uint8_t)2);

  if (Wire.available() < 2)
    return 0;

  int16_t value = Wire.read() << 8;
  value |= Wire.read();

  return value;
}

// ------------------------------------------------------------

void initializeMPU() {

  // Wake MPU6050
  writeMPU(0x6B, 0x00);

  delay(100);

  // Accelerometer ±2g
  writeMPU(0x1C, 0x00);

  // Gyroscope ±250 deg/s
  writeMPU(0x1B, 0x00);

  delay(100);

  // Test by reading accelerometer
  int16_t testX = readMPU16(0x3B);

  if (testX != 0) {

    mpuOK = true;
  }
}

// ------------------------------------------------------------

void readMPU() {

  int16_t rawAX = readMPU16(0x3B);
  int16_t rawAY = readMPU16(0x3D);
  int16_t rawAZ = readMPU16(0x3F);

  int16_t rawTemp = readMPU16(0x41);

  int16_t rawGX = readMPU16(0x43);
  int16_t rawGY = readMPU16(0x45);
  int16_t rawGZ = readMPU16(0x47);

  // ±2g
  accelX = rawAX / 16384.0;
  accelY = rawAY / 16384.0;
  accelZ = rawAZ / 16384.0;

  // ±250 deg/s
  gyroX = rawGX / 131.0;
  gyroY = rawGY / 131.0;
  gyroZ = rawGZ / 131.0;

  // MPU6050 temperature
  mpuTemp = (rawTemp / 340.0) + 36.53;

  mpuOK = true;
}

// ============================================================
// MODEM AT COMMAND
// ============================================================

String sendCommand(
  const char *command,
  unsigned long timeout = 2000
) {

  while (Modem.available()) {
    Modem.read();
  }

  // Send CR
  Modem.print(command);
  Modem.print("\r");

  String response = "";

  unsigned long start = millis();

  while (millis() - start < timeout) {

    while (Modem.available()) {

      char c = Modem.read();

      response += c;
    }
  }

  return response;
}

// ============================================================
// GET COMMA-SEPARATED FIELD
// ============================================================

String getField(String data, int fieldNumber) {

  int start = 0;

  for (int i = 0; i < fieldNumber; i++) {

    int comma = data.indexOf(',', start);

    if (comma == -1)
      return "";

    start = comma + 1;
  }

  int end = data.indexOf(',', start);

  if (end == -1)
    end = data.length();

  String value = data.substring(start, end);

  value.trim();

  return value;
}

// ============================================================
// CLEAN MODEM RESPONSE
// ============================================================

String cleanResponse(String data) {

  int okPosition = data.indexOf("OK");

  if (okPosition != -1)
    data = data.substring(0, okPosition);

  data.replace("\r", "");
  data.replace("\n", "");

  data.trim();

  return data;
}

// ============================================================
// CSQ
// ============================================================

int getCSQ() {

  String response = sendCommand("AT+CSQ");

  int pos = response.indexOf("+CSQ:");

  if (pos == -1)
    return -1;

  String data = response.substring(pos + 5);

  int comma = data.indexOf(',');

  if (comma == -1)
    return -1;

  String value = data.substring(0, comma);

  value.trim();

  return value.toInt();
}

// ============================================================
// CEREG
// ============================================================

String getRegistration() {

  String response = sendCommand("AT+CEREG?");

  int pos = response.indexOf("+CEREG:");

  if (pos == -1)
    return "ERROR";

  String data = response.substring(pos + 7);

  int comma = data.indexOf(',');

  if (comma == -1)
    return "ERROR";

  String status = data.substring(comma + 1);

  status.trim();

  int end = status.indexOf('\r');

  if (end != -1)
    status = status.substring(0, end);

  status.trim();

  if (status == "1")
    return "HOME";

  if (status == "5")
    return "ROAMING";

  if (status == "2")
    return "SEARCHING";

  if (status == "3")
    return "DENIED";

  return status;
}

// ============================================================
// CPSI
// ============================================================

void getCPSIData() {

  String response = sendCommand("AT+CPSI?");

  int pos = response.indexOf("+CPSI:");

  if (pos == -1) {

    network = "ERROR";

    return;
  }

  String data = response.substring(pos + 6);

  data = cleanResponse(data);

  network     = getField(data, 0);
  modemStatus = getField(data, 1);
  plmn        = getField(data, 2);
  cellHex     = getField(data, 3);
  cellID      = getField(data, 4);
  band        = getField(data, 6);
  earfcn      = getField(data, 7);
}

// ============================================================
// CESQ
// ============================================================

void getCESQData() {

  String response = sendCommand("AT+CESQ");

  int pos = response.indexOf("+CESQ:");

  if (pos == -1) {

    rsrq = 999;
    rsrp = 999;

    return;
  }

  String data = response.substring(pos + 6);

  data = cleanResponse(data);

  String rsrqIndexString = getField(data, 4);
  String rsrpIndexString = getField(data, 5);

  int rsrqIndex = rsrqIndexString.toInt();
  int rsrpIndex = rsrpIndexString.toInt();

  rsrq = 999;
  rsrp = 999;

  if (rsrqIndex != 255) {

    rsrq = (rsrqIndex / 2.0) - 20.0;
  }

  if (rsrpIndex != 255) {

    rsrp = rsrpIndex - 141;
  }
}

// ============================================================
// UPDATE LTE
// ============================================================

void updateLTE() {

  csq = getCSQ();

  registration = getRegistration();

  getCPSIData();

  getCESQData();
}

// ============================================================
// GPS
// ============================================================

void readGPS() {

  while (GPS.available()) {

    gps.encode(GPS.read());
  }
}

// ============================================================
// OLED PAGE 1
// MPU + GPS
// ============================================================

void displayMPUPage() {

  display.clearDisplay();

  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);
  display.println("     MPU6050 / GPS");

  display.setCursor(0, 10);

  display.print("AX:");
  display.print(accelX, 2);

  display.print(" AY:");
  display.print(accelY, 2);

  display.setCursor(0, 20);

  display.print("AZ:");
  display.print(accelZ, 2);

  display.print("g");

  display.setCursor(0, 30);

  display.print("GX:");
  display.print(gyroX, 1);

  display.print(" GY:");
  display.print(gyroY, 1);

  display.setCursor(0, 40);

  display.print("GZ:");
  display.print(gyroZ, 1);

  display.setCursor(0, 50);

  if (gps.location.isValid()) {

    display.print("GPS:OK SAT:");
    display.print(gps.satellites.value());

  } else {

    display.print("GPS:SEARCH");
  }

  display.display();
}

// ============================================================
// OLED PAGE 2
// LTE
// ============================================================

void displayLTEPage() {

  display.clearDisplay();

  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);

  display.println("       LTE STATUS");

  display.setCursor(0, 10);

  display.print("NET:");

  if (network == "LTE")
    display.print("4G");
  else
    display.print(network);

  display.setCursor(0, 20);

  display.print("REG:");
  display.print(registration);

  display.setCursor(0, 30);

  display.print("CSQ:");
  display.print(csq);

  display.setCursor(0, 40);

  display.print("RSRP:");

  if (rsrp != 999)
    display.print(rsrp);
  else
    display.print("N/A");

  display.print("dBm");

  display.setCursor(0, 50);

  display.print("RSRQ:");

  if (rsrq != 999)
    display.print(rsrq, 1);
  else
    display.print("N/A");

  display.print("dB");

  display.display();
}

// ============================================================
// PRINT COMPLETE DATA TO SERIAL
// ============================================================

void printAllData() {

  Serial.println();
  Serial.println("==========================================");
  Serial.println("        MOBILE NETWORK ROVER");
  Serial.println("==========================================");

  // LTE

  Serial.println("------------- LTE DATA -------------------");

  Serial.print("Network       : ");
  Serial.println(network);

  Serial.print("Status        : ");
  Serial.println(modemStatus);

  Serial.print("Registration  : ");
  Serial.println(registration);

  Serial.print("MCC/MNC       : ");
  Serial.println(plmn);

  Serial.print("Cell Hex      : ");
  Serial.println(cellHex);

  Serial.print("Cell ID       : ");
  Serial.println(cellID);

  Serial.print("Band          : ");
  Serial.println(band);

  Serial.print("EARFCN        : ");
  Serial.println(earfcn);

  Serial.print("CSQ           : ");
  Serial.println(csq);

  Serial.print("RSRQ          : ");

  if (rsrq != 999) {

    Serial.print(rsrq, 1);
    Serial.println(" dB");

  } else {

    Serial.println("N/A");
  }

  Serial.print("RSRP          : ");

  if (rsrp != 999) {

    Serial.print(rsrp);
    Serial.println(" dBm");

  } else {

    Serial.println("N/A");
  }

  // MPU

  Serial.println("------------- MPU DATA -------------------");

  Serial.print("Accel X       : ");
  Serial.print(accelX, 2);
  Serial.println(" g");

  Serial.print("Accel Y       : ");
  Serial.print(accelY, 2);
  Serial.println(" g");

  Serial.print("Accel Z       : ");
  Serial.print(accelZ, 2);
  Serial.println(" g");

  Serial.print("Gyro X        : ");
  Serial.print(gyroX, 2);
  Serial.println(" deg/s");

  Serial.print("Gyro Y        : ");
  Serial.print(gyroY, 2);
  Serial.println(" deg/s");

  Serial.print("Gyro Z        : ");
  Serial.print(gyroZ, 2);
  Serial.println(" deg/s");

  Serial.print("Temperature   : ");
  Serial.print(mpuTemp, 1);
  Serial.println(" C");

  // GPS

  Serial.println("------------- GPS DATA -------------------");

  if (gps.location.isValid()) {

    Serial.print("Latitude      : ");
    Serial.println(gps.location.lat(), 6);

    Serial.print("Longitude     : ");
    Serial.println(gps.location.lng(), 6);

    Serial.print("Satellites    : ");
    Serial.println(gps.satellites.value());

  } else {

    Serial.println("GPS           : INVALID");
  }

  Serial.println("==========================================");
}

// ============================================================
// SETUP
// ============================================================

void setup() {

  Serial.begin(115200);

  // ----------------------------------------------------------
  // GPS
  // ----------------------------------------------------------

  GPS.begin(
    GPS_BAUD,
    SERIAL_8N1,
    GPS_RX,
    GPS_TX
  );

  // ----------------------------------------------------------
  // A7670C
  // ----------------------------------------------------------

  Modem.begin(
    MODEM_BAUD,
    SERIAL_8N1,
    MODEM_RX,
    MODEM_TX
  );

  // ----------------------------------------------------------
  // I2C
  // ----------------------------------------------------------

  Wire.begin(
    SDA_PIN,
    SCL_PIN
  );

  // ----------------------------------------------------------
  // OLED
  // ----------------------------------------------------------

  if (!display.begin(
        SSD1306_SWITCHCAPVCC,
        OLED_ADDR
      )) {

    Serial.println("OLED ERROR");

  } else {

    Serial.println("OLED OK");

    display.clearDisplay();

    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);

    display.setCursor(0, 0);
    display.println("ROVER STARTING...");

    display.display();

    delay(1500);
  }

  // ----------------------------------------------------------
  // MPU
  // ----------------------------------------------------------

  initializeMPU();

  if (mpuOK)
    Serial.println("MPU6050 OK");
  else
    Serial.println("MPU6050 ERROR");

  // ----------------------------------------------------------
  // MOTOR PINS
  // ----------------------------------------------------------

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  stopMotors();

  // ----------------------------------------------------------
  // MODEM TEST
  // ----------------------------------------------------------

  delay(2000);

  String modemTest = sendCommand("AT");

  if (modemTest.indexOf("OK") != -1)
    Serial.println("A7670C OK");
  else
    Serial.println("A7670C ERROR");

  Serial.println();

  Serial.println("==========================================");
  Serial.println("       ROVER INITIALIZED");
  Serial.println("==========================================");

  Serial.println("GPS   : GPIO32 RX / GPIO33 TX");
  Serial.println("MODEM : GPIO16 RX / GPIO17 TX");
  Serial.println("I2C   : GPIO21 SDA / GPIO22 SCL");

  Serial.println();
  Serial.println("Motor commands:");
  Serial.println("F = Forward");
  Serial.println("B = Backward");
  Serial.println("L = Left");
  Serial.println("R = Right");
  Serial.println("S = Stop");

  Serial.println("==========================================");
}

// ============================================================
// LOOP
// ============================================================

void loop() {

  // ----------------------------------------------------------
  // GPS
  // ----------------------------------------------------------

  readGPS();

  // ----------------------------------------------------------
  // MPU
  // ----------------------------------------------------------

  if (millis() - lastMPUUpdate >= MPU_INTERVAL) {

    lastMPUUpdate = millis();

    readMPU();
  }

  // ----------------------------------------------------------
  // LTE
  // ----------------------------------------------------------

  if (millis() - lastLTEUpdate >= LTE_INTERVAL) {

    lastLTEUpdate = millis();

    updateLTE();

    printAllData();
  }

  // ----------------------------------------------------------
  // OLED
  // ----------------------------------------------------------

  if (millis() - lastOLEDUpdate >= OLED_INTERVAL) {

    lastOLEDUpdate = millis();

    oledPage++;

    if (oledPage > 1)
      oledPage = 0;

    if (oledPage == 0)
      displayMPUPage();
    else
      displayLTEPage();
  }

  // ----------------------------------------------------------
  // MOTOR SERIAL CONTROL
  // ----------------------------------------------------------

  if (Serial.available()) {

    char command = Serial.read();

    switch (command) {

      case 'F':
      case 'f':

        forward();

        Serial.println("MOTOR: FORWARD");

        break;

      case 'B':
      case 'b':

        backward();

        Serial.println("MOTOR: BACKWARD");

        break;

      case 'L':
      case 'l':

        leftTurn();

        Serial.println("MOTOR: LEFT");

        break;

      case 'R':
      case 'r':

        rightTurn();

        Serial.println("MOTOR: RIGHT");

        break;

      case 'S':
      case 's':

        stopMotors();

        Serial.println("MOTOR: STOP");

        break;
    }
  }
}
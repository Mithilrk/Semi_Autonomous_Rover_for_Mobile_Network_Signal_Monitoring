// ============================================================
//       MOBILE NETWORK MONITORING ROVER
//       ESP32 + GPS + A7670C + MPU6050 + OLED
//       TWO-WAY Wi-Fi CONTROL + DATA TRANSMISSION
// ============================================================

#include <Wire.h>
#include <WiFi.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <TinyGPSPlus.h>

// ============================================================
// WIFI
// ============================================================

const char* AP_SSID = "ROVER_ESP32";
const char* AP_PASSWORD = "rover123";

WiFiServer server(5000);
WiFiClient laptopClient;

// ============================================================
// I2C
// ============================================================

#define SDA_PIN 21
#define SCL_PIN 22

// ============================================================
// MPU6050
// ============================================================

#define MPU_ADDR 0x68

#define PWR_MGMT_1   0x6B
#define ACCEL_XOUT_H 0x3B

// ============================================================
// GPS
// ============================================================

#define GPS_RX 32
#define GPS_TX 33

HardwareSerial GPS(2);
TinyGPSPlus gps;

// ============================================================
// A7670C MODEM
// ============================================================

#define MODEM_RX 16
#define MODEM_TX 17

HardwareSerial Modem(1);

// ============================================================
// OLED
// ============================================================

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1
#define OLED_ADDR 0x3C

Adafruit_SSD1306 display(
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  &Wire,
  OLED_RESET
);

// ============================================================
// L298N MOTOR PINS
// ============================================================

#define IN1 27
#define IN2 14
#define IN3 26
#define IN4 13

// ============================================================
// ROVER COMMAND
// ============================================================

char roverCommand = 'S';

String roverStatus = "STOPPED";

// ============================================================
// LTE VARIABLES
// ============================================================

String networkType = "--";
String registrationStatus = "--";
String mccmnc = "--";
String cellHex = "--";
String cellID = "--";
String band = "--";
String earfcn = "--";

int csq = -1;

float rsrp = 0;
float rsrq = 0;

// ============================================================
// TIMERS
// ============================================================

unsigned long lastUpdate = 0;

const unsigned long UPDATE_INTERVAL = 5000;

int oledPage = 0;

// ============================================================
// MOTOR FUNCTIONS
// ============================================================

void stopMotors()
{
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);

  roverStatus = "STOPPED";
  roverCommand = 'S';
}


// ============================================================
// FORWARD
// ============================================================

void moveForward()
{
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);

  roverStatus = "FORWARD";
}


// ============================================================
// BACKWARD
// ============================================================

void moveBackward()
{
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);

  roverStatus = "BACKWARD";
}


// ============================================================
// LEFT
// ============================================================

void turnLeft()
{
  // LEFT MOTOR BACKWARD
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  // RIGHT MOTOR FORWARD
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);

  roverStatus = "LEFT";
}


// ============================================================
// RIGHT
// ============================================================

void turnRight()
{
  // LEFT MOTOR FORWARD
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  // RIGHT MOTOR BACKWARD
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);

  roverStatus = "RIGHT";
}


// ============================================================
// EXECUTE COMMAND
// ============================================================

void executeCommand(char command)
{
  roverCommand = command;

  switch (command)
  {
    case 'F':
      moveForward();

      Serial.println("COMMAND: FORWARD");
      break;

    case 'B':
      moveBackward();

      Serial.println("COMMAND: BACKWARD");
      break;

    case 'L':
      turnLeft();

      Serial.println("COMMAND: LEFT");
      break;

    case 'R':
      turnRight();

      Serial.println("COMMAND: RIGHT");
      break;

    case 'S':
    default:
      stopMotors();

      Serial.println("COMMAND: STOP");
      break;
  }
}


// ============================================================
// CHECK MOTOR COMMAND FROM LAPTOP
// ============================================================

void checkMotorCommand()
{
  if (!laptopClient ||
      !laptopClient.connected())
  {
    return;
  }

  while (laptopClient.available())
  {
    char command = laptopClient.read();

    if (command == '\n' || command == '\r')
    {
      continue;
    }

    command = toupper(command);

    if (
      command == 'F' ||
      command == 'B' ||
      command == 'L' ||
      command == 'R' ||
      command == 'S'
    )
    {
      executeCommand(command);
    }
  }
}


// ============================================================
// MPU WRITE
// ============================================================

void writeMPU(byte reg, byte value)
{
  Wire.beginTransmission(MPU_ADDR);

  Wire.write(reg);
  Wire.write(value);

  Wire.endTransmission();
}


// ============================================================
// MPU READ
// ============================================================

void readMPU(
  byte reg,
  byte *buffer,
  byte length
)
{
  Wire.beginTransmission(MPU_ADDR);

  Wire.write(reg);

  Wire.endTransmission(false);

  Wire.requestFrom(
    MPU_ADDR,
    length
  );

  byte i = 0;

  while (
    Wire.available() &&
    i < length
  )
  {
    buffer[i++] = Wire.read();
  }
}


// ============================================================
// SEND AT COMMAND
// ============================================================

String sendAT(
  String command,
  unsigned long timeout = 1500
)
{
  while (Modem.available())
  {
    Modem.read();
  }

  Modem.print(command);
  Modem.print("\r");

  String response = "";

  unsigned long start = millis();

  while (
    millis() - start < timeout
  )
  {
    while (Modem.available())
    {
      char c = Modem.read();

      response += c;
    }
  }

  return response;
}


// ============================================================
// GET CSQ
// ============================================================

void getCSQ()
{
  String r = sendAT("AT+CSQ");

  int p = r.indexOf("+CSQ:");

  if (p >= 0)
  {
    int comma = r.indexOf(',', p);

    if (comma > 0)
    {
      String value =
        r.substring(
          p + 5,
          comma
        );

      value.trim();

      csq = value.toInt();
    }
  }
}


// ============================================================
// GET REGISTRATION
// ============================================================

void getRegistration()
{
  String r =
    sendAT("AT+CEREG?");

  int p =
    r.indexOf("+CEREG:");

  if (p >= 0)
  {
    int comma =
      r.indexOf(',', p);

    if (comma > 0)
    {
      String stat =
        r.substring(
          comma + 1
        );

      stat.trim();

      int end =
        stat.indexOf('\r');

      if (end >= 0)
      {
        stat =
          stat.substring(
            0,
            end
          );
      }

      end =
        stat.indexOf('\n');

      if (end >= 0)
      {
        stat =
          stat.substring(
            0,
            end
          );
      }

      stat.trim();

      if (stat == "1")
      {
        registrationStatus = "HOME";
      }
      else if (stat == "5")
      {
        registrationStatus = "ROAM";
      }
      else
      {
        registrationStatus = stat;
      }
    }
  }
}


// ============================================================
// GET CPSI
// ============================================================

void getCPSI()
{
  String r =
    sendAT(
      "AT+CPSI?",
      2000
    );

  int p =
    r.indexOf("+CPSI:");

  if (p < 0)
  {
    return;
  }

  String data =
    r.substring(
      p + 6
    );

  data.trim();

  int start = 0;
  int field = 0;

  String fields[15];

  for (int i = 0; i < 15; i++)
  {
    fields[i] = "";
  }

  for (
    int i = 0;
    i <= data.length();
    i++
  )
  {
    if (
      data[i] == ',' ||
      data[i] == '\0'
    )
    {
      if (field < 15)
      {
        fields[field] =
          data.substring(
            start,
            i
          );

        fields[field].trim();
      }

      field++;

      start = i + 1;
    }
  }

  if (field > 0)
  {
    networkType =
      fields[0];
  }

  if (field > 2)
  {
    mccmnc =
      fields[2];
  }

  if (field > 3)
  {
    cellHex =
      fields[3];
  }

  if (field > 4)
  {
    cellID =
      fields[4];
  }

  for (
    int i = 0;
    i < field;
    i++
  )
  {
    if (
      fields[i].indexOf(
        "EUTRAN-BAND"
      ) >= 0
    )
    {
      band =
        fields[i];
    }
  }
}


// ============================================================
// GET CESQ
// ============================================================

void getCESQ()
{
  String r =
    sendAT("AT+CESQ");

  int p =
    r.indexOf("+CESQ:");

  if (p < 0)
  {
    return;
  }

  String data =
    r.substring(
      p + 6
    );

  data.trim();

  int values[6];

  int index = 0;
  int start = 0;

  for (
    int i = 0;
    i <= data.length();
    i++
  )
  {
    if (
      data[i] == ',' ||
      data[i] == '\0'
    )
    {
      if (index < 6)
      {
        String v =
          data.substring(
            start,
            i
          );

        v.trim();

        values[index] =
          v.toInt();
      }

      index++;

      start = i + 1;
    }
  }

  if (index >= 6)
  {
    int rsrqIndex =
      values[4];

    int rsrpIndex =
      values[5];

    if (
      rsrqIndex >= 0 &&
      rsrqIndex <= 34
    )
    {
      rsrq =
        -20.0 +
        (rsrqIndex * 0.5);
    }

    if (
      rsrpIndex >= 0 &&
      rsrpIndex <= 97
    )
    {
      rsrp =
        -140.0 +
        rsrpIndex;
    }
  }
}


// ============================================================
// UPDATE LTE
// ============================================================

void updateLTE()
{
  Serial.println();
  Serial.println("================================");
  Serial.println("          LTE UPDATE");
  Serial.println("================================");

  getCSQ();
  getRegistration();
  getCPSI();
  getCESQ();

  Serial.print("Network : ");
  Serial.println(networkType);

  Serial.print("Reg     : ");
  Serial.println(registrationStatus);

  Serial.print("MCC/MNC : ");
  Serial.println(mccmnc);

  Serial.print("Cell Hex: ");
  Serial.println(cellHex);

  Serial.print("Cell ID : ");
  Serial.println(cellID);

  Serial.print("CSQ     : ");
  Serial.println(csq);

  Serial.print("RSRP    : ");
  Serial.print(rsrp, 1);
  Serial.println(" dBm");

  Serial.print("RSRQ    : ");
  Serial.print(rsrq, 1);
  Serial.println(" dB");

  Serial.print("Band    : ");
  Serial.println(band);

  Serial.print("EARFCN  : ");
  Serial.println(earfcn);
}


// ============================================================
// READ MPU
// ============================================================

void readMPUData(
  float &ax,
  float &ay,
  float &az,
  float &gx,
  float &gy,
  float &gz,
  float &temperature
)
{
  byte data[14];

  readMPU(
    ACCEL_XOUT_H,
    data,
    14
  );

  int16_t accelX =
    ((int16_t)data[0] << 8) |
    data[1];

  int16_t accelY =
    ((int16_t)data[2] << 8) |
    data[3];

  int16_t accelZ =
    ((int16_t)data[4] << 8) |
    data[5];

  int16_t tempRaw =
    ((int16_t)data[6] << 8) |
    data[7];

  int16_t gyroX =
    ((int16_t)data[8] << 8) |
    data[9];

  int16_t gyroY =
    ((int16_t)data[10] << 8) |
    data[11];

  int16_t gyroZ =
    ((int16_t)data[12] << 8) |
    data[13];

  ax = accelX / 16384.0;
  ay = accelY / 16384.0;
  az = accelZ / 16384.0;

  gx = gyroX / 131.0;
  gy = gyroY / 131.0;
  gz = gyroZ / 131.0;

  temperature =
    (tempRaw / 340.0) +
    36.53;
}


// ============================================================
// OLED MPU + GPS
// ============================================================

void displayMPUGPS(
  float ax,
  float ay,
  float az,
  float gx,
  float gy,
  float gz,
  float temperature
)
{
  display.clearDisplay();

  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);

  display.println(
    "MPU6050 + GPS"
  );

  display.setCursor(0, 12);

  display.print("A:");
  display.print(ax, 1);
  display.print(",");
  display.print(ay, 1);
  display.print(",");
  display.print(az, 1);

  display.setCursor(0, 23);

  display.print("G:");
  display.print(gx, 0);
  display.print(",");
  display.print(gy, 0);
  display.print(",");
  display.print(gz, 0);

  display.setCursor(0, 34);

  display.print("T:");
  display.print(
    temperature,
    1
  );
  display.print("C");

  display.setCursor(0, 45);

  if (
    gps.location.isValid()
  )
  {
    display.print("GPS FIX ");

    display.print(
      gps.satellites.value()
    );

    display.print(" SAT");
  }
  else
  {
    display.print("GPS NO FIX");
  }

  display.setCursor(0, 56);

  display.print("R:");
  display.print(roverStatus);

  display.display();
}


// ============================================================
// OLED LTE
// ============================================================

void displayLTE()
{
  display.clearDisplay();

  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);

  display.println(
    "LTE STATUS"
  );

  display.setCursor(0, 11);

  display.print("NET: ");
  display.println(networkType);

  display.setCursor(0, 22);

  display.print("REG: ");
  display.println(registrationStatus);

  display.setCursor(0, 33);

  display.print("CSQ: ");
  display.println(csq);

  display.setCursor(0, 44);

  display.print("RSRP:");
  display.print(rsrp, 0);
  display.print("dBm");

  display.setCursor(0, 55);

  display.print("RSRQ:");
  display.print(rsrq, 1);
  display.print("dB");

  display.display();
}


// ============================================================
// WIFI SETUP
// ============================================================

void setupWiFi()
{
  Serial.println();
  Serial.println("==========================================");
  Serial.println("        STARTING ROVER WIFI");
  Serial.println("==========================================");

  WiFi.mode(WIFI_AP);

  bool result =
    WiFi.softAP(
      AP_SSID,
      AP_PASSWORD
    );

  if (result)
  {
    Serial.println(
      "WIFI ACCESS POINT: READY"
    );
  }
  else
  {
    Serial.println(
      "WIFI ACCESS POINT: FAILED"
    );
  }

  Serial.print("SSID: ");
  Serial.println(AP_SSID);

  Serial.print("PASSWORD: ");
  Serial.println(AP_PASSWORD);

  Serial.print("ESP32 IP: ");
  Serial.println(WiFi.softAPIP());

  Serial.print("TCP PORT: ");
  Serial.println(5000);

  server.begin();

  Serial.println(
    "TCP SERVER: READY"
  );
}


// ============================================================
// CHECK LAPTOP CONNECTION
// ============================================================

void checkWiFiClient()
{
  if (
    !laptopClient ||
    !laptopClient.connected()
  )
  {
    if (laptopClient)
    {
      laptopClient.stop();
    }

    WiFiClient newClient =
      server.available();

    if (newClient)
    {
      laptopClient =
        newClient;

      Serial.println();
      Serial.println(
        "LAPTOP CONNECTED!"
      );

      stopMotors();
    }
  }
}


// ============================================================
// SEND JSON DATA
// ============================================================

void sendDataToLaptop(
  float ax,
  float ay,
  float az,
  float gx,
  float gy,
  float gz,
  float temperature
)
{
  checkWiFiClient();

  if (
    laptopClient &&
    laptopClient.connected()
  )
  {
    String json = "{";

    json += "\"lat\":";
    
    if (
      gps.location.isValid()
    )
    {
      json += String(
        gps.location.lat(),
        6
      );
    }
    else
    {
      json += "null";
    }

    json += ",";

    json += "\"lon\":";

    if (
      gps.location.isValid()
    )
    {
      json += String(
        gps.location.lng(),
        6
      );
    }
    else
    {
      json += "null";
    }

    json += ",";

    json += "\"sat\":";

    if (
      gps.satellites.isValid()
    )
    {
      json += String(
        gps.satellites.value()
      );
    }
    else
    {
      json += "0";
    }

    json += ",";

    json += "\"network\":\"";
    json += networkType;
    json += "\",";

    json += "\"registration\":\"";
    json += registrationStatus;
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

    json += "\"csq\":";
    json += String(csq);
    json += ",";

    json += "\"rsrp\":";
    json += String(rsrp, 1);
    json += ",";

    json += "\"rsrq\":";
    json += String(rsrq, 1);
    json += ",";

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
    json += String(gx, 2);
    json += ",";

    json += "\"gy\":";
    json += String(gy, 2);
    json += ",";

    json += "\"gz\":";
    json += String(gz, 2);
    json += ",";

    json += "\"temperature\":";
    json += String(temperature, 1);
    json += ",";

    json += "\"rover\":\"";
    json += roverStatus;
    json += "\",";

    json += "\"command\":\"";
    json += roverCommand;
    json += "\"";

    json += "}";

    laptopClient.println(json);

    Serial.println();
    Serial.println(
      "WIRELESS DATA SENT:"
    );
    Serial.println(json);
  }
}


// ============================================================
// SETUP
// ============================================================

void setup()
{
  Serial.begin(115200);

  delay(1000);

  Serial.println();
  Serial.println(
    "=========================================="
  );
  Serial.println(
    "       MOBILE NETWORK ROVER"
  );
  Serial.println(
    "=========================================="
  );

  // ========================================================
  // MOTORS
  // ========================================================

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  stopMotors();

  Serial.println(
    "MOTORS: READY"
  );

  // ========================================================
  // I2C
  // ========================================================

  Wire.begin(
    SDA_PIN,
    SCL_PIN
  );

  delay(100);

  Serial.println(
    "I2C: READY"
  );

  // ========================================================
  // OLED
  // ========================================================

  Serial.println(
    "Starting OLED..."
  );

  if (
    !display.begin(
      SSD1306_SWITCHCAPVCC,
      OLED_ADDR
    )
  )
  {
    Serial.println(
      "OLED NOT FOUND!"
    );

    while (1)
    {
      stopMotors();
      delay(1000);
    }
  }

  Serial.println(
    "OLED FOUND"
  );

  // ========================================================
  // MPU6050
  // ========================================================

  Serial.println(
    "Starting MPU6050..."
  );

  Wire.beginTransmission(
    MPU_ADDR
  );

  if (
    Wire.endTransmission() != 0
  )
  {
    Serial.println(
      "MPU NOT FOUND!"
    );

    while (1)
    {
      stopMotors();
      delay(1000);
    }
  }

  Serial.println(
    "MPU DETECTED"
  );

  writeMPU(
    PWR_MGMT_1,
    0x00
  );

  delay(100);

  Serial.println(
    "MPU INITIALIZED"
  );

  // ========================================================
  // GPS
  // ========================================================

  Serial.println(
    "Starting GPS..."
  );

  GPS.begin(
    9600,
    SERIAL_8N1,
    GPS_RX,
    GPS_TX
  );

  Serial.println(
    "GPS UART READY"
  );

  // ========================================================
  // A7670C
  // ========================================================

  Serial.println(
    "Starting A7670C..."
  );

  Modem.begin(
    115200,
    SERIAL_8N1,
    MODEM_RX,
    MODEM_TX
  );

  delay(1000);

  Serial.println(
    "MODEM UART READY"
  );

  String response =
    sendAT(
      "AT",
      1000
    );

  Serial.println(
    "MODEM RESPONSE:"
  );

  Serial.println(response);

  // ========================================================
  // WIFI
  // ========================================================

  setupWiFi();

  // ========================================================
  // OLED START SCREEN
  // ========================================================

  display.clearDisplay();

  display.setTextSize(1);
  display.setTextColor(
    SSD1306_WHITE
  );

  display.setCursor(0, 0);
  display.println(
    "MOBILE NETWORK"
  );

  display.setCursor(0, 12);
  display.println(
    "ROVER"
  );

  display.setCursor(0, 24);
  display.println(
    "GPS: READY"
  );

  display.setCursor(0, 36);
  display.println(
    "MPU: READY"
  );

  display.setCursor(0, 48);
  display.println(
    "WIFI: READY"
  );

  display.display();

  delay(2000);

  // ========================================================
  // IMPORTANT:
  // DO NOT START MOVING AUTOMATICALLY
  // ========================================================

  stopMotors();

  Serial.println();
  Serial.println(
    "=========================================="
  );
  Serial.println(
    "       ROVER READY FOR DASHBOARD"
  );
  Serial.println(
    "=========================================="
  );

  Serial.println(
    "ROVER: STOPPED"
  );

  // ========================================================
  // FIRST LTE UPDATE
  // ========================================================

  updateLTE();

  lastUpdate =
    millis();
}


// ============================================================
// LOOP
// ============================================================

void loop()
{
  // ========================================================
  // GPS CONTINUOUS READING
  // ========================================================

  while (
    GPS.available()
  )
  {
    gps.encode(
      GPS.read()
    );
  }

  // ========================================================
  // WIFI
  // ========================================================

  checkWiFiClient();

  // ========================================================
  // RECEIVE MOTOR COMMAND
  // ========================================================

  checkMotorCommand();

  // ========================================================
  // STOP IF LAPTOP DISCONNECTED
  // ========================================================

  if (
    laptopClient &&
    !laptopClient.connected()
  )
  {
    Serial.println(
      "LAPTOP DISCONNECTED!"
    );

    laptopClient.stop();

    stopMotors();

    Serial.println(
      "SAFETY: MOTORS STOPPED"
    );
  }

  // ========================================================
  // UPDATE EVERY 5 SECONDS
  // ========================================================

  if (
    millis() - lastUpdate >=
    UPDATE_INTERVAL
  )
  {
    lastUpdate =
      millis();

    // ------------------------------------------------------
    // MPU
    // ------------------------------------------------------

    float ax;
    float ay;
    float az;

    float gx;
    float gy;
    float gz;

    float temperature;

    readMPUData(
      ax,
      ay,
      az,
      gx,
      gy,
      gz,
      temperature
    );

    // ------------------------------------------------------
    // SENSOR SERIAL
    // ------------------------------------------------------

    Serial.println();
    Serial.println(
      "================================"
    );

    Serial.println(
      "          SENSOR UPDATE"
    );

    Serial.println(
      "================================"
    );

    Serial.print("ACCEL X: ");
    Serial.print(ax, 2);
    Serial.println(" g");

    Serial.print("ACCEL Y: ");
    Serial.print(ay, 2);
    Serial.println(" g");

    Serial.print("ACCEL Z: ");
    Serial.print(az, 2);
    Serial.println(" g");

    Serial.print("GYRO X: ");
    Serial.print(gx, 2);
    Serial.println(" deg/s");

    Serial.print("GYRO Y: ");
    Serial.print(gy, 2);
    Serial.println(" deg/s");

    Serial.print("GYRO Z: ");
    Serial.print(gz, 2);
    Serial.println(" deg/s");

    Serial.print("TEMP: ");
    Serial.print(
      temperature,
      1
    );
    Serial.println(" C");

    // ------------------------------------------------------
    // GPS
    // ------------------------------------------------------

    if (
      gps.location.isValid()
    )
    {
      Serial.print("LAT: ");
      Serial.println(
        gps.location.lat(),
        6
      );

      Serial.print("LON: ");
      Serial.println(
        gps.location.lng(),
        6
      );
    }
    else
    {
      Serial.println(
        "GPS: NO FIX"
      );
    }

    if (
      gps.satellites.isValid()
    )
    {
      Serial.print(
        "SATELLITES: "
      );

      Serial.println(
        gps.satellites.value()
      );
    }

    // ------------------------------------------------------
    // LTE
    // ------------------------------------------------------

    updateLTE();

    // ------------------------------------------------------
    // SEND DATA
    // ------------------------------------------------------

    sendDataToLaptop(
      ax,
      ay,
      az,
      gx,
      gy,
      gz,
      temperature
    );

    // ------------------------------------------------------
    // OLED
    // ------------------------------------------------------

    if (
      oledPage == 0
    )
    {
      displayMPUGPS(
        ax,
        ay,
        az,
        gx,
        gy,
        gz,
        temperature
      );

      oledPage = 1;
    }
    else
    {
      displayLTE();

      oledPage = 0;
    }

    Serial.print(
      "ROVER STATUS: "
    );

    Serial.println(
      roverStatus
    );
  }
}
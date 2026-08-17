#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <TinyGPSPlus.h>

// =====================================================
// I2C
// =====================================================

#define SDA_PIN 21
#define SCL_PIN 22

#define MPU_ADDR 0x68

// =====================================================
// MPU6050 REGISTERS
// =====================================================

#define PWR_MGMT_1   0x6B
#define ACCEL_XOUT_H 0x3B

// =====================================================
// GPS
// =====================================================

#define GPS_RX 16
#define GPS_TX 17

TinyGPSPlus gps;

HardwareSerial GPSserial(2);

// =====================================================
// OLED
// =====================================================

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1

Adafruit_SSD1306 display(
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  &Wire,
  OLED_RESET
);

// =====================================================
// MPU WRITE
// =====================================================

void writeMPU(byte reg, byte value)
{
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

// =====================================================
// MPU READ
// =====================================================

void readMPU(byte reg, byte *buffer, byte length)
{
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(reg);
  Wire.endTransmission(false);

  Wire.requestFrom(MPU_ADDR, length);

  byte i = 0;

  while (Wire.available() && i < length)
  {
    buffer[i++] = Wire.read();
  }
}

// =====================================================
// SETUP
// =====================================================

void setup()
{
  Serial.begin(115200);

  delay(1000);

  Serial.println();
  Serial.println("==============================");
  Serial.println(" GPS + IMU + OLED TEST");
  Serial.println("==============================");

  // ---------------------------------------------------
  // I2C
  // ---------------------------------------------------

  Wire.begin(SDA_PIN, SCL_PIN);

  delay(100);

  // ---------------------------------------------------
  // OLED
  // ---------------------------------------------------

  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C))
  {
    Serial.println("OLED NOT FOUND!");

    while (1)
    {
      delay(1000);
    }
  }

  Serial.println("OLED FOUND");

  // ---------------------------------------------------
  // MPU
  // ---------------------------------------------------

  Wire.beginTransmission(MPU_ADDR);

  if (Wire.endTransmission() != 0)
  {
    Serial.println("MPU6050 NOT FOUND!");

    while (1)
    {
      delay(1000);
    }
  }

  Serial.println("MPU DETECTED");

  // Wake MPU
  writeMPU(PWR_MGMT_1, 0x00);

  delay(100);

  Serial.println("MPU INITIALIZED");

  // ---------------------------------------------------
  // GPS
  // ---------------------------------------------------

  GPSserial.begin(
    9600,
    SERIAL_8N1,
    GPS_RX,
    GPS_TX
  );

  Serial.println("GPS UART STARTED");

  // ---------------------------------------------------
  // OLED READY
  // ---------------------------------------------------

  display.clearDisplay();

  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);
  display.println("ROVER READY");

  display.setCursor(0, 15);
  display.println("OLED: OK");

  display.setCursor(0, 27);
  display.println("IMU: OK");

  display.setCursor(0, 39);
  display.println("GPS: ON");

  display.display();

  delay(2000);

  Serial.println("==============================");
  Serial.println("ALL 3 MODULES READY");
  Serial.println("==============================");
}

// =====================================================
// LOOP
// =====================================================

void loop()
{
  // ===================================================
  // GPS
  // ===================================================

  while (GPSserial.available())
  {
    gps.encode(GPSserial.read());
  }

  // ===================================================
  // MPU
  // ===================================================

  byte data[14];

  readMPU(
    ACCEL_XOUT_H,
    data,
    14
  );

  int16_t accelX =
    ((int16_t)data[0] << 8) | data[1];

  int16_t accelY =
    ((int16_t)data[2] << 8) | data[3];

  int16_t accelZ =
    ((int16_t)data[4] << 8) | data[5];

  int16_t tempRaw =
    ((int16_t)data[6] << 8) | data[7];

  int16_t gyroX =
    ((int16_t)data[8] << 8) | data[9];

  int16_t gyroY =
    ((int16_t)data[10] << 8) | data[11];

  int16_t gyroZ =
    ((int16_t)data[12] << 8) | data[13];

  float ax = accelX / 16384.0;
  float ay = accelY / 16384.0;
  float az = accelZ / 16384.0;

  float gx = gyroX / 131.0;
  float gy = gyroY / 131.0;
  float gz = gyroZ / 131.0;

  float temperature =
    (tempRaw / 340.0) + 36.53;

  // ===================================================
  // SERIAL OUTPUT
  // ===================================================

  Serial.println();
  Serial.println("------------------------------");

  Serial.print("ACCEL: ");
  Serial.print(ax, 2);
  Serial.print(" , ");
  Serial.print(ay, 2);
  Serial.print(" , ");
  Serial.print(az, 2);
  Serial.println(" g");

  Serial.print("GYRO: ");
  Serial.print(gx, 2);
  Serial.print(" , ");
  Serial.print(gy, 2);
  Serial.print(" , ");
  Serial.print(gz, 2);
  Serial.println(" deg/s");

  Serial.print("TEMP: ");
  Serial.print(temperature, 1);
  Serial.println(" C");

  if (gps.location.isValid())
  {
    Serial.print("LAT: ");
    Serial.println(gps.location.lat(), 6);

    Serial.print("LON: ");
    Serial.println(gps.location.lng(), 6);
  }
  else
  {
    Serial.println("GPS: NO FIX");
  }

  if (gps.satellites.isValid())
  {
    Serial.print("SATELLITES: ");
    Serial.println(gps.satellites.value());
  }

  // ===================================================
  // OLED
  // ===================================================

  display.clearDisplay();

  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);
  display.println("ROVER STATUS");

  display.setCursor(0, 12);
  display.print("X:");
  display.print(ax, 1);

  display.print(" Y:");
  display.print(ay, 1);

  display.setCursor(0, 24);
  display.print("Z:");
  display.print(az, 1);

  display.setCursor(0, 36);

  if (gps.location.isValid())
  {
    display.println("GPS: FIX");
  }
  else
  {
    display.println("GPS: NO FIX");
  }

  display.setCursor(0, 48);

  if (gps.satellites.isValid())
  {
    display.print("SAT: ");
    display.print(gps.satellites.value());
  }
  else
  {
    display.print("SAT: --");
  }

  display.display();

  delay(500);
}
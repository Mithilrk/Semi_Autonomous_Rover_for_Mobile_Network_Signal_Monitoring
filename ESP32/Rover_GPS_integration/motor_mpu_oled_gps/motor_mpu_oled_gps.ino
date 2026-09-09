#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <TinyGPSPlus.h>

// =====================================================
// I2C PINS
// =====================================================

#define SDA_PIN 21
#define SCL_PIN 22

// =====================================================
// MPU6050
// =====================================================

#define MPU_ADDR 0x68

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
// L298N MOTOR PINS
// =====================================================

#define IN1 27
#define IN2 14
#define IN3 26
#define IN4 13


// =====================================================
// MOTOR FUNCTIONS
// =====================================================

void stopMotors()
{
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
}
// 

// -----------------------------------------------------
// FORWARD
// -----------------------------------------------------

void moveForward()
{
  // Left side
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  // Right side
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
}


// -----------------------------------------------------
// BACKWARD
// -----------------------------------------------------

void moveBackward()
{
  // Left side
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  // Right side
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
}


// -----------------------------------------------------
// LEFT
// -----------------------------------------------------

void turnLeft()
{
  // Left side backward
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  // Right side forward
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
}


// -----------------------------------------------------
// RIGHT
// -----------------------------------------------------

void turnRight()
{
  // Left side forward
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  // Right side backward
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
}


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
  Serial.println("==========================================");
  Serial.println("       MOBILE NETWORK ROVER");
  Serial.println(" GPS + MPU + OLED + MOTOR TEST");
  Serial.println("==========================================");


  // ===================================================
  // MOTOR INITIALIZATION
  // ===================================================

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  stopMotors();

  Serial.println("MOTORS: READY");


  // ===================================================
  // I2C INITIALIZATION
  // ===================================================

  Wire.begin(SDA_PIN, SCL_PIN);

  delay(100);

  Serial.println("I2C: READY");


  // ===================================================
  // OLED INITIALIZATION
  // ===================================================

  Serial.println("Starting OLED...");

  if (!display.begin(
        SSD1306_SWITCHCAPVCC,
        0x3C))
  {
    Serial.println("OLED NOT FOUND!");

    stopMotors();

    while (1)
    {
      delay(1000);
    }
  }

  Serial.println("OLED FOUND");


  // ===================================================
  // MPU INITIALIZATION
  // ===================================================

  Serial.println("Starting MPU6050...");

  Wire.beginTransmission(MPU_ADDR);

  if (Wire.endTransmission() != 0)
  {
    Serial.println("MPU NOT FOUND!");

    stopMotors();

    while (1)
    {
      delay(1000);
    }
  }

  Serial.println("MPU DETECTED");

  // Wake MPU6050
  writeMPU(PWR_MGMT_1, 0x00);

  delay(100);

  Serial.println("MPU INITIALIZED");


  // ===================================================
  // GPS INITIALIZATION
  // ===================================================

  Serial.println("Starting GPS...");

  GPSserial.begin(
    9600,
    SERIAL_8N1,
    GPS_RX,
    GPS_TX
  );

  Serial.println("GPS UART STARTED");


  // ===================================================
  // OLED START SCREEN
  // ===================================================

  display.clearDisplay();

  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);
  display.println("MOBILE NETWORK");

  display.setCursor(0, 12);
  display.println("ROVER");

  display.setCursor(0, 24);
  display.println("GPS: READY");

  display.setCursor(0, 36);
  display.println("IMU: READY");

  display.setCursor(0, 48);
  display.println("MOTOR: READY");

  display.display();

  delay(2000);


  // ===================================================
  // FINAL STATUS
  // ===================================================

  Serial.println();
  Serial.println("==========================================");
  Serial.println("           ALL SYSTEMS READY");
  Serial.println("==========================================");
  Serial.println();

  delay(1000);
}


// =====================================================
// LOOP
// =====================================================

void loop()
{
  // ===================================================
  // GPS READING
  // ===================================================

  while (GPSserial.available())
  {
    gps.encode(GPSserial.read());
  }


  // ===================================================
  // MPU READING
  // ===================================================

  byte data[14];

  readMPU(
    ACCEL_XOUT_H,
    data,
    14
  );


  // ---------------------------------------------------
  // ACCELEROMETER
  // ---------------------------------------------------

  int16_t accelX =
    ((int16_t)data[0] << 8) | data[1];

  int16_t accelY =
    ((int16_t)data[2] << 8) | data[3];

  int16_t accelZ =
    ((int16_t)data[4] << 8) | data[5];


  // ---------------------------------------------------
  // TEMPERATURE
  // ---------------------------------------------------

  int16_t tempRaw =
    ((int16_t)data[6] << 8) | data[7];


  // ---------------------------------------------------
  // GYROSCOPE
  // ---------------------------------------------------

  int16_t gyroX =
    ((int16_t)data[8] << 8) | data[9];

  int16_t gyroY =
    ((int16_t)data[10] << 8) | data[11];

  int16_t gyroZ =
    ((int16_t)data[12] << 8) | data[13];


  // ---------------------------------------------------
  // CONVERT ACCELERATION
  // ---------------------------------------------------

  float ax = accelX / 16384.0;
  float ay = accelY / 16384.0;
  float az = accelZ / 16384.0;


  // ---------------------------------------------------
  // CONVERT GYROSCOPE
  // ---------------------------------------------------

  float gx = gyroX / 131.0;
  float gy = gyroY / 131.0;
  float gz = gyroZ / 131.0;


  // ---------------------------------------------------
  // CONVERT TEMPERATURE
  // ---------------------------------------------------

  float temperature =
    (tempRaw / 340.0) + 36.53;


  // ===================================================
  // SERIAL MONITOR
  // ===================================================

  Serial.println("------------------------------------------");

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
  Serial.print(temperature, 1);
  Serial.println(" C");


  // ===================================================
  // GPS DATA
  // ===================================================

  if (gps.location.isValid())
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
    Serial.println("GPS: NO FIX");
  }


  if (gps.satellites.isValid())
  {
    Serial.print("SATELLITES: ");
    Serial.println(
      gps.satellites.value()
    );
  }


  // ===================================================
  // OLED DISPLAY
  // ===================================================

  display.clearDisplay();

  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);


  // ---------------------------------------------------
  // IMU
  // ---------------------------------------------------

  display.setCursor(0, 0);

  display.print("X:");
  display.print(ax, 1);

  display.print(" Y:");
  display.print(ay, 1);


  display.setCursor(0, 12);

  display.print("Z:");
  display.print(az, 1);


  // ---------------------------------------------------
  // GPS
  // ---------------------------------------------------

  display.setCursor(0, 24);

  if (gps.location.isValid())
  {
    display.print("GPS: FIX");
  }
  else
  {
    display.print("GPS: NO FIX");
  }


  display.setCursor(0, 36);

  if (gps.satellites.isValid())
  {
    display.print("SAT: ");
    display.print(
      gps.satellites.value()
    );
  }
  else
  {
    display.print("SAT: --");
  }


  // ---------------------------------------------------
  // ROVER
  // ---------------------------------------------------

  display.setCursor(0, 48);

  display.println("ROVER: RUNNING");

  display.display();


  // ===================================================
  // MOTOR SEQUENCE
  // ===================================================

  // ---------------------------------------------------
  // FORWARD
  // ---------------------------------------------------

  Serial.println();
  Serial.println(">>> FORWARD <<<");

  moveForward();

  delay(2000);


  // ---------------------------------------------------
  // STOP
  // ---------------------------------------------------

  stopMotors();

  Serial.println(">>> STOP <<<");

  delay(2000);


  // ---------------------------------------------------
  // BACKWARD
  // ---------------------------------------------------

  Serial.println(">>> BACKWARD <<<");

  moveBackward();

  delay(2000);


  // ---------------------------------------------------
  // STOP
  // ---------------------------------------------------

  stopMotors();

  Serial.println(">>> STOP <<<");

  delay(2000);


  // ---------------------------------------------------
  // LEFT
  // ---------------------------------------------------

  Serial.println(">>> LEFT <<<");

  turnLeft();

  delay(1500);


  // ---------------------------------------------------
  // STOP
  // ---------------------------------------------------

  stopMotors();

  Serial.println(">>> STOP <<<");

  delay(2000);


  // ---------------------------------------------------
  // RIGHT
  // ---------------------------------------------------

  Serial.println(">>> RIGHT <<<");

  turnRight();

  delay(1500);


  // ---------------------------------------------------
  // STOP
  // ---------------------------------------------------

  stopMotors();

  Serial.println(">>> STOP <<<");

  delay(3000);
}
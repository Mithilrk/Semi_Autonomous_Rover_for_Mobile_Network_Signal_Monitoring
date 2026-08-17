#include <Wire.h>

#define MPU_ADDR 0x68

#define SDA_PIN 21
#define SCL_PIN 22

// MPU registers
#define PWR_MGMT_1   0x6B
#define ACCEL_XOUT_H 0x3B
#define GYRO_XOUT_H  0x43
#define TEMP_OUT_H   0x41

// --------------------------------------------------
// Write one byte
// --------------------------------------------------

void writeRegister(byte reg, byte value)
{
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

// --------------------------------------------------
// Read multiple bytes
// --------------------------------------------------

void readRegisters(byte reg, byte *buffer, byte length)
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

// --------------------------------------------------
// Setup
// --------------------------------------------------

void setup()
{
  Serial.begin(115200);

  delay(1000);

  Serial.println();
  Serial.println("==============================");
  Serial.println("      RAW IMU TEST");
  Serial.println("==============================");

  Wire.begin(SDA_PIN, SCL_PIN);

  delay(100);

  // Wake sensor
  writeRegister(PWR_MGMT_1, 0x00);

  delay(100);

  Serial.println("IMU INITIALIZED");
}

// --------------------------------------------------
// Loop
// --------------------------------------------------

void loop()
{
  byte data[14];

  readRegisters(ACCEL_XOUT_H, data, 14);

  // -------------------------------
  // Accelerometer
  // -------------------------------

  int16_t accelX =
    ((int16_t)data[0] << 8) | data[1];

  int16_t accelY =
    ((int16_t)data[2] << 8) | data[3];

  int16_t accelZ =
    ((int16_t)data[4] << 8) | data[5];

  // -------------------------------
  // Temperature
  // -------------------------------

  int16_t tempRaw =
    ((int16_t)data[6] << 8) | data[7];

  // -------------------------------
  // Gyroscope
  // -------------------------------

  int16_t gyroX =
    ((int16_t)data[8] << 8) | data[9];

  int16_t gyroY =
    ((int16_t)data[10] << 8) | data[11];

  int16_t gyroZ =
    ((int16_t)data[12] << 8) | data[13];

  // -------------------------------
  // Convert acceleration
  // ±2g = 16384 LSB/g
  // -------------------------------

  float ax = accelX / 16384.0;
  float ay = accelY / 16384.0;
  float az = accelZ / 16384.0;

  // -------------------------------
  // Convert gyro
  // ±250 deg/s = 131 LSB/(deg/s)
  // -------------------------------

  float gx = gyroX / 131.0;
  float gy = gyroY / 131.0;
  float gz = gyroZ / 131.0;

  // -------------------------------
  // Temperature
  // -------------------------------

  float temperature =
    (tempRaw / 340.0) + 36.53;

  // -------------------------------
  // Serial
  // -------------------------------

  Serial.println("------------------------------");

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
  Serial.print(temperature, 2);
  Serial.println(" C");

  delay(500);
}
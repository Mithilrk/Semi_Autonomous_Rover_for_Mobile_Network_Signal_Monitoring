#include <Wire.h>

#define MPU_ADDR 0x68

void writeRegister(byte reg, byte value) {
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

int16_t readWord(byte reg) {
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(reg);
  Wire.endTransmission(false);

  Wire.requestFrom(MPU_ADDR, (uint8_t)2);

  int16_t value = (Wire.read() << 8) | Wire.read();
  return value;
}

void setup() {

  Serial.begin(115200);
  delay(2000);

  Wire.begin(21, 22);

  Serial.println("MPU6050 DIRECT ACCEL TEST");

  // Wake MPU6050
  writeRegister(0x6B, 0x00);

  delay(100);

  Serial.println("MPU6050 initialized");
}

void loop() {

  int16_t rawX = readWord(0x3B);
  int16_t rawY = readWord(0x3D);
  int16_t rawZ = readWord(0x3F);

  float x = rawX / 16384.0;
  float y = rawY / 16384.0;
  float z = rawZ / 16384.0;

  Serial.print("X: ");
  Serial.print(x, 2);

  Serial.print(" g | Y: ");
  Serial.print(y, 2);

  Serial.print(" g | Z: ");
  Serial.print(z, 2);

  Serial.println(" g");

  delay(500);
}
#include <Wire.h>

#define SDA_PIN 21
#define SCL_PIN 22

#define MPU_ADDR 0x68
#define WHO_AM_I 0x75

void setup() {

  Serial.begin(115200);
  delay(2000);

  Wire.begin(SDA_PIN, SCL_PIN);

  Serial.println();
  Serial.println("==============================");
  Serial.println("     MPU DIRECT TEST");
  Serial.println("==============================");

  // Ask MPU6050 for WHO_AM_I register
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(WHO_AM_I);

  byte error = Wire.endTransmission(false);

  if (error != 0) {
    Serial.print("I2C ERROR: ");
    Serial.println(error);
    return;
  }

  Wire.requestFrom(MPU_ADDR, 1);

  if (Wire.available()) {

    byte value = Wire.read();

    Serial.print("WHO_AM_I = 0x");

    if (value < 16)
      Serial.print("0");

    Serial.println(value, HEX);

    if (value == 0x68) {
      Serial.println("MPU6050 CHIP RESPONDS!");
    }
    else {
      Serial.println("Unexpected device response.");
    }

  }
  else {
    Serial.println("No response from MPU6050.");
  }
}

void loop() {
}
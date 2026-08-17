#include <Wire.h>

#define SDA_PIN 21
#define SCL_PIN 22

void setup() {
  Serial.begin(115200);

  delay(2000);

  Serial.println();
  Serial.println("ESP32 MPU6050 TEST");
  Serial.println("===================");

  Wire.begin(SDA_PIN, SCL_PIN);

  Serial.println("I2C started");

  // Scan I2C bus
  for (byte address = 1; address < 127; address++) {

    Wire.beginTransmission(address);

    byte error = Wire.endTransmission();

    if (error == 0) {
      Serial.print("I2C device found at 0x");
      if (address < 16) {
        Serial.print("0");
      }
      Serial.println(address, HEX);
    }
  }

  Serial.println("Scan complete.");
}

void loop() {
  Serial.println("ESP32 is running...");
  delay(1000);
}
#include <HardwareSerial.h>

HardwareSerial A7670(2);

#define A7670_RX 16
#define A7670_TX 17

void setup() {
  Serial.begin(115200);

  A7670.begin(115200, SERIAL_8N1, A7670_RX, A7670_TX);

  Serial.println();
  Serial.println("================================");
  Serial.println(" A7670C UART TEST");
  Serial.println(" Type AT commands below");
  Serial.println("================================");
}

void loop() {

  // A7670C → ESP32 → Serial Monitor
  while (A7670.available()) {
    Serial.write(A7670.read());
  }

  // Serial Monitor → ESP32 → A7670C
  while (Serial.available()) {
    char c = Serial.read();
    Serial.write(c);   // Echo what you typed
    A7670.write(c);    // Send it to modem
  }
}
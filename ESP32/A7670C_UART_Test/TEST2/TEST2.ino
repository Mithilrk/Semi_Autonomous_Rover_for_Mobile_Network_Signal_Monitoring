#define MODEM_RX 16   // ESP32 receives from A7670C TX
#define MODEM_TX 17   // ESP32 sends to A7670C RX

HardwareSerial Modem(1);

void sendCommand(const char *cmd, unsigned long waitTime = 1000) {
  Serial.println();
  Serial.print(">> ");
  Serial.println(cmd);

  Modem.println(cmd);

  unsigned long start = millis();

  while (millis() - start < waitTime) {
    while (Modem.available()) {
      Serial.write(Modem.read());
    }
  }

  Serial.println();
}

void setup() {
  Serial.begin(115200);

  Modem.begin(115200, SERIAL_8N1, MODEM_RX, MODEM_TX);

  delay(2000);

  Serial.println();
  Serial.println("================================");
  Serial.println("      A7670C MODEM TEST");
  Serial.println("================================");

  sendCommand("AT");
  sendCommand("AT+CPIN?");
  sendCommand("AT+CSQ");
  sendCommand("AT+CEREG?");
  sendCommand("AT+COPS?");
  sendCommand("AT+CPSI?");
  sendCommand("AT+CESQ");
}

void loop() {
}
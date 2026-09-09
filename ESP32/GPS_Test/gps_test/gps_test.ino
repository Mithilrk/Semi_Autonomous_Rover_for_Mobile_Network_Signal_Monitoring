#include <TinyGPSPlus.h>

HardwareSerial GPS(2);
TinyGPSPlus gps;

#define GPS_RX 32
#define GPS_TX 33

void setup() {
  Serial.begin(115200);

  GPS.begin(
    9600,
    SERIAL_8N1,
    GPS_RX,
    GPS_TX
  );

  Serial.println("GPS TEST");
  Serial.println("RX = GPIO32");
  Serial.println("TX = GPIO33");
}

void loop() {

  while (GPS.available()) {

    char c = GPS.read();

    Serial.write(c);       // show raw GPS data

    gps.encode(c);
  }

  if (gps.location.isValid()) {

    Serial.println();
    Serial.print("LAT: ");
    Serial.println(gps.location.lat(), 6);

    Serial.print("LON: ");
    Serial.println(gps.location.lng(), 6);

    Serial.print("SAT: ");
    Serial.println(gps.satellites.value());

    delay(2000);
  }
}
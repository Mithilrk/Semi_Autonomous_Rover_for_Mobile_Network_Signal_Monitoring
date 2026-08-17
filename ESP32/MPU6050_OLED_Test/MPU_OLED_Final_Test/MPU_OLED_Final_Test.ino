#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// ===============================
// I2C
// ===============================

#define SDA_PIN 21
#define SCL_PIN 22

#define MPU_ADDR 0x68

// ===============================
// OLED
// ===============================

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1

Adafruit_SSD1306 display(
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  &Wire,
  OLED_RESET
);

// ===============================
// MPU6050 REGISTER FUNCTIONS
// ===============================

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

  if (Wire.available() < 2) {
    return 0;
  }

  int16_t value =
    (Wire.read() << 8) |
     Wire.read();

  return value;
}

// ===============================
// SETUP
// ===============================

void setup() {

  Serial.begin(115200);

  delay(2000);

  Serial.println();
  Serial.println("==============================");
  Serial.println("   ROVER IMU SYSTEM");
  Serial.println("==============================");

  // Start I2C
  Wire.begin(SDA_PIN, SCL_PIN);

  delay(100);

  // =============================
  // OLED
  // =============================

  if (!display.begin(
        SSD1306_SWITCHCAPVCC,
        0x3C)) {

    Serial.println("OLED ERROR!");

    while (1) {
      delay(100);
    }
  }

  Serial.println("OLED OK");

  // =============================
  // MPU6050
  // =============================

  writeRegister(0x6B, 0x00);

  delay(100);

  Serial.println("MPU6050 OK");

  // =============================
  // START SCREEN
  // =============================

  display.clearDisplay();

  display.setTextColor(SSD1306_WHITE);

  display.setTextSize(2);

  display.setCursor(15, 5);

  display.println("ROVER");

  display.setTextSize(1);

  display.setCursor(15, 30);

  display.println("IMU SYSTEM");

  display.setCursor(15, 45);

  display.println("READY");

  display.display();

  delay(2000);
}

// ===============================
// LOOP
// ===============================

void loop() {

  // Read raw accelerometer data

  int16_t rawX = readWord(0x3B);
  int16_t rawY = readWord(0x3D);
  int16_t rawZ = readWord(0x3F);

  // Convert to g
  // ±2g range → 16384 counts/g

  float x = rawX / 16384.0;
  float y = rawY / 16384.0;
  float z = rawZ / 16384.0;

  // =============================
  // SERIAL MONITOR
  // =============================

  Serial.print("X: ");
  Serial.print(x, 2);

  Serial.print(" g | Y: ");
  Serial.print(y, 2);

  Serial.print(" g | Z: ");
  Serial.print(z, 2);

  Serial.println(" g");

  // =============================
  // OLED DISPLAY
  // =============================

  display.clearDisplay();

  display.setTextColor(SSD1306_WHITE);

  display.setTextSize(1);

  display.setCursor(0, 0);

  display.println("ROVER IMU");

  display.setCursor(0, 15);

  display.print("X: ");

  display.print(x, 2);

  display.println(" g");

  display.setCursor(0, 28);

  display.print("Y: ");

  display.print(y, 2);

  display.println(" g");

  display.setCursor(0, 41);

  display.print("Z: ");

  display.print(z, 2);

  display.println(" g");

  display.setCursor(0, 54);

  display.println("STATUS: OK");

  display.display();

  delay(500);
}
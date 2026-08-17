#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>//header files

// ==========================================
// I2C
// ==========================================

#define SDA_PIN 21
#define SCL_PIN 22

#define MPU_ADDR 0x68

// ==========================================
// OLED
// ==========================================

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1

Adafruit_SSD1306 display(
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  &Wire,
  OLED_RESET
);

// ==========================================
// L298N MOTOR PINS
// ==========================================

#define IN1 27
#define IN2 14
#define IN3 26
#define IN4 13

// ==========================================
// MPU6050 FUNCTIONS
// ==========================================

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

// ==========================================
// MOTOR FUNCTIONS
// ==========================================

void stopMotors() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
}

void moveForward() {

  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
}

void moveBackward() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
}

void turnLeft() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
}

void turnRight() {

  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
}

// ==========================================
// OLED STATUS
// ==========================================

void showStatus(
  String movement,
  float x,
  float y,
  float z
) {

  display.clearDisplay();

  display.setTextColor(SSD1306_WHITE);

  display.setTextSize(1);

  display.setCursor(0, 0);
  display.println("ROVER STATUS");

  display.setCursor(0, 13);
  display.print("X:");
  display.print(x, 1);

  display.print(" Y:");
  display.print(y, 1);

  display.setCursor(0, 26);
  display.print("Z:");
  display.print(z, 1);

  display.setCursor(0, 40);
  display.print("MOTOR:");

  display.setCursor(0, 52);
  display.println(movement);

  display.display();
}

// ==========================================
// SETUP
// ==========================================

void setup() {

  Serial.begin(115200);

  delay(2000);

  Serial.println();
  Serial.println("=================================");
  Serial.println("   ROVER FULL HARDWARE TEST");
  Serial.println("=================================");

  // -----------------------------
  // Motor pins
  // -----------------------------

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  stopMotors();

  // -----------------------------
  // I2C
  // -----------------------------

  Wire.begin(SDA_PIN, SCL_PIN);

  delay(100);

  // -----------------------------
  // OLED
  // -----------------------------

  if (!display.begin(
        SSD1306_SWITCHCAPVCC,
        0x3C)) {

    Serial.println("OLED ERROR!");

    while (1) {
      delay(100);
    }
  }

  Serial.println("OLED OK");

  // -----------------------------
  // MPU6050
  // -----------------------------

  writeRegister(0x6B, 0x00);

  delay(100);

  Serial.println("MPU6050 OK");

  // -----------------------------
  // Initial screen
  // -----------------------------

  display.clearDisplay();

  display.setTextColor(SSD1306_WHITE);

  display.setTextSize(2);

  display.setCursor(10, 5);
  display.println("ROVER");

  display.setTextSize(1);

  display.setCursor(10, 32);
  display.println("SYSTEM READY");

  display.display();

  delay(2000);
}

// ==========================================
// LOOP
// ==========================================

void loop() {

  // Read MPU6050

  int16_t rawX = readWord(0x3B);
  int16_t rawY = readWord(0x3D);
  int16_t rawZ = readWord(0x3F);

  float x = rawX / 16384.0;
  float y = rawY / 16384.0;
  float z = rawZ / 16384.0;

  // ========================================
  // FORWARD
  // ========================================

  Serial.println("FORWARD");

  moveForward();

  showStatus("FORWARD", x, y, z);

  delay(2000);

  // ========================================
  // STOP
  // ========================================

  stopMotors();

  Serial.println("STOP");

  showStatus("STOP", x, y, z);

  delay(2000);

  // ========================================
  // BACKWARD
  // ========================================

  Serial.println("BACKWARD");

  moveBackward();

  showStatus("BACKWARD", x, y, z);

  delay(2000);

  // ========================================
  // STOP
  // ========================================

  stopMotors();

  Serial.println("STOP");

  showStatus("STOP", x, y, z);

  delay(2000);

  // ========================================
  // LEFT
  // ========================================

  Serial.println("LEFT");

  turnLeft();

  showStatus("LEFT", x, y, z);

  delay(1500);

  // ========================================
  // STOP
  // ========================================

  stopMotors();

  Serial.println("STOP");

  showStatus("STOP", x, y, z);

  delay(2000);

  // ========================================
  // RIGHT
  // ========================================

  Serial.println("RIGHT");

  turnRight();

  showStatus("RIGHT", x, y, z);

  delay(1500);

  // ========================================
  // FINAL STOP
  // ========================================

  stopMotors();

  Serial.println("STOP");

  showStatus("STOP", x, y, z);

  delay(3000);
}
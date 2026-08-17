#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// -----------------------------
// I2C pins
// -----------------------------
#define SDA_PIN 21
#define SCL_PIN 22

// -----------------------------
// OLED settings
// -----------------------------
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1

Adafruit_SSD1306 display(
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  &Wire,
  OLED_RESET
);

// -----------------------------
// MPU6050
// -----------------------------
Adafruit_MPU6050 mpu;

void setup() {

  Serial.begin(115200);

  // Start I2C
  Wire.begin(SDA_PIN, SCL_PIN);

  // -----------------------------
  // Start OLED
  // -----------------------------
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {

    Serial.println("OLED NOT FOUND!");

    while (1) {
      delay(10);
    }
  }

  display.clearDisplay();

  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);
  display.println("NETWORK ROVER");

  display.setCursor(0, 15);
  display.println("Initializing...");

  display.display();

  delay(1500);

  // -----------------------------
  // Start MPU6050
  // -----------------------------
  if (!mpu.begin()) {

    Serial.println("MPU6050 NOT FOUND!");

    display.clearDisplay();

    display.setCursor(0, 0);
    display.println("MPU6050 ERROR!");

    display.display();

    while (1) {
      delay(10);
    }
  }

  Serial.println("MPU6050 FOUND");
  Serial.println("OLED FOUND");

  display.clearDisplay();

  display.setCursor(0, 0);
  display.println("ROVER READY");

  display.setCursor(0, 15);
  display.println("MPU6050 OK");

  display.display();

  delay(2000);
}

void loop() {

  sensors_event_t acceleration;
  sensors_event_t gyro;
  sensors_event_t temperature;

  mpu.getEvent(
    &acceleration,
    &gyro,
    &temperature
  );

  // -----------------------------
  // Serial Monitor
  // -----------------------------

  Serial.println("-----------------------------");

  Serial.print("Accel X: ");
  Serial.print(acceleration.acceleration.x);
  Serial.println(" m/s^2");

  Serial.print("Accel Y: ");
  Serial.print(acceleration.acceleration.y);
  Serial.println(" m/s^2");

  Serial.print("Accel Z: ");
  Serial.print(acceleration.acceleration.z);
  Serial.println(" m/s^2");

  Serial.print("Temperature: ");
  Serial.print(temperature.temperature);
  Serial.println(" C");

  // -----------------------------
  // OLED
  // -----------------------------

  display.clearDisplay();

  display.setTextSize(1);

  display.setCursor(0, 0);
  display.println("ROVER IMU");

  display.setCursor(0, 15);
  display.print("X: ");
  display.print(acceleration.acceleration.x, 1);

  display.setCursor(0, 27);
  display.print("Y: ");
  display.print(acceleration.acceleration.y, 1);

  display.setCursor(0, 39);
  display.print("Z: ");
  display.print(acceleration.acceleration.z, 1);

  display.setCursor(0, 53);
  display.print("T: ");
  display.print(temperature.temperature, 1);
  display.print(" C");

  display.display();

  delay(500);
}
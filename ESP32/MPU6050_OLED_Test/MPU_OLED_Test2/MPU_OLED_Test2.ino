#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#define SDA_PIN 21
#define SCL_PIN 22

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1

Adafruit_MPU6050 mpu;

Adafruit_SSD1306 display(
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  &Wire,
  OLED_RESET
);

void setup() {

  Serial.begin(115200);

  delay(1000);

  // Start I2C
  Wire.begin(SDA_PIN, SCL_PIN);

  Serial.println("================================");
  Serial.println("   ROVER SENSOR TEST");
  Serial.println("================================");

  // -------------------------
  // OLED
  // -------------------------

  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {

    Serial.println("OLED NOT FOUND!");

    while (1) {
      delay(100);
    }
  }

  Serial.println("OLED FOUND!");

  // -------------------------
  // MPU6050
  // -------------------------

  if (!mpu.begin(0x68, &Wire)) {

    Serial.println("MPU6050 NOT FOUND!");

    display.clearDisplay();

    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);

    display.setCursor(0, 0);
    display.println("MPU6050 ERROR");

    display.display();

    while (1) {
      delay(100);
    }
  }

  Serial.println("MPU6050 FOUND!");

  // MPU configuration
  mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
  mpu.setGyroRange(MPU6050_RANGE_500_DEG);
  mpu.setFilterBandwidth(MPU6050_BAND_21_HZ);

  // Initial OLED screen
  display.clearDisplay();

  display.setTextColor(SSD1306_WHITE);

  display.setTextSize(2);
  display.setCursor(10, 0);
  display.println("ROVER");

  display.setTextSize(1);
  display.setCursor(10, 25);
  display.println("MPU6050 + OLED");

  display.setCursor(10, 40);
  display.println("SYSTEM READY");

  display.display();

  delay(2000);
}

void loop() {

  sensors_event_t accel;
  sensors_event_t gyro;
  sensors_event_t temperature;

  mpu.getEvent(
    &accel,
    &gyro,
    &temperature
  );

  // -------------------------
  // SERIAL MONITOR
  // -------------------------

  Serial.println("----------------------------");

  Serial.print("X: ");
  Serial.print(accel.acceleration.x, 2);

  Serial.print("  Y: ");
  Serial.print(accel.acceleration.y, 2);

  Serial.print("  Z: ");
  Serial.println(accel.acceleration.z, 2);

  Serial.print("Temperature: ");
  Serial.print(temperature.temperature, 1);
  Serial.println(" C");

  // -------------------------
  // OLED
  // -------------------------

  display.clearDisplay();

  display.setTextColor(SSD1306_WHITE);

  display.setTextSize(1);

  display.setCursor(0, 0);
  display.println("ROVER IMU DATA");

  display.setCursor(0, 15);
  display.print("X: ");
  display.print(accel.acceleration.x, 1);

  display.setCursor(0, 27);
  display.print("Y: ");
  display.print(accel.acceleration.y, 1);

  display.setCursor(0, 39);
  display.print("Z: ");
  display.print(accel.acceleration.z, 1);

  display.setCursor(0, 53);
  display.print("TEMP: ");
  display.print(temperature.temperature, 1);
  display.print(" C");

  display.display();

  delay(500);
}
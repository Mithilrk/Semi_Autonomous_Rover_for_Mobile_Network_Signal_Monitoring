// ==========================================
// MOBILE NETWORK ROVER
// STEP 4 - MOTOR TEST
// ==========================================

// L298N → ESP32
#define IN1 27
#define IN2 14
#define IN3 26
#define IN4 13

void stopMotors() {
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
}

void moveForward() {
  // Left side forward
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  // Right side forward
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
}

void moveBackward() {
  // Left side backward
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  // Right side backward
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
}

void turnLeft() {
  // Left side backward
  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

  // Right side forward
  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
}

void turnRight() {
  // Left side forward
  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  // Right side backward
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);
}

void setup() {

  Serial.begin(115200);

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  stopMotors();

  Serial.println("================================");
  Serial.println("   MOBILE NETWORK ROVER");
  Serial.println("      MOTOR TEST");
  Serial.println("================================");

  delay(2000);
}

void loop() {

  Serial.println("FORWARD");
  moveForward();
  delay(2000);

  Serial.println("STOP");
  stopMotors();
  delay(2000);

  Serial.println("BACKWARD");
  moveBackward();
  delay(2000);

  Serial.println("STOP");
  stopMotors();
  delay(2000);

  Serial.println("LEFT");
  turnLeft();
  delay(1500);

  Serial.println("STOP");
  stopMotors();
  delay(2000);

  Serial.println("RIGHT");
  turnRight();
  delay(1500);

  Serial.println("STOP");
  stopMotors();
  delay(3000);
}
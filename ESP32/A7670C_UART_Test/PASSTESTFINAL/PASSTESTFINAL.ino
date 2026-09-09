// =====================================================
// A7670C LTE DATA PARSER
// ESP32 UART1
// GPIO16 = RX  <- A7670C TX
// GPIO17 = TX  -> A7670C RX
// =====================================================

#define MODEM_RX 16
#define MODEM_TX 17

HardwareSerial Modem(1);

// -----------------------------------------------------
// Send AT command and collect response
// -----------------------------------------------------

String sendCommand(String command, unsigned long timeout = 3000) {

  while (Modem.available()) {
    Modem.read();
  }

  Modem.println(command);

  String response = "";
  unsigned long start = millis();

  while (millis() - start < timeout) {

    while (Modem.available()) {
      char c = Modem.read();
      response += c;
    }
  }

  return response;
}

// -----------------------------------------------------
// Extract value between delimiters
// -----------------------------------------------------

String getField(String data, int fieldNumber) {

  int start = 0;

  for (int i = 0; i < fieldNumber; i++) {

    start = data.indexOf(',', start);

    if (start == -1)
      return "";

    start++;
  }

  int end = data.indexOf(',', start);

  if (end == -1)
    end = data.length();

  String result = data.substring(start, end);

  result.trim();

  return result;
}

// -----------------------------------------------------
// Extract CSQ
// -----------------------------------------------------

void readCSQ() {

  String response = sendCommand("AT+CSQ");

  int pos = response.indexOf("+CSQ:");

  if (pos == -1) {
    Serial.println("CSQ ERROR");
    return;
  }

  String data = response.substring(pos + 5);

  int comma = data.indexOf(',');

  if (comma == -1)
    return;

  String csq = data.substring(0, comma);

  csq.trim();

  Serial.print("CSQ       : ");
  Serial.println(csq);
}

// -----------------------------------------------------
// Extract CEREG
// -----------------------------------------------------

void readCEREG() {

  String response = sendCommand("AT+CEREG?");

  int pos = response.indexOf("+CEREG:");

  if (pos == -1) {
    Serial.println("CEREG ERROR");
    return;
  }

  String data = response.substring(pos + 7);

  int comma = data.indexOf(',');

  if (comma == -1)
    return;

  String status = data.substring(comma + 1);

  status.trim();

  int end = status.indexOf('\r');

  if (end != -1)
    status = status.substring(0, end);

  Serial.print("Registration: ");

  if (status == "1")
    Serial.println("HOME NETWORK");

  else if (status == "5")
    Serial.println("ROAMING");

  else if (status == "2")
    Serial.println("SEARCHING");

  else if (status == "3")
    Serial.println("DENIED");

  else
    Serial.println(status);
}

// -----------------------------------------------------
// Extract COPS
// -----------------------------------------------------

void readCOPS() {

  String response = sendCommand("AT+COPS?");

  int pos = response.indexOf("+COPS:");

  if (pos == -1) {
    Serial.println("COPS ERROR");
    return;
  }

  String data = response.substring(pos + 6);

  data.trim();

  Serial.print("Operator data: ");
  Serial.println(data);
}

// -----------------------------------------------------
// Extract CPSI
// -----------------------------------------------------

void readCPSI() {

  String response = sendCommand("AT+CPSI?");

  int pos = response.indexOf("+CPSI:");

  if (pos == -1) {
    Serial.println("CPSI ERROR");
    return;
  }

  String data = response.substring(pos + 6);

  data.trim();

  // Remove OK if present
  int okPos = data.indexOf("OK");

  if (okPos != -1)
    data = data.substring(0, okPos);

  data.trim();

  Serial.println();
  Serial.println("----- CPSI DATA -----");

  // ---------------------------------------------------
  // Example:
  //
  // LTE,
  // Online,
  // 404-45,
  // 0x23D2,
  // 103683605,
  // 235,
  // EUTRAN-BAND40,
  // 39275,
  // ...
  // ---------------------------------------------------

  String network = getField(data, 0);
  String online  = getField(data, 1);
  String plmn    = getField(data, 2);
  String cellHex = getField(data, 3);
  String cellID  = getField(data, 4);
  String bandStr = getField(data, 6);
  String earfcn  = getField(data, 7);

  Serial.print("Network   : ");
  Serial.println(network);

  Serial.print("Status    : ");
  Serial.println(online);

  Serial.print("PLMN      : ");
  Serial.println(plmn);

  Serial.print("Cell Hex  : ");
  Serial.println(cellHex);

  Serial.print("Cell ID   : ");
  Serial.println(cellID);

  Serial.print("Band      : ");
  Serial.println(bandStr);

  Serial.print("EARFCN    : ");
  Serial.println(earfcn);

  Serial.println("---------------------");
}

// -----------------------------------------------------
// Extract CESQ
// -----------------------------------------------------

void readCESQ() {

  String response = sendCommand("AT+CESQ");

  int pos = response.indexOf("+CESQ:");

  if (pos == -1) {
    Serial.println("CESQ ERROR");
    return;
  }

  String data = response.substring(pos + 6);

  data.trim();

  int okPos = data.indexOf("OK");

  if (okPos != -1)
    data = data.substring(0, okPos);

  data.trim();

  Serial.println();
  Serial.println("----- CESQ DATA -----");

  Serial.print("Raw CESQ  : ");
  Serial.println(data);

  // CESQ format:
  //
  // +CESQ: rxlev,ber,rscp,ecno,rsrq,rsrp

  String rxlev = getField(data, 0);
  String ber   = getField(data, 1);
  String rsrq  = getField(data, 4);
  String rsrp  = getField(data, 5);

  Serial.print("RXLEV     : ");
  Serial.println(rxlev);

  Serial.print("BER       : ");
  Serial.println(ber);

  Serial.print("RSRQ idx  : ");
  Serial.println(rsrq);

  Serial.print("RSRP idx  : ");
  Serial.println(rsrp);

  // Convert LTE indices to dB/dBm
  //
  // RSRQ = index / 2 - 20
  // RSRP = index - 141

  int rsrqIndex = rsrq.toInt();
  int rsrpIndex = rsrp.toInt();

  if (rsrqIndex != 255) {

    float rsrqValue = (rsrqIndex / 2.0) - 20.0;

    Serial.print("RSRQ      : ");
    Serial.print(rsrqValue);
    Serial.println(" dB");
  }

  if (rsrpIndex != 255) {

    int rsrpValue = rsrpIndex - 141;

    Serial.print("RSRP      : ");
    Serial.print(rsrpValue);
    Serial.println(" dBm");
  }

  Serial.println("---------------------");
}

// =====================================================
// SETUP
// =====================================================

void setup() {

  Serial.begin(115200);

  Modem.begin(
    115200,
    SERIAL_8N1,
    MODEM_RX,
    MODEM_TX
  );

  delay(3000);

  Serial.println();
  Serial.println("=================================");
  Serial.println("      A7670C DATA PARSER");
  Serial.println("=================================");

  // Basic modem check

  String at = sendCommand("AT");

  if (at.indexOf("OK") != -1)
    Serial.println("A7670C       : CONNECTED");
  else
    Serial.println("A7670C       : ERROR");

  Serial.println();

  // Run measurements

  readCSQ();

  readCEREG();

  readCOPS();

  readCPSI();

  readCESQ();

  Serial.println();
  Serial.println("=================================");
  Serial.println("        TEST COMPLETE");
  Serial.println("=================================");
}

// =====================================================
// LOOP
// =====================================================

void loop() {

  // Nothing here for now.
}
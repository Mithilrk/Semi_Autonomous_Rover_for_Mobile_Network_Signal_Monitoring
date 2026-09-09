// =====================================================
// A7670C CONTINUOUS LTE MONITOR
// ESP32 UART1
//
// GPIO16 = ESP32 RX <- A7670C TX
// GPIO17 = ESP32 TX -> A7670C RX
// =====================================================

#define MODEM_RX 16
#define MODEM_TX 17

HardwareSerial Modem(1);

unsigned long lastUpdate = 0;
const unsigned long UPDATE_INTERVAL = 5000;

// -----------------------------------------------------
// Send AT command and collect response
// -----------------------------------------------------

String sendCommand(const char *command, unsigned long timeout = 2000) {

  while (Modem.available()) {
    Modem.read();
  }

  Modem.println(command);

  String response = "";

  unsigned long start = millis();

  while (millis() - start < timeout) {

    while (Modem.available()) {
      response += (char)Modem.read();
    }
  }

  return response;
}

// -----------------------------------------------------
// Extract comma-separated field
// -----------------------------------------------------

String getField(String data, int fieldNumber) {

  int start = 0;

  for (int i = 0; i < fieldNumber; i++) {

    int comma = data.indexOf(',', start);

    if (comma == -1)
      return "";

    start = comma + 1;
  }

  int end = data.indexOf(',', start);

  if (end == -1)
    end = data.length();

  String value = data.substring(start, end);

  value.trim();

  return value;
}

// -----------------------------------------------------
// Remove CR/LF/OK from response
// -----------------------------------------------------

String cleanResponse(String data) {

  int okPosition = data.indexOf("OK");

  if (okPosition != -1)
    data = data.substring(0, okPosition);

  data.replace("\r", "");
  data.replace("\n", "");

  data.trim();

  return data;
}

// -----------------------------------------------------
// Read CSQ
// -----------------------------------------------------

int getCSQ() {

  String response = sendCommand("AT+CSQ");

  int pos = response.indexOf("+CSQ:");

  if (pos == -1)
    return -1;

  String data = response.substring(pos + 5);

  int comma = data.indexOf(',');

  if (comma == -1)
    return -1;

  String value = data.substring(0, comma);

  value.trim();

  return value.toInt();
}

// -----------------------------------------------------
// Read CEREG
// -----------------------------------------------------

String getRegistration() {

  String response = sendCommand("AT+CEREG?");

  int pos = response.indexOf("+CEREG:");

  if (pos == -1)
    return "ERROR";

  String data = response.substring(pos + 7);

  int comma = data.indexOf(',');

  if (comma == -1)
    return "ERROR";

  String status = data.substring(comma + 1);

  status.trim();

  int end = status.indexOf('\r');

  if (end != -1)
    status = status.substring(0, end);

  status.trim();

  if (status == "1")
    return "HOME";

  if (status == "5")
    return "ROAMING";

  if (status == "2")
    return "SEARCHING";

  if (status == "3")
    return "DENIED";

  return status;
}

// -----------------------------------------------------
// Read CPSI
// -----------------------------------------------------

void getCPSIData(
  String &network,
  String &status,
  String &plmn,
  String &cellHex,
  String &cellID,
  String &band,
  String &earfcn
) {

  String response = sendCommand("AT+CPSI?");

  int pos = response.indexOf("+CPSI:");

  if (pos == -1) {
    network = "ERROR";
    return;
  }

  String data = response.substring(pos + 6);

  data = cleanResponse(data);

  network = getField(data, 0);
  status  = getField(data, 1);
  plmn    = getField(data, 2);
  cellHex = getField(data, 3);
  cellID  = getField(data, 4);
  band    = getField(data, 6);
  earfcn  = getField(data, 7);
}

// -----------------------------------------------------
// Read CESQ
// -----------------------------------------------------

void getCESQData(float &rsrq, int &rsrp) {

  String response = sendCommand("AT+CESQ");

  int pos = response.indexOf("+CESQ:");

  if (pos == -1) {
    rsrq = 999;
    rsrp = 999;
    return;
  }

  String data = response.substring(pos + 6);

  data = cleanResponse(data);

  String rsrqIndexString = getField(data, 4);
  String rsrpIndexString = getField(data, 5);

  int rsrqIndex = rsrqIndexString.toInt();
  int rsrpIndex = rsrpIndexString.toInt();

  // Default invalid values

  rsrq = 999;
  rsrp = 999;

  // LTE RSRQ conversion

  if (rsrqIndex != 255) {
    rsrq = (rsrqIndex / 2.0) - 20.0;
  }

  // LTE RSRP conversion

  if (rsrpIndex != 255) {
    rsrp = rsrpIndex - 141;
  }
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
  Serial.println("==========================================");
  Serial.println("       A7670C CONTINUOUS LTE MONITOR");
  Serial.println("==========================================");

  String test = sendCommand("AT");

  if (test.indexOf("OK") != -1) {
    Serial.println("A7670C STATUS : CONNECTED");
  }
  else {
    Serial.println("A7670C STATUS : ERROR");
  }

  Serial.println("Update rate   : 5 seconds");
  Serial.println("==========================================");
}

// =====================================================
// LOOP
// =====================================================

void loop() {

  if (millis() - lastUpdate >= UPDATE_INTERVAL) {

    lastUpdate = millis();

    // -----------------------------------------------
    // Variables
    // -----------------------------------------------

    int csq;

    String registration;

    String network;
    String modemStatus;
    String plmn;
    String cellHex;
    String cellID;
    String band;
    String earfcn;

    float rsrq;
    int rsrp;

    // -----------------------------------------------
    // Read modem
    // -----------------------------------------------

    csq = getCSQ();

    registration = getRegistration();

    getCPSIData(
      network,
      modemStatus,
      plmn,
      cellHex,
      cellID,
      band,
      earfcn
    );

    getCESQData(
      rsrq,
      rsrp
    );

    // -----------------------------------------------
    // Display clean data
    // -----------------------------------------------

    Serial.println();
    Serial.println("==========================================");
    Serial.println("           LTE MEASUREMENT");
    Serial.println("==========================================");

    Serial.print("Network       : ");
    Serial.println(network);

    Serial.print("Status        : ");
    Serial.println(modemStatus);

    Serial.print("Registration  : ");
    Serial.println(registration);

    Serial.print("MCC/MNC       : ");
    Serial.println(plmn);

    Serial.print("Cell Hex      : ");
    Serial.println(cellHex);

    Serial.print("Cell ID       : ");
    Serial.println(cellID);

    Serial.print("Band          : ");
    Serial.println(band);

    Serial.print("EARFCN        : ");
    Serial.println(earfcn);

    Serial.print("CSQ           : ");
    Serial.println(csq);

    Serial.print("RSRQ          : ");

    if (rsrq == 999)
      Serial.println("N/A");
    else {
      Serial.print(rsrq, 1);
      Serial.println(" dB");
    }

    Serial.print("RSRP          : ");

    if (rsrp == 999)
      Serial.println("N/A");
    else {
      Serial.print(rsrp);
      Serial.println(" dBm");
    }

    Serial.println("==========================================");
  }
}
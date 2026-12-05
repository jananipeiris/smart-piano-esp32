
#include <Arduino.h>

// ============================================
// ESP32 SMART PIANO - 13 KEY USB CONTROLLER
// Board: ESP32-WROOM-32 DevKit
// Audio: Laptop Web Application
// Connection: USB Serial 115200
// ============================================

const uint8_t KEY_COUNT = 13;

// Final GPIO mapping
const uint8_t keyPins[KEY_COUNT] = {
  4,   // C4
  13,  // C#4
  12,  // D4
  14,  // D#4
  27,  // E4
  26,  // F4
  25,  // F#4
  19,  // G4
  32,  // G#4
  18,  // A4
  21,  // A#4
  23,  // B4
  22   // C5 (High C)
};

const char* keyNotes[KEY_COUNT] = {
  "C4",
  "C#4",
  "D4",
  "D#4",
  "E4",
  "F4",
  "F#4",
  "G4",
  "G#4",
  "A4",
  "A#4",
  "B4",
  "C5"
};

// ============================================
// BUTTON DEBOUNCING
// ============================================

const unsigned long DEBOUNCE_MS = 25;

bool stablePressed[KEY_COUNT] = {false};
bool lastRawPressed[KEY_COUNT] = {false};

unsigned long lastChangeAt[KEY_COUNT] = {0};

// ============================================
// SETUP
// ============================================

void setup() {
  Serial.begin(115200);

  delay(500);

  for (uint8_t i = 0; i < KEY_COUNT; i++) {

    pinMode(keyPins[i], INPUT_PULLUP);

    bool pressed =
      (digitalRead(keyPins[i]) == LOW);

    stablePressed[i] = pressed;
    lastRawPressed[i] = pressed;
    lastChangeAt[i] = millis();
  }

  Serial.println("SMART_PIANO_READY");
  Serial.println("13 KEY USB CONTROLLER");
}

// ============================================
// MAIN LOOP
// ============================================

void loop() {

  unsigned long currentTime = millis();

  for (uint8_t i = 0; i < KEY_COUNT; i++) {

    bool rawPressed =
      (digitalRead(keyPins[i]) == LOW);

    // Detect button state change
    if (rawPressed != lastRawPressed[i]) {

      lastRawPressed[i] = rawPressed;
      lastChangeAt[i] = currentTime;
    }

    // Debounce check
    if ((currentTime - lastChangeAt[i])
        >= DEBOUNCE_MS) {

      if (rawPressed != stablePressed[i]) {

        stablePressed[i] = rawPressed;

        if (rawPressed) {

          Serial.print("NOTE_ON:");
          Serial.println(keyNotes[i]);

        } else {

          Serial.print("NOTE_OFF:");
          Serial.println(keyNotes[i]);

        }
      }
    }
  }

  delay(1);
}

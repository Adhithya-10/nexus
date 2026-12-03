// The three projects in the Project Hub's first batch, and each one's wiring diagram.
// Diagrams share one sheet (viewBox 320 × 340): modules in slots above and below the board,
// each wired to it by a PCB-style trace labelled with its real connection.

export type Slot = "tl" | "tc" | "tr" | "bl" | "bc" | "br";

export interface Link {
  slot: Slot;
  name: string; // module name
  sub: string; // a short role line, mono
  bus: [string, string]; // the connection, two short lines
  wireless?: boolean;
  pulse?: boolean;
}

export interface Diagram {
  board: { name: string; sub: string; kind: "esp32" | "uno" };
  links: Link[];
  caption: string; // the diagram's accessible description
}

export interface Project {
  id: string;
  num: string;
  title: string;
  description: string;
  hardware: string[];
  tags: string[];
  illustrative?: boolean;
  diagram: Diagram;
}

export const PROJECTS: Project[] = [
  {
    id: "project-gps-tracker",
    num: "01",
    title: "ESP32 GPS Livestock Tracker",
    description:
      "Tracks an animal’s position with a GPS module and shows its coordinates on a small OLED screen. The ESP32 also serves a Wi-Fi dashboard and raises an alert when the animal leaves a geofence you draw.",
    hardware: ["ESP32 development board", "NEO-6M GPS module", "SSD1306 OLED display (I²C)", "Wi-Fi dashboard with geofencing"],
    tags: ["ESP32", "GPS", "Wi-Fi"],
    diagram: {
      board: { name: "ESP32", sub: "DevKit · Wi-Fi MCU", kind: "esp32" },
      links: [
        { slot: "tl", name: "NEO-6M", sub: "GPS module", bus: ["UART", "TX/RX"], pulse: true },
        { slot: "tr", name: "SSD1306", sub: "OLED 128×64", bus: ["I²C", "SDA/SCL"] },
        { slot: "bc", name: "Dashboard", sub: "geofence", bus: ["WI-FI", "HTTP"], wireless: true, pulse: true },
      ],
      caption:
        "Wiring diagram: an ESP32 board in the centre. The NEO-6M GPS module connects over UART TX and RX, the SSD1306 OLED over I²C SDA and SCL, and a Wi-Fi dashboard with geofence alerts connects wirelessly over HTTP.",
    },
  },
  {
    id: "project-env-monitor",
    num: "02",
    title: "IoT Environmental Monitoring System",
    description:
      "Reads temperature, humidity, gas and flame sensors and shows the values on an LCD. The buzzer sounds when gas or a flame is detected, and every reading streams to the Blynk app.",
    hardware: [
      "ESP32 development board",
      "DHT11 temperature & humidity sensor",
      "MQ-2 gas sensor",
      "Flame sensor",
      "LCD display (I²C)",
      "Buzzer",
      "Blynk IoT app",
    ],
    tags: ["ESP32", "Sensors", "Blynk"],
    diagram: {
      board: { name: "ESP32", sub: "DevKit · Wi-Fi MCU", kind: "esp32" },
      links: [
        { slot: "tl", name: "DHT11", sub: "temp · RH", bus: ["1-WIRE", "DATA"] },
        { slot: "tc", name: "MQ-2", sub: "gas sensor", bus: ["ANALOG", "AO"], pulse: true },
        { slot: "tr", name: "Flame", sub: "IR sensor", bus: ["DIGITAL", "DO"] },
        { slot: "bl", name: "LCD 16×2", sub: "display", bus: ["I²C", "SDA/SCL"] },
        { slot: "bc", name: "Buzzer", sub: "alarm", bus: ["GPIO", "OUT"] },
        { slot: "br", name: "Blynk", sub: "IoT cloud", bus: ["WI-FI", "CLOUD"], wireless: true, pulse: true },
      ],
      caption:
        "Wiring diagram: an ESP32 board in the centre. The DHT11 connects on a single-wire data line, the MQ-2 gas sensor on an analog AO pin, the flame sensor on a digital DO pin, the LCD over I²C, the buzzer on a GPIO output, and readings go to Blynk over Wi-Fi.",
    },
  },
  {
    id: "project-smart-automation",
    num: "03",
    title: "Arduino Smart Automation System",
    description:
      "Measures distance with an HC-SR04 ultrasonic sensor. When something comes close, the Arduino swings a servo to open a gate or lid and switches the LEDs to show the new state.",
    hardware: ["Arduino Uno", "HC-SR04 ultrasonic sensor", "Servo motor", "LEDs with resistors"],
    tags: ["Arduino", "Ultrasonic", "Servo"],
    illustrative: true,
    diagram: {
      board: { name: "Arduino Uno", sub: "ATmega328P", kind: "uno" },
      links: [
        { slot: "tc", name: "HC-SR04", sub: "ultrasonic", bus: ["TRIG", "ECHO"], pulse: true },
        { slot: "bl", name: "Servo", sub: "gate / lid", bus: ["PWM", "SIGNAL"], pulse: true },
        { slot: "br", name: "LEDs", sub: "status", bus: ["GPIO", "OUT"] },
      ],
      caption:
        "Wiring diagram: an Arduino Uno in the centre. The HC-SR04 ultrasonic sensor connects on TRIG and ECHO pins, the servo motor on a PWM signal pin, and the status LEDs on GPIO outputs.",
    },
  },
];

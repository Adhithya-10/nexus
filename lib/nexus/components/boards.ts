// Development boards: Arduino Uno R3, ESP32-DevKitC V4 (ESP32-WROOM-32E), Raspberry Pi Pico (RP2040).
// Every header pin is a terminal; ids are stable (D13, GPIO21, GP15…; ground pins carry their header position).

import type { Terminal } from "../models.ts";
import { amax, part, rec, t, typ, type PartEntry } from "./define.ts";

// ---------- Arduino Uno R3 ----------

const unoDigital: ReadonlyArray<Terminal> = [
  t("D0", "D0 / RX", "bidirectional", { pin: "D0", functions: ["PD0", "UART RX (USB serial)", "PCINT16"], description: "Shared with the USB-serial bridge: avoid while uploading or using Serial." }),
  t("D1", "D1 / TX", "bidirectional", { pin: "D1", functions: ["PD1", "UART TX (USB serial)", "PCINT17"], description: "Shared with the USB-serial bridge." }),
  t("D2", "D2", "bidirectional", { pin: "D2", functions: ["PD2", "INT0 (external interrupt)", "PCINT18"] }),
  t("D3", "~D3", "bidirectional", { pin: "D3", functions: ["PD3", "PWM (OC2B, Timer2)", "INT1 (external interrupt)", "PCINT19"] }),
  t("D4", "D4", "bidirectional", { pin: "D4", functions: ["PD4", "T0", "XCK", "PCINT20"] }),
  t("D5", "~D5", "bidirectional", { pin: "D5", functions: ["PD5", "PWM (OC0B, Timer0)", "T1", "PCINT21"] }),
  t("D6", "~D6", "bidirectional", { pin: "D6", functions: ["PD6", "PWM (OC0A, Timer0)", "AIN0", "PCINT22"] }),
  t("D7", "D7", "bidirectional", { pin: "D7", functions: ["PD7", "AIN1", "PCINT23"] }),
  t("D8", "D8", "bidirectional", { pin: "D8", functions: ["PB0", "ICP1", "CLKO", "PCINT0"] }),
  t("D9", "~D9", "bidirectional", { pin: "D9", functions: ["PB1", "PWM (OC1A, Timer1)", "PCINT1"] }),
  t("D10", "~D10", "bidirectional", { pin: "D10", functions: ["PB2", "PWM (OC1B, Timer1)", "SPI SS", "PCINT2"] }),
  t("D11", "~D11", "bidirectional", { pin: "D11", functions: ["PB3", "PWM (OC2A, Timer2)", "SPI MOSI", "PCINT3"] }),
  t("D12", "D12", "bidirectional", { pin: "D12", functions: ["PB4", "SPI MISO", "PCINT4"] }),
  t("D13", "D13", "bidirectional", { pin: "D13", functions: ["PB5", "SPI SCK", "On-board LED \"L\"", "PCINT5"], description: "Drives the on-board L LED through a buffer." }),
];

const unoAnalog: ReadonlyArray<Terminal> = [0, 1, 2, 3, 4, 5].map((n) =>
  t(`A${n}`, `A${n}`, "analog", {
    pin: `A${n}`,
    functions: [`ADC${n}`, `PC${n}`, `Digital I/O D${14 + n}`, `PCINT${8 + n}`, ...(n === 4 ? ["I²C SDA"] : n === 5 ? ["I²C SCL"] : [])],
    description: n >= 4 ? `Also brought out as ${n === 4 ? "SDA" : "SCL"} beside AREF on the R3 header.` : undefined,
  }),
);

const unoTerminals: ReadonlyArray<Terminal> = [
  t("NC", "NC", "no-connect", { pin: "Power 1", description: "Not connected (reserved)." }),
  t("IOREF", "IOREF", "power", { pin: "Power 2", description: "Tells shields the board's I/O voltage (5 V on the Uno)." }),
  t("RESET", "RESET", "input", { pin: "Power 3", description: "Pull low to reset the ATmega328P." }),
  t("3V3", "3.3V", "power", { pin: "Power 4", description: "3.3 V output, 50 mA maximum." }),
  t("5V", "5V", "power", { pin: "Power 5", description: "Regulated 5 V. An output when powered from USB or the barrel jack; feeding it directly bypasses the regulator and its protection." }),
  t("GND_1", "GND", "ground", { pin: "Power 6" }),
  t("GND_2", "GND", "ground", { pin: "Power 7" }),
  t("VIN", "Vin", "power", { pin: "Power 8", description: "Input to the on-board regulator (7–12 V recommended), or the barrel-jack voltage after the protection diode." }),
  ...unoAnalog,
  ...unoDigital,
  t("GND_3", "GND", "ground", { pin: "Digital header", description: "Ground beside AREF." }),
  t("AREF", "AREF", "analog", { pin: "AREF", description: "External ADC reference; select it with analogReference(EXTERNAL) before applying a voltage." }),
  t("SDA", "SDA", "bidirectional", { pin: "SDA", functions: ["I²C SDA", "Same net as A4"] }),
  t("SCL", "SCL", "bidirectional", { pin: "SCL", functions: ["I²C SCL", "Same net as A5"] }),
  t("ICSP_MISO", "ICSP MISO", "bidirectional", { pin: "ICSP 1", functions: ["Same net as D12"] }),
  t("ICSP_5V", "ICSP +5V", "power", { pin: "ICSP 2" }),
  t("ICSP_SCK", "ICSP SCK", "bidirectional", { pin: "ICSP 3", functions: ["Same net as D13"] }),
  t("ICSP_MOSI", "ICSP MOSI", "bidirectional", { pin: "ICSP 4", functions: ["Same net as D11"] }),
  t("ICSP_RESET", "ICSP RESET", "input", { pin: "ICSP 5" }),
  t("ICSP_GND", "ICSP GND", "ground", { pin: "ICSP 6" }),
];

export const unoR3: PartEntry = part(
  {
    id: "arduino-uno-r3",
    name: "Arduino Uno R3",
    category: "development-board",
    variant: "Arduino Uno Rev3 (ATmega328P at 16 MHz, ATmega16U2 USB bridge), 5 V logic, R3 header layout with SDA/SCL and IOREF",
    summary: "The reference 5 V Arduino board: an ATmega328P with 14 digital I/O (6 PWM), 6 analog inputs and USB programming.",
    principle: [
      "An 8-bit AVR microcontroller (ATmega328P) runs your sketch from 32 KB of flash at 16 MHz; a second chip (ATmega16U2) bridges USB to its UART for uploading and Serial.",
      "Each I/O pin can be an input (optionally with an internal pull-up of about 20–50 kΩ) or a push-pull output at 5 V logic.",
      "PWM pins (~3, 5, 6, 9, 10, 11) produce a fixed-frequency square wave with variable duty cycle from the hardware timers; analogRead() converts 0–5 V to 10 bits (0–1023).",
      "Power comes from USB (5 V, protected by a 500 mA resettable fuse) or the barrel jack / Vin through a 5 V linear regulator.",
    ],
    terminals: unoTerminals,
    typical: [
      typ("clock", "Clock", "frequency", { typ: 16e6 }),
      typ("flash", "Flash memory", "other", { typ: 32 }, { unit: "KB", note: "0.5 KB used by the bootloader" }),
      typ("sram", "SRAM", "other", { typ: 2 }, { unit: "KB" }),
      typ("eeprom", "EEPROM", "other", { typ: 1 }, { unit: "KB" }),
      typ("adc", "ADC resolution", "other", { typ: 10 }, { unit: "bit", note: "Six channels, 0 V to AREF (default 5 V)" }),
      typ("pullup", "Internal pull-up resistance", "resistance", { min: 20e3, max: 50e3 }, { note: "RPU, ATmega328P common DC characteristics (Microchip DS40002061B, Table 30-1)" }),
      typ("io-v", "I/O logic level", "voltage", { typ: 5 }),
    ],
    recommended: [
      rec("vin", "Input voltage (Vin / barrel jack)", "voltage", { min: 7, max: 12 }),
      rec("io-i", "DC current per I/O pin", "current", { max: 20e-3 }),
      rec("i3v3", "3.3 V pin output current", "current", { max: 50e-3 }),
      rec("vcc", "MCU supply at 16 MHz", "voltage", { min: 4.5, max: 5.5 }, { note: "ATmega328P speed grade" }),
    ],
    absoluteMax: [
      amax("vin-limit", "Input voltage limit (Vin)", "voltage", { min: 6, max: 20 }, { note: "Board limit stated by Arduino; above 12 V the regulator overheats" }),
      amax("vcc", "ATmega328P supply voltage", "voltage", { min: -0.5, max: 6 }),
      amax("vpin", "Voltage on any pin except RESET", "other", {}, { note: "−0.5 V to VCC + 0.5 V" }),
      amax("vreset", "Voltage on RESET", "voltage", { min: -0.5, max: 13 }),
      amax("io-i", "DC current per I/O pin", "current", { max: 40e-3 }),
      amax("icc", "DC current through VCC and GND pins", "current", { max: 200e-3 }),
      amax("temp", "Operating temperature under bias", "temperature", { min: -55, max: 125 }, { unit: "°C" }),
    ],
    applications: ["Prototyping and teaching embedded systems", "Driving 5 V sensors, shields and modules", "Simple control and data-logging projects"],
    cautions: [
      "5 V logic: its outputs can damage 3.3 V-only modules; level-shift or divide down.",
      "20 mA per pin is the design limit; 40 mA is the absolute maximum and the chip total is 200 mA. Use a transistor for motors, relays and LED strips.",
      "D0 and D1 are the USB serial link: anything attached can block uploads.",
      "Above 12 V on Vin the linear regulator gets hot; current from the 5 V pin is limited by its dissipation.",
    ],
    sources: [
      { title: "Arduino Uno Rev3 product reference manual and schematic", publisher: "Arduino", url: "https://docs.arduino.cc/hardware/uno-rev3/" },
      { title: "ATmega48A/PA/88A/PA/168A/PA/328/P megaAVR data sheet (DS40002061B)", publisher: "Microchip", url: "https://ww1.microchip.com/downloads/aemDocuments/documents/MCU08/ProductDocuments/DataSheets/ATmega48A-PA-88A-PA-168A-PA-328-P-DS-DS40002061B.pdf", note: "Commercial/industrial ATmega328P (the Uno's chip). §29.1 Absolute Maximum Ratings: −0.5 V to VCC + 0.5 V on pins, RESET −0.5 to 13 V, 6.0 V max, 40 mA per I/O pin, 200 mA through VCC/GND, −55 to 125 °C under bias. Table 30-1: RPU 20–50 kΩ." },
    ],
    verify: ["Clone boards (CH340 USB bridge, different regulators) differ in USB current, regulator ratings and 3.3 V capacity"],
    tags: ["Arduino", "Uno", "ATmega328P", "AVR", "5 V", "microcontroller", "PWM", "I2C", "SPI", "UART", "development board"],
    related: ["esp32-devkitc-v4", "raspberry-pi-pico", "led", "servo-sg90", "hc-sr04"],
    lessons: ["gpio-basics", "serial-buses"],
  },
  "ATmega328P · 5 V · 16 MHz",
  {
    kind: "board",
    width: 68.6,
    height: 53.3,
    label: "Arduino Uno R3, top view",
    features: [
      { label: "USB-B", x: -6.2, y: 9.6, w: 16, h: 12, tone: "metal" },
      { label: "DC jack", x: -1.8, y: 38, w: 14, h: 9, tone: "metal" },
      { label: "ATmega328P", x: 31, y: 36, w: 35, h: 8, tone: "chip" },
      { label: "16U2", x: 16, y: 10, w: 7, h: 7, tone: "chip" },
    ],
    headers: [
      { id: "digital-hi", label: "Digital 8–13", x: 18.8, y: 2.5, dir: "right", labelSide: "outside-top", pins: ["SCL", "SDA", "AREF", "GND_3", "D13", "D12", "D11", "D10", "D9", "D8"] },
      { id: "digital-lo", label: "Digital 0–7", x: 45.72, y: 2.5, dir: "right", labelSide: "outside-top", pins: ["D7", "D6", "D5", "D4", "D3", "D2", "D1", "D0"] },
      { id: "power", label: "Power", x: 27.94, y: 50.8, dir: "right", labelSide: "outside-bottom", pins: ["NC", "IOREF", "RESET", "3V3", "5V", "GND_1", "GND_2", "VIN"] },
      { id: "analog", label: "Analog in", x: 50.8, y: 50.8, dir: "right", labelSide: "outside-bottom", pins: ["A0", "A1", "A2", "A3", "A4", "A5"] },
      { id: "icsp-odd", label: "ICSP", x: 63.6, y: 24.3, dir: "down", labelSide: "outside-left", pins: ["ICSP_MISO", "ICSP_SCK", "ICSP_RESET"] },
      { id: "icsp-even", label: "ICSP", x: 66.1, y: 24.3, dir: "down", labelSide: "outside-right", pins: ["ICSP_5V", "ICSP_MOSI", "ICSP_GND"] },
    ],
  },
);

// ---------- ESP32-DevKitC V4 ----------

type EspPin = { readonly header: "J2" | "J3"; readonly n: number; readonly gpio: number | null; readonly silk: string; readonly fns?: ReadonlyArray<string>; readonly note?: string };

const ESP_PINS: ReadonlyArray<EspPin> = [
  { header: "J2", n: 1, gpio: null, silk: "3V3" },
  { header: "J2", n: 2, gpio: null, silk: "EN" },
  { header: "J2", n: 3, gpio: 36, silk: "VP", fns: ["Input only", "ADC1_CH0", "RTC_GPIO0", "SENSOR_VP"] },
  { header: "J2", n: 4, gpio: 39, silk: "VN", fns: ["Input only", "ADC1_CH3", "RTC_GPIO3", "SENSOR_VN"] },
  { header: "J2", n: 5, gpio: 34, silk: "IO34", fns: ["Input only", "ADC1_CH6", "RTC_GPIO4"] },
  { header: "J2", n: 6, gpio: 35, silk: "IO35", fns: ["Input only", "ADC1_CH7", "RTC_GPIO5"] },
  { header: "J2", n: 7, gpio: 32, silk: "IO32", fns: ["ADC1_CH4", "TOUCH9", "RTC_GPIO9", "32 kHz crystal (XTAL_32K_P)"] },
  { header: "J2", n: 8, gpio: 33, silk: "IO33", fns: ["ADC1_CH5", "TOUCH8", "RTC_GPIO8", "32 kHz crystal (XTAL_32K_N)"] },
  { header: "J2", n: 9, gpio: 25, silk: "IO25", fns: ["DAC1", "ADC2_CH8", "RTC_GPIO6"] },
  { header: "J2", n: 10, gpio: 26, silk: "IO26", fns: ["DAC2", "ADC2_CH9", "RTC_GPIO7"] },
  { header: "J2", n: 11, gpio: 27, silk: "IO27", fns: ["ADC2_CH7", "TOUCH7", "RTC_GPIO17"] },
  { header: "J2", n: 12, gpio: 14, silk: "IO14", fns: ["ADC2_CH6", "TOUCH6", "RTC_GPIO16", "JTAG MTMS", "HSPI CLK"], note: "Outputs PWM briefly at boot." },
  { header: "J2", n: 13, gpio: 12, silk: "IO12", fns: ["Strapping (MTDI): flash voltage", "ADC2_CH5", "TOUCH5", "RTC_GPIO15", "JTAG MTDI", "HSPI MISO"], note: "Strapping pin: high at reset selects 1.8 V flash and stops a WROOM-32E booting. Keep it low (it has an internal pull-down) at power-up." },
  { header: "J2", n: 14, gpio: null, silk: "GND" },
  { header: "J2", n: 15, gpio: 13, silk: "IO13", fns: ["ADC2_CH4", "TOUCH4", "RTC_GPIO14", "JTAG MTCK", "HSPI MOSI"] },
  { header: "J2", n: 16, gpio: 9, silk: "D2", fns: ["Flash SD2 (SPI data 2)"], note: "Connected to the module's SPI flash. Do not use." },
  { header: "J2", n: 17, gpio: 10, silk: "D3", fns: ["Flash SD3 (SPI data 3)"], note: "Connected to the module's SPI flash. Do not use." },
  { header: "J2", n: 18, gpio: 11, silk: "CMD", fns: ["Flash CMD (SPI command)"], note: "Connected to the module's SPI flash. Do not use." },
  { header: "J2", n: 19, gpio: null, silk: "5V" },
  { header: "J3", n: 1, gpio: null, silk: "GND" },
  { header: "J3", n: 2, gpio: 23, silk: "IO23", fns: ["VSPI MOSI (default)"] },
  { header: "J3", n: 3, gpio: 22, silk: "IO22", fns: ["I²C SCL (Arduino default)", "VSPI WP", "U0RTS"] },
  { header: "J3", n: 4, gpio: 1, silk: "TX", fns: ["UART0 TX (U0TXD)", "CLK_OUT3"], note: "UART0 to the USB bridge: prints the boot log; keep free for programming." },
  { header: "J3", n: 5, gpio: 3, silk: "RX", fns: ["UART0 RX (U0RXD)", "CLK_OUT2"], note: "UART0 from the USB bridge; keep free for programming." },
  { header: "J3", n: 6, gpio: 21, silk: "IO21", fns: ["I²C SDA (Arduino default)", "VSPI HD"] },
  { header: "J3", n: 7, gpio: null, silk: "GND" },
  { header: "J3", n: 8, gpio: 19, silk: "IO19", fns: ["VSPI MISO (default)", "U0CTS"] },
  { header: "J3", n: 9, gpio: 18, silk: "IO18", fns: ["VSPI SCK (default)"] },
  { header: "J3", n: 10, gpio: 5, silk: "IO5", fns: ["Strapping: SDIO timing", "VSPI SS (default)"], note: "Strapping pin (internal pull-up); outputs PWM briefly at boot." },
  { header: "J3", n: 11, gpio: 17, silk: "IO17", fns: ["UART2 TX (Arduino Serial2 default)"] },
  { header: "J3", n: 12, gpio: 16, silk: "IO16", fns: ["UART2 RX (Arduino Serial2 default)"] },
  { header: "J3", n: 13, gpio: 4, silk: "IO4", fns: ["ADC2_CH0", "TOUCH0", "RTC_GPIO10", "HSPI HD"] },
  { header: "J3", n: 14, gpio: 0, silk: "IO0", fns: ["Strapping: boot mode", "BOOT button", "ADC2_CH1", "TOUCH1", "RTC_GPIO11", "CLK_OUT1"], note: "Strapping pin: low while EN rises starts the serial bootloader (the BOOT button pulls it low)." },
  { header: "J3", n: 15, gpio: 2, silk: "IO2", fns: ["Strapping: must be low or floating to flash", "ADC2_CH2", "TOUCH2", "RTC_GPIO12", "HSPI WP"], note: "Strapping pin (internal pull-down)." },
  { header: "J3", n: 16, gpio: 15, silk: "IO15", fns: ["Strapping (MTDO): boot log on/off", "ADC2_CH3", "TOUCH3", "RTC_GPIO13", "JTAG MTDO", "HSPI CS"], note: "Strapping pin: low at reset silences the boot log. Outputs PWM briefly at boot." },
  { header: "J3", n: 17, gpio: 8, silk: "D1", fns: ["Flash SD1 (SPI data 1)"], note: "Connected to the module's SPI flash. Do not use." },
  { header: "J3", n: 18, gpio: 7, silk: "D0", fns: ["Flash SD0 (SPI data 0)"], note: "Connected to the module's SPI flash. Do not use." },
  { header: "J3", n: 19, gpio: 6, silk: "CLK", fns: ["Flash CLK (SPI clock)"], note: "Connected to the module's SPI flash. Do not use." },
];

const INPUT_ONLY = new Set([34, 35, 36, 39]);

const espTerminal = (p: EspPin): Terminal => {
  const pin = `${p.header}-${p.n}`;
  if (p.gpio === null) {
    if (p.silk === "GND") return t(`GND_${p.header}_${p.n}`, "GND", "ground", { pin });
    if (p.silk === "3V3") return t("3V3", "3V3", "power", { pin, description: "3.3 V rail from the on-board regulator; or a 3.0–3.6 V input when USB and 5V are not used." });
    if (p.silk === "5V") return t("5V", "5V", "power", { pin, description: "5 V from USB, or a 5 V input to the regulator. Use only one power source at a time." });
    return t("EN", "EN", "input", { pin, description: "Chip enable, active high (pulled up). The EN button pulls it low to reset." });
  }
  const kind = INPUT_ONLY.has(p.gpio) ? "input" : "bidirectional";
  const extra = INPUT_ONLY.has(p.gpio) ? "Input only: no output driver and no internal pull-up/pull-down." : undefined;
  return t(`GPIO${p.gpio}`, p.silk === `IO${p.gpio}` ? `GPIO${p.gpio}` : `${p.silk} (GPIO${p.gpio})`, kind, {
    pin,
    functions: p.fns,
    description: [p.note, extra].filter(Boolean).join(" ") || undefined,
  });
};

export const esp32: PartEntry = part(
  {
    id: "esp32-devkitc-v4",
    name: "ESP32-DevKitC V4",
    category: "development-board",
    variant: "Espressif ESP32-DevKitC V4 with ESP32-WROOM-32E, 38-pin (two 19-pin headers J2 and J3), 3.3 V logic",
    summary: "Espressif's reference board for the ESP32: dual-core 240 MHz MCU with Wi-Fi and Bluetooth, USB-serial bridge, BOOT and EN buttons.",
    principle: [
      "The ESP32-WROOM-32E module holds a dual-core Xtensa LX6 ESP32 at up to 240 MHz, a 40 MHz crystal, SPI flash (4 MB standard) and a PCB antenna for 2.4 GHz Wi-Fi and Bluetooth.",
      "A GPIO matrix lets most peripherals (UART, I²C, PWM via LEDC) route to almost any output-capable pin; SPI at full speed and analog functions are tied to specific pins.",
      "A USB-to-UART bridge and two transistors drive EN and GPIO0 so the IDE can reset the chip into its bootloader automatically.",
      "The on-board LDO regulates the USB 5 V down to the 3.3 V the module runs on; every GPIO is 3.3 V logic.",
    ],
    terminals: ESP_PINS.map(espTerminal),
    typical: [
      typ("cpu", "CPU clock", "frequency", { max: 240e6 }, { note: "Dual-core Xtensa LX6" }),
      typ("sram", "On-chip SRAM", "other", { typ: 520 }, { unit: "KB" }),
      typ("flash", "SPI flash (module)", "other", { typ: 4 }, { unit: "MB", note: "WROOM-32E is also sold with 8 and 16 MB" }),
      typ("adc", "ADC", "other", { typ: 12 }, { unit: "bit", note: "18 channels on SAR ADC1/ADC2; nonlinear near the ends of the range" }),
      typ("vih", "High-level input voltage", "other", { min: 0.75 }, { unit: "× VDD" }),
      typ("vil", "Low-level input voltage", "other", { max: 0.25 }, { unit: "× VDD" }),
      typ("ioh", "High-level source current (VDD3P3_CPU and VDD3P3_RTC domains)", "current", { typ: 40e-3 }, { conditions: "VDD = 3.3 V, VOH ≥ 2.64 V", note: "20 mA for pins in the VDD_SDIO domain (ESP32 Series Datasheet, DC characteristics)" }),
      typ("iol", "Low-level sink current", "current", { typ: 28e-3 }, { conditions: "VDD = 3.3 V, VOL = 0.495 V" }),
      typ("pullup", "Internal pull-up / pull-down", "resistance", { typ: 45e3 }, { note: "Typical only; Espressif gives no min/max, so do not rely on it for timing or I²C" }),
    ],
    recommended: [
      rec("vdd", "Module supply (3V3 pin)", "voltage", { min: 3.0, typ: 3.3, max: 3.6 }),
      rec("vusb", "USB / 5V pin input", "voltage", { typ: 5 }),
      rec("isupply", "Supply current capability", "current", { min: 0.5 }, { note: "Wi-Fi transmit bursts draw sharp peaks; the 3.3 V source must deliver at least 500 mA" }),
      rec("ta", "Operating temperature (module)", "temperature", { min: -40, max: 85 }, { unit: "°C" }),
    ],
    absoluteMax: [
      amax("vdd", "Supply voltage VDD33", "voltage", { min: -0.3, max: 3.6 }),
      amax("iout-total", "Cumulative I/O output current", "current", { max: 1.2 }, { note: "ESP32 Series Datasheet v5.x, Table 5-1" }),
      amax("tstg", "Storage temperature (module)", "temperature", { min: -40, max: 105 }, { unit: "°C", note: "ESP32-WROOM-32E datasheet; the bare ESP32 chip is rated −40 to 150 °C" }),
    ],
    applications: ["Wi-Fi and Bluetooth connected sensors (IoT)", "Web-controlled relays and LEDs", "Touch-sensing interfaces", "Data logging to the cloud"],
    cautions: [
      "GPIO6–GPIO11 (CLK, D0, D1, D2, D3, CMD on the headers) are wired to the module's SPI flash. Using them crashes the chip.",
      "GPIO34, 35, 36 (VP) and 39 (VN) are input only and have no internal pull-ups or pull-downs.",
      "Strapping pins GPIO0, 2, 5, 12 and 15 are read at reset. A load that pulls GPIO12 high or GPIO0 low at power-up stops the board booting normally.",
      "ADC2 (GPIO0, 2, 4, 12–15, 25–27) cannot be read while Wi-Fi is running. Use ADC1 pins (32–39) for analog sensors.",
      "The GPIOs are 3.3 V only and not 5 V tolerant: level-shift 5 V signals (e.g. HC-SR04 Echo).",
      "Power from one source at a time: USB, the 5V pin or the 3V3 pin.",
    ],
    sources: [
      { title: "ESP32-DevKitC V4 User Guide (header block J2/J3)", publisher: "Espressif Systems", url: "https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html", note: "Pin table J2/J3 checked one by one against this guide" },
      { title: "ESP32-WROOM-32E & ESP32-WROOM-32UE Datasheet", publisher: "Espressif Systems", url: "https://www.espressif.com/sites/default/files/documentation/esp32-wroom-32e_esp32-wroom-32ue_datasheet_en.pdf" },
      { title: "ESP32 Series Datasheet (pin functions, strapping, electrical characteristics)", publisher: "Espressif Systems", url: "https://www.espressif.com/sites/default/files/documentation/esp32_datasheet_en.pdf" },
    ],
    verify: [
      "Header count: this pinout is the 38-pin DevKitC V4; many third-party \"ESP32 DevKit\" clones have 30 or 36 pins in a different order",
      "Flash size of the exact module ordered (WROOM-32E comes as N4, N8 or N16: 4, 8 or 16 MB)",
    ],
    tags: ["ESP32", "DevKitC", "WROOM-32E", "Espressif", "Wi-Fi", "Bluetooth", "3.3 V", "IoT", "ADC", "touch", "DAC", "development board"],
    related: ["arduino-uno-r3", "raspberry-pi-pico", "ssd1306-oled", "dht11", "hc-sr04"],
    lessons: ["gpio-basics", "serial-buses"],
  },
  "ESP32 · Wi-Fi/BT · 3.3 V · 38-pin",
  {
    kind: "board",
    width: 28,
    height: 54.4,
    label: "ESP32-DevKitC V4, top view (antenna up, USB down)",
    features: [
      { label: "ESP32-WROOM-32E", x: 5, y: -4, w: 18, h: 25.5, tone: "metal" },
      { label: "Micro-USB", x: 10, y: 50, w: 8, h: 6, tone: "metal" },
      { label: "EN", x: 4, y: 46, w: 4, h: 3.5, tone: "accent" },
      { label: "BOOT", x: 20, y: 46, w: 4, h: 3.5, tone: "accent" },
    ],
    headers: [
      { id: "J2", label: "J2", x: 1.3, y: 4.8, dir: "down", labelSide: "outside-left", pins: ESP_PINS.filter((p) => p.header === "J2").map((p) => espTerminal(p).id) },
      { id: "J3", label: "J3", x: 26.7, y: 4.8, dir: "down", labelSide: "outside-right", pins: ESP_PINS.filter((p) => p.header === "J3").map((p) => espTerminal(p).id) },
    ],
  },
);

/** For the pin cross-check against the homepage's module data. */
export const ESP32_HEADER_PINS = ESP_PINS;

// ---------- Raspberry Pi Pico ----------

/** RP2040 function-select alternatives for GPIO n (RP2040 datasheet §2.19.2), as wired on the Pico. */
export function rp2040Functions(n: number): string[] {
  const spi = (n >> 3) & 1;
  const spiRole = ["RX", "CSn", "SCK", "TX"][n % 4];
  const uart = ((n + 4) >> 3) & 1;
  const uartRole = ["TX", "RX", "CTS", "RTS"][n % 4];
  const i2c = (n >> 1) & 1;
  const fns = [`SPI${spi} ${spiRole}`, `UART${uart} ${uartRole}`, `I2C${i2c} ${n % 2 === 0 ? "SDA" : "SCL"}`, `PWM${(n >> 1) & 7} ${n % 2 === 0 ? "A" : "B"}`, "PIO0/PIO1"];
  if (n >= 26 && n <= 29) fns.unshift(`ADC${n - 26}`);
  return fns;
}

const picoGp = (n: number, pin: number): Terminal =>
  t(`GP${n}`, n >= 26 ? `GP${n} / ADC${n - 26}` : `GP${n}`, n >= 26 ? "analog" : "bidirectional", {
    pin,
    functions: rp2040Functions(n),
    description: n === 0 ? "Default UART0 TX." : n === 1 ? "Default UART0 RX." : n >= 26 ? `Analog input ADC${n - 26} (0 to ADC_VREF), also digital I/O.` : undefined,
  });

// Physical pins 1–40 (left column 1–20 top to bottom with USB at the top; right column 21–40 bottom to top).
const PICO_ORDER: ReadonlyArray<Terminal> = (() => {
  const gnd = (pin: number) => t(`GND_${pin}`, "GND", "ground", { pin });
  const out: Terminal[] = [];
  const gpLeft = [0, 1, null, 2, 3, 4, 5, null, 6, 7, 8, 9, null, 10, 11, 12, 13, null, 14, 15];
  gpLeft.forEach((g, i) => out.push(g === null ? gnd(i + 1) : picoGp(g, i + 1)));
  const right: ReadonlyArray<number | null> = [16, 17, null, 18, 19, 20, 21, null, 22];
  right.forEach((g, i) => out.push(g === null ? gnd(21 + i) : picoGp(g, 21 + i)));
  out.push(t("RUN", "RUN", "input", { pin: 30, description: "RP2040 enable: pull low to reset (pulled up on the board)." }));
  out.push(picoGp(26, 31), picoGp(27, 32));
  out.push(t("AGND", "AGND", "ground", { pin: 33, description: "Analog ground for the ADC; also a normal ground." }));
  out.push(picoGp(28, 34));
  out.push(t("ADC_VREF", "ADC_VREF", "analog", { pin: 35, description: "ADC reference; filtered 3.3 V by default (can be fed an external reference)." }));
  out.push(t("3V3_OUT", "3V3(OUT)", "power", { pin: 36, description: "Output of the on-board buck-boost regulator. Keep external load below 300 mA." }));
  out.push(t("3V3_EN", "3V3_EN", "input", { pin: 37, description: "Pulled up: pull low to switch the 3.3 V regulator (and the RP2040) off." }));
  out.push(gnd(38));
  out.push(t("VSYS", "VSYS", "power", { pin: 39, description: "Main system input, 1.8–5.5 V, feeds the regulator. VBUS reaches it through a Schottky diode." }));
  out.push(t("VBUS", "VBUS", "power", { pin: 40, description: "USB 5 V, when USB is connected." }));
  return out;
})();

export const pico: PartEntry = part(
  {
    id: "raspberry-pi-pico",
    name: "Raspberry Pi Pico",
    category: "development-board",
    variant: "Raspberry Pi Pico (original, RP2040, no wireless), 40-pin castellated / 0.1\" header, 3.3 V logic",
    summary: "A low-cost board for the RP2040: dual Cortex-M0+ at 133 MHz, 264 KB SRAM, 2 MB flash, 26 usable GPIO and programmable I/O.",
    principle: [
      "The RP2040 runs two ARM Cortex-M0+ cores at up to 133 MHz from 264 KB of on-chip SRAM, executing code from the board's 2 MB QSPI flash.",
      "Each GPIO selects one function at a time (SPI, UART, I²C, PWM, PIO or SIO) from a fixed table, so a given peripheral is available on several, but not all, pins.",
      "Two PIO blocks run tiny state machines that implement custom digital interfaces (WS2812, VGA, extra UARTs) without CPU load.",
      "A buck-boost regulator makes 3.3 V from 1.8–5.5 V on VSYS; holding BOOTSEL while plugging in USB mounts the board as a drive for drag-and-drop UF2 programming.",
    ],
    terminals: PICO_ORDER,
    typical: [
      typ("cpu", "CPU clock", "frequency", { max: 133e6 }, { note: "Dual Cortex-M0+; later qualified to 200 MHz by Raspberry Pi" }),
      typ("sram", "SRAM", "other", { typ: 264 }, { unit: "KB" }),
      typ("flash", "QSPI flash", "other", { typ: 2 }, { unit: "MB" }),
      typ("adc", "ADC", "other", { typ: 12 }, { unit: "bit", note: "500 kS/s, 3 external inputs (GP26–28) plus VSYS/3 and the temperature sensor" }),
      typ("drive", "GPIO drive strength (programmable)", "other", {}, { note: "2, 4 (default), 8 or 12 mA" }),
      typ("io-v", "I/O logic level", "voltage", { typ: 3.3 }),
    ],
    recommended: [
      rec("vsys", "VSYS input", "voltage", { min: 1.8, max: 5.5 }),
      rec("vbus", "VBUS (USB)", "voltage", { typ: 5 }),
      rec("i3v3", "3V3(OUT) external load", "current", { max: 300e-3 }),
      rec("vio", "GPIO input voltage", "voltage", { min: 0, max: 3.3 }),
      rec("ta", "Operating temperature", "temperature", { min: -20, max: 85 }, { unit: "°C" }),
    ],
    absoluteMax: [
      amax("iovdd", "RP2040 IOVDD", "voltage", { min: -0.5, max: 3.63 }),
      amax("vpin", "Voltage at a GPIO pin", "other", {}, { note: "−0.5 V to IOVDD + 0.5 V" }),
      amax("vsys", "VSYS", "voltage", { max: 5.5 }, { note: "Upper limit of the regulator input" }),
    ],
    applications: ["Embedded control and teaching (MicroPython, C/C++ SDK, Arduino core)", "Custom digital protocols with PIO", "USB devices (HID, MIDI, CDC)", "Low-cost data acquisition"],
    cautions: [
      "GPIO is 3.3 V only and not 5 V tolerant: level-shift or divide 5 V signals.",
      "GP23 (regulator mode), GP24 (VBUS sense), GP25 (on-board LED) and GP29 (VSYS/3 on ADC3) are used internally and not on the headers.",
      "The ADC reads 0 to ADC_VREF (about 3.3 V); RP2040 ADC has differential-nonlinearity spikes at four codes (erratum RP2040-E11), which limits effective accuracy.",
      "Do not back-feed VSYS and VBUS from two sources without a diode.",
    ],
    sources: [
      { title: "Raspberry Pi Pico Datasheet", publisher: "Raspberry Pi Ltd", url: "https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf" },
      { title: "RP2040 Datasheet", publisher: "Raspberry Pi Ltd", url: "https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf" },
    ],
    verify: ["Pico W and Pico 2 (RP2350) differ: GP23–25 and GP29 functions, LED wiring and ratings (only the original Pico and RP2040 datasheets were checked)"],
    tags: ["Raspberry Pi", "Pico", "RP2040", "Cortex-M0+", "PIO", "MicroPython", "3.3 V", "development board", "ADC", "PWM"],
    related: ["arduino-uno-r3", "esp32-devkitc-v4", "ssd1306-oled", "servo-sg90"],
    lessons: ["gpio-basics", "serial-buses"],
  },
  "RP2040 · 3.3 V · 133 MHz",
  {
    kind: "board",
    width: 21,
    height: 51,
    label: "Raspberry Pi Pico, top view (USB up)",
    features: [
      { label: "USB", x: 6.5, y: -1.3, w: 8, h: 5.5, tone: "metal" },
      { label: "RP2040", x: 7, y: 21, w: 7, h: 7, tone: "chip" },
      { label: "BOOTSEL", x: 7.5, y: 9, w: 6, h: 4, tone: "accent" },
      { label: "Flash", x: 7.5, y: 31, w: 6, h: 4, tone: "chip" },
    ],
    headers: [
      { id: "left", label: "Pins 1–20", x: 1.61, y: 1.37, dir: "down", labelSide: "outside-left", pins: PICO_ORDER.slice(0, 20).map((x) => x.id) },
      { id: "right", label: "Pins 40–21", x: 19.39, y: 1.37, dir: "down", labelSide: "outside-right", pins: PICO_ORDER.slice(20).map((x) => x.id).reverse() },
    ],
  },
);

export const BOARDS: ReadonlyArray<PartEntry> = [unoR3, esp32, pico];

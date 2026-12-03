// Sensors, displays and electromechanical parts. Modules whose pin order varies between vendors state the variant
// documented here and flag the order for checking against the silkscreen.

import { amax, part, rec, t, typ, type PartEntry } from "./define.ts";

export const dht11: PartEntry = part(
  {
    id: "dht11",
    name: "DHT11 temperature & humidity",
    category: "sensor",
    variant: "Bare DHT11 sensor, 4 pins at 2.54 mm (1 VDD, 2 DATA, 3 NC, 4 GND), grille facing you. Not the 3-pin breakout board.",
    summary: "A low-cost digital temperature and relative-humidity sensor with a single-wire, timing-based protocol.",
    principle: [
      "A resistive humidity element and an NTC thermistor are read by a small microcontroller inside the package, which reports calibrated, integer-resolution values.",
      "The host pulls DATA low for at least 18 ms to start a reading; the sensor answers with a 40-bit frame (humidity, temperature, checksum) where each bit's high time encodes 0 (about 26–28 µs) or 1 (about 70 µs).",
      "DATA is open-drain and idles high through a pull-up resistor; readings should be at least 1 s apart.",
    ],
    terminals: [
      t("vdd", "VDD", "power", { pin: 1, description: "3.3–5.5 V supply." }),
      t("data", "DATA", "bidirectional", { pin: 2, description: "Single-wire serial data, open-drain. Needs a pull-up (about 5 kΩ for short cables)." }),
      t("nc", "NC", "no-connect", { pin: 3, description: "Not connected; leave unconnected." }),
      t("gnd", "GND", "ground", { pin: 4 }),
    ],
    typical: [
      typ("rh-range", "Humidity range", "other", { min: 20, max: 90 }, { unit: "%RH", conditions: "0–50 °C" }),
      typ("rh-acc", "Humidity accuracy", "other", { typ: 5 }, { unit: "±%RH", conditions: "25 °C" }),
      typ("t-range", "Temperature range", "temperature", { min: 0, max: 50 }, { unit: "°C" }),
      typ("t-acc", "Temperature accuracy", "other", { typ: 2 }, { unit: "±°C" }),
      typ("res", "Resolution", "other", {}, { note: "1 %RH, 1 °C" }),
      typ("i-meas", "Supply current, measuring", "current", { min: 0.5e-3, max: 2.5e-3 }),
      typ("i-stby", "Supply current, standby", "current", { min: 100e-6, max: 150e-6 }),
    ],
    recommended: [
      rec("vdd", "Supply voltage", "voltage", { min: 3.3, max: 5.5 }),
      rec("interval", "Sampling interval", "time", { min: 1 }),
      rec("pullup", "DATA pull-up", "resistance", { typ: 5e3 }, { note: "For cables under about 20 m" }),
    ],
    absoluteMax: [],
    applications: ["Indoor climate monitoring", "Teaching single-wire protocols", "Hobby weather stations (indoor range only)"],
    cautions: [
      "Do not read faster than once per second; the sensor returns stale or failed frames.",
      "Accuracy is coarse (±5 %RH, ±2 °C); use a DHT22/AM2302 or SHT3x for better figures.",
      "3-pin breakout boards differ: they usually add the pull-up and a filter capacitor, and their pin order (S / + / − or + / DATA / −) varies by vendor. Read the silkscreen.",
      "Below 3.3 V supply, or with long wires on 3.3 V, the sensor may not respond.",
    ],
    sources: [
      { title: "DHT11 Humidity & Temperature Sensor datasheet", publisher: "Aosong (Guangzhou) Electronics / ASAIR", note: "Several datasheet revisions exist with different ranges" },
      { title: "DHT11 product manual", publisher: "Mouser (D-Robotics UK distribution)", url: "https://www.mouser.com/datasheet/2/758/DHT11-Technical-Data-Sheet-Translated-Version-1143054.pdf" },
    ],
    verify: [
      "Ranges and accuracy: newer ASAIR datasheets state 5–95 %RH and −20 to 60 °C; this page uses the classic 20–90 %RH, 0–50 °C",
      "Supply range (3.0–5.5 V in some revisions)",
      "No absolute maximum ratings are published for the DHT11",
      "Pin order on 3-pin breakout boards",
    ],
    tags: ["DHT11", "temperature", "humidity", "sensor", "single-wire", "Aosong", "ASAIR", "climate"],
    related: ["esp32-devkitc-v4", "arduino-uno-r3", "resistor"],
    lessons: ["gpio-basics"],
  },
  "0–50 °C · 20–90 %RH · 1-wire",
  { kind: "module", width: 15.5, height: 12, label: "DHT11, grille toward you", art: "dht11", headerEdge: "bottom", pins: ["vdd", "data", "nc", "gnd"] },
);

export const hcsr04: PartEntry = part(
  {
    id: "hc-sr04",
    name: "HC-SR04 ultrasonic ranger",
    category: "sensor",
    variant: "HC-SR04 ultrasonic module, 4-pin header (VCC, Trig, Echo, GND), 5 V version",
    summary: "Measures distance by timing a 40 kHz ultrasonic echo: a 10 µs trigger in, an echo pulse out whose width is the round-trip time.",
    principle: [
      "A 10 µs high pulse on Trig makes the module send a burst of eight 40 kHz cycles from one transducer.",
      "Echo then goes high and stays high until the reflection reaches the second transducer (or a timeout of about 38 ms with no echo).",
      "Distance is half the round trip at the speed of sound: d = t · c / 2, with c ≈ 343 m/s at 20 °C, i.e. about t(µs) / 58 cm.",
      "The speed of sound rises about 0.6 m/s per °C, so temperature compensation improves accuracy.",
    ],
    terminals: [
      t("vcc", "VCC", "power", { pin: 1, description: "5 V supply." }),
      t("trig", "Trig", "input", { pin: 2, description: "Trigger input: a ≥ 10 µs high pulse starts a measurement." }),
      t("echo", "Echo", "output", { pin: 3, description: "5 V output pulse; width = round-trip time." }),
      t("gnd", "GND", "ground", { pin: 4 }),
    ],
    typical: [
      typ("freq", "Ultrasonic frequency", "frequency", { typ: 40e3 }),
      typ("range", "Measuring range", "length", { min: 0.02, max: 4 }, { note: "Vendor figure; 2–3 m is realistic on soft or angled targets" }),
      typ("angle", "Effective beam angle", "other", { max: 15 }, { unit: "°" }),
      typ("i", "Working current", "current", { typ: 15e-3 }),
      typ("res", "Resolution", "length", { typ: 3e-3 }, { note: "Vendor figure" }),
      typ("echo-v", "Echo output high level", "voltage", { typ: 5 }),
    ],
    recommended: [
      rec("vcc", "Supply voltage", "voltage", { typ: 5 }),
      rec("trig", "Trigger pulse width", "time", { min: 10e-6 }),
      rec("cycle", "Measurement cycle", "time", { min: 60e-3 }, { note: "Lets echoes from the previous ping die away" }),
    ],
    absoluteMax: [],
    applications: ["Obstacle avoidance for robots", "Liquid-level and parking sensors", "Teaching time-of-flight measurement"],
    cautions: [
      "Echo is a 5 V signal. On 3.3 V MCUs (ESP32, Pico) level-shift it or use a resistor divider (e.g. 1 kΩ over 2 kΩ) before the GPIO.",
      "Trig is usually driven fine by 3.3 V logic, but check your module.",
      "Soft, small or angled surfaces may return no echo; readings then time out.",
      "Some newer modules (e.g. HC-SR04P / RCWL-9610) run on 3–5.5 V and behave differently.",
    ],
    sources: [
      { title: "HC-SR04 Ultrasonic Ranging Module user's manual", publisher: "Elecfreaks / Cytron Technologies", url: "https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf", note: "No original manufacturer datasheet exists; specifications come from vendor manuals" },
    ],
    verify: [
      "All figures are vendor-manual values for a clone design; no manufacturer datasheet or absolute maximum ratings exist",
      "Supply range and echo level if your module is a 3.3 V variant (HC-SR04P)",
      "Range and resolution in your conditions",
    ],
    tags: ["HC-SR04", "ultrasonic", "distance", "sonar", "range finder", "time of flight", "sensor", "5 V"],
    related: ["arduino-uno-r3", "esp32-devkitc-v4", "raspberry-pi-pico", "resistor"],
    lessons: ["gpio-basics"],
  },
  "2 cm–4 m · 40 kHz · 5 V",
  { kind: "module", width: 45, height: 20, label: "HC-SR04, transducers toward you", art: "hc-sr04", headerEdge: "bottom", pins: ["vcc", "trig", "echo", "gnd"] },
);

export const mq2: PartEntry = part(
  {
    id: "mq-2",
    name: "MQ-2 gas sensor",
    category: "sensor",
    variant: "MQ-2 on the common 4-pin comparator module (LM393, potentiometer, VCC / GND / DO / AO). The bare 6-pin sensor (H, A, B pairs) is described in the notes.",
    summary: "A heated tin-dioxide (SnO₂) sensor whose resistance falls in flammable gas and smoke (LPG, propane, methane, hydrogen).",
    principle: [
      "A heater keeps a tin-dioxide film at a few hundred °C. In clean air, adsorbed oxygen traps electrons and the film's resistance Rs is high; reducing gases remove that oxygen and Rs falls.",
      "The bare sensor has a heater (pins H–H, about 33 Ω) and a sensing element between the A and B pin pairs; the sensing element and a load resistor RL form a divider whose output rises with gas concentration.",
      "The module adds RL, an LM393 comparator and a trimmer: AO is the divider voltage, DO switches when it crosses the trimmer threshold.",
      "Concentration is read from the sensitivity curve of Rs/R0 against ppm, where R0 is Rs in a reference gas; readings drift with temperature, humidity and age.",
    ],
    terminals: [
      t("vcc", "VCC", "power", { pin: 1, description: "5 V: the heater needs 5 V ±0.1 V." }),
      t("gnd", "GND", "ground", { pin: 2 }),
      t("do", "DO", "output", { pin: 3, description: "Digital output from the LM393 comparator. Active level (usually low on gas) depends on the module." }),
      t("ao", "AO", "analog", { pin: 4, description: "Analog output: the sensor/load divider voltage, 0 to about VCC." }),
    ],
    typical: [
      typ("rh", "Heater resistance", "resistance", { typ: 33 }, { conditions: "Room temperature", note: "±5 %" }),
      typ("ph", "Heater power", "power", { max: 0.8 }),
      typ("rs", "Sensing resistance Rs", "resistance", { min: 3e3, max: 30e3 }, { conditions: "1000 ppm isobutane (Hanwei test)" }),
      typ("range", "Detection range", "other", { min: 300, max: 10000 }, { unit: "ppm", note: "Combustible gases" }),
      typ("i", "Module supply current", "current", { typ: 150e-3 }, { note: "Mostly heater current" }),
    ],
    recommended: [
      rec("vh", "Heater voltage", "voltage", { min: 4.9, typ: 5.0, max: 5.1 }),
      rec("preheat", "Preheat (burn-in) time", "other", { min: 24 }, { unit: "h", note: "Before first calibration; allow minutes of warm-up at each power-on" }),
      rec("temp", "Ambient temperature", "temperature", { min: -10, max: 50 }, { unit: "°C" }),
    ],
    absoluteMax: [amax("vc", "Loop (circuit) voltage VC", "voltage", { max: 24 }, { conditions: "Bare sensor, DC" })],
    applications: ["Gas-leak and smoke alarms (as a teaching or hobby project)", "Air-quality trend indication"],
    cautions: [
      "Not a certified safety device: do not rely on it to protect life or property.",
      "The heater draws about 150 mA and runs hot: supply it from a source that can deliver it, not from a GPIO.",
      "AO can reach VCC (5 V). On 3.3 V ADCs divide it down first.",
      "Module pin order varies between vendors; read the silkscreen.",
      "Readings depend strongly on temperature, humidity and warm-up; it is not selective between gases.",
    ],
    sources: [
      { title: "MQ-2 Semiconductor Sensor for Combustible Gas technical data", publisher: "Hanwei Electronics", url: "https://www.pololu.com/file/0J309/MQ2.pdf" },
      { title: "LM393 Dual Differential Comparator", publisher: "Texas Instruments", url: "https://www.ti.com/lit/ds/symlink/lm393.pdf" },
    ],
    verify: [
      "Module pin order (VCC/GND/DO/AO is common but not universal) and DO polarity",
      "Rs and sensitivity figures differ between Hanwei and Winsen datasheets",
      "Supply current of your module",
    ],
    tags: ["MQ-2", "gas", "smoke", "LPG", "methane", "SnO2", "sensor", "analog", "comparator", "LM393"],
    related: ["arduino-uno-r3", "op-amp-lm358", "esp32-devkitc-v4"],
  },
  "300–10 000 ppm · 5 V heater",
  { kind: "module", width: 32, height: 22, label: "MQ-2 comparator module", art: "mq-2", headerEdge: "bottom", pins: ["vcc", "gnd", "do", "ao"] },
);

export const neo6m: PartEntry = part(
  {
    id: "neo-6m-gps",
    name: "u-blox NEO-6M GPS module",
    category: "sensor",
    variant: "u-blox NEO-6M receiver on the GY-NEO6MV2 breakout: 4-pin header VCC, RX, TX, GND, with ceramic patch antenna, regulator and backup battery",
    summary: "A 50-channel GPS receiver that outputs NMEA position, time and velocity over a 9600-baud UART.",
    principle: [
      "The receiver correlates the spread-spectrum L1 (1575.42 MHz) signals of GPS satellites with local code replicas to measure the time of flight from each satellite.",
      "With four or more satellites it solves for latitude, longitude, altitude and its own clock error; the 1 PPS output and UTC time are by-products of that solution.",
      "Results stream out as NMEA sentences ($GPGGA, $GPRMC…) on the UART at 9600 baud by default; u-blox UBX binary commands change rate, baud and messages.",
      "A backup battery keeps the almanac and ephemeris so a warm or hot start takes seconds instead of the cold-start ~27 s.",
    ],
    terminals: [
      t("vcc", "VCC", "power", { pin: 1, description: "Module supply; the on-board LDO feeds 3.3 V to the NEO-6M." }),
      t("rx", "RX", "input", { pin: 2, description: "Receiver UART input: connect to the MCU's TX. 3.3 V logic at the NEO-6M." }),
      t("tx", "TX", "output", { pin: 3, description: "Receiver UART output (NMEA, 9600 baud default): connect to the MCU's RX." }),
      t("gnd", "GND", "ground", { pin: 4 }),
    ],
    typical: [
      typ("baud", "Default UART rate", "bitrate", { typ: 9600 }),
      typ("rate", "Navigation update rate", "frequency", { max: 5 }),
      typ("ttff-cold", "Time to first fix, cold start", "time", { typ: 27 }),
      typ("ttff-hot", "Time to first fix, hot start", "time", { typ: 1 }),
      typ("sens-track", "Sensitivity, tracking", "power-dbm", { typ: -161 }),
      typ("sens-cold", "Sensitivity, cold start", "power-dbm", { typ: -147 }),
      typ("acc", "Horizontal position accuracy", "length", { typ: 2.5 }, { note: "CEP, open sky" }),
      typ("i", "Supply current, continuous tracking", "current", { typ: 37e-3 }),
    ],
    recommended: [
      rec("vcc-mod", "Module VCC (GY-NEO6MV2)", "voltage", { min: 3.3, max: 5 }),
      rec("vcc-chip", "NEO-6M supply (VCC)", "voltage", { min: 2.7, typ: 3.0, max: 3.6 }),
      rec("ta", "Operating temperature", "temperature", { min: -40, max: 85 }, { unit: "°C" }),
    ],
    absoluteMax: [amax("vcc-chip", "NEO-6M supply voltage VCC", "voltage", { min: -0.5, max: 3.6 }, { conditions: "At the receiver, not the breakout's VCC pin" })],
    applications: ["Position and speed logging", "Accurate UTC time and 1 PPS for clocks", "Drones, trackers and asset monitoring"],
    cautions: [
      "Needs a view of the sky: indoors it may never get a fix.",
      "The RX pin connects to the NEO-6M's 3.3 V UART; driving it from 5 V logic is outside the chip's rating. Use a divider or level shifter.",
      "Header order on GY-NEO6MV2 clones is usually VCC, RX, TX, GND but read the silkscreen.",
      "Cross the wires: module TX goes to MCU RX.",
    ],
    sources: [
      { title: "NEO-6 u-blox 6 GPS Modules Data Sheet (GPS.G6-HW-09005)", publisher: "u-blox", url: "https://content.u-blox.com/sites/default/files/products/documents/NEO-6_DataSheet_(GPS.G6-HW-09005).pdf" },
      { title: "u-blox 6 Receiver Description incl. Protocol Specification", publisher: "u-blox" },
    ],
    verify: [
      "Breakout header order and whether its RX input is protected (clone boards differ)",
      "Module VCC range (depends on the breakout's regulator)",
      "Supply current and sensitivity figures for the NEO-6M variant (the datasheet tables cover 6G/6Q/6M)",
    ],
    tags: ["GPS", "GNSS", "u-blox", "NEO-6M", "GY-NEO6MV2", "NMEA", "UART", "location", "time"],
    related: ["esp32-devkitc-v4", "arduino-uno-r3", "raspberry-pi-pico"],
    lessons: ["serial-buses"],
  },
  "UART 9600 · 5 Hz · −161 dBm",
  { kind: "module", width: 25, height: 36, label: "GY-NEO6MV2, component side", art: "gps", headerEdge: "bottom", pins: ["vcc", "rx", "tx", "gnd"] },
);

export const ssd1306: PartEntry = part(
  {
    id: "ssd1306-oled",
    name: "SSD1306 OLED 128×64 (I²C)",
    category: "display",
    variant: "0.96\" 128×64 monochrome OLED module, SSD1306 driver, 4-pin I²C header documented as GND, VCC, SCL, SDA",
    summary: "A self-lit 128×64-pixel OLED panel with an SSD1306 controller on a 4-wire I²C module.",
    principle: [
      "Each pixel is an organic LED, so there is no backlight: black pixels draw no power and contrast is very high.",
      "The SSD1306 holds a 1 KB frame buffer (128 × 64 bits, in 8 pages of 8 rows) and scans the panel itself; the host only writes changed bytes.",
      "An on-chip charge pump makes the panel's 7–15 V drive voltage from the logic supply; module regulators let the board run from 3.3 V or 5 V.",
      "On I²C, the 7-bit address is 0x3C (or 0x3D when the address jumper/resistor is moved).",
    ],
    terminals: [
      t("gnd", "GND", "ground", { pin: 1, description: "On some modules this pin is VCC: check the silkscreen." }),
      t("vcc", "VCC", "power", { pin: 2, description: "Module supply. On some modules this pin is GND: check the silkscreen." }),
      t("scl", "SCL", "input", { pin: 3, description: "I²C clock (may be labelled SCK)." }),
      t("sda", "SDA", "bidirectional", { pin: 4, description: "I²C data." }),
    ],
    typical: [
      typ("res", "Resolution", "other", {}, { note: "128 × 64 pixels, monochrome (white, blue or yellow/blue)" }),
      typ("addr", "I²C address (7-bit)", "other", {}, { note: "0x3C default, 0x3D alternate" }),
      typ("fscl", "I²C clock", "frequency", { max: 400e3 }, { note: "Many modules work faster; 400 kHz is the specified fast mode" }),
      typ("i", "Module current", "current", { min: 5e-3, max: 25e-3 }, { note: "Depends on lit pixels and contrast" }),
    ],
    recommended: [
      rec("vcc-mod", "Module supply", "voltage", { min: 3.3, max: 5 }, { note: "With on-board regulator" }),
      rec("vdd", "SSD1306 logic supply VDD", "voltage", { min: 1.65, max: 3.3 }),
      rec("ta", "Operating temperature (SSD1306)", "temperature", { min: -40, max: 85 }, { unit: "°C" }),
    ],
    absoluteMax: [
      amax("vdd", "SSD1306 logic supply VDD", "voltage", { min: -0.3, max: 4 }),
      amax("vcc-panel", "SSD1306 panel supply VCC", "voltage", { min: 0, max: 16 }),
    ],
    applications: ["Status displays for sensors and MCUs", "Menus and small graphics", "Debug readouts"],
    cautions: [
      "Pin order varies: many modules are GND-VCC-SCL-SDA, others VCC-GND-SCL-SDA. Swapping supply and ground can destroy the module. Read the silkscreen.",
      "Most modules have pull-ups to their own supply on SCL/SDA; with a 5 V supply these pull the bus to 5 V, which a 3.3 V MCU may not tolerate.",
      "OLEDs burn in: avoid static high-brightness images for long periods.",
    ],
    sources: [
      { title: "SSD1306 128 x 64 Dot Matrix OLED/PLED Segment/Common Driver with Controller", publisher: "Solomon Systech", url: "https://cdn-shop.adafruit.com/datasheets/SSD1306.pdf" },
    ],
    verify: [
      "Header pin order (GND/VCC swapped between vendors)",
      "Whether the module has a regulator and level-safe pull-ups (5 V operation)",
      "Module current at your content and contrast",
      "SSD1306 absolute maximum ratings against the datasheet revision",
    ],
    tags: ["OLED", "SSD1306", "display", "128x64", "0.96 inch", "I2C", "I²C", "screen", "0x3C"],
    related: ["esp32-devkitc-v4", "arduino-uno-r3", "raspberry-pi-pico"],
    lessons: ["serial-buses"],
  },
  "128×64 · I²C 0x3C · 3.3–5 V",
  { kind: "module", width: 27, height: 27, label: "0.96\" I²C OLED, display side", art: "oled", headerEdge: "top", pins: ["gnd", "vcc", "scl", "sda"] },
);

export const relay: PartEntry = part(
  {
    id: "relay-srd-05vdc",
    name: "Relay (Songle SRD-05VDC-SL-C)",
    category: "electromechanical",
    variant: "Songle SRD-05VDC-SL-C bare relay: 5 V DC coil, 0.36 W (L) sensitivity, sealed, 1 form C (SPDT), 5 pins",
    summary: "An electromagnetic SPDT switch: 5 V across the coil moves a contact rated up to 10 A, isolating the load from the control circuit.",
    principle: [
      "Current through the coil magnetises an iron core that pulls the armature, moving the common (COM) contact from NC (normally closed) to NO (normally open).",
      "The coil is an inductor (about 70 Ω): switching it off produces a large reverse voltage spike that must be clamped with a flyback diode across the coil.",
      "Contact and coil are galvanically isolated, so a 5 V logic circuit can switch a separate mains or high-current circuit.",
      "Once pulled in, the relay holds at a lower voltage than it needs to operate (hysteresis).",
    ],
    terminals: [
      t("coil1", "Coil 1", "passive", { pin: "Coil", description: "Coil terminal (not polarised; with a flyback diode, the diode's cathode goes to the + side)." }),
      t("coil2", "Coil 2", "passive", { pin: "Coil" }),
      t("com", "COM", "passive", { pin: "COM", description: "Common contact." }),
      t("no", "NO", "passive", { pin: "NO", description: "Normally open: connected to COM while the coil is energised." }),
      t("nc", "NC", "passive", { pin: "NC", description: "Normally closed: connected to COM while the coil is off." }),
    ],
    typical: [
      typ("rcoil", "Coil resistance", "resistance", { typ: 70 }, { note: "±10 %" }),
      typ("icoil", "Coil current", "current", { typ: 71.4e-3 }, { conditions: "5 V" }),
      typ("pcoil", "Coil power", "power", { typ: 0.36 }),
      typ("pull-in", "Pull-in (must operate) voltage", "voltage", { max: 3.75 }, { note: "75 % of nominal" }),
      typ("drop-out", "Drop-out (must release) voltage", "voltage", { min: 0.5 }, { note: "10 % of nominal" }),
      typ("t-op", "Operate time", "time", { max: 10e-3 }),
      typ("t-rel", "Release time", "time", { max: 5e-3 }),
    ],
    recommended: [
      rec("vcoil", "Coil voltage", "voltage", { typ: 5 }),
      rec("contact-ac", "Contact load, AC", "other", {}, { note: "10 A at 250 VAC or 125 VAC, resistive" }),
      rec("contact-dc", "Contact load, DC", "other", {}, { note: "10 A at 30 VDC or 28 VDC, resistive" }),
      rec("ta", "Ambient temperature", "temperature", { min: -25, max: 70 }, { unit: "°C" }),
    ],
    absoluteMax: [
      amax("vcoil", "Maximum continuous coil voltage", "voltage", { max: 6 }, { note: "120 % of nominal (some datasheet revisions state 130 %)" }),
      amax("contact", "Maximum switching current", "current", { max: 10 }, { conditions: "Resistive load" }),
      amax("vsw", "Maximum switching voltage", "other", {}, { note: "250 VAC / 110 VDC" }),
    ],
    applications: ["Switching mains lamps and appliances from an MCU (with proper insulation)", "Isolated DC load switching", "Signal routing"],
    cautions: [
      "71 mA is more than a GPIO can supply: drive the coil through a transistor (2N3904 or 2N7000) with a flyback diode (1N4007) across it.",
      "Mains wiring is dangerous: breadboards and hobby relay boards do not provide safe creepage and clearance for 230 V.",
      "Inductive and lamp loads have inrush currents far above their running current; derate the contacts.",
      "Which side of the body carries NO and NC depends on orientation: check the diagram printed on the relay.",
    ],
    sources: [{ title: "SRD Series relay datasheet", publisher: "Ningbo Songle Relay Co.", url: "https://www.circuitbasics.com/wp-content/uploads/2015/11/SRD-05VDC-SL-C-Datasheet.pdf", note: "Mirror of the manufacturer datasheet" }],
    verify: ["Maximum coil voltage (120 % or 130 % of nominal depending on datasheet revision)", "Contact ratings and approvals printed on your relay's top (UL/TÜV values differ)", "Release time"],
    tags: ["relay", "SRD-05VDC-SL-C", "Songle", "SPDT", "coil", "switch", "mains", "electromechanical", "flyback"],
    related: ["diode", "bjt-2n3904", "mosfet-2n7000", "arduino-uno-r3"],
  },
  "5 V coil · 71 mA · 10 A contacts",
  { kind: "relay", label: "Pin side (bottom view)" },
);

export const sg90: PartEntry = part(
  {
    id: "servo-sg90",
    name: "Micro servo (SG90)",
    category: "electromechanical",
    variant: "TowerPro SG90 9 g micro servo, 180° travel, 3-wire lead: brown GND, red V+, orange signal",
    summary: "A small geared DC motor with position feedback: the width of a 50 Hz pulse sets the output shaft angle.",
    principle: [
      "Inside, a DC motor drives the output shaft through a plastic gear train; a potentiometer on the shaft feeds the position back to a control IC.",
      "The controller compares the potentiometer with the width of the incoming pulse and drives the motor until they match: about 1 ms is one end, 1.5 ms centre and 2 ms the other end, repeated every 20 ms (50 Hz).",
      "The exact pulse widths for full travel vary between units; many SG90s need roughly 0.5–2.4 ms to reach both 0° and 180°.",
      "The motor draws hundreds of milliamps when starting or stalled, much more than when holding still.",
    ],
    terminals: [
      t("gnd", "GND (brown)", "ground", { pin: "Brown", description: "Ground; share it with the controller." }),
      t("vplus", "V+ (red)", "power", { pin: "Red", description: "Motor supply, about 4.8–6 V." }),
      t("signal", "Signal (orange)", "input", { pin: "Orange", description: "PWM position command: 50 Hz, about 1–2 ms high." }),
    ],
    typical: [
      typ("torque", "Stall torque", "other", { typ: 1.8 }, { unit: "kg·cm", conditions: "4.8 V" }),
      typ("speed", "Operating speed", "other", { typ: 0.1 }, { unit: "s/60°", conditions: "4.8 V, no load" }),
      typ("deadband", "Dead band width", "time", { typ: 10e-6 }),
      typ("period", "Control period", "time", { typ: 20e-3 }, { note: "50 Hz" }),
      typ("pulse", "Pulse width range", "time", { min: 1e-3, max: 2e-3 }, { note: "Nominal; full 180° travel often needs about 0.5–2.4 ms" }),
      typ("i-stall", "Stall current", "current", { typ: 650e-3 }),
    ],
    recommended: [
      rec("v", "Supply voltage", "voltage", { min: 4.8, max: 6 }),
      rec("signal", "Signal high level", "voltage", { min: 3, max: 5 }, { note: "3.3 V logic usually works" }),
      rec("ta", "Operating temperature", "temperature", { min: 0, max: 55 }, { unit: "°C" }),
    ],
    absoluteMax: [],
    applications: ["Robot joints and pan/tilt mounts", "Model control surfaces", "Latches and small mechanisms"],
    cautions: [
      "Power it from a separate 5 V supply able to deliver at least 1 A per servo; the Arduino's 5 V pin or USB sags and resets the board. Tie the grounds together.",
      "Driving it past its mechanical end stops stalls the motor, heats it and strips the plastic gears.",
      "Wire colours vary on clones (black/red/white or brown/red/yellow): GND is the darkest wire.",
    ],
    sources: [{ title: "SG90 9 g Micro Servo datasheet", publisher: "TowerPro", url: "http://www.towerpro.com.tw/product/sg90-7/", note: "One-page specification sheet" }],
    verify: ["Stall current (not in TowerPro's sheet; measured values vary 500–800 mA)", "Pulse widths for 0° and 180° on your unit", "No absolute maximum ratings are published", "Clones differ from genuine TowerPro parts"],
    tags: ["servo", "SG90", "TowerPro", "micro servo", "PWM", "motor", "actuator", "50 Hz"],
    related: ["arduino-uno-r3", "raspberry-pi-pico", "esp32-devkitc-v4"],
    lessons: ["gpio-basics"],
  },
  "1.8 kg·cm · 4.8–6 V · 50 Hz",
  { kind: "wires", label: "3-wire lead", wires: [{ id: "gnd", colour: "#7a4a2a" }, { id: "vplus", colour: "#d13b3b" }, { id: "signal", colour: "#f0902c" }] },
);

export const MODULES: ReadonlyArray<PartEntry> = [dht11, hcsr04, mq2, neo6m, ssd1306, relay, sg90];

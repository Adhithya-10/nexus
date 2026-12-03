// ESP32-WROOM-32 pinout (Espressif datasheet, module pins 1–38) and the function groups the explorer lights up.

export type Side = "left" | "bottom" | "right";

export type Pin = {
  pad: number;
  name: string; // the short pad name printed in the datasheet
  gpio: number | null;
  side: Side;
  fns: string[];
};

export const PINS: Pin[] = [
  // Left side, top → bottom
  { pad: 1, name: "GND", gpio: null, side: "left", fns: ["Ground"] },
  { pad: 2, name: "3V3", gpio: null, side: "left", fns: ["3.3 V supply input"] },
  { pad: 3, name: "EN", gpio: null, side: "left", fns: ["Chip enable, active high", "Pull low to reset"] },
  { pad: 4, name: "SENSOR_VP", gpio: 36, side: "left", fns: ["GPIO36, input only", "ADC1_CH0", "RTC_GPIO0"] },
  { pad: 5, name: "SENSOR_VN", gpio: 39, side: "left", fns: ["GPIO39, input only", "ADC1_CH3", "RTC_GPIO3"] },
  { pad: 6, name: "IO34", gpio: 34, side: "left", fns: ["GPIO34, input only", "ADC1_CH6", "RTC_GPIO4"] },
  { pad: 7, name: "IO35", gpio: 35, side: "left", fns: ["GPIO35, input only", "ADC1_CH7", "RTC_GPIO5"] },
  { pad: 8, name: "IO32", gpio: 32, side: "left", fns: ["ADC1_CH4", "Touch T9", "32 kHz crystal P"] },
  { pad: 9, name: "IO33", gpio: 33, side: "left", fns: ["ADC1_CH5", "Touch T8", "32 kHz crystal N"] },
  { pad: 10, name: "IO25", gpio: 25, side: "left", fns: ["DAC1", "ADC2_CH8"] },
  { pad: 11, name: "IO26", gpio: 26, side: "left", fns: ["DAC2", "ADC2_CH9"] },
  { pad: 12, name: "IO27", gpio: 27, side: "left", fns: ["ADC2_CH7", "Touch T7"] },
  { pad: 13, name: "IO14", gpio: 14, side: "left", fns: ["ADC2_CH6", "Touch T6", "JTAG MTMS", "HSPI CLK"] },
  { pad: 14, name: "IO12", gpio: 12, side: "left", fns: ["Strapping: flash voltage, keep low at boot", "ADC2_CH5", "Touch T5", "JTAG MTDI", "HSPI MISO"] },
  // Bottom, left → right
  { pad: 15, name: "GND", gpio: null, side: "bottom", fns: ["Ground"] },
  { pad: 16, name: "IO13", gpio: 13, side: "bottom", fns: ["ADC2_CH4", "Touch T4", "JTAG MTCK", "HSPI MOSI"] },
  { pad: 17, name: "SD2", gpio: 9, side: "bottom", fns: ["GPIO9", "Internal flash data 2, do not use"] },
  { pad: 18, name: "SD3", gpio: 10, side: "bottom", fns: ["GPIO10", "Internal flash data 3, do not use"] },
  { pad: 19, name: "CMD", gpio: 11, side: "bottom", fns: ["GPIO11", "Internal flash command, do not use"] },
  { pad: 20, name: "CLK", gpio: 6, side: "bottom", fns: ["GPIO6", "Internal flash clock, do not use"] },
  { pad: 21, name: "SD0", gpio: 7, side: "bottom", fns: ["GPIO7", "Internal flash data 0, do not use"] },
  { pad: 22, name: "SD1", gpio: 8, side: "bottom", fns: ["GPIO8", "Internal flash data 1, do not use"] },
  { pad: 23, name: "IO15", gpio: 15, side: "bottom", fns: ["Strapping: low silences the boot log", "ADC2_CH3", "Touch T3", "JTAG MTDO", "HSPI CS"] },
  { pad: 24, name: "IO2", gpio: 2, side: "bottom", fns: ["Strapping: low or floating to flash", "ADC2_CH2", "Touch T2", "Onboard LED on many dev boards"] },
  // Right side, bottom → top
  { pad: 25, name: "IO0", gpio: 0, side: "right", fns: ["Strapping: low at reset enters the bootloader", "BOOT button", "ADC2_CH1", "Touch T1"] },
  { pad: 26, name: "IO4", gpio: 4, side: "right", fns: ["ADC2_CH0", "Touch T0"] },
  { pad: 27, name: "IO16", gpio: 16, side: "right", fns: ["General-purpose I/O", "UART2 RX on many boards"] },
  { pad: 28, name: "IO17", gpio: 17, side: "right", fns: ["General-purpose I/O", "UART2 TX on many boards"] },
  { pad: 29, name: "IO5", gpio: 5, side: "right", fns: ["VSPI SS (default)", "Strapping: SDIO timing"] },
  { pad: 30, name: "IO18", gpio: 18, side: "right", fns: ["VSPI SCK (default)"] },
  { pad: 31, name: "IO19", gpio: 19, side: "right", fns: ["VSPI MISO (default)"] },
  { pad: 32, name: "NC", gpio: null, side: "right", fns: ["Not connected"] },
  { pad: 33, name: "IO21", gpio: 21, side: "right", fns: ["I²C SDA (Arduino default)"] },
  { pad: 34, name: "RXD0", gpio: 3, side: "right", fns: ["GPIO3", "UART0 RX, used for USB programming"] },
  { pad: 35, name: "TXD0", gpio: 1, side: "right", fns: ["GPIO1", "UART0 TX, prints the boot log"] },
  { pad: 36, name: "IO22", gpio: 22, side: "right", fns: ["I²C SCL (Arduino default)"] },
  { pad: 37, name: "IO23", gpio: 23, side: "right", fns: ["VSPI MOSI (default)"] },
  { pad: 38, name: "GND", gpio: null, side: "right", fns: ["Ground"] },
];

export const pinByPad = (pad: number) => PINS.find((p) => p.pad === pad)!;

const padOf = (gpio: number) => {
  const p = PINS.find((x) => x.gpio === gpio);
  if (!p) throw new Error(`GPIO${gpio} is not on a WROOM-32 pad`);
  return p.pad;
};
const pads = (gpios: number[]) => gpios.map(padOf);
const roles = (map: [number, string][]) => Object.fromEntries(map.map(([g, r]) => [padOf(g), r])) as Record<number, string>;

export type Kind = "hardware" | "software";

export type Group = {
  id: string;
  label: string;
  kind: Kind;
  pads: number[];
  roles?: Record<number, string>; // a pad's role inside this group, e.g. SDA
  note: string;
};

export const GROUPS: Group[] = [
  {
    id: "power",
    label: "Power",
    kind: "hardware",
    pads: [2, 1, 15, 38],
    roles: { 2: "3V3", 1: "GND", 15: "GND", 38: "GND" },
    note: "Feed 3V3 from a regulator good for at least 500 mA: Wi-Fi transmit bursts draw sharp current peaks. Tie every GND pad to ground.",
  },
  {
    id: "control",
    label: "Control",
    kind: "hardware",
    pads: [3, 25],
    roles: { 3: "EN", 25: "BOOT" },
    note: "EN is the chip enable: pull it low to reset, with an RC delay (10 kΩ, 1 µF) at power-up. Holding IO0 low while EN rises starts the serial bootloader for flashing.",
  },
  {
    id: "input",
    label: "Input-only",
    kind: "hardware",
    pads: pads([34, 35, 36, 39]),
    note: "GPIO34–39 have no output driver and no internal pull-ups — use them for sensors and buttons with external resistors.",
  },
  {
    id: "adc1",
    label: "ADC1",
    kind: "hardware",
    pads: pads([36, 39, 34, 35, 32, 33]),
    roles: roles([[36, "CH0"], [39, "CH3"], [32, "CH4"], [33, "CH5"], [34, "CH6"], [35, "CH7"]]),
    note: "ADC1 keeps working with Wi-Fi on, so wire analog sensors here. The 12-bit reading bends near both ends of the range: calibrate, or stay within about 0.15–2.45 V at 11 dB attenuation.",
  },
  {
    id: "adc2",
    label: "ADC2",
    kind: "hardware",
    pads: pads([4, 0, 2, 15, 13, 12, 14, 27, 25, 26]),
    roles: roles([[4, "CH0"], [0, "CH1"], [2, "CH2"], [15, "CH3"], [13, "CH4"], [12, "CH5"], [14, "CH6"], [27, "CH7"], [25, "CH8"], [26, "CH9"]]),
    note: "The Wi-Fi driver takes over ADC2, so analog reads on these pins fail while Wi-Fi is active. They still work as digital I/O at any time.",
  },
  {
    id: "touch",
    label: "Touch",
    kind: "hardware",
    pads: pads([4, 0, 2, 15, 13, 12, 14, 27, 33, 32]),
    roles: roles([[4, "T0"], [0, "T1"], [2, "T2"], [15, "T3"], [13, "T4"], [12, "T5"], [14, "T6"], [27, "T7"], [33, "T8"], [32, "T9"]]),
    note: "Ten capacitive channels sense a finger through a copper pad or a wire, no extra parts needed (touchRead() in Arduino). They can also wake the chip from deep sleep.",
  },
  {
    id: "dac",
    label: "DAC",
    kind: "hardware",
    pads: pads([25, 26]),
    roles: roles([[25, "DAC1"], [26, "DAC2"]]),
    note: "Two 8-bit DACs output a real analog voltage from 0 V to about 3.3 V: enough for simple audio or a bias level, not for driving a load.",
  },
  {
    id: "strapping",
    label: "Strapping",
    kind: "hardware",
    pads: pads([0, 2, 5, 12, 15]),
    note: "Their levels are read at reset: GPIO0 low enters the bootloader, and GPIO12 high selects 1.8 V flash, which stops a WROOM-32 booting. Keep loads off them that pull the wrong way at power-up.",
  },
  {
    id: "flash",
    label: "Flash",
    kind: "hardware",
    pads: pads([9, 10, 11, 6, 7, 8]),
    roles: roles([[9, "SD2"], [10, "SD3"], [11, "CMD"], [6, "CLK"], [7, "SD0"], [8, "SD1"]]),
    note: "GPIO6–11 connect to the module's internal SPI flash. Driving them crashes the chip, so leave these pads unconnected.",
  },
  {
    id: "uart0",
    label: "UART0",
    kind: "software",
    pads: pads([1, 3]),
    roles: roles([[1, "TX"], [3, "RX"]]),
    note: "UART0 runs to the USB-serial bridge on dev boards for flashing and Serial.print(). Keep it free; route your own UART to other pins through the GPIO matrix.",
  },
  {
    id: "i2c",
    label: "I²C",
    kind: "software",
    pads: pads([21, 22]),
    roles: roles([[21, "SDA"], [22, "SCL"]]),
    note: "Wire.begin() uses SDA 21 and SCL 22 by default; Wire.begin(sda, scl) moves the bus to any output-capable pins. Add 4.7 kΩ pull-ups to 3.3 V.",
  },
  {
    id: "spi",
    label: "SPI (VSPI)",
    kind: "software",
    pads: pads([23, 19, 18, 5]),
    roles: roles([[23, "MOSI"], [19, "MISO"], [18, "SCK"], [5, "SS"]]),
    note: "These defaults use the IO_MUX for full speed, up to 80 MHz. Remapped through the GPIO matrix, SPI still works but tops out lower.",
  },
  {
    id: "pwm",
    label: "PWM",
    kind: "software",
    pads: pads([32, 33, 25, 26, 27, 14, 12, 13, 15, 2, 0, 4, 16, 17, 5, 18, 19, 21, 3, 1, 22, 23]),
    note: "The LEDC peripheral's 16 PWM channels route to any output-capable GPIO: LED dimming, servos, buzzers. Frequency and resolution trade off; 5 kHz at 13-bit is a common start.",
  },
];

export const HARDWARE = GROUPS.filter((g) => g.kind === "hardware");
export const SOFTWARE = GROUPS.filter((g) => g.kind === "software");

export const pinTitle = (p: Pin) =>
  p.gpio !== null && p.name !== `IO${p.gpio}` ? `${p.name} · GPIO${p.gpio}` : p.gpio !== null ? `GPIO${p.gpio}` : p.name;

// Geometry of the module, in viewBox units (16 units = 1 mm; the module is 18 × 25.5 mm).
export const MOD = { w: 288, h: 408, pitch: 20.32, sideTop: 124, bottomLeft: 52.56 };

export function padCenter(p: Pin): { x: number; y: number } {
  if (p.side === "left") return { x: 0, y: MOD.sideTop + (p.pad - 1) * MOD.pitch };
  if (p.side === "bottom") return { x: MOD.bottomLeft + (p.pad - 15) * MOD.pitch, y: MOD.h };
  return { x: MOD.w, y: MOD.sideTop + (38 - p.pad) * MOD.pitch };
}

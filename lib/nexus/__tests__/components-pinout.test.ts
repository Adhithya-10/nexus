import assert from "node:assert/strict";
import { test } from "node:test";

import { COMPONENTS, PARTS, getComponent, layoutOf } from "../components/index.ts";
import { ESP32_HEADER_PINS, rp2040Functions } from "../components/boards.ts";
import { PINS as HOMEPAGE_WROOM_PINS } from "../../../components/originkit/ui/component/pins.ts";

test("DIP packages have the right pin count and terminals 1..n", () => {
  const want: Record<string, number> = { "op-amp-lm358": 8, "timer-ne555": 8, "logic-74hc00": 14 };
  for (const [id, n] of Object.entries(want)) {
    const layout = layoutOf(id);
    assert.equal(layout?.kind, "dip", id);
    if (layout?.kind === "dip") assert.equal(layout.pins, n, id);
    const c = getComponent(id)!;
    assert.equal(c.terminals.length, n, id);
    assert.deepEqual(c.terminals.map((t) => t.id).sort((a, b) => Number(a) - Number(b)), Array.from({ length: n }, (_, i) => String(i + 1)));
    for (const t of c.terminals) assert.equal(t.pin, Number(t.id), `${id} pin ${t.id}`);
  }
});

test("well-known DIP pins", () => {
  const name = (id: string, pin: string) => getComponent(id)!.terminals.find((t) => t.id === pin)!.name;
  assert.equal(name("op-amp-lm358", "4"), "GND / V−");
  assert.equal(name("op-amp-lm358", "8"), "V+");
  assert.equal(name("timer-ne555", "3"), "OUT");
  assert.equal(name("timer-ne555", "7"), "DISCH");
  assert.equal(name("logic-74hc00", "7"), "GND");
  assert.equal(name("logic-74hc00", "14"), "VCC");
  assert.equal(name("logic-74hc00", "8"), "3Y");
});

test("TO-92 orders follow the stated manufacturer pinouts (2N3904 E-B-C, 2N7000 S-G-D)", () => {
  const b = layoutOf("bjt-2n3904");
  const m = layoutOf("mosfet-2n7000");
  assert.ok(b?.kind === "to92" && m?.kind === "to92");
  if (b?.kind === "to92") assert.deepEqual(b.pins, ["emitter", "base", "collector"]);
  if (m?.kind === "to92") assert.deepEqual(m.pins, ["source", "gate", "drain"]);
  for (const [id, pins] of [["bjt-2n3904", ["emitter", "base", "collector"]], ["mosfet-2n7000", ["source", "gate", "drain"]]] as const) {
    pins.forEach((p, i) => assert.equal(getComponent(id)!.terminals.find((t) => t.id === p)?.pin, i + 1, `${id} ${p}`));
  }
});

test("every layout pin refers to a real terminal, and every terminal is drawn once", () => {
  for (const { def, layout } of PARTS) {
    const ids = new Set(def.terminals.map((t) => t.id));
    let drawn: string[] = [];
    if (layout.kind === "two-terminal" || layout.kind === "to92") drawn = [...layout.pins];
    else if (layout.kind === "dip") drawn = Array.from({ length: layout.pins }, (_, i) => String(i + 1));
    else if (layout.kind === "board") drawn = layout.headers.flatMap((h) => h.pins.filter((p): p is string => p !== null));
    else if (layout.kind === "module") drawn = [...layout.pins];
    else if (layout.kind === "wires") drawn = layout.wires.map((w) => w.id);
    else if (layout.kind === "relay") drawn = ["coil1", "coil2", "com", "no", "nc"];
    for (const d of drawn) assert.ok(ids.has(d), `${def.id}: layout pin ${d}`);
    assert.equal(new Set(drawn).size, drawn.length, `${def.id}: a pin drawn twice`);
    assert.equal(drawn.length, ids.size, `${def.id}: drawn ${drawn.length} of ${ids.size} terminals`);
  }
});

test("Arduino Uno R3 exposes all header pins", () => {
  const ids = new Set(getComponent("arduino-uno-r3")!.terminals.map((t) => t.id));
  for (let i = 0; i <= 13; i++) assert.ok(ids.has(`D${i}`), `D${i}`);
  for (let i = 0; i <= 5; i++) assert.ok(ids.has(`A${i}`), `A${i}`);
  for (const p of ["IOREF", "RESET", "3V3", "5V", "VIN", "AREF", "SDA", "SCL"]) assert.ok(ids.has(p), p);
});

test("ESP32-DevKitC V4: 38 header pins, 19 per header, each GPIO once, flash and input-only pins flagged", () => {
  const c = getComponent("esp32-devkitc-v4")!;
  assert.equal(c.terminals.length, 38);
  assert.equal(ESP32_HEADER_PINS.filter((p) => p.header === "J2").length, 19);
  assert.equal(ESP32_HEADER_PINS.filter((p) => p.header === "J3").length, 19);
  const gpios = ESP32_HEADER_PINS.map((p) => p.gpio).filter((g): g is number => g !== null);
  assert.equal(new Set(gpios).size, gpios.length);
  assert.match(c.variant ?? "", /38-pin/);
  for (const g of [34, 35, 36, 39]) {
    const t = c.terminals.find((x) => x.id === `GPIO${g}`)!;
    assert.equal(t.kind, "input");
    assert.ok(t.functions?.includes("Input only"));
  }
  for (const g of [6, 7, 8, 9, 10, 11]) assert.match(c.terminals.find((x) => x.id === `GPIO${g}`)!.description ?? "", /flash/i);
  for (const g of [0, 2, 5, 12, 15]) assert.ok(c.terminals.find((x) => x.id === `GPIO${g}`)!.functions!.some((f) => /strapping/i.test(f)), `GPIO${g}`);
  assert.ok(c.cautions?.some((x) => /GPIO6.GPIO11/.test(x)));
  assert.ok(c.cautions?.some((x) => /input only/i.test(x)));
});

test("ESP32 analog channels agree with the homepage's WROOM-32 pad data", () => {
  const c = getComponent("esp32-devkitc-v4")!;
  let compared = 0;
  for (const pad of HOMEPAGE_WROOM_PINS) {
    if (pad.gpio === null) continue;
    const term = c.terminals.find((t) => t.id === `GPIO${pad.gpio}`);
    assert.ok(term, `GPIO${pad.gpio} on the DevKitC headers`);
    for (const fn of pad.fns) {
      const m = /^(ADC\d_CH\d|DAC\d)$/.exec(fn);
      if (m) {
        assert.ok(term.functions?.includes(m[1]), `GPIO${pad.gpio}: ${m[1]}`);
        compared++;
      }
    }
  }
  assert.ok(compared >= 18, `compared ${compared}`);
});

test("Raspberry Pi Pico: 40 pins numbered 1..40 with GP, ADC and power pins", () => {
  const c = getComponent("raspberry-pi-pico")!;
  assert.equal(c.terminals.length, 40);
  assert.deepEqual(c.terminals.map((t) => t.pin), Array.from({ length: 40 }, (_, i) => i + 1));
  const byPin = (n: number) => c.terminals.find((t) => t.pin === n)!;
  assert.equal(byPin(1).id, "GP0");
  assert.equal(byPin(20).id, "GP15");
  assert.equal(byPin(21).id, "GP16");
  assert.equal(byPin(31).id, "GP26");
  assert.equal(byPin(36).id, "3V3_OUT");
  assert.equal(byPin(39).id, "VSYS");
  assert.equal(byPin(40).id, "VBUS");
  assert.equal(c.terminals.filter((t) => t.kind === "ground").length, 8);
  assert.equal(c.terminals.filter((t) => t.id.startsWith("GP")).length, 26);
  assert.ok(c.cautions?.some((x) => /not 5 V tolerant/i.test(x)));
});

test("RP2040 function table spot checks", () => {
  assert.ok(rp2040Functions(0).includes("UART0 TX"));
  assert.ok(rp2040Functions(0).includes("I2C0 SDA"));
  assert.ok(rp2040Functions(4).includes("UART1 TX"));
  assert.ok(rp2040Functions(4).includes("I2C0 SDA"));
  assert.ok(rp2040Functions(5).includes("I2C0 SCL"));
  assert.ok(rp2040Functions(6).includes("I2C1 SDA"));
  assert.ok(rp2040Functions(12).includes("UART0 TX"));
  assert.ok(rp2040Functions(16).includes("SPI0 RX"));
  assert.ok(rp2040Functions(18).includes("SPI0 SCK"));
  assert.ok(rp2040Functions(10).includes("SPI1 SCK"));
  assert.ok(rp2040Functions(26).includes("ADC0"));
  assert.ok(rp2040Functions(28).includes("ADC2"));
  assert.ok(rp2040Functions(15).includes("PWM7 B"));
});

test("modules that vary say which variant and flag their pin order", () => {
  assert.match(getComponent("dht11")!.variant!, /4 pins/);
  assert.match(getComponent("dht11")!.variant!, /3-pin/);
  assert.ok(getComponent("ssd1306-oled")!.verify!.some((v) => /GND\/VCC/.test(v)));
  assert.ok(getComponent("mq-2")!.verify!.some((v) => /pin order/i.test(v)));
  assert.ok(getComponent("hc-sr04")!.cautions!.some((v) => /level-shift/i.test(v)));
  assert.match(getComponent("neo-6m-gps")!.variant!, /GY-NEO6MV2/);
  const sg = getComponent("servo-sg90")!;
  assert.deepEqual(sg.terminals.map((t) => t.pin), ["Brown", "Red", "Orange"]);
  assert.equal(COMPONENTS.length, 21);
});

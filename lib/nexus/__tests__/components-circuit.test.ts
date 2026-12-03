import assert from "node:assert/strict";
import { test } from "node:test";

import { lookup, searchComponents } from "../components/index.ts";
import { validateCircuit, type Circuit } from "../models.ts";

const ledCircuit = (resistorTerminal = "2"): Circuit => ({
  schema: "nexus.circuit",
  version: 1,
  id: "blink",
  name: "LED and resistor",
  instances: [
    { ref: "R1", component: "resistor", params: { resistance: 330 } },
    { ref: "D1", component: "led", params: {} },
    { ref: "U1", component: "arduino-uno-r3", params: {} },
  ],
  nets: [
    { id: "n1", name: "D13", nodes: [{ ref: "U1", terminal: "D13" }, { ref: "R1", terminal: "1" }] },
    { id: "n2", nodes: [{ ref: "R1", terminal: resistorTerminal }, { ref: "D1", terminal: "anode" }] },
    { id: "gnd", name: "GND", nodes: [{ ref: "D1", terminal: "cathode" }, { ref: "U1", terminal: "GND_3" }] },
  ],
  ground: "gnd",
});

test("validateCircuit accepts a valid LED + resistor circuit", () => {
  assert.deepEqual(validateCircuit(ledCircuit(), lookup), []);
});

test("validateCircuit rejects an unknown terminal", () => {
  const errors = validateCircuit(ledCircuit("3"), lookup);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /R1: no terminal "3"/);
});

test("validateCircuit rejects an unknown component", () => {
  const c = ledCircuit();
  const bad: Circuit = { ...c, instances: [...c.instances, { ref: "X1", component: "flux-capacitor", params: {} }] };
  assert.ok(validateCircuit(bad, lookup).some((e) => /unknown component/.test(e)));
});

test("search finds parts by name, part number, tag and pin function", () => {
  assert.equal(searchComponents("555")[0].def.id, "timer-ne555");
  assert.equal(searchComponents("2n7000")[0].def.id, "mosfet-2n7000");
  assert.equal(searchComponents("ultrasonic")[0].def.id, "hc-sr04");
  const sda = searchComponents("sda").map((m) => m.def.id);
  for (const id of ["arduino-uno-r3", "esp32-devkitc-v4", "raspberry-pi-pico", "ssd1306-oled"]) assert.ok(sda.includes(id), id);
  const adc = searchComponents("ADC1_CH6");
  assert.equal(adc.length, 1);
  assert.equal(adc[0].def.id, "esp32-devkitc-v4");
  assert.equal(adc[0].pin?.terminal.id, "GPIO34");
  assert.equal(searchComponents("").length, 21);
  assert.equal(searchComponents("zzzz-nothing").length, 0);
  assert.equal(searchComponents("i²c")[0] !== undefined, true);
});

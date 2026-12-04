// Embedded examples executed on the avr8js ATmega328P core under Node.
//
// Only examples verified here may carry status "executable" (the last test enforces it). Tolerances:
//   timing (blink period, PWM frequency, serial character time)   ±1 % relative
//   PWM duty                                                      ±1 % of full scale (0.01) against the datasheet
//                                                                 value (OCR0x + 1)/256
//   ADC codes, serial bytes                                        exact

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { assemble } from "../embedded/avr-asm.ts";
import { AvrRuntime, UNO_CLOCK_HZ, UNO_PINS, frameCycles } from "../embedded/avr-runtime.ts";
import { EXAMPLES, exampleBundle, exampleFirmware, getExample } from "../embedded/examples.ts";

const within = (actual: number, expected: number, rel: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * rel, `${what}: ${actual} not within ${rel * 100} % of ${expected}`);

function runtimeFor(id: string) {
  const ex = getExample(id)!;
  const fw = exampleFirmware(id);
  return new AvrRuntime(fw.bytes, { parts: ex.parts, sourceMap: fw.sourceMap });
}

/** Runs in small slices and records the exact cycle of each level change of a pin. */
function edges(rt: AvrRuntime, pin: string, count: number, maxCycles: number, slice = 5000): number[] {
  const out: number[] = [];
  let seen = rt.lastEdge(pin);
  let ran = 0;
  while (out.length < count && ran < maxCycles) {
    ran += rt.runCycles(slice);
    const e = rt.lastEdge(pin);
    if (e !== seen) {
      out.push(e);
      seen = e;
    }
  }
  return out;
}

const VERIFIED = new Set<string>();

describe("Arduino Uno pin map (from the board data)", () => {
  test("D0–D13 and A0–A5 map to the ATmega328P ports", () => {
    assert.equal(UNO_PINS.length, 20);
    const by = (n: string) => UNO_PINS.find((p) => p.name === n)!;
    assert.deepEqual([by("D0").port, by("D0").bit], ["D", 0]);
    assert.deepEqual([by("D8").port, by("D8").bit], ["B", 0]);
    assert.deepEqual([by("D13").port, by("D13").bit], ["B", 5]);
    assert.deepEqual([by("A0").port, by("A0").bit, by("A0").adc], ["C", 0, 0]);
    assert.deepEqual([by("A5").port, by("A5").bit, by("A5").adc], ["C", 5, 5]);
    assert.equal(by("D6").pwm, "OC0A");
    assert.equal(by("D5").pwm, "OC0B");
    assert.equal(by("D9").pwm, "OC1A");
    assert.equal(by("D3").pwm, "OC2B");
  });
});

describe("bundled examples on avr8js", () => {
  test("blink: D13 toggles every 8 000 011 cycles (500 ms at 16 MHz)", () => {
    const rt = runtimeFor("uno-blink");
    const e = edges(rt, "D13", 5, 50_000_000);
    assert.equal(e.length, 5, "expected five edges in 3 s of emulated time");
    for (let i = 1; i < e.length; i++) within(e[i] - e[i - 1], 8_000_011, 0.01, `half period ${i}`);
    within((e[4] - e[0]) / 2, 16_000_022, 0.01, "full period");
    // The cycle-counted loop is exact in avr8js (the slice size only limits when we look, not the stamp).
    assert.equal(e[2] - e[1], 8_000_011);
    assert.equal(rt.pin("D13").mode, "output");
    VERIFIED.add("uno-blink");
  });

  test("timer blink: Timer1 CTC interrupt toggles D13 every 8 000 000 cycles", () => {
    const rt = runtimeFor("uno-timer-blink");
    const e = edges(rt, "D13", 4, 40_000_000);
    assert.equal(e.length, 4);
    for (let i = 1; i < e.length; i++) within(e[i] - e[i - 1], 8_000_000, 0.01, `toggle interval ${i}`);
    within(e[0], 8_000_000, 0.01, "first toggle (first compare match)");
    VERIFIED.add("uno-timer-blink");
  });

  test("button: D2 with pull-up reads 1 released / 0 pressed, and D13 follows", () => {
    const rt = runtimeFor("uno-button");
    rt.runCycles(10_000);
    assert.equal(rt.pin("D2").mode, "input-pullup");
    assert.equal(rt.pin("D2").drive, "pull-up");
    assert.equal(rt.pin("D2").level, 1);
    assert.equal(rt.pin("D13").level, 0);
    assert.equal(rt.led("L").on, false);
    rt.setButton("btn", true);
    rt.runCycles(100);
    assert.equal(rt.pin("D2").level, 0);
    assert.equal(rt.pin("D2").drive, "button");
    assert.equal(rt.pin("D13").level, 1);
    assert.equal(rt.led("L").on, true);
    rt.setButton("btn", false);
    rt.runCycles(100);
    assert.equal(rt.pin("D2").level, 1);
    assert.equal(rt.pin("D13").level, 0);
    assert.deepEqual(rt.diagnostics(), []);
    VERIFIED.add("uno-button");
  });

  test("PWM: Timer0 fast PWM duty on D6/D5 and 976.56 Hz", () => {
    const rt = runtimeFor("uno-pwm");
    rt.runCycles(UNO_CLOCK_HZ / 10);
    const d6 = rt.pin("D6");
    const d5 = rt.pin("D5");
    assert.equal(d6.timerDriven, true);
    assert.ok(Math.abs(d6.duty! - 65 / 256) <= 0.01, `D6 duty ${d6.duty}`);
    assert.ok(Math.abs(d5.duty! - 192 / 256) <= 0.01, `D5 duty ${d5.duty}`);
    within(d6.frequency!, UNO_CLOCK_HZ / 64 / 256, 0.01, "D6 frequency");
    within(d5.frequency!, UNO_CLOCK_HZ / 64 / 256, 0.01, "D5 frequency");
    // Documented avr8js 0.21.1 deviation: pulses end one timer count early (OCR0x/256 instead of (OCR0x+1)/256).
    assert.ok(Math.abs(d6.duty! - 64 / 256) < 1e-3, `avr8js model changed: D6 duty ${d6.duty}`);
    within(rt.led("led2").duty / rt.led("led1").duty, 191 / 64, 0.01, "brightness ratio");
    VERIFIED.add("uno-pwm");
  });

  test("dimmer: ADC reads the potentiometer and sets the D6 PWM duty", () => {
    const rt = runtimeFor("uno-dimmer");
    for (const [volts, code] of [
      [1.0, 204],
      [2.5, 512],
      [4.0, 819],
    ] as const) {
      rt.setPot("pot", volts);
      rt.runCycles(UNO_CLOCK_HZ / 20);
      assert.equal(rt.adcResult(), code, `ADC at ${volts} V`);
      assert.equal(rt.peek(0x47), code >> 2, `OCR0A at ${volts} V`);
      const d = rt.pin("D6").duty!;
      assert.ok(Math.abs(d - ((code >> 2) + 1) / 256) <= 0.01, `duty ${d} at ${volts} V`);
    }
    rt.setPot("pot", 0);
    rt.runCycles(UNO_CLOCK_HZ / 20);
    assert.equal(rt.adcResult(), 0);
    assert.equal(rt.pin("D6").duty, 0);
    assert.equal(rt.pin("D6").timerDriven, false);
    rt.setPot("pot", 5);
    rt.runCycles(UNO_CLOCK_HZ / 20);
    assert.equal(rt.adcResult(), 1023);
    assert.equal(rt.pin("D6").duty, 1);
    VERIFIED.add("uno-dimmer");
  });

  test("serial: exact bytes at 9615 baud, then echo", () => {
    const rt = runtimeFor("uno-serial");
    rt.runCycles(400_000);
    assert.equal(rt.serialText(), "Hello, NEXUS\r\n");
    assert.deepEqual(rt.serialConfig(), { baud: 9615, ubrr: 103, doubleSpeed: false, frame: "8N1" });
    const b = rt.serialBytes;
    for (let i = 1; i < b.length; i++) within(b[i].cycle - b[i - 1].cycle, 16_640, 0.01, `byte ${i} spacing`);
    const before = rt.serialTotal;
    const t0 = rt.state().cycles;
    rt.sendSerial("Hi!");
    rt.runCycles(4 * 16_640 + 2_000);
    assert.equal(rt.serialText(), "Hello, NEXUS\r\nHi!");
    assert.equal(rt.serialTotal - before, 3);
    // Received bytes arrive one character time apart, so the third echo can't leave before 3 character times.
    assert.ok(rt.serialBytes.at(-1)!.cycle - t0 >= 3 * 16_640, "echo faster than the line rate");
    VERIFIED.add("uno-serial");
  });
});

describe("runtime behaviour", () => {
  const prog = (src: string) => {
    const r = assemble(src);
    assert.equal(r.ok, true, r.errors.map((e) => `${e.line}: ${e.message}`).join("; "));
    return r.bytes;
  };

  test("step executes one instruction and counts its cycles; reset restarts", () => {
    const rt = runtimeFor("uno-blink");
    assert.equal(rt.state().pc, 0);
    assert.equal(rt.step(), 1); // ldi
    assert.equal(rt.state().pc, 1);
    assert.match(rt.state().source?.text ?? "", /out\s+SPL/);
    rt.runCycles(1000);
    assert.ok(rt.state().cycles >= 1001);
    rt.reset();
    assert.equal(rt.state().cycles, 0);
    assert.equal(rt.state().pc, 0);
  });

  test("running off the end of the program is reported", () => {
    const rt = new AvrRuntime(prog("nop\nnop"));
    rt.runCycles(100);
    assert.ok(rt.diagnostics().some((d) => d.code === "pc-outside" && d.severity === "error"));
  });

  test("floating input and short circuit are diagnosed", () => {
    const floating = new AvrRuntime(prog(".equ DDRD = 0x0A\ncbi DDRD, 2\nl: rjmp l"), { parts: [{ kind: "button", id: "b", pin: "D2", label: "S1", pressed: false }] });
    floating.runCycles(100);
    assert.equal(floating.pin("D2").drive, "floating");
    assert.ok(floating.diagnostics().some((d) => d.code === "float-button-b"));
    const short = new AvrRuntime(prog(".equ DDRD = 0x0A\n.equ PORTD = 0x0B\nsbi DDRD, 2\nsbi PORTD, 2\nl: rjmp l"), { parts: [{ kind: "button", id: "b", pin: "D2", label: "S1", pressed: true }] });
    short.runCycles(100);
    assert.ok(short.diagnostics().some((d) => d.code === "short-button-b" && d.severity === "error"));
  });

  test("serial input waits while the receiver is disabled", () => {
    const rt = new AvrRuntime(prog("l: rjmp l"));
    rt.sendSerial("x");
    rt.runCycles(1000);
    assert.equal(rt.serialPending, 1);
    assert.ok(rt.diagnostics().some((d) => d.code === "rx-disabled"));
  });

  test("pacing: real time asks for elapsed × 16 MHz, capped; budgeted runs stop on time", () => {
    assert.equal(frameCycles(16, "realtime"), 256_000);
    assert.equal(frameCycles(1000, "realtime"), 1_600_000); // capped at 100 ms
    assert.equal(frameCycles(-5, "realtime"), 0);
    assert.equal(frameCycles(16, "max"), Number.POSITIVE_INFINITY);
    const rt = runtimeFor("uno-blink");
    let t = 0;
    const ran = rt.runForBudget(10, 10_000_000, () => (t += 4)); // each clock read advances 4 ms
    assert.ok(ran >= 40_000 && ran < 10_000_000, `ran ${ran}`);
  });
});

describe("example catalogue", () => {
  test("every Uno example assembles into a bundle with firmware.hex; others are source only", () => {
    for (const ex of EXAMPLES) {
      const b = exampleBundle(ex.id);
      assert.equal(b.board, ex.board);
      assert.ok(b.files.some((f) => f.kind === "note"));
      if (ex.board === "arduino-uno-r3") {
        assert.ok(ex.asm, `${ex.id} has assembly`);
        assert.ok(b.files.some((f) => f.path === "firmware.hex" && f.kind === "hex"));
        assert.match(ex.sketch, /reference source/i, `${ex.id} sketch is labelled reference source`);
      } else {
        assert.equal(ex.status, "source-only", `${ex.id} must be source only (no emulator)`);
        assert.equal(b.files.some((f) => f.kind === "hex"), false);
      }
    }
  });

  test("only examples verified above are labelled executable", () => {
    const executable = EXAMPLES.filter((e) => e.status === "executable").map((e) => e.id);
    assert.ok(executable.length > 0);
    for (const id of executable) assert.ok(VERIFIED.has(id), `${id} is labelled executable but no test verified it`);
  });
});

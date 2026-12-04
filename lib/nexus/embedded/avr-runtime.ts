// ATmega328P (Arduino Uno) runtime on the avr8js CPU core: ports B/C/D, Timer0/1/2, USART0 and the ADC, run in
// cycle-counted slices. Nothing here touches the DOM or animation frames: callers decide when to run (runCycles,
// step, runForBudget) and read pin states, measured PWM duty, serial bytes and diagnostics afterwards.
//
// Everything reported comes from the emulated chip: a pin is high only because the program drove it high (or a
// virtual part / pull-up did), duty is measured from timestamped pin edges in CPU cycles, and serial bytes are those
// the firmware wrote to UDR0.

import {
  AVRADC,
  AVRIOPort,
  AVRTimer,
  AVRUSART,
  CPU,
  adcConfig,
  avrInstruction,
  portBConfig,
  portCConfig,
  portDConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  usart0Config,
} from "avr8js";

import { unoR3 } from "../components/boards.ts";
import type { AsmLine } from "./avr-asm.ts";

export const UNO_CLOCK_HZ = 16_000_000;
const FLASH_WORDS = 0x4000; // 32 KB
const SRAM_BYTES = 2048;

// ---------- Pin map (from the board data: each Uno header pin lists its ATmega328P port bit, e.g. "PB5") ----------

export type PortName = "B" | "C" | "D";
export type UnoPin = {
  /** Arduino name: D0–D13, A0–A5. */
  readonly name: string;
  readonly port: PortName;
  readonly bit: number;
  /** ADC channel for A0–A5. */
  readonly adc?: number;
  /** Hardware PWM output (timer compare unit), when the pin has one. */
  readonly pwm?: string;
  readonly functions: ReadonlyArray<string>;
};

export const UNO_PINS: ReadonlyArray<UnoPin> = unoR3.def.terminals.flatMap((t): UnoPin[] => {
  if (!/^(D\d+|A\d)$/.test(t.id)) return [];
  const fns = t.functions ?? [];
  const pb = fns.map((f) => f.match(/^P([BCD])(\d)$/)).find(Boolean);
  if (!pb) return [];
  const adc = fns.map((f) => f.match(/^ADC(\d)$/)).find(Boolean);
  const pwm = fns.map((f) => f.match(/PWM \((OC\d[AB])/)).find(Boolean);
  return [{ name: t.id, port: pb[1] as PortName, bit: Number(pb[2]), adc: adc ? Number(adc[1]) : undefined, pwm: pwm?.[1], functions: fns }];
});

const PIN_BY_NAME = new Map(UNO_PINS.map((p) => [p.name, p]));
const PORT_INDEX: Record<PortName, number> = { B: 0, C: 1, D: 2 };
const PORT_CFG = [portBConfig, portCConfig, portDConfig];
const pinKey = (port: PortName, bit: number) => PORT_INDEX[port] * 8 + bit;

export function unoPin(name: string): UnoPin {
  const p = PIN_BY_NAME.get(name);
  if (!p) throw new Error(`Unknown Arduino Uno pin "${name}" (use D0–D13 or A0–A5)`);
  return p;
}

// ---------- Virtual parts ----------

/** Parts wired to the board. A button connects its pin to GND while pressed; a potentiometer sets an analog pin's voltage. */
export type VirtualPart =
  | { readonly kind: "led"; readonly id: string; readonly pin: string; readonly label: string; readonly colour?: string }
  | { readonly kind: "button"; readonly id: string; readonly pin: string; readonly label: string; readonly pressed: boolean }
  | { readonly kind: "pot"; readonly id: string; readonly pin: string; readonly label: string; readonly volts: number };

export type PinMode = "output" | "input" | "input-pullup";
export type PinDrive = "mcu" | "button" | "analog" | "pull-up" | "floating";

export type PinSnapshot = {
  readonly name: string;
  readonly port: PortName;
  readonly bit: number;
  readonly mode: PinMode;
  readonly level: 0 | 1;
  /** What sets the level: the MCU's output driver, a virtual part, the internal pull-up, or nothing. */
  readonly drive: PinDrive;
  /** Fraction of time high (0–1) over the whole periods of the last measurement window (or the whole window when
   *  there were fewer than two rising edges); null before a window completes. */
  readonly duty: number | null;
  /** Frequency from the whole periods of the last window; null with fewer than two rising edges. */
  readonly frequency: number | null;
  /** Rising edges in the last window. */
  readonly rises: number;
  /** A timer compare unit currently drives this pin (hardware PWM). */
  readonly timerDriven: boolean;
};

export type RuntimeDiagnostic = { readonly severity: "error" | "warning" | "info"; readonly code: string; readonly message: string };

export type SerialByte = { readonly value: number; readonly cycle: number };

export type RuntimeOptions = {
  readonly parts?: ReadonlyArray<VirtualPart>;
  /** Measurement window for duty/frequency, in CPU cycles (default 1/50 s). */
  readonly windowCycles?: number;
  /** Address → source line map from the assembler, for stepping through bundled examples. */
  readonly sourceMap?: ReadonlyArray<AsmLine>;
};

type PinStat = {
  level: 0 | 1;
  lastChange: number;
  /** Cycles spent high since boot, up to lastChange. */
  cum: number;
  winCum: number;
  rises: number;
  firstRise: number;
  firstCum: number;
  lastRise: number;
  lastCum: number;
  outDuty: number | null;
  outFreq: number | null;
  outRises: number;
};

const newStat = (): PinStat => ({ level: 0, lastChange: 0, cum: 0, winCum: 0, rises: 0, firstRise: 0, firstCum: 0, lastRise: 0, lastCum: 0, outDuty: null, outFreq: null, outRises: 0 });

const SREG = 0x5f;
const SPL = 0x5d;

/** An ATmega328P at 16 MHz running a flash image. */
export class AvrRuntime {
  readonly clockHz = UNO_CLOCK_HZ;
  readonly program: Uint8Array;
  readonly programWords: number;
  private cpu!: CPU;
  private ports!: AVRIOPort[];
  private timers!: AVRTimer[];
  private usart!: AVRUSART;
  private adc!: AVRADC;
  private parts: VirtualPart[];
  private stats: PinStat[] = [];
  private ext: (0 | 1 | null)[] = [];
  private windowStart = 0;
  private readonly windowCycles: number;
  private serial: SerialByte[] = [];
  private serialCount = 0;
  private rxQueue: number[] = [];
  private instructions = 0;
  private flags = new Map<string, RuntimeDiagnostic>();
  private readonly sourceMap: ReadonlyArray<AsmLine>;

  constructor(program: Uint8Array, options: RuntimeOptions = {}) {
    if (program.length > FLASH_WORDS * 2) throw new Error(`Program is ${program.length} bytes; the ATmega328P has ${FLASH_WORDS * 2} bytes of flash.`);
    this.program = program;
    this.programWords = Math.ceil(program.length / 2);
    this.parts = [...(options.parts ?? [])];
    this.windowCycles = options.windowCycles ?? UNO_CLOCK_HZ / 50;
    this.sourceMap = options.sourceMap ?? [];
    this.boot();
  }

  private boot() {
    const flash = new Uint16Array(FLASH_WORDS).fill(0xffff);
    for (let i = 0; i < this.program.length; i += 2) flash[i >> 1] = this.program[i] | ((this.program[i + 1] ?? 0xff) << 8);
    this.cpu = new CPU(flash, SRAM_BYTES);
    this.ports = PORT_CFG.map((cfg) => new AVRIOPort(this.cpu, cfg));
    this.timers = [timer0Config, timer1Config, timer2Config].map((cfg) => new AVRTimer(this.cpu, cfg));
    this.usart = new AVRUSART(this.cpu, usart0Config, UNO_CLOCK_HZ);
    this.adc = new AVRADC(this.cpu, adcConfig);
    this.adc.avcc = 5;
    this.adc.aref = 5;
    this.stats = Array.from({ length: 24 }, newStat);
    this.ext = new Array(24).fill(null);
    this.windowStart = 0;
    this.rxQueue = [];
    this.instructions = 0;
    this.flags.clear();
    this.usart.onByteTransmit = (value) => {
      this.serialCount++;
      this.serial.push({ value, cycle: this.cpu.cycles });
      if (this.serial.length > 20000) this.serial.splice(0, this.serial.length - 16000);
    };
    this.ports.forEach((port, pi) => {
      port.addListener((value) => this.onPortWrite(pi, value));
    });
    this.applyParts();
  }

  // ---------- Pins and parts ----------

  private onPortWrite(pi: number, value: number) {
    const ddr = this.cpu.data[PORT_CFG[pi].DDR];
    const now = this.cpu.cycles;
    for (let bit = 0; bit < 8; bit++) {
      const k = pi * 8 + bit;
      if (ddr & (1 << bit)) this.setLevel(k, (value >> bit) & 1 ? 1 : 0, now);
    }
    this.resolveInputs(pi);
  }

  private setLevel(k: number, level: 0 | 1, now: number) {
    const s = this.stats[k];
    if (s.level === level) return;
    if (s.level) s.cum += now - s.lastChange;
    else {
      // Rising edge: remember where whole periods start and end, so duty and frequency use complete periods.
      if (s.rises === 0) {
        s.firstRise = now;
        s.firstCum = s.cum;
      }
      s.rises++;
      s.lastRise = now;
      s.lastCum = s.cum;
    }
    s.level = level;
    s.lastChange = now;
  }

  /** Applies virtual parts and pull-ups to every input pin of one port (or all ports). */
  private resolveInputs(only?: number) {
    for (let pi = 0; pi < 3; pi++) {
      if (only !== undefined && pi !== only) continue;
      const { DDR, PORT } = PORT_CFG[pi];
      const ddr = this.cpu.data[DDR];
      const port = this.cpu.data[PORT];
      for (let bit = 0; bit < 8; bit++) {
        const k = pi * 8 + bit;
        if (ddr & (1 << bit)) continue;
        const ext = this.ext[k];
        const level: 0 | 1 = ext !== null ? ext : port & (1 << bit) ? 1 : 0;
        this.ports[pi].setPin(bit, level === 1);
        this.setLevel(k, level, this.cpu.cycles);
      }
    }
  }

  private applyParts() {
    this.ext.fill(null);
    for (const p of this.parts) {
      const pin = unoPin(p.pin);
      const k = pinKey(pin.port, pin.bit);
      if (p.kind === "button" && p.pressed) this.ext[k] = 0;
      if (p.kind === "pot") {
        if (pin.adc === undefined) throw new Error(`${p.label}: ${p.pin} has no ADC channel`);
        const v = Math.min(5, Math.max(0, p.volts));
        this.adc.channelValues[pin.adc] = v;
        // Digital reads of an analog pin: ATmega328P VIL ≤ 0.3·VCC, VIH ≥ 0.6·VCC; between is undefined, read here as below 2.5 V → 0.
        this.ext[k] = v >= 2.5 ? 1 : 0;
      }
    }
    this.resolveInputs();
  }

  /** Replaces the wired parts (e.g. after the user presses a button or turns a potentiometer). */
  setParts(parts: ReadonlyArray<VirtualPart>) {
    this.parts = [...parts];
    this.applyParts();
  }

  /** Presses or releases a button part. */
  setButton(id: string, pressed: boolean) {
    this.setParts(this.parts.map((p) => (p.id === id && p.kind === "button" ? { ...p, pressed } : p)));
  }

  /** Sets a potentiometer part's wiper voltage (0–5 V). */
  setPot(id: string, volts: number) {
    this.setParts(this.parts.map((p) => (p.id === id && p.kind === "pot" ? { ...p, volts } : p)));
  }

  get wiredParts(): ReadonlyArray<VirtualPart> {
    return this.parts;
  }

  pin(name: string): PinSnapshot {
    const p = unoPin(name);
    const pi = PORT_INDEX[p.port];
    const k = pi * 8 + p.bit;
    const cfg = PORT_CFG[pi];
    const ddr = this.cpu.data[cfg.DDR] & (1 << p.bit);
    const pull = this.cpu.data[cfg.PORT] & (1 << p.bit);
    const s = this.stats[k];
    const mode: PinMode = ddr ? "output" : pull ? "input-pullup" : "input";
    const drive: PinDrive = ddr ? "mcu" : this.ext[k] !== null ? (this.parts.some((x) => x.kind === "pot" && x.pin === name) ? "analog" : "button") : pull ? "pull-up" : "floating";
    const level: 0 | 1 = ddr ? s.level : ((this.cpu.data[cfg.PIN] >> p.bit) & 1) as 0 | 1;
    return {
      name: p.name,
      port: p.port,
      bit: p.bit,
      mode,
      level,
      drive,
      duty: s.outDuty,
      frequency: s.outFreq,
      rises: s.outRises,
      timerDriven: !!ddr && this.timerOwns(p),
    };
  }

  /** CPU cycle of the pin's most recent level change (0 if it never changed). */
  lastEdge(name: string): number {
    const p = unoPin(name);
    return this.stats[pinKey(p.port, p.bit)].lastChange;
  }

  pins(): PinSnapshot[] {
    return UNO_PINS.map((p) => this.pin(p.name));
  }

  private timerOwns(p: UnoPin): boolean {
    // COMnx1 set in TCCRnA → the compare unit drives the pin.
    const m: Record<string, [number, number]> = { OC0A: [0x44, 0x80], OC0B: [0x44, 0x20], OC1A: [0x80, 0x80], OC1B: [0x80, 0x20], OC2A: [0xb0, 0x80], OC2B: [0xb0, 0x20] };
    const e = p.pwm ? m[p.pwm] : undefined;
    return !!e && (this.cpu.data[e[0]] & e[1]) !== 0;
  }

  /** Brightness of an LED part: the measured duty of its pin (an LED follows PWM on average). */
  led(id: string): { on: boolean; duty: number } {
    const part = this.parts.find((p) => p.id === id && p.kind === "led");
    if (!part) throw new Error(`No LED "${id}"`);
    const s = this.pin(part.pin);
    const lit = s.mode === "output" && s.level === 1;
    return { on: lit, duty: s.mode !== "output" ? 0 : (s.duty ?? (lit ? 1 : 0)) };
  }

  // ---------- Execution ----------

  private rollWindow() {
    const now = this.cpu.cycles;
    const len = now - this.windowStart;
    if (len <= 0) return;
    for (const s of this.stats) {
      const cumNow = s.cum + (s.level ? now - s.lastChange : 0);
      if (s.rises >= 2 && s.lastRise > s.firstRise) {
        // Whole periods between the first and last rising edge of the window.
        s.outDuty = (s.lastCum - s.firstCum) / (s.lastRise - s.firstRise);
        s.outFreq = ((s.rises - 1) * this.clockHz) / (s.lastRise - s.firstRise);
      } else {
        s.outDuty = (cumNow - s.winCum) / len;
        s.outFreq = null;
      }
      s.outRises = s.rises;
      s.winCum = cumNow;
      s.rises = 0;
    }
    this.windowStart = now;
  }

  /** Runs at least `n` CPU cycles (it stops on an instruction boundary). Returns the cycles actually run. */
  runCycles(n: number): number {
    const cpu = this.cpu;
    const start = cpu.cycles;
    const target = start + Math.max(0, Math.floor(n));
    const words = this.programWords;
    let outside = false;
    while (cpu.cycles < target) {
      let stop = Math.min(target, this.windowStart + this.windowCycles);
      if (this.rxQueue.length) stop = Math.min(stop, cpu.cycles + 512);
      let count = 0;
      while (cpu.cycles < stop) {
        avrInstruction(cpu);
        cpu.tick();
        count++;
        if (cpu.pc >= words) outside = true;
      }
      this.instructions += count;
      if (cpu.cycles - this.windowStart >= this.windowCycles) this.rollWindow();
      this.feedSerial();
    }
    if (outside) this.flag("error", "pc-outside", `The program counter ran past the end of the loaded program (${words * 2} bytes) into erased flash (0xFFFF). Real firmware ends in a loop; check the last instructions.`);
    this.checkWiring();
    return cpu.cycles - start;
  }

  /** Executes one instruction (and any interrupt it makes pending). */
  step(): number {
    const before = this.cpu.cycles;
    avrInstruction(this.cpu);
    this.cpu.tick();
    this.instructions++;
    this.feedSerial();
    this.checkWiring();
    return this.cpu.cycles - before;
  }

  /** Runs until `budgetMs` of host time has passed or `maxCycles` have run; returns cycles run. */
  runForBudget(budgetMs: number, maxCycles: number, now: () => number = () => performance.now()): number {
    const t0 = now();
    let done = 0;
    const chunk = 40_000;
    while (done < maxCycles && now() - t0 < budgetMs) done += this.runCycles(Math.min(chunk, maxCycles - done));
    return done;
  }

  /** Restarts the chip: CPU, peripherals and measurements are cleared; wired parts and the serial log stay. */
  reset() {
    this.boot();
  }

  // ---------- Serial ----------

  /** Bytes the firmware has transmitted (most recent 16 000–20 000 kept). */
  get serialBytes(): ReadonlyArray<SerialByte> {
    return this.serial;
  }

  /** Total bytes transmitted since construction (survives trimming of serialBytes). */
  get serialTotal(): number {
    return this.serialCount;
  }

  clearSerial() {
    this.serial = [];
  }

  serialText(): string {
    return String.fromCharCode(...this.serial.map((b) => b.value));
  }

  /** Queues bytes for the firmware's receiver; they arrive one per character time at the configured baud. */
  sendSerial(data: string | ArrayLike<number>) {
    const bytes = typeof data === "string" ? Array.from(data, (c) => c.charCodeAt(0) & 0xff) : Array.from(data);
    this.rxQueue.push(...bytes);
    this.feedSerial();
  }

  get serialPending(): number {
    return this.rxQueue.length;
  }

  private feedSerial() {
    if (!this.rxQueue.length) return;
    if (!this.usart.rxEnable) {
      this.flag("warning", "rx-disabled", "Serial input is waiting: the firmware has not enabled the USART receiver (RXEN0), so the bytes cannot arrive.");
      return;
    }
    this.flags.delete("rx-disabled");
    if (!this.usart.rxBusy) this.usart.writeByte(this.rxQueue.shift()!);
  }

  /** The USART's configuration as the firmware set it, or null while the transmitter is off. */
  serialConfig(): { baud: number; ubrr: number; doubleSpeed: boolean; frame: string } | null {
    if (!this.usart.txEnable && !this.usart.rxEnable) return null;
    const d = this.cpu.data;
    const ubrr = (d[usart0Config.UBRRH] << 8) | d[usart0Config.UBRRL];
    const parity = this.usart.parityEnabled ? (this.usart.parityOdd ? "O" : "E") : "N";
    return { baud: this.usart.baudRate, ubrr, doubleSpeed: (d[usart0Config.UCSRA] & 2) !== 0, frame: `${this.usart.bitsPerChar}${parity}${this.usart.stopBits}` };
  }

  // ---------- State ----------

  state() {
    const d = this.cpu.data;
    const pc = this.cpu.pc;
    return {
      cycles: this.cpu.cycles,
      seconds: this.cpu.cycles / this.clockHz,
      instructions: this.instructions,
      pc,
      opcode: this.cpu.progMem[pc] ?? 0xffff,
      sp: d[SPL] | (d[SPL + 1] << 8),
      sreg: d[SREG],
      interruptsEnabled: (d[SREG] & 0x80) !== 0,
      source: this.sourceAt(pc),
    };
  }

  /** The assembly source line at a word address, when a source map was given. */
  sourceAt(pc: number): AsmLine | null {
    for (const l of this.sourceMap) if (pc >= l.address && pc < l.address + l.words) return l;
    return null;
  }

  /** Reads a data-space byte (registers, I/O, SRAM), e.g. 0x7C for ADMUX. */
  peek(addr: number): number {
    return this.cpu.data[addr];
  }

  /** The 10-bit ADC result register (ADCL/ADCH), honouring ADLAR. */
  adcResult(): number {
    const d = this.cpu.data;
    const lo = d[adcConfig.ADCL];
    const hi = d[adcConfig.ADCH];
    return d[adcConfig.ADMUX] & 0x20 ? (hi << 2) | (lo >> 6) : (hi << 8) | lo;
  }

  // ---------- Diagnostics ----------

  private flag(severity: RuntimeDiagnostic["severity"], code: string, message: string) {
    this.flags.set(code, { severity, code, message });
  }

  private checkWiring() {
    for (const p of this.parts) {
      const s = this.pin(p.pin);
      const key = `${p.kind}-${p.id}`;
      if (p.kind === "button") {
        if (p.pressed && s.mode === "output" && this.stats[pinKey(s.port, s.bit)].level === 1)
          this.flag("error", `short-${key}`, `${p.pin} drives HIGH while ${p.label} connects it to GND: on real hardware this is a short circuit that can damage the pin.`);
        else this.flags.delete(`short-${key}`);
        if (!p.pressed && s.mode === "input")
          this.flag("warning", `float-${key}`, `${p.pin} is an input without its pull-up and ${p.label} is released: on real hardware it floats and reads at random. The emulator reads 0. Use INPUT_PULLUP.`);
        else this.flags.delete(`float-${key}`);
      } else if (p.kind === "pot") {
        if (s.mode === "output") this.flag("warning", `drive-${key}`, `${p.pin} is an output but ${p.label} drives it: the potentiometer's wiper fights the pin driver.`);
        else this.flags.delete(`drive-${key}`);
      } else if (p.kind === "led") {
        if (s.mode !== "output") this.flag("info", `led-${key}`, `${p.label} on ${p.pin}: the pin is not an output, so the LED stays dark.`);
        else this.flags.delete(`led-${key}`);
      }
    }
  }

  diagnostics(): RuntimeDiagnostic[] {
    return [...this.flags.values()];
  }
}

// ---------- Pacing ----------

export type SpeedMode = "realtime" | "max";

/**
 * Cycles to emulate for a frame that took `elapsedMs` of wall time. Real time asks for exactly the elapsed time
 * (capped, so a stalled or hidden tab doesn't trigger a burst on return); "max" asks for as much as fits the budget.
 */
export function frameCycles(elapsedMs: number, mode: SpeedMode, clockHz = UNO_CLOCK_HZ, capMs = 100): number {
  if (mode === "max") return Number.POSITIVE_INFINITY;
  return Math.floor((Math.min(Math.max(elapsedMs, 0), capMs) / 1000) * clockHz);
}

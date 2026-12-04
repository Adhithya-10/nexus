// A small two-pass AVR assembler for the instruction subset the bundled example firmware uses. Pure TypeScript.
//
// It exists so the example firmware is real machine code built from documented, readable source inside this
// repository (there is no avr-gcc in the browser or on the build machine). Encodings follow the "AVR Instruction
// Set Manual" (Microchip DS40002198); tests check every mnemonic against avr8js's own test assembler and run the
// assembled programs on the avr8js ATmega328P core.
//
// Syntax:
//   label:            word-addressed label (flash addresses are in 16-bit words, as on the AVR)
//   .equ NAME = expr  constant (also ".equ NAME, expr")
//   .org expr         set the location counter (a word address); gaps are filled with erased flash (0xFF)
//   .db a, "text", …  bytes (strings without terminator; padded to a whole word)
//   .dw a, b, …       16-bit words
//   ; or //           comments
// Expressions: decimal, 0x / $ hex, 0b binary, 'c' characters, symbols, + - * / << >> & | ^ ~ ( ),
//   lo8(x) / low(x), hi8(x) / high(x).
// Registers: r0–r31, plus XL XH YL YH ZL ZH.

export type AsmError = { readonly line: number; readonly message: string };
export type AsmLine = { readonly address: number; readonly words: number; readonly line: number; readonly text: string };
export type AsmResult = {
  readonly ok: boolean;
  /** Flash image from address 0, little-endian words, gaps 0xFF. Empty when there are errors. */
  readonly bytes: Uint8Array;
  readonly errors: ReadonlyArray<AsmError>;
  /** One entry per instruction or data directive, for address → source mapping. */
  readonly lines: ReadonlyArray<AsmLine>;
  readonly symbols: Readonly<Record<string, number>>;
};

// ---------- Expressions ----------

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const rest = src.slice(i);
    let m: RegExpMatchArray | null;
    if ((m = rest.match(/^0x[0-9a-f]+/i)) || (m = rest.match(/^\$[0-9a-f]+/i))) {
      out.push({ t: "num", v: parseInt(m[0].replace(/^(0x|\$)/i, ""), 16) });
      i += m[0].length;
    } else if ((m = rest.match(/^0b[01]+/i))) {
      out.push({ t: "num", v: parseInt(m[0].slice(2), 2) });
      i += m[0].length;
    } else if ((m = rest.match(/^\d+/))) {
      out.push({ t: "num", v: parseInt(m[0], 10) });
      i += m[0].length;
    } else if ((m = rest.match(/^'(\\?.)'/))) {
      const ch = m[1] === "\\n" ? "\n" : m[1] === "\\r" ? "\r" : m[1] === "\\0" ? "\0" : m[1].replace(/^\\/, "");
      out.push({ t: "num", v: ch.charCodeAt(0) });
      i += m[0].length;
    } else if ((m = rest.match(/^[A-Za-z_.][\w.]*/))) {
      out.push({ t: "id", v: m[0] });
      i += m[0].length;
    } else if ((m = rest.match(/^(<<|>>|[-+*/&|^~()])/))) {
      out.push({ t: "op", v: m[0] });
      i += m[0].length;
    } else throw new Error(`unexpected character "${c}" in expression`);
  }
  return out;
}

const FUNCS: Record<string, (x: number) => number> = {
  lo8: (x) => x & 0xff,
  low: (x) => x & 0xff,
  hi8: (x) => (x >> 8) & 0xff,
  high: (x) => (x >> 8) & 0xff,
};

/** Evaluates an expression; unknown symbols throw (pass 2) or resolve to 0 when `lenient` (pass 1 sizing). */
export function evalExpr(src: string, symbols: Readonly<Record<string, number>>, lenient = false): number {
  const toks = lex(src);
  let p = 0;
  const opAt = (): string | null => {
    const tk = toks[p];
    return tk?.t === "op" ? tk.v : null;
  };
  const isOp = (v: string) => opAt() === v;
  const binary = (ops: string[], next: () => number) => () => {
    let a = next();
    for (let op = opAt(); op !== null && ops.includes(op); op = opAt()) {
      p++;
      const b = next();
      a = op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : op === "/" ? Math.trunc(a / b) : op === "<<" ? a << b : op === ">>" ? a >> b : op === "&" ? a & b : op === "|" ? a | b : a ^ b;
    }
    return a;
  };
  const primary = (): number => {
    const tk = toks[p++];
    if (!tk) throw new Error("expression ends early");
    if (tk.t === "num") return tk.v;
    if (tk.t === "op") {
      if (tk.v === "(") {
        const v = or();
        if (!isOp(")")) throw new Error("missing )");
        p++;
        return v;
      }
      if (tk.v === "-") return -primary();
      if (tk.v === "~") return ~primary();
      if (tk.v === "+") return primary();
      throw new Error(`unexpected "${tk.v}"`);
    }
    const fn = FUNCS[tk.v.toLowerCase()];
    if (fn && isOp("(")) {
      p++;
      const v = or();
      if (!isOp(")")) throw new Error("missing )");
      p++;
      return fn(v);
    }
    if (tk.v in symbols) return symbols[tk.v];
    if (lenient) return 0;
    throw new Error(`unknown symbol "${tk.v}"`);
  };
  const mul = binary(["*", "/"], primary);
  const add = binary(["+", "-"], mul);
  const shift = binary(["<<", ">>"], add);
  const and = binary(["&"], shift);
  const xor = binary(["^"], and);
  const or: () => number = binary(["|"], xor);
  const v = or();
  if (p !== toks.length) throw new Error(`unexpected "${String(toks[p].v)}"`);
  return v;
}

// ---------- Operands ----------

const REG_ALIAS: Record<string, number> = { xl: 26, xh: 27, yl: 28, yh: 29, zl: 30, zh: 31 };

function reg(s: string, min = 0, max = 31): number {
  const k = s.trim().toLowerCase();
  const m = k.match(/^r(\d{1,2})$/);
  const n = m ? Number(m[1]) : REG_ALIAS[k];
  if (n === undefined || n > 31) throw new Error(`"${s.trim()}" is not a register (r0–r31)`);
  if (n < min || n > max) throw new Error(`register r${n} not allowed here (r${min}–r${max})`);
  return n;
}

function range(v: number, min: number, max: number, what: string): number {
  if (!Number.isInteger(v) || v < min || v > max) throw new Error(`${what} ${v} out of range (${min} to ${max})`);
  return v;
}

/** Splits operands on commas outside quotes and parentheses. */
function splitArgs(s: string): string[] {
  const out: string[] = [];
  let cur = "";
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      cur += c;
      if (c === "\\" && i + 1 < s.length) cur += s[++i];
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// ---------- Instruction table ----------

type Ctx = { pc: number; ev: (s: string) => number };
type Enc = { words: 1 | 2; enc: (a: string[], c: Ctx) => number[] };

const need = (a: string[], n: number) => {
  if (a.length !== n) throw new Error(`expects ${n} operand${n === 1 ? "" : "s"}, got ${a.length}`);
};

const rdrr = (op: number): Enc => ({
  words: 1,
  enc: (a) => {
    need(a, 2);
    const d = reg(a[0]);
    const r = reg(a[1]);
    return [op | ((r & 0x10) << 5) | (d << 4) | (r & 0x0f)];
  },
});
const rdSame = (op: number): Enc => ({
  words: 1,
  enc: (a) => {
    need(a, 1);
    const d = reg(a[0]);
    return [op | ((d & 0x10) << 5) | (d << 4) | (d & 0x0f)];
  },
});
const rdK = (op: number, invert = false): Enc => ({
  words: 1,
  enc: (a, c) => {
    need(a, 2);
    const d = reg(a[0], 16, 31);
    let k = c.ev(a[1]);
    range(k, -128, 255, "constant");
    if (invert) k = ~k;
    k &= 0xff;
    return [op | ((k & 0xf0) << 4) | ((d - 16) << 4) | (k & 0x0f)];
  },
});
const rd1 = (op: number): Enc => ({
  words: 1,
  enc: (a) => {
    need(a, 1);
    return [op | (reg(a[0]) << 4)];
  },
});
const fixed = (w: number): Enc => ({
  words: 1,
  enc: (a) => {
    need(a, 0);
    return [w];
  },
});
const ioBit = (op: number): Enc => ({
  words: 1,
  enc: (a, c) => {
    need(a, 2);
    const io = range(c.ev(a[0]), 0, 31, "I/O address");
    const b = range(c.ev(a[1]), 0, 7, "bit");
    return [op | (io << 3) | b];
  },
});
const regBit = (op: number): Enc => ({
  words: 1,
  enc: (a, c) => {
    need(a, 2);
    const r = reg(a[0]);
    const b = range(c.ev(a[1]), 0, 7, "bit");
    return [op | (r << 4) | b];
  },
});
const branch = (op: number, s: number): Enc => ({
  words: 1,
  enc: (a, c) => {
    need(a, 1);
    const k = range(c.ev(a[0]) - (c.pc + 1), -64, 63, "branch offset");
    return [op | ((k & 0x7f) << 3) | s];
  },
});
const rel = (op: number): Enc => ({
  words: 1,
  enc: (a, c) => {
    need(a, 1);
    const k = range(c.ev(a[0]) - (c.pc + 1), -2048, 2047, "relative jump offset");
    return [op | (k & 0x0fff)];
  },
});
const abs = (op: number): Enc => ({
  words: 2,
  enc: (a, c) => {
    need(a, 1);
    const k = range(c.ev(a[0]), 0, 0x3fffff, "address");
    return [op | ((k >> 17) << 4) | ((k >> 16) & 1), k & 0xffff];
  },
});
const wordImm = (op: number): Enc => ({
  words: 1,
  enc: (a, c) => {
    need(a, 2);
    const d = reg(a[0], 24, 30);
    if (d % 2) throw new Error("needs r24, r26, r28 or r30");
    const k = range(c.ev(a[1]), 0, 63, "constant");
    return [op | ((k & 0x30) << 2) | (((d - 24) / 2) << 4) | (k & 0x0f)];
  },
});

const SREG_BITS: Record<string, [number, boolean]> = {
  brcs: [0, true], brlo: [0, true], brcc: [0, false], brsh: [0, false],
  breq: [1, true], brne: [1, false], brmi: [2, true], brpl: [2, false],
  brvs: [3, true], brvc: [3, false], brlt: [4, true], brge: [4, false],
  brhs: [5, true], brhc: [5, false], brts: [6, true], brtc: [6, false],
  brie: [7, true], brid: [7, false],
};

const TABLE: Record<string, Enc> = {
  nop: fixed(0x0000),
  add: rdrr(0x0c00),
  adc: rdrr(0x1c00),
  sub: rdrr(0x1800),
  sbc: rdrr(0x0800),
  and: rdrr(0x2000),
  eor: rdrr(0x2400),
  or: rdrr(0x2800),
  mov: rdrr(0x2c00),
  cp: rdrr(0x1400),
  cpc: rdrr(0x0400),
  cpse: rdrr(0x1000),
  mul: rdrr(0x9c00),
  lsl: rdSame(0x0c00),
  rol: rdSame(0x1c00),
  tst: rdSame(0x2000),
  clr: rdSame(0x2400),
  ldi: rdK(0xe000),
  cpi: rdK(0x3000),
  subi: rdK(0x5000),
  sbci: rdK(0x4000),
  andi: rdK(0x7000),
  ori: rdK(0x6000),
  sbr: rdK(0x6000),
  cbr: rdK(0x7000, true),
  ser: {
    words: 1,
    enc: (a) => {
      need(a, 1);
      return [0xef0f | ((reg(a[0], 16, 31) - 16) << 4)];
    },
  },
  com: rd1(0x9400),
  neg: rd1(0x9401),
  swap: rd1(0x9402),
  inc: rd1(0x9403),
  asr: rd1(0x9405),
  lsr: rd1(0x9406),
  ror: rd1(0x9407),
  dec: rd1(0x940a),
  push: rd1(0x920f),
  pop: rd1(0x900f),
  movw: {
    words: 1,
    enc: (a) => {
      need(a, 2);
      const d = reg(a[0]);
      const r = reg(a[1]);
      if (d % 2 || r % 2) throw new Error("movw needs even registers");
      return [0x0100 | ((d / 2) << 4) | (r / 2)];
    },
  },
  adiw: wordImm(0x9600),
  sbiw: wordImm(0x9700),
  in: {
    words: 1,
    enc: (a, c) => {
      need(a, 2);
      const d = reg(a[0]);
      const io = range(c.ev(a[1]), 0, 63, "I/O address");
      return [0xb000 | ((io & 0x30) << 5) | (d << 4) | (io & 0x0f)];
    },
  },
  out: {
    words: 1,
    enc: (a, c) => {
      need(a, 2);
      const io = range(c.ev(a[0]), 0, 63, "I/O address");
      const r = reg(a[1]);
      return [0xb800 | ((io & 0x30) << 5) | (r << 4) | (io & 0x0f)];
    },
  },
  sbi: ioBit(0x9a00),
  cbi: ioBit(0x9800),
  sbis: ioBit(0x9b00),
  sbic: ioBit(0x9900),
  sbrc: regBit(0xfc00),
  sbrs: regBit(0xfe00),
  lds: {
    words: 2,
    enc: (a, c) => {
      need(a, 2);
      return [0x9000 | (reg(a[0]) << 4), range(c.ev(a[1]), 0, 0xffff, "data address")];
    },
  },
  sts: {
    words: 2,
    enc: (a, c) => {
      need(a, 2);
      return [0x9200 | (reg(a[1]) << 4), range(c.ev(a[0]), 0, 0xffff, "data address")];
    },
  },
  lpm: {
    words: 1,
    enc: (a) => {
      if (a.length === 0) return [0x95c8];
      need(a, 2);
      const d = reg(a[0]);
      const src = a[1].replace(/\s+/g, "").toLowerCase();
      if (src === "z") return [0x9004 | (d << 4)];
      if (src === "z+") return [0x9005 | (d << 4)];
      throw new Error('lpm source must be "Z" or "Z+"');
    },
  },
  ld: {
    words: 1,
    enc: (a) => {
      need(a, 2);
      const d = reg(a[0]);
      const m: Record<string, number> = { x: 0x900c, "x+": 0x900d, "-x": 0x900e, y: 0x8008, "y+": 0x9009, z: 0x8000, "z+": 0x9001 };
      const op = m[a[1].replace(/\s+/g, "").toLowerCase()];
      if (op === undefined) throw new Error("ld source must be X, X+, -X, Y, Y+, Z or Z+");
      return [op | (d << 4)];
    },
  },
  st: {
    words: 1,
    enc: (a) => {
      need(a, 2);
      const r = reg(a[1]);
      const m: Record<string, number> = { x: 0x920c, "x+": 0x920d, "-x": 0x920e, y: 0x8208, "y+": 0x9209, z: 0x8200, "z+": 0x9201 };
      const op = m[a[0].replace(/\s+/g, "").toLowerCase()];
      if (op === undefined) throw new Error("st target must be X, X+, -X, Y, Y+, Z or Z+");
      return [op | (r << 4)];
    },
  },
  rjmp: rel(0xc000),
  rcall: rel(0xd000),
  jmp: abs(0x940c),
  call: abs(0x940e),
  ijmp: fixed(0x9409),
  icall: fixed(0x9509),
  ret: fixed(0x9508),
  reti: fixed(0x9518),
  sei: fixed(0x9478),
  cli: fixed(0x94f8),
  sec: fixed(0x9408),
  clc: fixed(0x9488),
  sleep: fixed(0x9588),
  wdr: fixed(0x95a8),
  ...Object.fromEntries(Object.entries(SREG_BITS).map(([k, [s, set]]) => [k, branch(set ? 0xf000 : 0xf400, s)])),
};

export const MNEMONICS: ReadonlyArray<string> = Object.keys(TABLE);

// ---------- Data directives ----------

function dataBytes(args: string[], ev: (s: string) => number): number[] {
  const out: number[] = [];
  for (const a of args) {
    const s = a.match(/^"((?:[^"\\]|\\.)*)"$/);
    if (s) {
      const text = s[1].replace(/\\(.)/g, (_, ch: string) => (ch === "n" ? "\n" : ch === "r" ? "\r" : ch === "0" ? "\0" : ch === "t" ? "\t" : ch));
      for (const ch of text) {
        const code = ch.charCodeAt(0);
        if (code > 0xff) throw new Error(`character "${ch}" is not a byte`);
        out.push(code);
      }
    } else out.push(range(ev(a), -128, 255, "byte") & 0xff);
  }
  return out;
}

// ---------- Assembler ----------

type Stmt =
  | { kind: "ins"; line: number; text: string; m: string; args: string[]; pc: number; words: number }
  | { kind: "db" | "dw"; line: number; text: string; args: string[]; pc: number; words: number };

/** Assembles AVR source into a flash image. Never throws: problems are returned as errors with line numbers. */
export function assemble(source: string): AsmResult {
  const errors: AsmError[] = [];
  const symbols: Record<string, number> = {};
  const stmts: Stmt[] = [];
  let pc = 0;
  const srcLines = source.split(/\r?\n/);

  // Pass 1: symbols, sizes and addresses.
  srcLines.forEach((raw, i) => {
    const line = i + 1;
    // Comments are stripped outside string and character literals only (".db "a;b"" keeps its ';').
    let text = stripComment(raw).trim();
    if (!text) return;
    try {
      const lm = text.match(/^([A-Za-z_][\w]*)\s*:\s*(.*)$/);
      if (lm) {
        if (lm[1] in symbols) throw new Error(`"${lm[1]}" is defined twice`);
        symbols[lm[1]] = pc;
        text = lm[2].trim();
        if (!text) return;
      }
      const dm = text.match(/^\.(\w+)\s*(.*)$/);
      if (dm) {
        const d = dm[1].toLowerCase();
        const rest = dm[2].trim();
        if (d === "equ" || d === "set") {
          const em = rest.match(/^([A-Za-z_]\w*)\s*(?:=|,)\s*(.+)$/);
          if (!em) throw new Error(".equ needs NAME = value");
          if (d === "equ" && em[1] in symbols) throw new Error(`"${em[1]}" is defined twice`);
          symbols[em[1]] = evalExpr(em[2], symbols);
        } else if (d === "org") {
          const v = evalExpr(rest, symbols);
          if (v < pc) throw new Error(`.org 0x${v.toString(16)} moves backwards over code already placed (now at 0x${pc.toString(16)})`);
          pc = v;
        } else if (d === "db" || d === "dw") {
          const args = splitArgs(rest);
          const n = d === "db" ? Math.ceil(dataBytes(args, (s) => evalExpr(s, symbols, true)).length / 2) : args.length;
          stmts.push({ kind: d, line, text: raw.trim(), args, pc, words: n });
          pc += n;
        } else if (d === "device" || d === "text" || d === "section" || d === "global") {
          // Accepted for familiarity; no effect.
        } else throw new Error(`unknown directive .${d}`);
        return;
      }
      const im = text.match(/^([A-Za-z]+)\s*(.*)$/);
      if (!im) throw new Error(`cannot read "${text}"`);
      const m = im[1].toLowerCase();
      const enc = TABLE[m];
      if (!enc) throw new Error(`unknown or unsupported instruction "${im[1]}"`);
      stmts.push({ kind: "ins", line, text: raw.trim(), m, args: splitArgs(im[2]), pc, words: enc.words });
      pc += enc.words;
    } catch (e) {
      errors.push({ line, message: (e as Error).message });
    }
  });

  // Pass 2: encode.
  const words = new Array<number>(pc).fill(0xffff);
  const lines: AsmLine[] = [];
  for (const s of stmts) {
    try {
      const ev = (x: string) => evalExpr(x, symbols);
      let out: number[];
      if (s.kind === "ins") out = TABLE[s.m].enc(s.args, { pc: s.pc, ev });
      else if (s.kind === "db") {
        const b = dataBytes(s.args, ev);
        if (b.length % 2) b.push(0);
        out = [];
        for (let i = 0; i < b.length; i += 2) out.push(b[i] | (b[i + 1] << 8));
      } else out = s.args.map((a) => range(ev(a), -32768, 0xffff, "word") & 0xffff);
      out.forEach((w, i) => (words[s.pc + i] = w & 0xffff));
      lines.push({ address: s.pc, words: s.words, line: s.line, text: s.text });
    } catch (e) {
      errors.push({ line: s.line, message: (e as Error).message });
    }
  }
  if (pc * 2 > 32768) errors.push({ line: srcLines.length, message: `program is ${pc * 2} bytes; the ATmega328P has 32768 bytes of flash` });
  errors.sort((a, b) => a.line - b.line);
  const bytes = new Uint8Array(errors.length ? 0 : pc * 2);
  if (!errors.length) words.forEach((w, i) => ((bytes[2 * i] = w & 0xff), (bytes[2 * i + 1] = w >> 8)));
  return { ok: errors.length === 0, bytes, errors, lines, symbols };
}

function stripComment(raw: string): string {
  let quote: string | null = null;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"') quote = c;
    else if (c === "'" && /^'(\\?.)'/.test(raw.slice(i))) {
      i += raw.slice(i).match(/^'(\\?.)'/)![0].length - 1;
    } else if (c === ";" || (c === "/" && raw[i + 1] === "/")) return raw.slice(0, i);
  }
  return raw;
}

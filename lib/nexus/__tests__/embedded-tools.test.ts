// Intel HEX, the AVR assembler (checked against avr8js's own test assembler) and the firmware bundle model.

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { assemble as referenceAssemble } from "avr8js/dist/cjs/utils/assembler.js";

import { assemble, evalExpr } from "../embedded/avr-asm.ts";
import { exampleBundle } from "../embedded/examples.ts";
import { parseIntelHex, toIntelHex } from "../embedded/hex.ts";
import { validateFirmwareBundle, workspaceStore, type EmbeddedWorkspace } from "../embedded/model.ts";
import { decode, encode } from "../storage.ts";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

describe("Intel HEX", () => {
  test("parses a valid record (Arduino vector table) and the EOF record", () => {
    const r = parseIntelHex(":100000000C9434000C9446000C9446000C9446006A\n:00000001FF\n");
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.bytesUsed, 16);
    assert.equal(hex(r.data), "0c9434000c9446000c9446000c944600");
  });

  test("round-trips an image through toIntelHex", () => {
    const img = new Uint8Array(70).map((_, i) => (i * 37) & 0xff);
    const r = parseIntelHex(toIntelHex(img));
    assert.equal(r.ok, true);
    if (r.ok) assert.deepEqual([...r.data], [...img]);
  });

  test("rejects a bad checksum with the line and both values", () => {
    const r = parseIntelHex(":100000000C9434000C9446000C9446000C9446006B\n:00000001FF\n");
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.errors[0], /Line 1: checksum is 0x6B but the record adds up to 0x6A/);
  });

  test("rejects other malformed files with reasons", () => {
    const cases: [string, RegExp][] = [
      [":100000000C9434000C9446000C9446000C9446006A\n", /no end-of-file record/],
      ["hello world\n:00000001FF", /must start with ":"/],
      [":10000000ZZ\n:00000001FF", /not hexadecimal/],
      [":04000000010203F5\n:00000001FF", /byte count says 4 data bytes but the record holds 3/],
      [":00000001FF\n:0100000000FF\n", /after the end-of-file/],
      [":020000040001F9\n:0100000000FF\n:00000001FF", /beyond the 32 KB flash/],
      [":00000001FF", /no program data/],
      [":0100000706F2\n:00000001FF", /unknown record type/],
    ];
    for (const [text, re] of cases) {
      const r = parseIntelHex(text);
      assert.equal(r.ok, false, text);
      if (!r.ok) assert.ok(r.errors.some((e) => re.test(e)), `${JSON.stringify(text)} → ${r.errors.join(" | ")}`);
    }
  });
});

describe("AVR assembler", () => {
  test("every supported encoding matches avr8js's reference assembler", () => {
    const lines = [
      "nop", "add r1, r30", "adc r16, r17", "sub r5, r20", "sbc r2, r3", "and r16, r31", "eor r0, r1", "or r7, r8", "mov r24, r25", "cp r16, r17", "cpc r1, r2", "cpse r3, r4", "mul r16, r17",
      "lsl r16", "rol r17", "tst r18", "clr r19", "ldi r16, 0x5A", "cpi r20, 200", "subi r21, 7", "sbci r22, 1", "andi r23, 0x0F", "ori r24, 0x80", "sbr r16, 3", "ser r17",
      "com r1", "neg r2", "swap r3", "inc r4", "asr r5", "lsr r6", "ror r7", "dec r8", "push r9", "pop r10", "movw r24, r30", "adiw r24, 1", "sbiw r30, 63",
      "in r16, 0x3f", "out 0x3e, r17", "sbi 0x04, 5", "cbi 0x0b, 2", "sbis 0x09, 2", "sbic 0x03, 7", "sbrc r16, 6", "sbrs r17, 7", "lds r16, 0xC0", "sts 0xC6, r16",
      "lpm", "lpm r16, Z", "lpm r16, Z+", "ld r16, X", "ld r16, X+", "ld r16, Z", "st X, r16", "st Z+, r17",
      "ret", "reti", "sei", "cli", "sec", "clc", "sleep", "wdr", "ijmp", "icall",
    ];
    for (const l of lines) {
      const ref = referenceAssemble(l);
      const ours = assemble(l);
      assert.deepEqual(ref.errors, [], l);
      assert.equal(ours.ok, true, l);
      assert.equal(hex(ours.bytes), hex(ref.bytes), l);
    }
    for (const m of ["rjmp", "rcall", "breq", "brne", "brcs", "brcc", "brsh", "brlo", "brmi", "brpl", "brge", "brlt", "brvs", "brvc", "brts", "brtc", "brhs", "brhc", "brie", "brid", "jmp", "call"]) {
      const src = `nop\nback: nop\n${m} back\n${m} fwd\nnop\nfwd: nop`;
      assert.equal(hex(assemble(src).bytes), hex(referenceAssemble(src).bytes), m);
    }
    // CBR is ANDI with the complemented mask (the reference assembler lacks it).
    assert.equal(hex(assemble("cbr r16, 3").bytes), hex(referenceAssemble("andi r16, 0xFC").bytes));
  });

  test("directives, expressions and data", () => {
    const r = assemble(".equ A = (1<<3) | 2\n.org 4\nstart: ldi r16, A\nldi ZL, lo8(msg * 2)\nmsg: .db \"Hi;\", 0\n.dw 0x1234");
    assert.equal(r.ok, true, r.errors.map((e) => e.message).join());
    assert.equal(r.symbols.start, 4);
    assert.equal(r.symbols.msg, 6);
    assert.equal(hex(r.bytes.subarray(0, 8)), "ffffffffffffffff");
    assert.equal(hex(r.bytes.subarray(12)), "48693b003412");
    assert.equal(evalExpr("hi8(0x08FF) + ~0 + 'A'", {}), 8 - 1 + 65);
  });

  test("reports errors with line numbers instead of throwing", () => {
    const r = assemble("ldi r1, 5\nfoo r2\nsbi 0x40, 1\nbrne far\n.org 200\nfar: nop\nrjmp nowhere");
    assert.equal(r.ok, false);
    const msg = (line: number) => r.errors.find((e) => e.line === line)?.message ?? "";
    assert.match(msg(1), /r16–r31/);
    assert.match(msg(2), /unknown or unsupported instruction/);
    assert.match(msg(3), /I\/O address 64 out of range/);
    assert.match(msg(4), /branch offset/);
    assert.match(msg(7), /unknown symbol "nowhere"/);
    assert.equal(r.bytes.length, 0);
  });
});

describe("firmware bundle model", () => {
  test("example bundles validate; bad bundles are rejected", () => {
    const b = exampleBundle("uno-blink");
    assert.deepEqual(validateFirmwareBundle(JSON.parse(JSON.stringify(b))), b);
    assert.equal(validateFirmwareBundle({ ...b, board: "arduino-mega" }), undefined);
    assert.equal(validateFirmwareBundle({ ...b, files: [...b.files, b.files[0]] }), undefined, "duplicate path");
    assert.equal(validateFirmwareBundle({ ...b, files: [{ path: "x.ino", content: "", kind: "binary" }] }), undefined);
    assert.equal(validateFirmwareBundle({ ...b, files: [{ path: "../etc", content: "", kind: "source" }] }), undefined);
    assert.equal(validateFirmwareBundle({ ...b, activeFile: "missing.ino" })?.activeFile, undefined);
  });

  test("workspace store is versioned and falls back on corrupt or future data", () => {
    const fallback: EmbeddedWorkspace = { bundle: exampleBundle("uno-blink"), exampleId: "uno-blink", speed: "realtime", monitorBaud: 9600, updatedAt: "2026-01-01T00:00:00.000Z" };
    const spec = workspaceStore("proj-1", fallback);
    assert.equal(spec.key, "nexus.embedded.proj-1");
    assert.equal(workspaceStore("../../x", fallback).key, "nexus.embedded.x");
    const saved: EmbeddedWorkspace = { ...fallback, exampleId: "uno-serial", bundle: exampleBundle("uno-serial"), speed: "max", monitorBaud: 115200 };
    assert.deepEqual(decode(spec, encode(spec, saved)), saved);
    assert.equal(decode(spec, "{not json"), fallback);
    assert.equal(decode(spec, JSON.stringify({ v: 99, data: saved })), fallback);
    assert.equal(decode(spec, JSON.stringify({ v: 1, data: { ...saved, monitorBaud: 31 } })).monitorBaud, 9600);
  });
});

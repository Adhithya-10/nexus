// Intel HEX (I8HEX / I32HEX) reading and writing for AVR flash images. Pure TypeScript.
// Every record's checksum is validated; a file with any problem is rejected as a whole, with reasons and line
// numbers, so the emulator never runs a partly-read program.

export type HexParse =
  | { readonly ok: true; readonly data: Uint8Array; readonly bytesUsed: number; readonly records: number; readonly warnings: ReadonlyArray<string> }
  | { readonly ok: false; readonly errors: ReadonlyArray<string> };

/** ATmega328P flash size in bytes. */
export const ATMEGA328P_FLASH = 32768;

const hexByte = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);

/**
 * Parses Intel HEX text into a flash image starting at address 0 (unused bytes are 0xFF, erased flash).
 * Supports data (00), end of file (01), extended segment address (02), extended linear address (04); start-address
 * records (03, 05) are accepted and ignored (the AVR always starts at the reset vector).
 */
export function parseIntelHex(text: string, maxBytes = ATMEGA328P_FLASH): HexParse {
  const errors: string[] = [];
  const warnings: string[] = [];
  const image = new Uint8Array(maxBytes).fill(0xff);
  const written = new Uint8Array(maxBytes);
  let base = 0;
  let eof = false;
  let records = 0;
  let top = 0;
  let used = 0;
  let overlaps = 0;
  const lines = text.split(/\r?\n/);
  if (text.length > 512 * 1024) return { ok: false, errors: ["File is larger than 512 KB: not an ATmega328P firmware image."] };
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    const line = lines[i].trim();
    if (!line) continue;
    if (eof) {
      errors.push(`Line ${n}: data after the end-of-file record.`);
      break;
    }
    if (line[0] !== ":") {
      errors.push(`Line ${n}: records must start with ":" (found "${line.slice(0, 12)}${line.length > 12 ? "…" : ""}"). Is this an Intel HEX file?`);
      if (errors.length >= 8) break;
      continue;
    }
    const body = line.slice(1);
    if (!/^[0-9a-fA-F]*$/.test(body)) {
      errors.push(`Line ${n}: contains characters that are not hexadecimal digits.`);
      continue;
    }
    if (body.length < 10 || body.length % 2) {
      errors.push(`Line ${n}: record is ${body.length} hex digits long; a record needs an even count of at least 10.`);
      continue;
    }
    const count = hexByte(body, 0);
    if (body.length !== 10 + count * 2) {
      errors.push(`Line ${n}: byte count says ${count} data bytes but the record holds ${(body.length - 10) / 2}.`);
      continue;
    }
    let sum = 0;
    for (let k = 0; k < body.length - 2; k += 2) sum += hexByte(body, k);
    const expected = (0x100 - (sum & 0xff)) & 0xff;
    const actual = hexByte(body, body.length - 2);
    if (expected !== actual) {
      errors.push(`Line ${n}: checksum is 0x${actual.toString(16).toUpperCase().padStart(2, "0")} but the record adds up to 0x${expected.toString(16).toUpperCase().padStart(2, "0")}. The file is corrupted or was edited.`);
      if (errors.length >= 8) break;
      continue;
    }
    records++;
    const addr = (hexByte(body, 2) << 8) | hexByte(body, 4);
    const type = hexByte(body, 6);
    const data = body.slice(8, 8 + count * 2);
    switch (type) {
      case 0x00: {
        for (let k = 0; k < count; k++) {
          const a = base + addr + k;
          if (a >= maxBytes) {
            errors.push(`Line ${n}: data at address 0x${a.toString(16).toUpperCase()} is beyond the ${maxBytes / 1024} KB flash of the ATmega328P.`);
            break;
          }
          if (written[a]) overlaps++;
          else used++;
          written[a] = 1;
          image[a] = hexByte(data, k * 2);
          top = Math.max(top, a + 1);
        }
        break;
      }
      case 0x01:
        if (count !== 0) warnings.push(`Line ${n}: end-of-file record carries data (ignored).`);
        eof = true;
        break;
      case 0x02:
        if (count !== 2) errors.push(`Line ${n}: extended segment address record must hold 2 bytes.`);
        else base = ((hexByte(data, 0) << 8) | hexByte(data, 2)) << 4;
        break;
      case 0x04:
        if (count !== 2) errors.push(`Line ${n}: extended linear address record must hold 2 bytes.`);
        else base = ((hexByte(data, 0) << 8) | hexByte(data, 2)) << 16;
        break;
      case 0x03:
      case 0x05:
        break;
      default:
        errors.push(`Line ${n}: unknown record type 0x${type.toString(16).padStart(2, "0")}.`);
    }
    if (errors.length >= 8) break;
  }
  if (!errors.length && !eof) errors.push("The file has no end-of-file record (:00000001FF): it may be truncated.");
  if (!errors.length && used === 0) errors.push("The file contains no program data.");
  if (errors.length) return { ok: false, errors };
  if (overlaps) warnings.push(`${overlaps} byte${overlaps === 1 ? " was" : "s were"} written more than once; the last value was kept.`);
  if (top % 2) top++;
  return { ok: true, data: image.slice(0, top), bytesUsed: used, records, warnings };
}

const h2 = (v: number) => v.toString(16).toUpperCase().padStart(2, "0");

/** Writes a flash image as Intel HEX (16 data bytes per record, extended linear address records above 64 KB). */
export function toIntelHex(data: Uint8Array, recordSize = 16): string {
  const out: string[] = [];
  let upper = 0;
  const rec = (addr: number, type: number, bytes: ArrayLike<number>) => {
    let sum = bytes.length + (addr >> 8) + (addr & 0xff) + type;
    let s = `:${h2(bytes.length)}${h2(addr >> 8)}${h2(addr & 0xff)}${h2(type)}`;
    for (let i = 0; i < bytes.length; i++) {
      s += h2(bytes[i]);
      sum += bytes[i];
    }
    out.push(s + h2((0x100 - (sum & 0xff)) & 0xff));
  };
  for (let a = 0; a < data.length; a += recordSize) {
    if (a >> 16 !== upper) {
      upper = a >> 16;
      rec(0, 0x04, [upper >> 8, upper & 0xff]);
    }
    rec(a & 0xffff, 0x00, data.subarray(a, Math.min(a + recordSize, data.length, (upper + 1) << 16)));
  }
  rec(0, 0x01, []);
  return out.join("\n") + "\n";
}

// A minimal, independent reader for the Gerber RS-274X and Excellon subsets NEXUS writes, used to check exported
// geometry against the PCB document. It is written separately from the exporter (it does not import export.ts) and
// parses the text the way a viewer would: format and unit statements, aperture definitions, current aperture,
// interpolation state and operation codes. It is NOT an external, third-party viewer; that check is still outstanding.
//
// Gerber subset: %FSLAX<i><d>Y<i><d>*%, %MOMM*% / %MOIN*%, %ADD<n>C|R|O,<params>*%, %TF.*%/%TA.*%/%TD*% attributes,
// %LPD*%, G01, G04 comments, D<n>* (select), X…Y…D01*/D02*/D03*, M02*. Anything else is reported as unsupported.
// Excellon subset: M48 header, METRIC/INCH, FMAT,2, T<n>C<d> tool definitions, %, G90, G05, T<n> selection,
// X<dec>Y<dec> hits, M30.

export type GerberAperture = { readonly code: number; readonly shape: "C" | "R" | "O"; readonly params: ReadonlyArray<number>; readonly fn?: string };
export type GerberFlash = { readonly ap: number; readonly x: number; readonly y: number };
export type GerberDraw = { readonly ap: number; readonly from: readonly [number, number]; readonly to: readonly [number, number] };

export type GerberParse = {
  readonly ok: boolean;
  readonly errors: ReadonlyArray<string>;
  readonly units: "mm" | "in" | null;
  readonly format: { readonly int: number; readonly dec: number } | null;
  readonly fileFunction: string | null;
  readonly polarity: string | null;
  readonly apertures: ReadonlyMap<number, GerberAperture>;
  readonly flashes: ReadonlyArray<GerberFlash>;
  readonly draws: ReadonlyArray<GerberDraw>;
  readonly ended: boolean;
};

/** Splits Gerber text into data blocks: extended commands (%…%) and word commands ending with '*'. */
function gerberBlocks(text: string): Array<{ ext: boolean; body: string }> {
  const out: Array<{ ext: boolean; body: string }> = [];
  let i = 0;
  const s = text.replace(/\r/g, "");
  while (i < s.length) {
    const c = s[i];
    if (c === "\n" || c === " " || c === "\t") {
      i++;
      continue;
    }
    if (c === "%") {
      const j = s.indexOf("%", i + 1);
      if (j < 0) {
        out.push({ ext: true, body: "\u0000unterminated" });
        break;
      }
      for (const part of s.slice(i + 1, j).split("*")) if (part.trim()) out.push({ ext: true, body: part.trim() });
      i = j + 1;
      continue;
    }
    const j = s.indexOf("*", i);
    if (j < 0) {
      out.push({ ext: false, body: "\u0000unterminated" });
      break;
    }
    out.push({ ext: false, body: s.slice(i, j).trim() });
    i = j + 1;
  }
  return out;
}

export function parseGerber(text: string): GerberParse {
  const errors: string[] = [];
  let units: "mm" | "in" | null = null;
  let format: { int: number; dec: number } | null = null;
  let fileFunction: string | null = null;
  let polarity: string | null = null;
  let pendingFn: string | undefined;
  const apertures = new Map<number, GerberAperture>();
  const flashes: GerberFlash[] = [];
  const draws: GerberDraw[] = [];
  let current: number | null = null;
  let x = 0;
  let y = 0;
  let ended = false;

  const num = (digits: string): number => {
    if (!format) throw new Error("coordinate before the format statement (%FS…%)");
    return Number(digits) / 10 ** format.dec;
  };

  for (const b of gerberBlocks(text)) {
    const body = b.body;
    if (body.startsWith("\u0000")) {
      errors.push("Unterminated command at end of file");
      break;
    }
    if (ended) {
      errors.push(`Data after M02: ${body}`);
      continue;
    }
    try {
      if (b.ext) {
        let m: RegExpMatchArray | null;
        if ((m = body.match(/^FSLAX(\d)(\d)Y(\d)(\d)$/))) {
          if (m[1] !== m[3] || m[2] !== m[4]) errors.push("X and Y coordinate formats differ");
          format = { int: Number(m[1]), dec: Number(m[2]) };
        } else if (body === "MOMM") units = "mm";
        else if (body === "MOIN") units = "in";
        else if ((m = body.match(/^ADD(\d+)([CRO]),([\d.X]+)$/))) {
          const code = Number(m[1]);
          if (code < 10) errors.push(`Aperture D${code} below D10`);
          if (apertures.has(code)) errors.push(`Aperture D${code} defined twice`);
          const params = m[3].split("X").map(Number);
          if (params.some((p) => !Number.isFinite(p) || p < 0)) errors.push(`Aperture D${code}: bad parameters`);
          if (m[2] === "C" && params.length > 2) errors.push(`Aperture D${code}: too many circle parameters`);
          if (m[2] !== "C" && params.length < 2) errors.push(`Aperture D${code}: rectangle/obround needs X and Y sizes`);
          apertures.set(code, { code, shape: m[2] as "C" | "R" | "O", params, fn: pendingFn });
        } else if ((m = body.match(/^TF\.FileFunction,(.+)$/))) fileFunction = m[1];
        else if ((m = body.match(/^TF\.FilePolarity,(.+)$/))) polarity = m[1];
        else if ((m = body.match(/^TA\.AperFunction,(.+)$/))) pendingFn = m[1];
        else if (body === "TD") pendingFn = undefined;
        else if (body.startsWith("TF.") || body.startsWith("TA.") || body === "LPD") {
          /* other attributes: no geometric effect */
        } else errors.push(`Unsupported extended command %${body}*%`);
        continue;
      }
      if (body === "") continue;
      if (body.startsWith("G04")) continue;
      if (body === "G01") continue;
      if (body === "M02") {
        ended = true;
        continue;
      }
      let m: RegExpMatchArray | null;
      if ((m = body.match(/^D(\d+)$/)) && Number(m[1]) >= 10) {
        const code = Number(m[1]);
        if (!apertures.has(code)) errors.push(`D${code} selected before it is defined`);
        current = code;
        continue;
      }
      if ((m = body.match(/^(?:X(-?\d+))?(?:Y(-?\d+))?D0([123])$/))) {
        const nx = m[1] !== undefined ? num(m[1]) : x;
        const ny = m[2] !== undefined ? num(m[2]) : y;
        const op = m[3];
        if (op !== "2" && current === null) errors.push("Draw or flash with no aperture selected");
        if (op === "1") draws.push({ ap: current ?? -1, from: [x, y], to: [nx, ny] });
        if (op === "3") flashes.push({ ap: current ?? -1, x: nx, y: ny });
        x = nx;
        y = ny;
        continue;
      }
      errors.push(`Unsupported command ${body}*`);
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  if (!format) errors.push("No format statement (%FS…%)");
  if (!units) errors.push("No unit statement (%MO…%)");
  if (!ended) errors.push("No M02 end of file");
  return { ok: errors.length === 0, errors, units, format, fileFunction, polarity, apertures, flashes, draws, ended };
}

export type DrillHit = { readonly tool: number; readonly diameter: number; readonly x: number; readonly y: number };
export type ExcellonParse = {
  readonly ok: boolean;
  readonly errors: ReadonlyArray<string>;
  readonly units: "mm" | "in" | null;
  readonly fileFunction: string | null;
  readonly tools: ReadonlyMap<number, number>;
  readonly hits: ReadonlyArray<DrillHit>;
};

export function parseExcellon(text: string): ExcellonParse {
  const errors: string[] = [];
  const tools = new Map<number, number>();
  const hits: DrillHit[] = [];
  let units: "mm" | "in" | null = null;
  let fileFunction: string | null = null;
  let inHeader = false;
  let sawHeader = false;
  let tool: number | null = null;
  let ended = false;
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (ended) {
      errors.push(`Data after M30: ${line}`);
      continue;
    }
    let m: RegExpMatchArray | null;
    if (line.startsWith(";")) {
      if ((m = line.match(/TF\.FileFunction,(.+)$/))) fileFunction = m[1];
      continue;
    }
    if (line === "M48") {
      inHeader = sawHeader = true;
      continue;
    }
    if (inHeader) {
      if (line === "%" || line === "M95") inHeader = false;
      else if (line === "METRIC" || line.startsWith("METRIC,")) units = "mm";
      else if (line === "INCH" || line.startsWith("INCH,")) units = "in";
      else if (line === "FMAT,2") {
        /* format 2 */
      } else if ((m = line.match(/^T(\d+)C([\d.]+)$/))) {
        const d = Number(m[2]);
        if (!(d > 0)) errors.push(`Tool T${m[1]} has no diameter`);
        tools.set(Number(m[1]), d);
      } else errors.push(`Unsupported header line ${line}`);
      continue;
    }
    if (line === "G90" || line === "G05") continue;
    if (line === "M30") {
      ended = true;
      continue;
    }
    if ((m = line.match(/^T(\d+)$/))) {
      const t = Number(m[1]);
      if (t !== 0 && !tools.has(t)) errors.push(`T${t} used but not defined`);
      tool = t === 0 ? null : t;
      continue;
    }
    if ((m = line.match(/^X(-?\d+(?:\.\d+)?)Y(-?\d+(?:\.\d+)?)$/))) {
      if (tool === null) errors.push(`Hit ${line} with no tool selected`);
      else hits.push({ tool, diameter: tools.get(tool) ?? NaN, x: Number(m[1]), y: Number(m[2]) });
      continue;
    }
    errors.push(`Unsupported line ${line}`);
  }
  if (!sawHeader) errors.push("No M48 header");
  if (!units) errors.push("No units (METRIC or INCH)");
  if (!ended) errors.push("No M30 end of program");
  return { ok: errors.length === 0, errors, units, fileFunction, tools, hits };
}

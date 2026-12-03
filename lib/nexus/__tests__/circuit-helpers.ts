// Test helper: build circuits by reference designator with schematic-only wires.
import { addPart, addWire } from "../circuit/edit.ts";
import { emptyDoc, type CircuitDoc, type ParamValue } from "../circuit/model.ts";

export function circuit() {
  let doc: CircuitDoc = emptyDoc();
  const ids = new Map<string, string>();
  const end = (s: string) => {
    const [ref, pin] = s.split(".");
    const id = ids.get(ref);
    if (!id) throw new Error(`no part ${ref}`);
    return { t: "pin" as const, part: id, pin };
  };
  const api = {
    add(ref: string, kind: string, params: Record<string, ParamValue> = {}) {
      const r = addPart(doc, kind, { ref, params });
      if (!r.ok) throw new Error(r.message);
      doc = r.doc;
      ids.set(ref, r.id!);
      return api;
    },
    /** Wires a chain of pins together: w("V1.pos", "R1.1"). */
    w(...pins: string[]) {
      for (let i = 1; i < pins.length; i++) {
        const r = addWire(doc, end(pins[i - 1]), end(pins[i]), { sch: { points: [] } });
        if (!r.ok) throw new Error(r.message);
        doc = r.doc;
      }
      return api;
    },
    /** Adds a ground symbol on a pin. */
    gnd(pin: string) {
      const n = `GND${ids.size + 1}`;
      api.add(n, "ground");
      api.w(pin, `${n}.gnd`);
      return api;
    },
    id: (ref: string) => ids.get(ref)!,
    get doc() {
      return doc;
    },
    set doc(d: CircuitDoc) {
      doc = d;
    },
  };
  return api;
}

export const close = (a: number, b: number, rel = 1e-9, abs = 1e-12) => Math.abs(a - b) <= Math.max(abs, rel * Math.max(Math.abs(a), Math.abs(b)));

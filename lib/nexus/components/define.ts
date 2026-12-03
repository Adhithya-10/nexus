// Helpers for writing component definitions tersely and consistently. Pure TypeScript (Node type stripping).

import type { ComponentDefinition, ElectricalParameter, ParameterCondition, Terminal, TerminalKind } from "../models.ts";
import type { Quantity } from "../units.ts";

type Q = Quantity | "temperature" | "other";
type Values = { readonly min?: number; readonly typ?: number; readonly max?: number };
type Extra = { readonly conditions?: string; readonly note?: string; readonly unit?: string };

const param =
  (condition: ParameterCondition) =>
  (id: string, label: string, quantity: Q, values: Values, extra: Extra = {}): ElectricalParameter => ({
    id,
    label,
    quantity,
    ...values,
    condition,
    ...extra,
  });

/** A typical characteristic (what a part usually does under the stated test conditions). */
export const typ = param("typical");
/** A recommended operating condition (where the part is designed to work). */
export const rec = param("recommended");
/** An absolute maximum (stress) rating: exceeding it may damage the part; operating at it is not implied. */
export const amax = param("absolute-max");

export const t = (id: string, name: string, kind: TerminalKind, rest: Omit<Terminal, "id" | "name" | "kind"> = {}): Terminal => ({ id, name, kind, ...rest });

/** How a part is drawn in the pinout view. Terminal ids, never coordinates of the netlist. */
export type PackageLayout =
  | { readonly kind: "two-terminal"; readonly style: "resistor" | "capacitor" | "inductor" | "diode" | "led"; readonly pins: readonly [string, string]; readonly label: string }
  /** TO-92, flat face toward the viewer, leads down, listed left to right. */
  | { readonly kind: "to92"; readonly pins: readonly [string, string, string]; readonly label: string }
  /** Dual in-line, pin 1 top-left (notch up), counter-clockwise viewed from the top. Terminal ids are "1".."n". */
  | { readonly kind: "dip"; readonly pins: number; readonly label: string }
  /** A board: outline in mm, headers placed along its edges. */
  | {
      readonly kind: "board";
      readonly width: number;
      readonly height: number;
      readonly label: string;
      readonly features?: ReadonlyArray<{ readonly label: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly tone?: "metal" | "chip" | "accent" }>;
      readonly headers: ReadonlyArray<{
        readonly id: string;
        readonly label: string;
        /** Position of the first pin, mm. */
        readonly x: number;
        readonly y: number;
        /** Direction pins run, and which side labels sit on. */
        readonly dir: "right" | "left" | "down" | "up";
        readonly labelSide: "outside-top" | "outside-bottom" | "outside-left" | "outside-right";
        readonly pins: ReadonlyArray<string | null>;
      }>;
    }
  /** A module with one straight header (sensor breakouts, displays). */
  | { readonly kind: "module"; readonly width: number; readonly height: number; readonly label: string; readonly art: "dht11" | "hc-sr04" | "mq-2" | "gps" | "oled"; readonly headerEdge: "top" | "bottom"; readonly pins: ReadonlyArray<string> }
  /** Relay, viewed from the pin side. */
  | { readonly kind: "relay"; readonly label: string }
  /** A part with flying leads (servo cable). */
  | { readonly kind: "wires"; readonly label: string; readonly wires: ReadonlyArray<{ readonly id: string; readonly colour: string }> };

export type PartEntry = {
  readonly def: ComponentDefinition;
  /** One line for lists: the spec engineers look for first. */
  readonly keySpec: string;
  readonly layout: PackageLayout;
};

export const part = (def: Omit<ComponentDefinition, "schema" | "version">, keySpec: string, layout: PackageLayout): PartEntry => ({
  def: { schema: "nexus.component", version: 1, ...def },
  keySpec,
  layout,
});

// Each available lesson's own content, keyed by its registry slug.

import type { LessonContent } from "../types";
import { capacitorsCharging } from "./capacitors-charging";
import { diodesLeds } from "./diodes-leds";
import { inductors } from "./inductors";
import { kirchhoffsLaws } from "./kirchhoffs-laws";
import { logicGates } from "./logic-gates";
import { ohmsLaw } from "./ohms-law";
import { resistorColourCodes } from "./resistor-colour-codes";
import { seriesParallel } from "./series-parallel";
import { transistorsMosfets } from "./transistors-mosfets";
import { voltageCurrentResistance } from "./voltage-current-resistance";

export const LESSON_CONTENT: Readonly<Record<string, LessonContent>> = {
  "voltage-current-resistance": voltageCurrentResistance,
  "ohms-law": ohmsLaw,
  "series-parallel": seriesParallel,
  "kirchhoffs-laws": kirchhoffsLaws,
  "resistor-colour-codes": resistorColourCodes,
  "capacitors-charging": capacitorsCharging,
  inductors,
  "diodes-leds": diodesLeds,
  "transistors-mosfets": transistorsMosfets,
  "logic-gates": logicGates,
};

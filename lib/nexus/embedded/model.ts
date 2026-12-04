// The embedded workspace's document model: a firmware bundle (board + files) and its versioned local persistence.
// FirmwareBundle is the shape the project format (v3) stores as `firmware?: FirmwareBundle`.

import type { StoreSpec } from "../storage.ts";
import type { SpeedMode } from "./avr-runtime.ts";

export type EmbeddedBoardId = "arduino-uno-r3" | "esp32-devkitc-v4" | "rpi-pico";

export type FirmwareFile = {
  /** File name within the bundle, e.g. "sketch.ino", "firmware.hex", "notes.md". */
  readonly path: string;
  readonly content: string;
  /** "source": code (C/C++/assembly); "hex": Intel HEX firmware; "note": free text. */
  readonly kind: "source" | "hex" | "note";
};

export type FirmwareBundle = {
  readonly board: "arduino-uno-r3" | "esp32-devkitc-v4" | "rpi-pico";
  readonly files: ReadonlyArray<FirmwareFile>;
  readonly activeFile?: string;
};

export type BoardInfo = {
  readonly id: EmbeddedBoardId;
  /** Component Explorer id (lib/nexus/components) for the pinout. */
  readonly componentId: string;
  readonly name: string;
  readonly mcu: string;
  /** The emulator that runs this board's firmware, or null when it is design and source only. */
  readonly runtime: "avr8js" | null;
  readonly firmwareFormat: string;
  readonly note: string;
};

export const BOARD_INFO: Readonly<Record<EmbeddedBoardId, BoardInfo>> = {
  "arduino-uno-r3": {
    id: "arduino-uno-r3",
    componentId: "arduino-uno-r3",
    name: "Arduino Uno R3",
    mcu: "ATmega328P · 16 MHz · 32 KB flash",
    runtime: "avr8js",
    firmwareFormat: "Intel HEX (.hex)",
    note: "Executable: an ATmega328P emulator (avr8js) runs Intel HEX firmware with ports, timers, USART and ADC.",
  },
  "esp32-devkitc-v4": {
    id: "esp32-devkitc-v4",
    componentId: "esp32-devkitc-v4",
    name: "ESP32-DevKitC V4",
    mcu: "ESP32 (Xtensa LX6) · 240 MHz",
    runtime: null,
    firmwareFormat: "ESP-IDF / Arduino-ESP32 binary",
    note: "Design and source only: there is no practical in-browser ESP32 emulator, so NEXUS cannot run this firmware.",
  },
  "rpi-pico": {
    id: "rpi-pico",
    componentId: "raspberry-pi-pico",
    name: "Raspberry Pi Pico",
    mcu: "RP2040 (2 × Cortex-M0+) · 133 MHz",
    runtime: null,
    firmwareFormat: "UF2",
    note: "Design and source only: no RP2040 emulator is integrated in this release, so NEXUS cannot run this firmware.",
  },
};

export const BOARD_IDS: ReadonlyArray<EmbeddedBoardId> = ["arduino-uno-r3", "esp32-devkitc-v4", "rpi-pico"];

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Max size of one file kept in a bundle (characters); a 32 KB image is ~90 KB of HEX. */
export const MAX_FILE_CHARS = 256 * 1024;
export const MAX_FILES = 32;

/** Validates untrusted data (storage, imported projects) as a FirmwareBundle; undefined when it isn't one. */
export function validateFirmwareBundle(x: unknown): FirmwareBundle | undefined {
  if (!isObj(x)) return undefined;
  if (!BOARD_IDS.includes(x.board as EmbeddedBoardId)) return undefined;
  if (!Array.isArray(x.files) || x.files.length > MAX_FILES) return undefined;
  const files: FirmwareFile[] = [];
  const seen = new Set<string>();
  for (const f of x.files) {
    if (!isObj(f)) return undefined;
    const { path, content, kind } = f;
    if (typeof path !== "string" || !/^[\w][\w.\- ]{0,63}$/.test(path) || seen.has(path)) return undefined;
    if (typeof content !== "string" || content.length > MAX_FILE_CHARS) return undefined;
    if (kind !== "source" && kind !== "hex" && kind !== "note") return undefined;
    seen.add(path);
    files.push({ path, content, kind });
  }
  const activeFile = typeof x.activeFile === "string" && seen.has(x.activeFile) ? x.activeFile : undefined;
  return { board: x.board as EmbeddedBoardId, files, ...(activeFile ? { activeFile } : {}) };
}

/** A file's kind from its name. */
export function kindForPath(path: string): FirmwareFile["kind"] {
  if (/\.(hex|ihex)$/i.test(path)) return "hex";
  if (/\.(md|txt)$/i.test(path)) return "note";
  return "source";
}

// ---------- Workspace persistence ----------

export type EmbeddedWorkspace = {
  readonly bundle: FirmwareBundle;
  /** The example the files came from, when they did (its virtual parts are wired in). */
  readonly exampleId: string | null;
  readonly speed: SpeedMode;
  readonly monitorBaud: number;
  readonly updatedAt: string;
};

export const MONITOR_BAUDS: ReadonlyArray<number> = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];

/** Workspace store for one project id ("scratch" when not linked to a Build project). */
export function workspaceStore(projectId: string, fallback: EmbeddedWorkspace): StoreSpec<EmbeddedWorkspace> {
  const id = projectId.replace(/[^\w\-]/g, "").slice(0, 64) || "scratch";
  return {
    key: `nexus.embedded.${id}`,
    version: 1,
    fallback,
    validate: (d) => {
      if (!isObj(d)) return undefined;
      const bundle = validateFirmwareBundle(d.bundle);
      if (!bundle) return undefined;
      return {
        bundle,
        exampleId: typeof d.exampleId === "string" ? d.exampleId : null,
        speed: d.speed === "max" ? "max" : "realtime",
        monitorBaud: typeof d.monitorBaud === "number" && MONITOR_BAUDS.includes(d.monitorBaud) ? d.monitorBaud : 9600,
        updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : new Date(0).toISOString(),
      };
    },
  };
}

"use client";

// State for the embedded workspace: the persisted firmware bundle (per project id), the derived firmware image, and
// the AVR runtime with its run loop. The loop runs only while the tab is visible, from requestAnimationFrame, and
// publishes what the emulated chip reports; nothing on screen moves unless the emulated pins do.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { assemble, type AsmError, type AsmLine } from "@/lib/nexus/embedded/avr-asm";
import { AvrRuntime, UNO_CLOCK_HZ, frameCycles, type PinSnapshot, type RuntimeDiagnostic, type SpeedMode, type VirtualPart } from "@/lib/nexus/embedded/avr-runtime";
import { EXAMPLES, exampleBundle, exampleFirmware, getExample, type EmbeddedExample } from "@/lib/nexus/embedded/examples";
import { parseIntelHex, toIntelHex, type HexParse } from "@/lib/nexus/embedded/hex";
import { BOARD_INFO, kindForPath, workspaceStore, type EmbeddedBoardId, type EmbeddedWorkspace, type FirmwareBundle, type FirmwareFile } from "@/lib/nexus/embedded/model";
import { embeddedHref, resolveEmbeddedLink, sameBundle, type LinkNotice } from "@/lib/nexus/embedded/link";
import { getEntry, updateProject } from "@/lib/nexus/projects/library";
import { read, write } from "@/lib/nexus/storage";

export type RunState = "stopped" | "running" | "paused";
export type FirmwareOrigin = "bundled" | "user" | "none";

export type Snapshot = {
  readonly pins: ReadonlyArray<PinSnapshot>;
  readonly leds: Readonly<Record<string, { on: boolean; duty: number }>>;
  readonly cpu: ReturnType<AvrRuntime["state"]>;
  readonly diagnostics: ReadonlyArray<RuntimeDiagnostic>;
  readonly serial: ReturnType<AvrRuntime["serialConfig"]>;
  readonly adc: number;
  readonly pending: number;
};

const ONBOARD_LED: VirtualPart = { kind: "led", id: "L", pin: "D13", label: "On-board LED L", colour: "#f5c451" };
const DEFAULT_EXAMPLE = "uno-blink";
const MAX_LOG = 64 * 1024;

function defaultWorkspace(): EmbeddedWorkspace {
  return { bundle: exampleBundle(DEFAULT_EXAMPLE), exampleId: DEFAULT_EXAMPLE, speed: "realtime", monitorBaud: 9600, updatedAt: new Date(0).toISOString() };
}

function partsFor(ex: EmbeddedExample | undefined): VirtualPart[] {
  const parts = ex?.board === "arduino-uno-r3" ? [...ex.parts] : [];
  if (!parts.some((p) => p.kind === "led" && p.pin === "D13")) parts.unshift(ONBOARD_LED);
  return parts;
}

function snapshot(rt: AvrRuntime): Snapshot {
  const leds: Record<string, { on: boolean; duty: number }> = {};
  for (const p of rt.wiredParts) if (p.kind === "led") leds[p.id] = rt.led(p.id);
  return { pins: rt.pins(), leds, cpu: rt.state(), diagnostics: rt.diagnostics(), serial: rt.serialConfig(), adc: rt.adcResult(), pending: rt.serialPending };
}

const upsert = (files: ReadonlyArray<FirmwareFile>, f: FirmwareFile): FirmwareFile[] => {
  const i = files.findIndex((x) => x.path === f.path);
  return i < 0 ? [...files, f] : files.map((x, k) => (k === i ? f : x));
};

export function useEmbedded() {
  // ---------- Persistence (keyed by ?project=<id>, "scratch" otherwise) ----------
  const [projectId, setProjectId] = useState("scratch");
  const [ws, setWs] = useState<EmbeddedWorkspace>(defaultWorkspace);
  const [hydrated, setHydrated] = useState(false);
  const spec = useMemo(() => workspaceStore(projectId, defaultWorkspace()), [projectId]);

  const [link, setLink] = useState<{ hubLinked: boolean; hubName: string | null; notices: ReadonlyArray<LinkNotice> }>({ hubLinked: false, hubName: null, notices: [] });
  const hubSaved = useRef<FirmwareBundle | null>(null);
  const [hubError, setHubError] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const storage = window.localStorage;
    const r = resolveEmbeddedLink({
      example: q.get("example"),
      project: q.get("project"),
      fallback: defaultWorkspace(),
      stored: (id) => {
        const s = workspaceStore(id, defaultWorkspace());
        try {
          if (storage.getItem(s.key) === null) return null;
        } catch {
          return null;
        }
        return read(s, storage);
      },
      hub: (id) => {
        const e = getEntry(storage, id);
        return e && !e.deletedAt ? { name: e.project.name, firmware: e.project.firmware ?? null } : null;
      },
    });
    setProjectId(r.projectId);
    hubSaved.current = r.hubLinked ? (getEntry(storage, r.projectId)?.project.firmware ?? null) : null;
    setLink({ hubLinked: r.hubLinked, hubName: r.hubName, notices: r.notices });
    setWs(r.workspace);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const t = window.setTimeout(() => {
      write(spec, window.localStorage, ws);
      // A hub-linked workspace saves its firmware into the project as well.
      if (link.hubLinked && !sameBundle(ws.bundle, hubSaved.current)) {
        const res = updateProject(window.localStorage, projectId, { firmware: ws.bundle });
        if (res.ok) {
          hubSaved.current = ws.bundle;
          setHubError(null);
        } else setHubError(res.error);
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [ws, hydrated, spec, link.hubLinked, projectId]);

  // The address follows the example in use, so a copied link opens the same thing.
  useEffect(() => {
    if (!hydrated) return;
    const href = embeddedHref(ws.exampleId, projectId);
    if (window.location.pathname + window.location.search !== href) window.history.replaceState(window.history.state, "", href);
  }, [hydrated, ws.exampleId, projectId]);

  const dismissNotice = useCallback((text: string) => setLink((l) => ({ ...l, notices: l.notices.filter((n) => n.text !== text) })), []);

  const update = useCallback((fn: (w: EmbeddedWorkspace) => EmbeddedWorkspace) => setWs((w) => ({ ...fn(w), updatedAt: new Date().toISOString() })), []);
  const setBundle = useCallback((fn: (b: FirmwareBundle) => FirmwareBundle) => update((w) => ({ ...w, bundle: fn(w.bundle) })), [update]);

  const bundle = ws.bundle;
  const board = bundle.board;
  const boardInfo = BOARD_INFO[board];
  const example = ws.exampleId ? getExample(ws.exampleId) : undefined;
  const activePath = bundle.activeFile && bundle.files.some((f) => f.path === bundle.activeFile) ? bundle.activeFile : bundle.files[0]?.path;
  const activeFile = bundle.files.find((f) => f.path === activePath);

  // ---------- Firmware ----------
  const hexFile = bundle.files.find((f) => f.path === "firmware.hex") ?? bundle.files.find((f) => f.kind === "hex");
  const hexText = hexFile?.content ?? null;
  const parsed: HexParse | null = useMemo(() => (hexText === null ? null : parseIntelHex(hexText)), [hexText]);
  const bundledHex = example?.asm ? exampleFirmware(example.id).hex : null;
  const origin: FirmwareOrigin = !hexText ? "none" : bundledHex !== null && hexText === bundledHex ? "bundled" : "user";
  const executable = board === "arduino-uno-r3" && parsed?.ok === true;
  const sourceMaps = useRef(new Map<string, ReadonlyArray<AsmLine>>());
  const [asmErrors, setAsmErrors] = useState<{ path: string; errors: ReadonlyArray<AsmError> } | null>(null);

  // ---------- Runtime ----------
  const rtRef = useRef<AvrRuntime | null>(null);
  const [runState, setRunState] = useState<RunState>("stopped");
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [parts, setPartsState] = useState<VirtualPart[]>(() => partsFor(example));
  const [log, setLog] = useState("");
  const [ratio, setRatio] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);
  const seen = useRef(0);

  const publish = useCallback(() => {
    const rt = rtRef.current;
    if (!rt) return;
    setSnap(snapshot(rt));
    const total = rt.serialTotal;
    const fresh = total - seen.current;
    if (fresh > 0) {
      const bytes = rt.serialBytes.slice(-Math.min(fresh, rt.serialBytes.length));
      const text = String.fromCharCode(...bytes.map((b) => b.value));
      setLog((l) => (l + text).slice(-MAX_LOG));
      seen.current = total;
    }
  }, []);

  // A new runtime whenever the firmware image, board or example wiring changes.
  const exampleKey = example?.id ?? "";
  useEffect(() => {
    rtRef.current = null;
    setRunState("stopped");
    setRatio(null);
    seen.current = 0;
    setLog("");
    const p = partsFor(getExample(exampleKey));
    setPartsState(p);
    if (!executable || !parsed?.ok || !hexText) {
      setSnap(null);
      return;
    }
    const map = origin === "bundled" && exampleKey ? exampleFirmware(exampleKey).sourceMap : sourceMaps.current.get(hexText);
    const rt = new AvrRuntime(parsed.data, { parts: p, sourceMap: map });
    rtRef.current = rt;
    setSnap(snapshot(rt));
  }, [executable, parsed, hexText, exampleKey, origin]);

  // The run loop: animation frames while running and visible; real time or as fast as a 12 ms frame budget allows.
  const speed = ws.speed;
  useEffect(() => {
    if (runState !== "running") return;
    let raf = 0;
    let last = performance.now();
    let lastPublish = 0;
    let ema: number | null = null;
    let isHidden = document.visibilityState === "hidden";
    setHidden(isHidden);
    const onVis = () => {
      isHidden = document.visibilityState === "hidden";
      setHidden(isHidden);
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVis);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const rt = rtRef.current;
      const elapsed = now - last;
      last = now;
      if (!rt || isHidden || elapsed <= 0) return;
      const want = frameCycles(elapsed, speed);
      const ran = rt.runForBudget(12, Number.isFinite(want) ? want : Number.MAX_SAFE_INTEGER);
      const r = ran / ((Math.min(elapsed, 100) / 1000) * UNO_CLOCK_HZ);
      ema = ema === null ? r : ema * 0.9 + r * 0.1;
      if (now - lastPublish > 33) {
        lastPublish = now;
        publish();
        setRatio(ema);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      publish();
    };
  }, [runState, speed, publish]);

  const run = useCallback(() => rtRef.current && setRunState("running"), []);
  const pause = useCallback(() => rtRef.current && setRunState("paused"), []);
  const step = useCallback(() => {
    const rt = rtRef.current;
    if (!rt) return;
    setRunState("paused");
    rt.step();
    publish();
  }, [publish]);
  const reset = useCallback(() => {
    const rt = rtRef.current;
    if (!rt) return;
    rt.reset();
    rt.setParts(parts);
    setRunState((s) => (s === "running" ? "running" : "stopped"));
    publish();
  }, [parts, publish]);

  const setButton = useCallback(
    (id: string, pressed: boolean) => {
      setPartsState((ps) => ps.map((p) => (p.id === id && p.kind === "button" ? { ...p, pressed } : p)));
      rtRef.current?.setButton(id, pressed);
      if (runState !== "running") publish();
    },
    [publish, runState],
  );
  const setPot = useCallback(
    (id: string, volts: number) => {
      setPartsState((ps) => ps.map((p) => (p.id === id && p.kind === "pot" ? { ...p, volts } : p)));
      rtRef.current?.setPot(id, volts);
      if (runState !== "running") publish();
    },
    [publish, runState],
  );

  // ---------- Serial ----------
  const sendSerial = useCallback((text: string) => {
    rtRef.current?.sendSerial(text);
    publish();
  }, [publish]);
  const clearSerial = useCallback(() => {
    rtRef.current?.clearSerial();
    setLog("");
  }, []);

  // ---------- Files ----------
  const setActive = useCallback((path: string) => setBundle((b) => ({ ...b, activeFile: path })), [setBundle]);
  const editFile = useCallback((path: string, content: string) => setBundle((b) => ({ ...b, files: b.files.map((f) => (f.path === path ? { ...f, content } : f)) })), [setBundle]);
  const addFile = useCallback(
    (path: string, content = "") => setBundle((b) => (b.files.some((f) => f.path === path) ? { ...b, activeFile: path } : { ...b, files: [...b.files, { path, content, kind: kindForPath(path) }], activeFile: path })),
    [setBundle],
  );
  const deleteFile = useCallback((path: string) => setBundle((b) => ({ ...b, files: b.files.filter((f) => f.path !== path), activeFile: b.activeFile === path ? undefined : b.activeFile })), [setBundle]);

  const importHex = useCallback(
    (text: string): HexParse => {
      const r = parseIntelHex(text);
      if (r.ok) setBundle((b) => ({ ...b, board: "arduino-uno-r3", files: upsert(b.files, { path: "firmware.hex", content: text.replace(/\r\n/g, "\n"), kind: "hex" }), activeFile: "firmware.hex" }));
      return r;
    },
    [setBundle],
  );

  const assembleFile = useCallback(
    (path: string): boolean => {
      const f = bundle.files.find((x) => x.path === path);
      if (!f) return false;
      const r = assemble(f.content);
      if (!r.ok) {
        setAsmErrors({ path, errors: r.errors });
        return false;
      }
      setAsmErrors(null);
      const hex = toIntelHex(r.bytes);
      sourceMaps.current.set(hex, r.lines);
      setBundle((b) => ({ ...b, files: upsert(b.files, { path: "firmware.hex", content: hex, kind: "hex" }) }));
      return true;
    },
    [bundle.files, setBundle],
  );

  const loadExample = useCallback((id: string) => update((w) => ({ ...w, bundle: exampleBundle(id), exampleId: id })), [update]);
  const setBoard = useCallback(
    (b: EmbeddedBoardId) => update((w) => ({ ...w, bundle: { ...w.bundle, board: b }, exampleId: w.exampleId && getExample(w.exampleId)?.board === b ? w.exampleId : null })),
    [update],
  );
  const setSpeed = useCallback((s: SpeedMode) => update((w) => ({ ...w, speed: s })), [update]);
  const setMonitorBaud = useCallback((baud: number) => update((w) => ({ ...w, monitorBaud: baud })), [update]);

  return {
    hydrated,
    projectId,
    ws,
    bundle,
    board,
    boardInfo,
    example,
    examples: EXAMPLES,
    activeFile,
    hexFile,
    parsed,
    origin,
    executable,
    asmErrors,
    runState,
    snap,
    parts,
    log,
    ratio,
    hidden,
    run,
    pause,
    step,
    reset,
    setButton,
    setPot,
    sendSerial,
    clearSerial,
    setActive,
    editFile,
    addFile,
    deleteFile,
    importHex,
    assembleFile,
    loadExample,
    link,
    hubError,
    dismissNotice,
    setBoard,
    setSpeed,
    setMonitorBaud,
  };
}

export type Embedded = ReturnType<typeof useEmbedded>;

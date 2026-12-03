// @ts-nocheck
"use client";

// The NX-01 processor in three.js: substrate + contacts, silicon die, thermal interface and a brushed heat spreader,
// each its own group so they can separate (exploded view). Loaded with next/dynamic (ssr:false) by chip-stage.tsx;
// the WebGL renderer is created only once the page's motion gate first says active, and the loop renders on demand.

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export const LAYER_NAMES = ["Heat spreader", "Thermal interface", "Silicon die", "Substrate", "Contacts"];

// Layer lifts (world units) when fully exploded, same order as LAYER_NAMES.
const LIFTS = [1.75, 1.2, 0.68, 0, -0.42];
// Each layer's top-face half size and height, for the label anchors.
const ANCHORS = [
  [0.9, 0.242],
  [0.55, 0.132],
  [0.55, 0.12],
  [1.25, 0.07],
  [1.0, -0.16],
];

const YAW = 0.52; // ~30°
const ELEV_ASSEMBLED = 0.9; // tilt toward the viewer: top face reads, edges show
const ELEV_EXPLODED = 0.46; // flatter, so the separated layers read as a stack
const HALF_DIAG = 1.25 * Math.SQRT2;
const LABEL_MIN_WIDTH = 520;
const LABEL_SHIFT = 0.3; // NDC shift of the chip to the left when labels show

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function canvasTex(size, draw, color = false) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.userData.redraw = () => {
    ctx.clearRect(0, 0, size, size);
    draw(ctx, size);
    t.needsUpdate = true;
  };
  return t;
}

// Fine horizontal noise lines: brushed metal roughness/bump.
function drawBrushed(ctx, s) {
  ctx.fillStyle = "rgb(96,96,96)";
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y++) {
    const v = 80 + Math.random() * 40;
    ctx.fillStyle = `rgba(${v},${v},${v},${0.35 + Math.random() * 0.5})`;
    const x0 = Math.random() * s * 0.3;
    ctx.fillRect(x0 - s * 0.2, y, s * (0.6 + Math.random() * 0.8), 1);
  }
}

// Laser-etched marking (white = etched), crisp at 1024.
function drawEngraving(ctx, s) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const display = "Geist, 'Geist Fallback', Inter, ui-sans-serif, system-ui, sans-serif";
  const mono = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
  // logo mark
  ctx.lineWidth = 6;
  ctx.strokeRect(s / 2 - 22, 250, 44, 44);
  ctx.fillRect(s / 2 - 8, 264, 16, 16);
  ctx.font = `600 64px ${display}`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = "26px";
  ctx.fillText("NEXUS", s / 2 + 13, 400);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "-6px";
  ctx.font = `600 188px ${display}`;
  ctx.fillText("NX-01", s / 2, 590);
  ctx.fillRect(s / 2 - 260, 640, 520, 3);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "6px";
  ctx.font = `400 30px ${mono}`;
  ctx.fillText("8 CORES · 1.2 GHZ · 64 PINS", s / 2, 700);
  ctx.fillText("NEXUS LAB · CONCEPT · E1A4", s / 2, 748);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  // pin-1 marker
  ctx.beginPath();
  ctx.moveTo(90, s - 90);
  ctx.lineTo(150, s - 90);
  ctx.lineTo(90, s - 150);
  ctx.closePath();
  ctx.fill();
}

// Faint die circuitry: core blocks, cache rows, buses.
function drawCircuit(ctx, s) {
  const line = "rgba(34,211,238,0.55)";
  const fill = "rgba(99,102,241,0.14)";
  ctx.lineWidth = 2;
  ctx.strokeStyle = line;
  ctx.strokeRect(40, 40, s - 80, s - 80);
  const cw = (s - 160) / 4;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const x = 80 + col * cw;
      const y = 80 + row * 230;
      ctx.fillStyle = fill;
      ctx.fillRect(x + 8, y, cw - 16, 200);
      ctx.strokeRect(x + 8, y, cw - 16, 200);
      ctx.lineWidth = 1;
      for (let k = 1; k < 6; k++) {
        ctx.beginPath();
        ctx.moveTo(x + 20, y + k * 32);
        ctx.lineTo(x + cw - 28, y + k * 32);
        ctx.stroke();
      }
      ctx.lineWidth = 2;
    }
  }
  // cache
  ctx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const x = 88 + i * ((s - 176) / 24);
    ctx.strokeRect(x, 560, (s - 176) / 24 - 6, 120);
  }
  // buses
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(80, 720 + i * 18);
    ctx.lineTo(s - 80, 720 + i * 18);
    ctx.stroke();
  }
  for (let i = 0; i < 10; i++) {
    const x = 100 + i * 86;
    ctx.beginPath();
    ctx.moveTo(x, 840);
    ctx.lineTo(x, 900);
    ctx.lineTo(x + 30, 930);
    ctx.stroke();
  }
}

// Solder-mask detail on the substrate: fine traces and a pin-1 mark.
function drawSubstrate(ctx, s) {
  ctx.strokeStyle = "rgba(140,190,150,0.10)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 40; i++) {
    const side = i % 4;
    const t = 200 + Math.random() * (s - 400);
    ctx.beginPath();
    if (side === 0) { ctx.moveTo(t, 60); ctx.lineTo(t, 130); ctx.lineTo(t + 30, 160); }
    if (side === 1) { ctx.moveTo(t, s - 60); ctx.lineTo(t, s - 130); ctx.lineTo(t - 30, s - 160); }
    if (side === 2) { ctx.moveTo(60, t); ctx.lineTo(130, t); ctx.lineTo(160, t + 30); }
    if (side === 3) { ctx.moveTo(s - 60, t); ctx.lineTo(s - 130, t); ctx.lineTo(s - 160, t - 30); }
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(212,166,74,0.9)";
  ctx.beginPath();
  ctx.moveTo(70, s - 70);
  ctx.lineTo(120, s - 70);
  ctx.lineTo(70, s - 120);
  ctx.closePath();
  ctx.fill();
}

function radial(inner, outer) {
  return canvasTex(256, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }, true);
}

function buildChip(quality) {
  const textures = [];
  const keep = (t) => (textures.push(t), t);

  const brushed = keep(canvasTex(1024, drawBrushed));
  brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
  const engraving = keep(canvasTex(1024, drawEngraving));
  const circuit = keep(canvasTex(1024, drawCircuit, true));
  const subDetail = keep(canvasTex(1024, drawSubstrate, true));
  const shadowTex = keep(radial("rgba(0,0,0,0.85)", "rgba(0,0,0,0)"));
  const glowTex = keep(radial("rgba(99,102,241,0.55)", "rgba(99,102,241,0)"));

  const mats = {
    substrate: new THREE.MeshPhysicalMaterial({ color: "#0a1611", roughness: 0.55, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.35 }),
    subDetail: new THREE.MeshBasicMaterial({ map: subDetail, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    gold: new THREE.MeshStandardMaterial({ color: "#d4a64a", metalness: 1, roughness: 0.25 }),
    solder: new THREE.MeshStandardMaterial({ color: "#b9bec6", metalness: 1, roughness: 0.3 }),
    ceramic: new THREE.MeshStandardMaterial({ color: "#8a7a62", metalness: 0, roughness: 0.5 }),
    die: new THREE.MeshPhysicalMaterial({
      color: "#161c3a",
      metalness: 0.35,
      roughness: 0.16,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      iridescence: quality === "low" ? 0 : 1,
      iridescenceIOR: 1.6,
      iridescenceThicknessMinimum: 240,
      iridescenceThicknessMaximum: 680,
    }),
    circuit: new THREE.MeshBasicMaterial({ map: circuit, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    tim: new THREE.MeshPhysicalMaterial({ color: "#8d939c", roughness: 0.7, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false }),
    lid: new THREE.MeshPhysicalMaterial({
      color: "#c9ccd1",
      metalness: 1,
      roughness: 1,
      roughnessMap: brushed,
      bumpMap: brushed,
      bumpScale: 0.15,
      anisotropy: quality === "low" ? 0 : 0.55,
    }),
    engraving: new THREE.MeshStandardMaterial({ color: "#7d838b", metalness: 1, roughness: 0.62, alphaMap: engraving, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    shadow: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }),
    glow: new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.55 }),
  };

  const geoms = [];
  const g = (geo) => (geoms.push(geo), geo);

  const decal = (size, mat, y) => {
    const m = new THREE.Mesh(g(new THREE.PlaneGeometry(size, size)), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    return m;
  };

  // (5) contacts: gold pads + solder balls under the substrate
  const contacts = new THREE.Group();
  const N = 14;
  const pitch = 0.155;
  const padGeo = g(new THREE.CylinderGeometry(0.058, 0.058, 0.01, 18));
  const ballGeo = g(new THREE.SphereGeometry(0.05, 14, 10));
  const pads = new THREE.InstancedMesh(padGeo, mats.gold, N * N);
  const balls = new THREE.InstancedMesh(ballGeo, mats.solder, N * N);
  const m4 = new THREE.Matrix4();
  let n = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const x = (i - (N - 1) / 2) * pitch;
      const z = (j - (N - 1) / 2) * pitch;
      m4.makeTranslation(x, -0.075, z);
      pads.setMatrixAt(n, m4);
      m4.makeTranslation(x, -0.118, z);
      balls.setMatrixAt(n, m4);
      n++;
    }
  }
  contacts.add(pads, balls);
  const shadow = decal(3.7, mats.shadow, -0.2);
  const glow = decal(4.2, mats.glow, -0.24);
  shadow.renderOrder = -2;
  glow.renderOrder = -1;
  contacts.add(shadow, glow);

  // (4) substrate with edge fingers and decoupling caps
  const substrate = new THREE.Group();
  substrate.add(new THREE.Mesh(g(new RoundedBoxGeometry(2.5, 0.14, 2.5, 3, 0.035)), mats.substrate));
  substrate.add(decal(2.42, mats.subDetail, 0.0705));
  const fingerGeo = g(new THREE.BoxGeometry(0.05, 0.02, 0.15));
  const fingers = new THREE.InstancedMesh(fingerGeo, mats.gold, 64);
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const pos = new THREE.Vector3();
  n = 0;
  for (let side = 0; side < 4; side++) {
    q.setFromAxisAngle(up, (side * Math.PI) / 2);
    for (let i = 0; i < 16; i++) {
      const t = -1.0 + (2.0 * i) / 15;
      pos.set(t, 0.081, 1.18).applyQuaternion(q);
      m4.compose(pos, q, one);
      fingers.setMatrixAt(n++, m4);
    }
  }
  substrate.add(fingers);
  const capGeo = g(new THREE.BoxGeometry(0.1, 0.045, 0.05));
  const caps = new THREE.InstancedMesh(capGeo, mats.ceramic, 12);
  n = 0;
  for (let side = 0; side < 4; side++) {
    q.setFromAxisAngle(up, (side * Math.PI) / 2);
    for (const t of [-0.5, 0, 0.5]) {
      pos.set(t, 0.0925, 1.0).applyQuaternion(q);
      m4.compose(pos, q, one);
      caps.setMatrixAt(n++, m4);
    }
  }
  substrate.add(caps);

  // (3) silicon die
  const die = new THREE.Group();
  const dieMesh = new THREE.Mesh(g(new RoundedBoxGeometry(1.1, 0.05, 1.1, 2, 0.008)), mats.die);
  dieMesh.position.y = 0.095;
  die.add(dieMesh, decal(1.04, mats.circuit, 0.1208));

  // (2) thermal interface
  const tim = new THREE.Group();
  const timMesh = new THREE.Mesh(g(new THREE.BoxGeometry(1.1, 0.012, 1.1)), mats.tim);
  timMesh.position.y = 0.126;
  tim.add(timMesh);

  // (1) integrated heat spreader: plate + skirt + etched marking
  const lid = new THREE.Group();
  const plate = new THREE.Mesh(g(new RoundedBoxGeometry(1.8, 0.11, 1.8, 4, 0.035)), mats.lid);
  plate.position.y = 0.187;
  lid.add(plate);
  const skirtA = g(new THREE.BoxGeometry(1.8, 0.062, 0.1));
  const skirtB = g(new THREE.BoxGeometry(0.1, 0.062, 1.6));
  for (const s of [-1, 1]) {
    const a = new THREE.Mesh(skirtA, mats.lid);
    a.position.set(0, 0.101, s * 0.85);
    const b = new THREE.Mesh(skirtB, mats.lid);
    b.position.set(s * 0.85, 0.101, 0);
    lid.add(a, b);
  }
  lid.add(decal(1.62, mats.engraving, 0.2428));

  const layers = [lid, tim, die, substrate, contacts];
  const inner = new THREE.Group();
  inner.add(...layers);
  const root = new THREE.Group();
  root.add(inner);

  return { root, inner, layers, glow, textures, mats, geoms, engraving };
}

// mode "scroll": the explode amount follows apiRef.current.setTarget(p) (0..1) from the stage's scroll position,
// eased toward it each frame. mode "manual": the Assembled / Exploded buttons tween it and scroll is ignored.
export default function ChipCanvas({ mode, exploded, showLabels, apiRef, onReady, onFail, onLabels }) {
  const hostRef = useRef(null);
  const canvasRef = useRef(null);
  const labelsRef = useRef(null);
  const ctl = useRef({ exploded, mode, set: null, follow: null });
  const cb = useRef({ onReady, onFail, onLabels });
  cb.current = { onReady, onFail, onLabels };
  const showRef = useRef(showLabels);
  showRef.current = showLabels;

  useEffect(() => {
    ctl.current.exploded = exploded;
    ctl.current.mode = mode;
    if (mode === "manual") ctl.current.set?.(exploded);
    else ctl.current.follow?.();
  }, [exploded, mode]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    const reduceMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fineMq = window.matchMedia("(hover: hover) and (pointer: fine)");
    let reduced = reduceMq.matches;

    let renderer = null;
    let scene = null;
    let camera = null;
    let chip = null;
    let envTex = null;
    let started = false;
    let failed = false;
    let active = false;
    let quality = "high";
    let raf = 0;
    let last = 0;
    let dirty = true;
    let readySent = false;
    let width = 0;
    let height = 0;
    let labelsOn = false;
    let labelWidths = [];

    // animation state
    let revealStart = -1;
    let explode = ctl.current.mode === "manual" && ctl.current.exploded ? 1 : 0;
    let target = explode;
    let tween = null;
    let tiltYaw = 0, tiltPitch = 0, tTiltYaw = 0, tTiltPitch = 0;
    let dragYaw = 0, dragPitch = 0, dragging = false, lastX = 0, lastY = 0, pointerId = -1;

    const labelEls = () => Array.from(labelsRef.current?.querySelectorAll("[data-layer]") ?? []);

    const measureLabels = () => {
      labelWidths = labelEls().map((el) => el.querySelector("[data-text]")?.offsetWidth ?? 0);
    };

    const pixelRatio = () => {
      if (quality === "low") return 1;
      return Math.min(window.devicePixelRatio || 1, window.innerWidth < 640 ? 1.5 : 2);
    };

    const fitCamera = () => {
      if (!camera || !height) return;
      camera.aspect = width / height;
      const p = explode;
      const halfH = lerp(0.205, 1.29, p);
      const R = Math.sqrt(HALF_DIAG * HALF_DIAG + halfH * halfH);
      const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
      const s = labelsOn ? LABEL_SHIFT * easeInOutCubic(p) : 0;
      const tanH = Math.tan(vHalf) * camera.aspect * (1 - s);
      const dV = R / Math.sin(vHalf);
      const dH = R / Math.sin(Math.atan(tanH));
      const d = Math.max(dV, dH) * lerp(1.28, 1.12, p);
      camera.position.set(0, 0, d);
      camera.near = Math.max(0.1, d - R * 2);
      camera.far = d + R * 3;
      camera.filmOffset = s * camera.getFilmWidth() * Math.tan(vHalf) * camera.aspect;
      camera.updateProjectionMatrix();
    };

    const v = new THREE.Vector3();
    let labelAlpha = -1;
    const placeLabels = () => {
      const els = labelEls();
      // labels fade in over the last part of the separation, so they never sit on top of a closed stack
      const a = labelsOn && showRef.current ? clamp01((explode - 0.6) / 0.3) : 0;
      if (Math.abs(a - labelAlpha) > 0.005 && labelsRef.current) {
        labelAlpha = a;
        labelsRef.current.style.opacity = a.toFixed(3);
      }
      if (!labelsOn || !chip || explode < 0.02) return;
      chip.root.updateMatrixWorld(true);
      els.forEach((el, i) => {
        const [h, y] = ANCHORS[i];
        let bx = -Infinity, by = 0;
        for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          v.set(sx * h, y, sz * h).applyMatrix4(chip.layers[i].matrixWorld).project(camera);
          const px = (v.x * 0.5 + 0.5) * width;
          if (px > bx) { bx = px; by = (-v.y * 0.5 + 0.5) * height; }
        }
        const tw = labelWidths[i] || 0;
        const x0 = bx + 8;
        const x1 = width - tw - 10;
        const len = Math.max(0, x1 - x0);
        const line = el.querySelector("[data-line]");
        const dot = el.querySelector("[data-dot]");
        const text = el.querySelector("[data-text]");
        if (line) line.style.transform = `translate3d(${x0}px, ${by}px, 0) scaleX(${len})`;
        if (dot) dot.style.transform = `translate3d(${x0 - 2.5}px, ${by - 2.5}px, 0)`;
        if (text) text.style.transform = `translate3d(0, ${by}px, 0) translateY(-50%)`;
      });
    };

    const resize = () => {
      const r = host.getBoundingClientRect();
      width = Math.max(1, Math.round(r.width));
      height = Math.max(1, Math.round(r.height));
      const on = width >= LABEL_MIN_WIDTH;
      if (on !== labelsOn) {
        labelsOn = on;
        cb.current.onLabels?.(on);
      }
      measureLabels();
      if (renderer) {
        renderer.setPixelRatio(pixelRatio());
        renderer.setSize(width, height, false);
      }
      fitCamera();
      kick();
    };

    const init = () => {
      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== "low", alpha: true, powerPreference: "high-performance" });
        if (!renderer.getContext()) throw new Error("no webgl");
      } catch (e) {
        renderer = null;
        failed = true;
        cb.current.onFail?.();
        return false;
      }
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMappingExposure = reduced ? 1 : 0;

      scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      envTex = pmrem.fromScene(room, 0.04).texture;
      room.dispose?.();
      pmrem.dispose();
      scene.environment = envTex;
      scene.environmentIntensity = 0.75;

      const key = new THREE.DirectionalLight("#ffe9cf", 2.4);
      key.position.set(-3, 4, 5);
      const rim = new THREE.DirectionalLight("#5fe3ff", 1.8);
      rim.position.set(4, 1.5, -3);
      const fill = new THREE.HemisphereLight("#c9d4ff", "#05080f", 0.22);
      scene.add(key, rim, fill);

      camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
      camera.lookAt(0, 0, 0);

      chip = buildChip(quality);
      chip.glow.visible = quality !== "low";
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      chip.textures.forEach((t) => (t.anisotropy = Math.min(8, maxAniso)));
      scene.add(chip.root);

      // Redraw the etched text once the display font has loaded.
      const fonts = document.fonts;
      Promise.resolve(fonts?.load ? fonts.load("600 64px Geist").then(() => fonts.ready) : undefined).then(() => {
        if (!chip) return;
        chip.engraving.userData.redraw();
        kick();
      }, () => {});

      canvas.addEventListener("webglcontextlost", onLost);
      resize();
      if (!reduced) revealStart = performance.now();
      return true;
    };

    const onLost = (e) => {
      e.preventDefault();
      failed = true;
      cb.current.onFail?.();
      stopLoop();
    };

    const apply = (now) => {
      const r = revealStart < 0 ? 1 : clamp01((now - revealStart) / 1800);
      const er = easeOutQuart(r);
      const p = explode;
      chip.root.rotation.set(
        lerp(ELEV_ASSEMBLED, ELEV_EXPLODED, easeInOutCubic(p)) + (1 - er) * 0.45 + tiltPitch + dragPitch,
        YAW - (1 - er) * 0.9 + tiltYaw + dragYaw,
        0,
      );
      chip.root.position.y = -(1 - er) * 0.7;
      chip.layers.forEach((l, i) => (l.position.y = LIFTS[i] * p));
      chip.inner.position.y = -lerp(0.04, 0.7, p);
      renderer.toneMappingExposure = 0.02 + 0.98 * er;
      return r < 1;
    };

    const frame = (now) => {
      raf = 0;
      if (!active || !renderer || failed) return;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      let moving = false;

      if (tween) {
        const t = clamp01((now - tween.start) / 900);
        explode = lerp(tween.from, tween.to, easeInOutCubic(t));
        if (t >= 1) tween = null;
        moving = true;
        fitCamera();
      } else if (ctl.current.mode !== "manual" && Math.abs(target - explode) > 1e-4) {
        // scroll-driven: critically damped follow, so a flick of the wheel still reads as a smooth separation
        explode += (target - explode) * (1 - Math.exp(-dt * 7));
        if (Math.abs(target - explode) <= 1e-4) explode = target;
        moving = true;
        fitCamera();
      }

      const k = 1 - Math.exp(-dt * 5);
      tiltYaw += (tTiltYaw - tiltYaw) * k;
      tiltPitch += (tTiltPitch - tiltPitch) * k;
      if (Math.abs(tTiltYaw - tiltYaw) > 1e-4 || Math.abs(tTiltPitch - tiltPitch) > 1e-4) moving = true;
      if (!dragging) {
        const kb = 1 - Math.exp(-dt * 3);
        dragYaw -= dragYaw * kb;
        dragPitch -= dragPitch * kb;
        if (Math.abs(dragYaw) > 1e-4 || Math.abs(dragPitch) > 1e-4) moving = true;
      }

      if (apply(now)) moving = true;

      if (moving || dirty || dragging) {
        renderer.render(scene, camera);
        placeLabels();
        dirty = false;
        if (!readySent) {
          readySent = true;
          cb.current.onReady?.();
        }
      }
      if (moving || dragging) raf = requestAnimationFrame(frame);
    };

    function kick() {
      dirty = true;
      if (!raf && active && started && !failed) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }
    const stopLoop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    const setTarget = (p) => {
      target = clamp01(p);
      if (ctl.current.mode === "manual") return;
      if (reduced || !started) {
        explode = target;
        fitCamera();
      }
      kick();
    };
    if (apiRef) apiRef.current = { setTarget };
    ctl.current.follow = () => {
      tween = null;
      kick();
    };

    ctl.current.set = (on) => {
      const to = on ? 1 : 0;
      if (reduced || !started) {
        explode = to;
        tween = null;
        fitCamera();
      } else {
        tween = { from: explode, to, start: performance.now() };
      }
      kick();
    };

    // Desktop: gentle damped tilt toward the cursor (±8°).
    const onWinMove = (e) => {
      if (reduced || e.pointerType !== "mouse" || !fineMq.matches || dragging) return;
      const r = host.getBoundingClientRect();
      const nx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2)));
      const ny = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (window.innerHeight / 2)));
      tTiltYaw = nx * 0.14;
      tTiltPitch = ny * 0.1;
      kick();
    };
    // Any pointer: drag on the canvas rotates it (touch-action: pan-y keeps vertical scroll), eases back on release.
    const onDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      dragging = true;
      pointerId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
      kick();
    };
    const onMove = (e) => {
      if (!dragging || e.pointerId !== pointerId) return;
      dragYaw = Math.max(-1.2, Math.min(1.2, dragYaw + (e.clientX - lastX) * 0.008));
      dragPitch = Math.max(-0.35, Math.min(0.35, dragPitch + (e.clientY - lastY) * 0.004));
      lastX = e.clientX;
      lastY = e.clientY;
      kick();
    };
    const onUp = (e) => {
      if (e.pointerId !== pointerId) return;
      dragging = false;
      pointerId = -1;
      kick();
    };
    const onReduce = () => {
      reduced = reduceMq.matches;
      if (reduced) {
        revealStart = -1;
        tTiltYaw = tTiltPitch = 0;
        if (tween) {
          explode = tween.to;
          tween = null;
          fitCamera();
        }
      }
      kick();
    };

    const applyQuality = () => {
      if (!renderer) return;
      renderer.setPixelRatio(pixelRatio());
      renderer.setSize(width, height, false);
      if (chip) chip.glow.visible = quality !== "low";
      kick();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    window.addEventListener("pointermove", onWinMove, { passive: true });
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    reduceMq.addEventListener?.("change", onReduce);

    const onGate = ({ active: a, quality: qual }) => {
      active = a;
      if (qual && qual !== quality) {
        quality = qual;
        applyQuality();
      }
      if (failed) return;
      if (a && !started) started = init();
      if (a && started) kick();
      else stopLoop();
    };
    const gate = window.originkitMotion;
    const stopGate = gate?.watch ? gate.watch(host, onGate) : (onGate({ active: true, quality: "high" }), null);

    return () => {
      stopGate?.();
      stopLoop();
      ctl.current.set = null;
      ctl.current.follow = null;
      if (apiRef) apiRef.current = null;
      ro.disconnect();
      window.removeEventListener("pointermove", onWinMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("webglcontextlost", onLost);
      reduceMq.removeEventListener?.("change", onReduce);
      if (chip) {
        chip.geoms.forEach((g) => g.dispose());
        Object.values(chip.mats).forEach((m) => m.dispose());
        chip.textures.forEach((t) => t.dispose());
        chip.root.traverse((o) => o.isInstancedMesh && o.dispose?.());
        chip = null;
      }
      envTex?.dispose();
      renderer?.dispose();
      renderer = null;
      scene = null;
    };
  }, []);

  return (
    <div ref={hostRef} className="absolute inset-0">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block h-full w-full cursor-grab active:cursor-grabbing"
        style={{ touchAction: "pan-y" }}
      />
      <div
        ref={labelsRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ opacity: 0 }}
      >
        {LAYER_NAMES.map((name, i) => (
          <div key={name} data-layer="">
            <span data-line="" className="absolute left-0 top-0 block h-px w-px origin-left" style={{ background: "rgba(154,164,182,0.45)" }} />
            <span data-dot="" className="absolute left-0 top-0 block h-[5px] w-[5px] rounded-full" style={{ border: "1px solid rgba(154,164,182,0.8)" }} />
            <span
              data-text=""
              className="absolute right-0 top-0 whitespace-nowrap"
              style={{ fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--muted)" }}
            >
              <span style={{ color: "var(--gold)" }}>{String(i + 1).padStart(2, "0")}</span>&nbsp;&nbsp;<span style={{ color: "var(--fg)" }}>{name}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

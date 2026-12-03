// @ts-nocheck -- vendored OriginKit component; three.js ships no bundled types in this project.
/* eslint-disable */
// Delivered by Originkit · stack: nextjs · styling: tailwind
// Set these props to match the Originkit preview:
//   core={{"glow":1,"size":100,"turn":0,"color":"#C07A10","light":"#FFE6A8","bareSpin":1}}
//   font={{"variant":"Regular","fontSize":128,"fontStyle":"normal","textAlign":"center","fontFamily":"Inter","fontWeight":700,"lineHeight":1.1,"letterSpacing":0}}
//   stone={{"glow":"#FFCC26","wall":"#065C3C","depth":"#5FCF9F","frost":1,"glass":"#B8F7DC","veils":"#9FD9C0","roughness":0.42,"thickness":0.35,"colourDepth":1.4}}
//   motion={{"bob":1,"lean":0,"spin":1}}
//   breaking={{"dust":1,"flare":5.5,"charge":1.4,"pieces":84,"gravity":100,"chipSize":1,"chipDepth":1,"chipPieces":14}}
//   coreMoon={{"glow":1,"size":100,"turn":0,"color":"#A8862C","light":"#FFE2A8","bareSpin":1}}
//   coreRose={{"glow":1,"size":100,"turn":0,"color":"#A80C3A","light":"#FF9AB8","bareSpin":1}}
//   coreTide={{"glow":1,"size":100,"turn":0,"color":"#0A5AA0","light":"#8AE0FF","bareSpin":1}}
//   coreEmber={{"glow":1,"size":100,"turn":0,"color":"#B02A08","light":"#FFA060","bareSpin":1}}
//   coreFrost={{"glow":1,"size":100,"turn":0,"color":"#1F5FB0","light":"#A8D8FF","bareSpin":1}}
//   placement={{"x":0,"y":0,"tilt":0,"angle":0}}
//   stoneMoon={{"glow":"#C8A8FF","wall":"#2A0E55","depth":"#8A5CD6","frost":1,"glass":"#D2B6FF","veils":"#D6C2F5","roughness":0.42,"thickness":0.35,"colourDepth":1.4}}
//   stoneRose={{"glow":"#FF5C8E","wall":"#5A0828","depth":"#E0628E","frost":1,"glass":"#FFBFD4","veils":"#FFC6DA","roughness":0.42,"thickness":0.35,"colourDepth":1.4}}
//   stoneTide={{"glow":"#22C8F0","wall":"#033848","depth":"#1F94AC","frost":1,"glass":"#96ECEE","veils":"#9ADCE4","roughness":0.42,"thickness":0.35,"colourDepth":1.4}}
//   stoneEmber={{"glow":"#FF6A1A","wall":"#5A1206","depth":"#E04A22","frost":1,"glass":"#FFC09C","veils":"#FFB89A","roughness":0.42,"thickness":0.35,"colourDepth":1.4}}
//   stoneFrost={{"glow":"#5FB8FF","wall":"#0A2A55","depth":"#4F8FD6","frost":1,"glass":"#A9D6FF","veils":"#B4D8FF","roughness":0.42,"thickness":0.35,"colourDepth":1.4}}
"use client"

import { useEffect, useRef, useState } from "react"
import type { CSSProperties } from "react"
import * as THREE from "three"
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js"
import { TessellateModifier } from "three/examples/jsm/modifiers/TessellateModifier.js"
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js"
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js"
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js"
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js"
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import * as CANNON from "cannon-es"

/**
 * Chisel Gem — a faceted green-quartz stone floating in the dark with an amber
 * lightning bolt cast inside it. Click the glass and a chip flies off; keep
 * clicking to hammer your way in. Double-click and it charges, glows and
 * bursts apart; double-click again and every shard flies back into place.
 *
 * The stone is a jittered convex hull, tessellated and hammered with two
 * Voronoi fields into conchoidal scoops, drawn as transmissive glass with a
 * dark far wall and floating veils inside. Breaking it fractures the hull into
 * Voronoi cells once (spread over frames), glues neighbours by shared face
 * area, and hands loose groups to a rigid-body world that lands them on an
 * invisible floor.
 *
 * What it does to behave well as a component:
 *   - low-power GPU, no preserved drawing buffer, no canvas MSAA (the
 *     composer's own 4× target does the antialiasing, so the image is the same);
 *   - draws at most 60 fps, 30 fps when only the glow flicker moves, and
 *     nothing at all once a reduced-motion scene has settled;
 *   - render resolution drops on its own when frames run long (floor 0.6) and
 *     comes back when they are quick again;
 *   - a lost WebGL context is rebuilt on restore instead of staying dead;
 *   - pointer listeners sit on the root, not the canvas;
 *   - "Your word" is traced in the panel's Font (Inter by default) instead of
 *     the system face, so every Font field reaches the glyphs.
 */

// ── types ────────────────────────────────────────────────────────────────────

type SymbolKind = "bolt" | "flame" | "snowflake" | "crescent" | "drop" | "heart" | "clover" | "leaf" | "404" | "text"
/** "auto" puts the stone type's own symbol inside. */
type SymbolChoice = SymbolKind | "auto"
type GemType = "storm" | "ember" | "frost" | "moon" | "tide" | "rose"

interface FontValue {
    fontFamily?: string
    fontWeight?: number | string
    fontStyle?: string
    fontSize?: number | string
    letterSpacing?: number | string
    lineHeight?: number | string
    textAlign?: string
    variant?: string
}

interface StoneLook {
    /** Glass tint (transmission colour). */
    glass: string
    /** Colour the glass deepens to with thickness (attenuation). */
    depth: string
    /** The dark inner far wall seen through the glass. */
    wall: string
    /** Floating veils inside the stone. */
    veils: string
    /** Inner glow round the symbol. */
    glow: string
    /** Distance over which the depth colour builds up. */
    colourDepth: number
    thickness: number
    roughness: number
    /** Brightness of the frosted chip scars. */
    frost: number
}

interface CoreLook {
    color: string
    light: string
    glow: number
    /** Symbol size, % of its fitted size. */
    size: number
    /** Turn of the symbol in the stone's plane, degrees. */
    turn: number
    /** How fast the bare symbol spins once every chip is gone. */
    bareSpin: number
}

interface Placement {
    x: number
    y: number
    angle: number
    tilt: number
}

interface Breaking {
    pieces: number
    chipSize: number
    chipDepth: number
    chipPieces: number
    /** % of the default gravity. */
    gravity: number
    /** Seconds the double-click charge builds before the burst. */
    charge: number
    flare: number
    dust: number
}

interface Motion {
    spin: number
    bob: number
    /** Lean of the stone off vertical, degrees (it precesses as it spins). */
    lean: number
}

export interface ChiselGemProps {
    /** Which stone: its glass, glow, shape and the symbol inside. */
    gem?: GemType
    /** What is cast inside the stone; "auto" follows the stone type. */
    symbol?: SymbolChoice
    /** Your word, when Inside is "Your word". One line per row. */
    word?: string
    /** Ground colour. Drag its alpha to 0 for a transparent canvas. */
    background?: string
    font?: FontValue
    /** Storm Quartz's glass (each type keeps its own, below). */
    stone?: Partial<StoneLook>
    /** Storm Quartz's symbol. */
    core?: Partial<CoreLook>
    stoneEmber?: Partial<StoneLook>
    coreEmber?: Partial<CoreLook>
    stoneFrost?: Partial<StoneLook>
    coreFrost?: Partial<CoreLook>
    stoneMoon?: Partial<StoneLook>
    coreMoon?: Partial<CoreLook>
    stoneTide?: Partial<StoneLook>
    coreTide?: Partial<CoreLook>
    stoneRose?: Partial<StoneLook>
    coreRose?: Partial<CoreLook>
    bloom?: number
    exposure?: number
    placement?: Partial<Placement>
    breakable?: boolean
    breaking?: Partial<Breaking>
    /** Drag to turn the stone round. */
    drag?: boolean
    motion?: Partial<Motion>
    /** How big the stone draws in its frame, %. */
    scale?: number
    style?: CSSProperties
}

// ── defaults (one source of truth for signature + panel) ─────────────────────

const DEFAULT_STONE: StoneLook = {
    glass: "#B8F7DC",
    depth: "#5FCF9F",
    wall: "#065C3C",
    veils: "#9FD9C0",
    glow: "#FFCC26",
    colourDepth: 1.4,
    thickness: 0.35,
    roughness: 0.42,
    frost: 1,
}
const DEFAULT_CORE: CoreLook = { color: "#C07A10", light: "#FFE6A8", glow: 1, size: 100, turn: 0, bareSpin: 1 }
const DEFAULT_PLACEMENT: Placement = { x: 0, y: 0, angle: 0, tilt: 0 }
const DEFAULT_BREAKING: Breaking = {
    pieces: 84,
    chipSize: 1,
    chipDepth: 1,
    chipPieces: 14,
    gravity: 100,
    charge: 1.4,
    flare: 5.5,
    dust: 1,
}
const DEFAULT_MOTION: Motion = { spin: 1, bob: 1, lean: 0 }
/** The word is traced at 128 px; Size scales it from there. */
const WORD_RASTER = 128
const DEFAULT_FONT: FontValue = {
    fontFamily: "Inter",
    fontWeight: 700,
    fontStyle: "normal",
    fontSize: WORD_RASTER,
    letterSpacing: 0,
    lineHeight: 1.1,
    textAlign: "center",
}
const DEFAULT_GRAVITY = 26
/** Reference frame. The camera pulls back below this aspect so the stone is contained. */
const REF_W = 720
const REF_H = 900
const REF_ASPECT = 0.72

// The stone: green quartz, nine-sided, struck through with an amber bolt.
// Seeds of the other stone types (each draws its own silhouette).
const EMBER_SEED = 1972
const FROST_SEED = 3933
const MOON_SEED = 10667
const TIDE_SEED = 10408
const ROSE_SEED = 3119
const STONE = {
    seed: 1337,
    noise: 0,
    tilt: 0.22,
    scale: 1,
    shape: {
        sides: 9,
        aj: 0.22,
        rj: [0.78, 1.2],
        yj: 0.16,
        z: 0.8,
        rings: [
            { y: -1.7, r: 0.72 },
            { y: -1.25, r: 1.06 },
            { y: -0.7, r: 1.22 },
            { y: -0.15, r: 1.26 },
            { y: 0.4, r: 1.22 },
            { y: 0.9, r: 1.1 },
            { y: 1.35, r: 0.9 },
            { y: 1.75, r: 0.53 },
        ],
        top: { y: 2.3, x: 0.12, z: 0.1 },
        bot: { y: -2.1, x: 0.15, z: 0.1 },
        chips: { n: 26, y: [-1.6, 1.7], rx: [0.98, 1.3], rz: [0.7, 0.98] },
        crown: { n: 14, y: [1.25, 2.05], r: [0.3, 0.8] },
    },
    hammer: {
        bigS: 1,
        bigT: 0.66,
        bigD: 0.24,
        midS: 3,
        midT: 0.86,
        midD: 0.05,
        bites: { n: 5, y: [-1.5, 1.8], rad: [0.45, 0.75], abs: [1.22, 0.98] },
    },
    veils: { n: 14, x: 0.6, y: [-1.3, 1.4], z: 0.35, len: [0.3, 1.1] },
    glass: {
        wallEm: 0x011a12,
        edge: [2e-3, 0.02, 0.012],
        core: [0.2, 0.16, 0.03],
        frost: [0.05, 0.07, 0.06],
        veilEm: 0x12302a,
        veilDark: 0x0a2e22,
    },
    symbol: {
        defaultValue: "auto",
        kind: "bolt" as SymbolKind,
        edge: [1.4, 0.7, 0.08],
        core: [3, 2.3, 1],
        lightI: 2.2,
        pos: [0.02, 0.05],
        scale: [1.05, 1.25],
        rot: -0.08,
    },
}

/**
 * Stone types. Each is a whole stone: its own seed (so its own silhouette, scoops and
 * veils), lean, glass palette, inner glow and the symbol cast inside. Storm is the
 * stone above, unchanged.
 */
interface TypeSpec {
    seed: number
    tilt: number
    glass: string
    depth: string
    wall: string
    veils: string
    glow: string
    symbol: SymbolKind
    body: string
    light: string
    wallEm: number
    veilEm: number
    veilDark: number
    frost: number[]
    /** Symbol heat: rim colour to white-hot core (HDR). */
    symEdge: number[]
    symCore: number[]
    lightI: number
    pos?: number[]
    scale?: number[]
    /** How tight the white-hot core sits in the symbol (larger = tighter). */
    coreShape?: number[]
    /** Studio fill and rim light tints, so glints carry the stone's own hue. */
    fill: number
    rim: number
    rot: number
}
const GEM_TYPES: Record<GemType, TypeSpec> = {
    storm: {
        seed: STONE.seed, tilt: STONE.tilt,
        glass: "#B8F7DC", depth: "#5FCF9F", wall: "#065C3C", veils: "#9FD9C0", glow: "#FFCC26",
        symbol: "bolt", body: "#C07A10", light: "#FFE6A8",
        wallEm: STONE.glass.wallEm, veilEm: STONE.glass.veilEm, veilDark: STONE.glass.veilDark, frost: STONE.glass.frost,
        symEdge: STONE.symbol.edge, symCore: STONE.symbol.core, lightI: STONE.symbol.lightI,
        pos: STONE.symbol.pos, scale: STONE.symbol.scale, fill: 0xe8fff4, rim: 0xbfffe0, rot: STONE.symbol.rot,
    },
    ember: {
        seed: EMBER_SEED, tilt: -0.18,
        glass: "#FFC09C", depth: "#E04A22", wall: "#5A1206", veils: "#FFB89A", glow: "#FF6A1A",
        symbol: "flame", body: "#B02A08", light: "#FFA060",
        wallEm: 0x1c0602, veilEm: 0x34140a, veilDark: 0x2e0c06, frost: [0.08, 0.05, 0.04],
        symEdge: [1.2, 0.22, 0.02], symCore: [1.9, 0.75, 0.15], lightI: 1.8, scale: [1.0, 1.0], coreShape: [1.4, 1.4], fill: 0xfff0e6, rim: 0xffd0b0, rot: 0.04,
    },
    frost: {
        seed: FROST_SEED, tilt: 0.14,
        glass: "#A9D6FF", depth: "#4F8FD6", wall: "#0A2A55", veils: "#B4D8FF", glow: "#5FB8FF",
        symbol: "snowflake", body: "#1F5FB0", light: "#A8D8FF",
        wallEm: 0x02101f, veilEm: 0x12243a, veilDark: 0x0a1c33, frost: [0.05, 0.06, 0.08],
        symEdge: [0.15, 0.45, 1.2], symCore: [0.9, 1.4, 2.0], lightI: 1.8, scale: [0.95, 0.95], coreShape: [1.4, 1.4], fill: 0xeef6ff, rim: 0xc0dcff, rot: 0,
    },
    moon: {
        seed: MOON_SEED, tilt: -0.22,
        glass: "#D2B6FF", depth: "#8A5CD6", wall: "#2A0E55", veils: "#D6C2F5", glow: "#C8A8FF",
        symbol: "crescent", body: "#A8862C", light: "#FFE2A8",
        wallEm: 0x0e0620, veilEm: 0x261640, veilDark: 0x1c0c36, frost: [0.07, 0.05, 0.08],
        symEdge: [0.9, 0.65, 0.2], symCore: [1.7, 1.45, 0.8], lightI: 1.8, scale: [0.8, 0.8], coreShape: [1.4, 1.4], fill: 0xf4eeff, rim: 0xdcc8ff, rot: 0.35,
    },
    tide: {
        seed: TIDE_SEED, tilt: 0.2,
        glass: "#96ECEE", depth: "#1F94AC", wall: "#033848", veils: "#9ADCE4", glow: "#22C8F0",
        symbol: "drop", body: "#0A5AA0", light: "#8AE0FF",
        wallEm: 0x01141a, veilEm: 0x0e2c34, veilDark: 0x06242e, frost: [0.04, 0.07, 0.08],
        symEdge: [0.05, 0.4, 1.2], symCore: [0.6, 1.4, 1.9], lightI: 1.8, scale: [0.85, 0.85], coreShape: [1.4, 1.4], fill: 0xe8ffff, rim: 0xb8f4f4, rot: 0,
    },
    rose: {
        seed: ROSE_SEED, tilt: -0.15,
        glass: "#FFBFD4", depth: "#E0628E", wall: "#5A0828", veils: "#FFC6DA", glow: "#FF5C8E",
        symbol: "heart", body: "#A80C3A", light: "#FF9AB8",
        wallEm: 0x1c020c, veilEm: 0x34101e, veilDark: 0x2c0818, frost: [0.08, 0.05, 0.06],
        symEdge: [1.2, 0.08, 0.25], symCore: [1.9, 0.6, 0.9], lightI: 1.8, scale: [0.8, 0.8], coreShape: [1.4, 1.4], fill: 0xfff0f4, rim: 0xffc8d8, rot: 0,
    },
}

/**
 * Every type keeps its own Stone and Symbol settings, so picking a type opens panels
 * already holding its colours. Storm uses the original keys (stone, core).
 */
const LOOK_KEYS: Record<GemType, [keyof ChiselGemProps, keyof ChiselGemProps]> = {
    storm: ["stone", "core"],
    ember: ["stoneEmber", "coreEmber"],
    frost: ["stoneFrost", "coreFrost"],
    moon: ["stoneMoon", "coreMoon"],
    tide: ["stoneTide", "coreTide"],
    rose: ["stoneRose", "coreRose"],
}
const lookOf = (t: TypeSpec): StoneLook => ({ ...DEFAULT_STONE, glass: t.glass, depth: t.depth, wall: t.wall, veils: t.veils, glow: t.glow })
const coreOf = (t: TypeSpec): CoreLook => ({ ...DEFAULT_CORE, color: t.body, light: t.light })
const STONE_LOOKS: Record<GemType, StoneLook> = {
    storm: lookOf(GEM_TYPES.storm),
    ember: lookOf(GEM_TYPES.ember),
    frost: lookOf(GEM_TYPES.frost),
    moon: lookOf(GEM_TYPES.moon),
    tide: lookOf(GEM_TYPES.tide),
    rose: lookOf(GEM_TYPES.rose),
}
const CORE_LOOKS: Record<GemType, CoreLook> = {
    storm: coreOf(GEM_TYPES.storm),
    ember: coreOf(GEM_TYPES.ember),
    frost: coreOf(GEM_TYPES.frost),
    moon: coreOf(GEM_TYPES.moon),
    tide: coreOf(GEM_TYPES.tide),
    rose: coreOf(GEM_TYPES.rose),
}

const TAU = Math.PI * 2
const DEG = Math.PI / 180
const DISPERSION = 0.12
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) ? v : d)

// ── colour ───────────────────────────────────────────────────────────────────

const colorScratch = new THREE.Color()
/** Any CSS colour → 0xRRGGBB (sRGB), or the fallback. */
function hexOf(css: unknown, fallback: number): number {
    if (typeof css !== "string" || !css.trim()) return fallback
    const s = css.trim()
    const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s)
    if (m) return parseInt(m[1], 16)
    const r = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s)
    if (r) return (clamp(Math.round(+r[1]), 0, 255) << 16) | (clamp(Math.round(+r[2]), 0, 255) << 8) | clamp(Math.round(+r[3]), 0, 255)
    try {
        colorScratch.setStyle(s)
        return colorScratch.getHex()
    } catch {
        return fallback
    }
}
function alphaOf(css: unknown): number {
    if (typeof css !== "string") return 1
    const s = css.trim()
    const m = /^#?[0-9a-f]{6}([0-9a-f]{2})$/i.exec(s)
    if (m) return parseInt(m[1], 16) / 255
    const r = /^rgba\([^)]*[,/]\s*([\d.]+)(%?)\s*\)$/i.exec(s)
    if (r) return clamp(r[2] ? +r[1] / 100 : +r[1], 0, 1)
    if (s === "transparent") return 0
    return 1
}
/** Recolour an HDR light vector while keeping its strength. */
function recolour(v: number[], hex: number | null): number[] {
    if (hex === null) return v
    const e = Math.hypot(v[0], v[1], v[2])
    const c = new THREE.Color(hex)
    const i = Math.hypot(c.r, c.g, c.b) || 1
    return [(c.r / i) * e, (c.g / i) * e, (c.b / i) * e]
}

// ── fonts ────────────────────────────────────────────────────────────────────

/** Framer sends sizes as numbers or CSS strings; em, % and bare line heights are relative to the size. */
function fontLen(v: unknown, size: number, fallback: number, bareIsEm: boolean): number {
    if (typeof v === "number" && isFinite(v)) return bareIsEm ? v * size : v
    if (typeof v !== "string" || !v.trim()) return fallback
    const n = parseFloat(v)
    if (!isFinite(n)) return fallback
    if (/r?em\s*$/i.test(v)) return n * size
    if (/%\s*$/.test(v)) return (n / 100) * size
    if (/px\s*$/i.test(v)) return n
    return bareIsEm ? n * size : n
}
const VARIANT_WEIGHTS: Record<string, number> = {
    thin: 100, hairline: 100, extralight: 200, ultralight: 200, light: 300, regular: 400, normal: 400,
    medium: 500, semibold: 600, demibold: 600, bold: 700, extrabold: 800, ultrabold: 800, black: 900, heavy: 900,
}
function familyOf(f: FontValue): string {
    const fam = typeof f.fontFamily === "string" ? f.fontFamily.trim() : ""
    return fam || (DEFAULT_FONT.fontFamily as string)
}
function weightOf(f: FontValue): number {
    const w = Number(f.fontWeight)
    if (isFinite(w) && w > 0) return clamp(Math.round(w), 100, 900)
    const v = typeof f.variant === "string" ? f.variant.toLowerCase().replace(/[\s-]|italic/g, "") : ""
    return VARIANT_WEIGHTS[v] ?? 700
}
function italicOf(f: FontValue): boolean {
    return f.fontStyle === "italic" || (typeof f.variant === "string" && /italic/i.test(f.variant))
}
function fontCss(f: FontValue, px: number): string {
    const fam = familyOf(f)
    const famCss = /[,"']/.test(fam) ? fam : `"${fam}"`
    return `${italicOf(f) ? "italic" : "normal"} ${weightOf(f)} ${px}px ${famCss}, -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif`
}
function fontKeyOf(f: FontValue): string {
    return [familyOf(f), weightOf(f), italicOf(f), String(f.fontSize), String(f.letterSpacing), String(f.lineHeight), String(f.textAlign)].join("|")
}

const requestedFonts = new Set<string>()
/** Ask Google Fonts for the exact weight and italic axis, wait for the sheet, then load the face. */
function ensureFont(doc: Document, f: FontValue, onReady: () => void): void {
    const fam = familyOf(f)
    const fonts = doc.fonts
    if (!fonts || /[,"']/.test(fam) || /^(serif|sans-serif|monospace|system-ui|cursive|fantasy)$/i.test(fam)) {
        onReady()
        return
    }
    const load = () => fonts.load(fontCss(f, 40), "Aa").then(onReady, onReady)
    const w = weightOf(f)
    const it = italicOf(f)
    const key = `${fam}|${w}|${it}`
    let registered = false
    fonts.forEach((face) => {
        if (face.family.replace(/^["']|["']$/g, "") !== fam || (face.style === "italic") !== it) return
        const [lo, hi = lo] = String(face.weight).split(/\s+/).map(Number)
        if (w >= lo && w <= hi) registered = true
    })
    if (registered || requestedFonts.has(key)) {
        load()
        return
    }
    requestedFonts.add(key)
    const link = doc.createElement("link")
    link.rel = "stylesheet"
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam).replace(/%20/g, "+")}:ital,wght@${it ? 1 : 0},${w}&display=swap`
    link.onload = load
    link.onerror = onReady
    doc.head.appendChild(link)
}

// ── word → outlines (raster, marching squares, simplify) ─────────────────────

type Pt2 = [number, number]

function marchingSquares(g: Float32Array, w: number, h: number): Pt2[][] {
    const at = (x: number, y: number) => g[y * w + x]
    const segs: number[][] = []
    const lerp = (a: number, b: number) => (0.5 - a) / (b - a)
    for (let y = 0; y < h - 1; y++)
        for (let x = 0; x < w - 1; x++) {
            const u = at(x, y), f = at(x + 1, y), p = at(x + 1, y + 1), q = at(x, y + 1)
            let m = (u > 0.5 ? 8 : 0) | (f > 0.5 ? 4 : 0) | (p > 0.5 ? 2 : 0) | (q > 0.5 ? 1 : 0)
            if (m === 0 || m === 15) continue
            const top: Pt2 = [x + lerp(u, f), y], right: Pt2 = [x + 1, y + lerp(f, p)], bot: Pt2 = [x + lerp(q, p), y + 1], left: Pt2 = [x, y + lerp(u, q)]
            if ((m === 5 || m === 10) && (u + f + p + q) / 4 > 0.5) m = m === 5 ? 10 : 5
            const T = (a: Pt2, b: Pt2) => segs.push([a[0], a[1], b[0], b[1]])
            switch (m) {
                case 1: T(left, bot); break
                case 2: T(bot, right); break
                case 3: T(left, right); break
                case 4: T(right, top); break
                case 5: T(left, top); T(bot, right); break
                case 6: T(bot, top); break
                case 7: T(left, top); break
                case 8: T(top, left); break
                case 9: T(top, bot); break
                case 10: T(top, right); T(bot, left); break
                case 11: T(top, right); break
                case 12: T(right, left); break
                case 13: T(right, bot); break
                case 14: T(bot, left); break
            }
        }
    const key = (x: number, y: number) => `${Math.round(x * 4096)},${Math.round(y * 4096)}`
    const starts = new Map<string, number[]>()
    segs.forEach((s, i) => {
        const k = key(s[0], s[1])
        const l = starts.get(k)
        if (l) l.push(i)
        else starts.set(k, [i])
    })
    const used = new Uint8Array(segs.length)
    const loops: Pt2[][] = []
    for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue
        const loop: Pt2[] = []
        let cur = i
        for (let n = 0; n < segs.length + 2; n++) {
            used[cur] = 1
            const s = segs[cur]
            loop.push([s[0], s[1]])
            const next = (starts.get(key(s[2], s[3])) ?? []).find((j) => !used[j])
            if (next === undefined) break
            cur = next
        }
        if (loop.length >= 3) loops.push(loop)
    }
    return loops
}

function simplify(pts: Pt2[], tol: number): Pt2[] {
    if (pts.length < 4) return pts
    const keep = new Uint8Array(pts.length)
    keep[0] = 1
    keep[pts.length - 1] = 1
    const stack: [number, number][] = [[0, pts.length - 1]]
    const tol2 = tol * tol
    while (stack.length) {
        const [a, b] = stack.pop() as [number, number]
        if (b - a < 2) continue
        const [ax, ay] = pts[a], [bx, by] = pts[b]
        const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy
        let best = -1, bi = -1
        for (let i = a + 1; i < b; i++) {
            const [px, py] = pts[i]
            let d: number
            if (len2 < 1e-12) d = (px - ax) ** 2 + (py - ay) ** 2
            else {
                const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2))
                d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            }
            if (d > best) {
                best = d
                bi = i
            }
        }
        if (best > tol2 && bi > 0) {
            keep[bi] = 1
            stack.push([a, bi], [bi, b])
        }
    }
    const out: Pt2[] = []
    for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i])
    return out.length >= 3 ? out : pts
}

function signedArea(p: Pt2[]): number {
    let t = 0
    for (let i = 0, n = p.length; i < n; i++) {
        const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % n]
        t += x0 * y1 - x1 * y0
    }
    return t / 2
}

function insidePoly(pt: Pt2, poly: Pt2[]): boolean {
    let inside = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j]
        if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside
    }
    return inside
}

/** Trace a word into closed outlines in a ±1 box, holes flagged. */
function traceWord(text: string, font: FontValue, doc: Document): { pts: Pt2[]; hole: boolean }[] | null {
    const lines = (text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    if (!lines.length) return null
    const size = WORD_RASTER
    const fs = Math.max(1, fontLen(font.fontSize, 0, WORD_RASTER, false))
    // Spacing and line height follow the panel size; the trace runs at 128 px, so rescale them.
    const k = size / fs
    const spacing = fontLen(font.letterSpacing, fs, 0, false) * k
    const lh = fontLen(font.lineHeight, fs, fs * 1.1, true) * k
    const pad = 12
    const probe = doc.createElement("canvas").getContext("2d")
    if (!probe) return null
    const css = fontCss(font, size)
    probe.font = css
    const spaced = typeof (probe as { letterSpacing?: unknown }).letterSpacing === "string"
    const widthOf = (s: string) => {
        if (spaced) return probe.measureText(s).width + spacing * s.length
        let w = 0
        for (const ch of s) w += probe.measureText(ch).width + spacing
        return w
    }
    const m0 = probe.measureText(lines[0])
    const asc = Math.ceil(m0.actualBoundingBoxAscent || size * 0.8)
    const desc = Math.ceil(probe.measureText(lines[lines.length - 1]).actualBoundingBoxDescent || size * 0.25)
    const widths = lines.map(widthOf)
    const maxW = Math.max(...widths)
    const W = Math.min(4096, Math.ceil(maxW + Math.abs(spacing)) + pad * 2)
    const H = Math.min(4096, Math.ceil(asc + desc + lh * (lines.length - 1)) + pad * 2)
    if (W < 4 || H < 4) return null
    const cv = doc.createElement("canvas")
    cv.width = W
    cv.height = H
    const g = cv.getContext("2d", { willReadFrequently: true })
    if (!g) return null
    g.font = css
    g.textBaseline = "alphabetic"
    g.fillStyle = "#fff"
    if (spaced) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacing}px`
    const align = font.textAlign === "left" || font.textAlign === "right" ? font.textAlign : "center"
    lines.forEach((line, i) => {
        const w = widths[i]
        const x = align === "left" ? pad : align === "right" ? W - pad - w : (W - w) / 2
        const y = pad + asc + i * lh
        if (spaced) g.fillText(line, x, y)
        else {
            let cx = x
            for (const ch of line) {
                g.fillText(ch, cx, y)
                cx += g.measureText(ch).width + spacing
            }
        }
    })
    const px = g.getImageData(0, 0, W, H).data
    const gw = W + 2, gh = H + 2
    const grid = new Float32Array(gw * gh)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) grid[(y + 1) * gw + (x + 1)] = px[(y * W + x) * 4 + 3] / 255
    const loops = marchingSquares(grid, gw, gh)
    if (!loops.length) return null
    const polys = loops.map((l) => simplify(l, 0.34)).filter((l) => l.length >= 3 && Math.abs(signedArea(l)) > 1.5)
    if (!polys.length) return null
    const shapes = polys.map((p, i) => {
        let n = 0
        for (let j = 0; j < polys.length; j++) if (j !== i && insidePoly(p[0], polys[j])) n++
        return { pts: p, hole: n % 2 === 1 }
    })
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const s of shapes)
        if (!s.hole)
            for (const [x, y] of s.pts) {
                if (x < x0) x0 = x
                if (x > x1) x1 = x
                if (y < y0) y0 = y
                if (y > y1) y1 = y
            }
    const k2 = 2 / Math.max(Math.max(1e-6, x1 - x0), Math.max(1e-6, y1 - y0))
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    for (const s of shapes) {
        for (const p of s.pts) {
            p[0] = (p[0] - cx) * k2
            p[1] = -(p[1] - cy) * k2
        }
        s.pts.reverse()
    }
    return shapes
}

// ── seeded noise ─────────────────────────────────────────────────────────────

function mulberry(seed: number) {
    let s = seed
    return () => {
        s |= 0
        s = (s + 1831565813) | 0
        let t = Math.imul(s ^ (s >>> 15), 1 | s)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

function cellHash(x: number, y: number, z: number, w: number): number {
    let i = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1103515245) + Math.imul(w, 1013904223)) | 0
    i = Math.imul(i ^ (i >>> 13), 1274126177)
    i ^= i >>> 16
    return (i >>> 0) / 4294967296
}

/** Nearest Voronoi feature: distance and the cell's random id. */
function voronoi(x: number, y: number, z: number, scale: number, seed: number): { d: number; id: number } {
    x *= scale
    y *= scale
    z *= scale
    const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z)
    let best = 1e9, id = 0
    for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
            for (let c = -1; c <= 1; c++) {
                const cx = fx + a, cy = fy + b, cz = fz + c
                const px = cx + cellHash(cx, cy, cz, seed), py = cy + cellHash(cx, cy, cz, seed + 1), pz = cz + cellHash(cx, cy, cz, seed + 2)
                const d = (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2
                if (d < best) {
                    best = d
                    id = cellHash(cx, cy, cz, seed + 3)
                }
            }
    return { d: Math.sqrt(best), id }
}

/** Seamless grain + scratch texture used for bump, roughness and the far wall. */
function grainTexture(doc: Document, size: number, seed: number, base: string, grain: number, scratch: number): THREE.CanvasTexture {
    const rand = mulberry(seed)
    const cv = doc.createElement("canvas")
    cv.width = cv.height = size
    const a = cv.getContext("2d") as CanvasRenderingContext2D
    const layer = doc.createElement("canvas")
    layer.width = layer.height = size
    const c = layer.getContext("2d") as CanvasRenderingContext2D
    a.fillStyle = base
    a.fillRect(0, 0, size, size)
    a.globalCompositeOperation = "overlay"
    for (const [cells, blur, alpha] of [
        [8, 8, 0.8],
        [24, 3, 0.6],
        [80, 1, 0.45],
    ]) {
        const img = c.createImageData(size, size)
        const step = size / cells
        const vals: number[] = []
        for (let i = 0; i < (cells + 1) * (cells + 1); i++) vals.push(rand() * 255)
        for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) {
                const v = vals[Math.floor(y / step) * (cells + 1) + Math.floor(x / step)]
                const o = (y * size + x) * 4
                img.data[o] = img.data[o + 1] = img.data[o + 2] = v
                img.data[o + 3] = 255
            }
        c.putImageData(img, 0, 0)
        a.filter = blur ? `blur(${blur}px)` : "none"
        a.globalAlpha = alpha * grain
        a.drawImage(layer, 0, 0)
    }
    a.globalCompositeOperation = "source-over"
    a.filter = "none"
    a.globalAlpha = 1
    a.lineCap = "round"
    for (let d = 0; d < 900; d++) {
        const x = rand() * size, y = rand() * size, p = rand()
        const ang = p < 0.35 ? -0.5 + rand() * 0.5 : p < 0.65 ? 0.9 + rand() * 0.5 : rand() * Math.PI
        const len = 12 + rand() * rand() * 260
        const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len
        const light = rand() < 0.7
        a.strokeStyle = light ? `rgba(255,255,255,${(0.3 + rand() * 0.6) * scratch})` : `rgba(0,0,0,${(0.2 + rand() * 0.4) * scratch})`
        a.lineWidth = 0.6 + rand() * rand() * 2.4
        for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
            a.beginPath()
            a.moveTo(x + ox, y + oy)
            a.lineTo(x + ox + dx, y + oy + dy)
            a.stroke()
        }
    }
    for (let d = 0; d < 50; d++) {
        const x = rand() * size, y = rand() * size, ang = rand() * Math.PI, len = 30 + rand() * 140
        a.strokeStyle = `rgba(255,255,255,${(0.6 + rand() * 0.4) * scratch})`
        a.lineWidth = 2 + rand() * 3.5
        a.beginPath()
        a.moveTo(x, y)
        a.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
        a.stroke()
    }
    for (let d = 0; d < 260; d++) {
        a.fillStyle = `rgba(255,255,255,${(0.4 + rand() * 0.6) * scratch})`
        a.beginPath()
        a.arc(rand() * size, rand() * size, 0.8 + rand() * rand() * 4, 0, TAU)
        a.fill()
    }
    const t = new THREE.CanvasTexture(cv)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.NoColorSpace
    t.anisotropy = 8
    return t
}

// ── stone geometry ───────────────────────────────────────────────────────────

const V3 = THREE.Vector3
type Vec3 = THREE.Vector3
type Rand = (a: number, b: number) => number
type Cut = { n: Vec3; d: number }

function ringRadius(rings: { y: number; r: number }[], y: number): number {
    if (y <= rings[0].y) return rings[0].r
    for (let i = 1; i < rings.length; i++)
        if (y <= rings[i].y) {
            const a = rings[i - 1], b = rings[i], t = (y - a.y) / (b.y - a.y)
            return a.r + (b.r - a.r) * t
        }
    return rings[rings.length - 1].r
}

/** Jittered rings + tips + scattered chip/crown points → convex hull. */
function stoneHull(s: typeof STONE.shape, rand: Rand): ConvexGeometry {
    const pts: Vec3[] = []
    for (const ring of s.rings) {
        const o = rand(0, TAU)
        for (let i = 0; i < s.sides; i++) {
            const ang = o + (i / s.sides) * TAU + rand(-s.aj, s.aj)
            const r = ring.r * rand(s.rj[0], s.rj[1])
            pts.push(new V3(Math.cos(ang) * r, ring.y + rand(-s.yj, s.yj), Math.sin(ang) * r * s.z))
        }
    }
    pts.push(new V3(rand(-s.top.x, s.top.x), s.top.y, rand(-s.top.z, s.top.z)))
    pts.push(new V3(rand(-s.bot.x, s.bot.x), s.bot.y, rand(-s.bot.z, s.bot.z)))
    for (let i = 0; i < s.chips.n; i++) {
        const o = rand(0, TAU), y = rand(s.chips.y[0], s.chips.y[1])
        pts.push(new V3(Math.cos(o) * rand(s.chips.rx[0], s.chips.rx[1]), y, Math.sin(o) * rand(s.chips.rz[0], s.chips.rz[1])))
    }
    for (let i = 0; i < s.crown.n; i++) {
        const o = rand(0, TAU), y = rand(s.crown.y[0], s.crown.y[1]), r = rand(s.crown.r[0], s.crown.r[1])
        pts.push(new V3(Math.cos(o) * r, y, Math.sin(o) * r * s.z))
    }
    return new ConvexGeometry(pts)
}

/** Tessellate the hull and hammer it: two Voronoi scoop fields plus a few big bites. */
function hammerStone(hull: THREE.BufferGeometry, s: typeof STONE.shape, cuts: Cut[], hm: typeof STONE.hammer, noise: number, rand: Rand): THREE.BufferGeometry {
    const geo = new TessellateModifier(0.09, 8).modify(hull)
    const pos = geo.attributes.position as THREE.BufferAttribute
    const count = pos.count
    const chip = new Float32Array(count)
    const p = new V3()
    const height = s.top.y - s.bot.y
    const crownLo = s.top.y - 0.318 * height, crownHi = s.top.y - 0.068 * height
    const bites: { c: Vec3; r: number }[] = []
    for (let i = 0; i < hm.bites.n; i++) {
        const R = rand(0, TAU), G = rand(hm.bites.y[0], hm.bites.y[1])
        const rad = rand(hm.bites.rad[0], hm.bites.rad[1])
        const ax = hm.bites.abs[0], az = hm.bites.abs[1]
        const c = new V3(Math.cos(R) * ax, G, Math.sin(R) * az)
        const out = new V3(Math.cos(R) * ax, 0, Math.sin(R) * az).normalize()
        bites.push({ c: c.clone().addScaledVector(out, rad * 0.72), r: rad })
    }
    for (let i = 0; i < count; i++) {
        p.fromBufferAttribute(pos, i)
        const big = voronoi(p.x, p.y, p.z, hm.bigS, 7 + noise)
        const mid = voronoi(p.x, p.y, p.z, hm.midS, 19 + noise)
        const crown = THREE.MathUtils.smoothstep(p.y, crownLo, crownHi)
        let dent = 0, scar = 0
        const tb = hm.bigT - 0.3 * crown
        if (big.id > tb) {
            const t = (big.id - tb) / (1 - tb)
            dent -= hm.bigD * t + 0.07 * Math.max(0, 0.6 - big.d)
            scar = Math.max(scar, 0.15 + 0.6 * t)
        }
        const tm = hm.midT - 0.35 * crown
        if (mid.id > tm) {
            dent -= (hm.midD * (mid.id - tm)) / (1 - tm)
            scar = Math.max(scar, 0.4)
        }
        scar = Math.max(scar, 0.4 * crown * crown)
        for (const c of cuts) if (Math.abs(p.dot(c.n) - c.d) < 0.05) scar = Math.max(scar, 0.75)
        const dir = new V3(p.x, p.y * 0.45, p.z).normalize()
        p.addScaledVector(dir, dent)
        for (const b of bites)
            if (p.distanceTo(b.c) < b.r) {
                p.sub(b.c).setLength(b.r).add(b.c)
                scar = Math.max(scar, 0.6)
            }
        pos.setXYZ(i, p.x, p.y, p.z)
        chip[i] = scar
    }
    geo.setAttribute("chip", new THREE.BufferAttribute(chip, 1))
    geo.computeVertexNormals()
    const nrm = geo.attributes.normal as THREE.BufferAttribute
    const uv = new Float32Array(count * 2)
    const UVS = 0.55
    for (let i = 0; i < count; i += 3) {
        const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i)), az = Math.abs(nrm.getZ(i))
        for (let k = 0; k < 3; k++) {
            const j = i + k, x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j)
            let u: number, v: number
            if (ax >= ay && ax >= az) {
                u = z
                v = y
            } else if (ay >= az) {
                u = x
                v = z
            } else {
                u = x
                v = y
            }
            uv[j * 2] = u * UVS
            uv[j * 2 + 1] = v * UVS
        }
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2))
    return geo
}

// ── symbols ──────────────────────────────────────────────────────────────────

function heartShape(): THREE.Shape {
    const s = new THREE.Shape()
    s.moveTo(0, -1)
    s.bezierCurveTo(-0.55, -0.55, -1.05, -0.1, -1, 0.38)
    s.bezierCurveTo(-0.95, 0.85, -0.45, 1.05, -0.12, 0.82)
    s.bezierCurveTo(-0.06, 0.78, -0.02, 0.72, 0, 0.66)
    s.bezierCurveTo(0.02, 0.72, 0.06, 0.78, 0.12, 0.82)
    s.bezierCurveTo(0.45, 1.05, 0.95, 0.85, 1, 0.38)
    s.bezierCurveTo(1.05, -0.1, 0.55, -0.55, 0, -1)
    return s
}

function symbolGeometry(kind: SymbolKind, text: string, font: FontValue, doc: Document): { geo: THREE.BufferGeometry; half: THREE.Vector2; kind: SymbolKind } {
    const ext: THREE.ExtrudeGeometryOptions = { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 2, curveSegments: 20 }
    const poly = (p: Pt2[] | number[][]) => {
        const s = new THREE.Shape()
        s.moveTo(p[0][0], p[0][1])
        for (let i = 1; i < p.length; i++) s.lineTo(p[i][0], p[i][1])
        s.closePath()
        return s
    }
    const merge = (g: THREE.BufferGeometry[]) => (g.length === 1 ? g[0] : (mergeGeometries(g) as THREE.BufferGeometry))
    let geo: THREE.BufferGeometry | null = null
    if (kind === "text") {
        const outl = traceWord(text, font, doc)
        if (outl && outl.length) {
            const solids = outl.filter((d) => !d.hole), holes = outl.filter((d) => d.hole)
            const parts = solids
                .map((d) => {
                    const s = poly(d.pts)
                    for (const h of holes) {
                        if (!insidePoly(h.pts[0], d.pts)) continue
                        const path = new THREE.Path()
                        path.moveTo(h.pts[0][0], h.pts[0][1])
                        for (let i = 1; i < h.pts.length; i++) path.lineTo(h.pts[i][0], h.pts[i][1])
                        path.closePath()
                        s.holes.push(path)
                    }
                    return s
                })
                .map((s) => new THREE.ExtrudeGeometry(s, { ...ext, bevelThickness: 0.03, bevelSize: 0.022, curveSegments: 4 }))
            geo = merge(parts)
        }
        if (!geo) kind = "bolt"
    }
    if (!geo && kind === "bolt")
        geo = new THREE.ExtrudeGeometry(poly([[0.3, 1], [-0.36, 0.06], [-0.03, 0.06], [-0.3, -1], [0.36, -0.06], [0.03, -0.06]]), ext)
    else if (!geo && kind === "flame") {
        const o = new THREE.Shape()
        o.moveTo(0.02, -1)
        o.bezierCurveTo(0.5, -1, 0.72, -0.62, 0.64, -0.2)
        o.bezierCurveTo(0.58, 0.1, 0.44, 0.24, 0.46, 0.52)
        o.bezierCurveTo(0.34, 0.36, 0.24, 0.3, 0.16, 0.34)
        o.bezierCurveTo(0.22, 0.62, 0.1, 0.86, -0.12, 1)
        o.bezierCurveTo(-0.1, 0.78, -0.2, 0.6, -0.42, 0.42)
        o.bezierCurveTo(-0.6, 0.28, -0.72, 0, -0.66, -0.3)
        o.bezierCurveTo(-0.6, -0.72, -0.36, -1, 0.02, -1)
        const h = new THREE.Path()
        h.moveTo(0.02, -0.1)
        h.bezierCurveTo(0.12, -0.3, 0.28, -0.45, 0.24, -0.62)
        h.bezierCurveTo(0.2, -0.78, 0.1, -0.84, 0.02, -0.84)
        h.bezierCurveTo(-0.1, -0.84, -0.22, -0.76, -0.22, -0.6)
        h.bezierCurveTo(-0.22, -0.42, -0.06, -0.28, 0.02, -0.1)
        o.holes.push(h)
        geo = new THREE.ExtrudeGeometry(o, ext)
        geo.scale(0.85, 1, 1)
    } else if (!geo && kind === "snowflake") {
        const bar = (x: number, y: number, ang: number, len: number, w: number) => {
            const c = Math.cos(ang), s = Math.sin(ang), nx = (-s * w) / 2, ny = (c * w) / 2
            return poly([[x + nx, y + ny], [x + c * len + nx, y + s * len + ny], [x + c * len - nx, y + s * len - ny], [x - nx, y - ny]])
        }
        const shapes: THREE.Shape[] = []
        for (let i = 0; i < 6; i++) {
            const ang = Math.PI / 2 + (i * Math.PI) / 3, c = Math.cos(ang), s = Math.sin(ang)
            shapes.push(bar(0, 0, ang, 1, 0.13))
            for (const [d, len] of [[0.42, 0.34], [0.7, 0.22]]) for (const side of [-1, 1]) shapes.push(bar(c * d, s * d, ang + side * 0.95, len, 0.09))
        }
        shapes.push(poly(Array.from({ length: 6 }, (_, i) => {
            const a = (i * Math.PI) / 3 + Math.PI / 6
            return [Math.cos(a) * 0.24, Math.sin(a) * 0.24]
        })))
        geo = merge(shapes.map((s) => new THREE.ExtrudeGeometry(s, { ...ext, bevelThickness: 0.03, bevelSize: 0.02 })))
    } else if (!geo && kind === "404") {
        const bar = (x: number, y: number, ang: number, len: number, w: number) => {
            const c = Math.cos(ang), s = Math.sin(ang), nx = (-s * w) / 2, ny = (c * w) / 2
            return poly([[x + nx, y + ny], [x + c * len + nx, y + s * len + ny], [x + c * len - nx, y + s * len - ny], [x - nx, y - ny]])
        }
        const four = (x: number) => [bar(x + 0.14, -0.5, Math.PI / 2, 1, 0.17), bar(x + 0.14, 0.5, Math.PI + 0.98, 0.72, 0.17), bar(x - 0.34, -0.06, 0, 0.62, 0.16)]
        const zero = (x: number) => {
            const d = new THREE.Shape()
            d.absellipse(x, 0, 0.3, 0.5, 0, TAU, false, 0)
            const h = new THREE.Path()
            h.absellipse(x, 0, 0.15, 0.3, 0, TAU, true, 0)
            d.holes.push(h)
            return d
        }
        geo = merge([...four(-0.78), zero(0), ...four(0.78)].map((s) => new THREE.ExtrudeGeometry(s, { ...ext, bevelThickness: 0.03, bevelSize: 0.025, curveSegments: 24 })))
    } else if (!geo && kind === "crescent") {
        const c = 0.5275000000000001, h = Math.sqrt(1 - c * c), d = Math.atan2(h, c), u = Math.atan2(h, c - 0.5), n = 48
        const p: Pt2[] = []
        for (let i = 0; i <= n; i++) {
            const m = d + ((TAU - 2 * d) * i) / n
            p.push([Math.cos(m), Math.sin(m)])
        }
        for (let i = 1; i < n; i++) {
            const m = TAU - u - ((TAU - 2 * u) * i) / n
            p.push([0.5 + 0.85 * Math.cos(m), 0.85 * Math.sin(m)])
        }
        geo = new THREE.ExtrudeGeometry(poly(p), ext)
    } else if (!geo && kind === "drop") {
        const o = new THREE.Shape()
        o.moveTo(0, 1)
        o.bezierCurveTo(0.22, 0.62, 0.7, 0.18, 0.7, -0.3)
        o.bezierCurveTo(0.7, -0.74, 0.36, -1, 0, -1)
        o.bezierCurveTo(-0.36, -1, -0.7, -0.74, -0.7, -0.3)
        o.bezierCurveTo(-0.7, 0.18, -0.22, 0.62, 0, 1)
        geo = new THREE.ExtrudeGeometry(o, ext)
    } else if (!geo && kind === "heart") geo = new THREE.ExtrudeGeometry(heartShape(), ext)
    else if (!geo && kind === "clover") {
        const heart = heartShape().getPoints(20)
        const shapes: THREE.Shape[] = []
        for (let i = 0; i < 4; i++) {
            const a = Math.PI / 4 + (i * Math.PI) / 2 - Math.PI / 2, c = Math.cos(a), s = Math.sin(a)
            shapes.push(poly(heart.map((q) => {
                const x = q.x * 0.46, y = (q.y + 1) * 0.46 + 0.02
                return [x * c - y * s, x * s + y * c]
            })))
        }
        const stem = new THREE.Shape()
        stem.moveTo(-0.04, 0.02)
        stem.quadraticCurveTo(0.02, -0.55, 0.3, -1)
        stem.lineTo(0.38, -0.96)
        stem.quadraticCurveTo(0.12, -0.55, 0.06, 0.02)
        stem.closePath()
        shapes.push(stem)
        geo = merge(shapes.map((s) => new THREE.ExtrudeGeometry(s, { ...ext, bevelThickness: 0.03, bevelSize: 0.025 })))
    } else if (!geo && kind === "leaf") {
        const o = new THREE.Shape()
        o.moveTo(0, 1)
        o.bezierCurveTo(0.5, 0.62, 0.62, -0.1, 0.34, -0.55)
        o.bezierCurveTo(0.22, -0.75, 0.1, -0.82, 0.04, -0.84)
        o.lineTo(0.05, -1)
        o.lineTo(-0.03, -1)
        o.lineTo(-0.04, -0.84)
        o.bezierCurveTo(-0.1, -0.82, -0.22, -0.75, -0.34, -0.55)
        o.bezierCurveTo(-0.62, -0.1, -0.5, 0.62, 0, 1)
        const vein = new THREE.Path()
        vein.moveTo(0, -0.68)
        vein.quadraticCurveTo(0.035, 0, 0, 0.7)
        vein.quadraticCurveTo(-0.035, 0, 0, -0.68)
        o.holes.push(vein)
        for (const [l, side] of [[-0.42, 1], [-0.42, -1], [-0.05, 1], [-0.05, -1], [0.3, 1], [0.3, -1]]) {
            const h = new THREE.Path(), d = 0.07 * side, u = (0.36 - 0.12 * (l + 0.42)) * side, f = l + 0.26
            h.moveTo(d, l)
            h.quadraticCurveTo((d + u) / 2 + 0.02 * side, (l + f) / 2 - 0.035, u, f)
            h.quadraticCurveTo((d + u) / 2 - 0.02 * side, (l + f) / 2 + 0.035, d, l)
            o.holes.push(h)
        }
        geo = new THREE.ExtrudeGeometry(o, ext)
    }
    if (!geo) geo = new THREE.ExtrudeGeometry(heartShape(), ext)
    geo.computeBoundingBox()
    const c = (geo.boundingBox as THREE.Box3).getCenter(new V3())
    geo.translate(-c.x, -c.y, -c.z)
    geo.computeBoundingBox()
    const bb = geo.boundingBox as THREE.Box3
    return { geo, half: new THREE.Vector2(bb.max.x, bb.max.y), kind }
}

// ── fracture helpers (convex polyhedra as face lists) ────────────────────────

const EPS = 1e-7
type Face = { v: Vec3[]; cap: boolean }
type SurfVert = { x: number; y: number; z: number; u: number; v: number; c: number }

function sortOnPlane(pts: Vec3[], n: Vec3): Vec3[] {
    const c = new V3()
    for (const p of pts) c.add(p)
    c.divideScalar(pts.length)
    const a = Math.abs(n.x) > 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0)
    a.addScaledVector(n, -n.dot(a)).normalize()
    const b = new V3().crossVectors(n, a)
    const r = new V3()
    const sorted = pts.map((p) => (r.subVectors(p, c), { p, a: Math.atan2(r.dot(b), r.dot(a)) })).sort((x, y) => x.a - y.a)
    const out: Vec3[] = []
    for (const s of sorted) if (!out.length || out[out.length - 1].distanceToSquared(s.p) > 1e-10) out.push(s.p)
    if (out.length > 2 && out[0].distanceToSquared(out[out.length - 1]) < 1e-10) out.pop()
    return out
}

/** Keep the half n·p ≤ d of a closed polyhedron, capping the cut. */
function clipPolyhedron(faces: Face[], n: Vec3, d: number): Face[] {
    const out: Face[] = []
    const capPts: Vec3[] = []
    let cut = false
    for (const f of faces) {
        const v = f.v, len = v.length, kept: Vec3[] = []
        for (let i = 0; i < len; i++) {
            const a = v[i], b = v[(i + 1) % len], da = n.dot(a) - d, db = n.dot(b) - d
            if (da <= EPS) {
                kept.push(a)
                if (da >= -EPS) capPts.push(a)
            } else cut = true
            if ((da < -EPS && db > EPS) || (da > EPS && db < -EPS)) {
                const x = a.clone().lerp(b, da / (da - db))
                kept.push(x)
                capPts.push(x)
            }
        }
        if (kept.length >= 3) out.push({ v: kept, cap: f.cap })
    }
    if (!cut) return faces
    if (capPts.length >= 3) {
        const cap = sortOnPlane(capPts, n)
        if (cap.length >= 3) out.push({ v: cap, cap: true })
    }
    return out
}

function clipPolygon(p: SurfVert[], n: Vec3, d: number): SurfVert[] {
    const out: SurfVert[] = []
    for (let i = 0, len = p.length; i < len; i++) {
        const a = p[i], b = p[(i + 1) % len]
        const da = n.x * a.x + n.y * a.y + n.z * a.z - d, db = n.x * b.x + n.y * b.y + n.z * b.z - d
        if (da <= EPS) out.push(a)
        if ((da < -EPS && db > EPS) || (da > EPS && db < -EPS)) {
            const t = da / (da - db)
            out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t, c: a.c + (b.c - a.c) * t })
        }
    }
    return out
}

function centroidVolume(faces: Face[]): { c: Vec3; vol: number } {
    const o = new V3()
    let n = 0
    for (const f of faces) for (const p of f.v) (o.add(p), n++)
    o.divideScalar(n)
    let vol = 0
    const acc = new V3(), a = new V3(), b = new V3(), c = new V3(), x = new V3()
    for (const f of faces)
        for (let i = 1; i < f.v.length - 1; i++) {
            a.subVectors(f.v[0], o)
            b.subVectors(f.v[i], o)
            c.subVectors(f.v[i + 1], o)
            const d = a.dot(x.crossVectors(b, c))
            vol += d
            acc.addScaledVector(x.copy(a).add(b).add(c), d)
        }
    return vol > 0 ? { c: acc.divideScalar(4 * vol).add(o), vol: vol / 6 } : { c: o, vol: 0 }
}

const HULL_DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]].map(
    (s) => new V3(s[0], s[1], s[2]).normalize()
)
type Hull = { verts: Vec3[]; faces: number[][] } | { box: Vec3 }

/** A light collision hull: extreme points in 14 directions, hulled into faces. */
function collisionHull(pts: Vec3[]): Hull {
    const pick = new Set<number>()
    for (const dir of HULL_DIRS) {
        let best = -Infinity, bi = 0
        for (let i = 0; i < pts.length; i++) {
            const d = pts[i].dot(dir)
            if (d > best) {
                best = d
                bi = i
            }
        }
        pick.add(bi)
    }
    try {
        const g = new ConvexGeometry([...pick].map((i) => pts[i]))
        const pos = g.attributes.position as THREE.BufferAttribute
        const ids = new Map<string, number>(), verts: Vec3[] = []
        const planes: { n: Vec3; d: number; ids: Set<number> }[] = []
        const a = new V3(), b = new V3(), c = new V3(), n = new V3()
        const idOf = (p: Vec3) => {
            const k = `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`
            if (!ids.has(k)) {
                ids.set(k, verts.length)
                verts.push(p.clone())
            }
            return ids.get(k) as number
        }
        for (let i = 0; i < pos.count; i += 3) {
            a.fromBufferAttribute(pos, i)
            b.fromBufferAttribute(pos, i + 1)
            c.fromBufferAttribute(pos, i + 2)
            n.subVectors(b, a).cross(new V3().subVectors(c, a))
            if (n.lengthSq() < 1e-14) continue
            n.normalize()
            const d = n.dot(a)
            let pl = planes.find((q) => q.n.dot(n) > 0.9995 && Math.abs(q.d - d) < 1e-4)
            if (!pl) planes.push((pl = { n: n.clone(), d, ids: new Set() }))
            pl.ids.add(idOf(a))
            pl.ids.add(idOf(b))
            pl.ids.add(idOf(c))
        }
        g.dispose()
        const faces = planes.map((pl) => sortOnPlane([...pl.ids].map((i) => verts[i]), pl.n).map((p) => verts.indexOf(p)))
        if (faces.length >= 4 && faces.every((f) => f.length >= 3)) return { verts, faces }
    } catch {
        /* degenerate: fall back to a box */
    }
    return { box: new THREE.Box3().setFromPoints(pts).getSize(new V3()).multiplyScalar(0.5) }
}

/** Collision shapes are a little smaller than the pieces so they settle touching. */
const HULL_SHRINK = 0.9
function hullShape(h: Hull, s: number): CANNON.Shape {
    s *= HULL_SHRINK
    if ("box" in h) return new CANNON.Box(new CANNON.Vec3(Math.max(h.box.x * s, 0.02), Math.max(h.box.y * s, 0.02), Math.max(h.box.z * s, 0.02)))
    return new CANNON.ConvexPolyhedron({ vertices: h.verts.map((v) => new CANNON.Vec3(v.x * s, v.y * s, v.z * s)), faces: h.faces.map((f) => f.slice()) })
}

function polyArea(p: Vec3[]): number {
    const t = new V3(), a = new V3(), b = new V3()
    for (let i = 1; i < p.length - 1; i++) t.add(a.subVectors(p[i], p[0]).cross(b.subVectors(p[i + 1], p[0])))
    return t.length() / 2
}
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

function gauss(): number {
    let u = 0, v = 0
    while (!u) u = Math.random()
    while (!v) v = Math.random()
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v)
}

// ── settings ─────────────────────────────────────────────────────────────────

interface Settings {
    gem: GemType
    symbol: SymbolChoice
    word: string
    font: FontValue
    background: string
    stone: StoneLook
    core: CoreLook
    bloom: number
    exposure: number
    placement: Placement
    breakable: boolean
    breaking: Breaking
    drag: boolean
    motion: Motion
    scale: number
}

const gemOf = (p: ChiselGemProps): GemType => (p.gem && p.gem in GEM_TYPES ? p.gem : "storm")

function resolveSettings(p: ChiselGemProps): Settings {
    return {
        gem: gemOf(p),
        symbol: p.symbol ?? "auto",
        word: p.word ?? "",
        font: {
            defaultValue: {"variant":"Regular","fontSize":128,"fontStyle":"normal","textAlign":"center","fontFamily":"Inter","fontWeight":700,"lineHeight":1.1,"letterSpacing":0}, ...DEFAULT_FONT, ...p.font },
        background: p.background ?? "#000000",
        stone: { ...STONE_LOOKS[gemOf(p)], ...(p[LOOK_KEYS[gemOf(p)][0]] as Partial<StoneLook> | undefined) },
        core: { ...CORE_LOOKS[gemOf(p)], ...(p[LOOK_KEYS[gemOf(p)][1]] as Partial<CoreLook> | undefined) },
        bloom: num(p.bloom, 0.35),
        exposure: num(p.exposure, 0.9),
        placement: { ...DEFAULT_PLACEMENT, ...p.placement },
        breakable: p.breakable ?? true,
        breaking: { ...DEFAULT_BREAKING, ...p.breaking },
        drag: p.drag ?? true,
        motion: { ...DEFAULT_MOTION, ...p.motion },
        scale: num(p.scale, 100),
    }
}

/** Panel values → the numbers the scene uses. */
function derive(s: Settings) {
    const st = s.stone, co = s.core, br = s.breaking, mo = s.motion
    const T = GEM_TYPES[s.gem] ?? GEM_TYPES.storm
    // The active Stone / Symbol group is this type's own, so its colours are used as they are.
    const own = (v: string, fallback: string) => hexOf(v, hexOf(fallback, 0))
    // The inner glow is always recoloured by its colour (the default included).
    const glowTint = own(st.glow, T.glow)
    const symbolColor = own(co.color, T.body)
    const lightColor = own(co.light, T.light)
    const symTint = symbolColor === hexOf(T.body, 0) ? null : symbolColor
    const lightTint = lightColor === hexOf(T.light, 0) ? null : lightColor
    return {
        gem: s.gem,
        spec: T,
        stoneColor: own(st.glass, T.glass),
        depthColor: own(st.depth, T.depth),
        wallColor: own(st.wall, T.wall),
        veilColor: own(st.veils, T.veils),
        innerGlow: recolour(STONE.glass.core, glowTint),
        innerEdge: recolour(STONE.glass.edge, glowTint),
        frost: T.frost,
        symbolColor,
        lightColor,
        symEdge: recolour(T.symEdge, symTint),
        symCore: recolour(T.symCore, lightTint),
        depth: clamp(num(st.colourDepth, 1.4), 0.3, 5),
        thickness: clamp(num(st.thickness, 0.35), 0, 1.2),
        roughness: clamp(num(st.roughness, 0.42), 0, 1),
        frostAmount: clamp(num(st.frost, 1), 0, 3),
        glow: clamp(num(co.glow, 1), 0, 3),
        symbolSize: clamp(num(co.size, 100), 30, 200) / 100,
        symbolTurn: clamp(num(co.turn, 0), -180, 180) * DEG,
        symbolSpin: clamp(num(co.bareSpin, 1), 0, 3),
        breakable: s.breakable,
        pieceCount: Math.round(clamp(num(br.pieces, 84), 16, 160)),
        chipRadius: clamp(num(br.chipSize, 1), 0.25, 2.5),
        chipDepth: clamp(num(br.chipDepth, 1), 0.25, 3),
        chipMax: Math.round(clamp(num(br.chipPieces, 14), 1, 40)),
        gravity: (DEFAULT_GRAVITY * clamp(num(br.gravity, 100), 7, 270)) / 100,
        chargeTime: clamp(num(br.charge, 1.4), 0.2, 5),
        burst: clamp(num(br.flare, 5.5), 1, 14),
        dustAmount: clamp(num(br.dust, 1), 0, 2.5),
        spin: clamp(num(mo.spin, 1), -2.5, 2.5),
        bob: clamp(num(mo.bob, 1), 0, 3),
        tilt: clamp(num(mo.lean, 0), -45, 45) * DEG,
        bloom: clamp(s.bloom, 0, 1.5),
        exposure: clamp(s.exposure, 0.2, 2.5),
        orbit: s.drag,
        zoom: clamp(s.scale, 50, 130) / 100,
        bgColor: hexOf(s.background, 0),
        bgAlpha: alphaOf(s.background),
        symbolKind: (s.symbol === "auto" ? T.symbol : s.symbol) as SymbolKind,
        text: s.word,
        font: s.font,
        px: clamp(num(s.placement.x, 0), -50, 50) / 100,
        py: clamp(num(s.placement.y, 0), -50, 50) / 100,
        angle: clamp(num(s.placement.angle, 0), -180, 180) * DEG,
        ptilt: clamp(num(s.placement.tilt, 0), -60, 60) * DEG,
    }
}
type Derived = ReturnType<typeof derive>

// ── the scene ────────────────────────────────────────────────────────────────

interface Piece {
    index: number
    seed: Vec3
    cL: Vec3
    vol: number
    hull: Hull
    holder: THREE.Group
    glass: THREE.Mesh
    attached: boolean
    stoneShape: CANNON.Shape | null
    glue: [number, number][]
    holdsCore: boolean
    adj: { q: Piece; area: number }[]
}

interface Fracture {
    faces: Face[]
    planes: Cut[]
    bbox: THREE.Box3
    surf: { pos: ArrayLike<number>; uv: ArrayLike<number>; chip: ArrayLike<number>; T: number; min: Float32Array; max: Float32Array }
    veils: { mat: THREE.Material; pos: ArrayLike<number> }[]
}

interface Gem {
    stone: THREE.Group
    body: THREE.Group
    crystal: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>
    innerMat: THREE.MeshStandardMaterial
    innerMesh: THREE.Mesh
    veilLight: THREE.MeshStandardMaterial
    veilDark: THREE.MeshStandardMaterial
    veils: THREE.Mesh[]
    symbolMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>
    symbolBaseQ: THREE.Quaternion
    /** Middle of the stone's bounds, in body space. */
    centre: Vec3
    lights: THREE.PointLight[]
    lightI: number
    chips?: Piece[]
    chipScale?: number
    chipRoot?: THREE.Group
    fracture?: Fracture
}

interface Debris {
    pieces: Piece[]
    cC: Vec3
    group: THREE.Group
    body: CANNON.Body | null
    t0: number
    up?: boolean
    from?: Vec3
    fromQ?: THREE.Quaternion
    delay?: number
}

interface Engine {
    setValues(s: Settings): void
    dispose(): void
}

const CHIP_GLUE = 0.03
const CHIP_RADIUS = 1.2
const CHIP_DEPTH = 0.75
const SPIN_SPEED = 0.72
const BARE_SPIN = 1.8
const DUST_N = 90
const CLICK_DELAY = 260
/** Pixel budget for the drawing buffer. */
const MAX_PIXELS = 2.4e6
const QUALITY_FLOOR = 0.6

function createGem(host: HTMLDivElement, init: Settings, onRestore: () => void): Engine {
    const doc = host.ownerDocument
    const win = doc.defaultView ?? window
    let settings = init
    let a: Derived = derive(settings)
    let disposed = false

    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "low-power", alpha: true, preserveDrawingBuffer: false })
    const canvas = renderer.domElement
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block"
    host.appendChild(canvas)
    renderer.setClearColor(a.bgColor, a.bgAlpha)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = a.exposure

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50)
    camera.position.set(0, 0.6, 13)
    const pmrem = new THREE.PMREMGenerator(renderer)
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04)
    scene.environment = envRT.texture
    const key = new THREE.DirectionalLight(0xffffff, 3)
    key.position.set(-4, 6, 5)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xe8fff4, 0.6)
    fill.position.set(4, 2, 3)
    scene.add(fill)
    const rim = new THREE.DirectionalLight(0xbfffe0, 1)
    rim.position.set(-4, 2, -3)
    scene.add(rim)
    const under = new THREE.DirectionalLight(0x9fd8ff, 0.25)
    under.position.set(-2, -3, 4)
    scene.add(under)
    const bumpTex = grainTexture(doc, 1024, 42, "#7a7a7a", 1, 1)
    const roughTex = grainTexture(doc, 1024, 43, "#3a3a3a", 0.45, 1)
    const wallTex = bumpTex.clone()
    wallTex.repeat.set(0.35, 0.35)

    const uGlow = { value: 1 }, uHot = { value: 1 }
    const transmissionChunk = THREE.ShaderChunk.transmission_fragment.replace("material.transmission = transmission;", "material.transmission = transmission * ( 1.0 - 0.12 * vChip );")
    const uEdge = { value: new V3() }, uCore = { value: new V3() }, uFrost = { value: new V3() }, uCenter = { value: new V3() }, uEdgeCol = { value: new V3() }, uCoreCol = { value: new V3() }

    function glassMaterial(): THREE.MeshPhysicalMaterial {
        const m = new THREE.MeshPhysicalMaterial({
            color: a.stoneColor, metalness: 0, roughness: a.roughness, roughnessMap: roughTex, bumpMap: roughTex, bumpScale: 0.45,
            transmission: 1, thickness: a.thickness, ior: 1.5, dispersion: DISPERSION, attenuationColor: new THREE.Color(a.depthColor), attenuationDistance: a.depth,
            clearcoat: 0.6, clearcoatRoughness: 0.2, specularIntensity: 1, envMapIntensity: 0.6, flatShading: true, transparent: true,
        })
        m.onBeforeCompile = (sh) => {
            Object.assign(sh.uniforms, { uGlow, uEdge, uCore, uFrost, uCenter })
            sh.vertexShader = sh.vertexShader
                .replace("#include <common>", "#include <common>\nvarying vec3 vObjPos;\nattribute float chip;\nvarying float vChip;")
                .replace("#include <begin_vertex>", "#include <begin_vertex>\nvObjPos = position;\nvChip = chip;")
            sh.fragmentShader = sh.fragmentShader
                .replace("#include <common>", "#include <common>\nvarying vec3 vObjPos;\nvarying float vChip;\nuniform float uGlow;\nuniform vec3 uEdge, uCore, uFrost, uCenter;")
                .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = min(1.0, roughnessFactor + 0.45 * vChip);")
                .replace("#include <transmission_fragment>", transmissionChunk)
                .replace(
                    "#include <emissivemap_fragment>",
                    `#include <emissivemap_fragment>
        {
          vec3 d = (vObjPos - uCenter) * vec3(1.0, 0.5, 1.3);
          float f = 1.0 / (1.0 + 10.0 * dot(d, d));
          float m = 0.7 + 0.6 * texture2D(bumpMap, vBumpMapUv).r;
          totalEmissiveRadiance += mix(uEdge, uCore, f) * m * uGlow;
          totalEmissiveRadiance += uFrost * vChip;
        }`
                )
        }
        return m
    }

    function symbolMaterial(kind: SymbolKind, half: THREE.Vector2, own?: number[]): THREE.MeshPhysicalMaterial {
        const shape = own ?? (kind === "bolt" ? [0.66, 0.8] : [0.95, 1])
        const uShape = { value: new THREE.Vector2(shape[0] / half.x, shape[1] / half.y) }
        const uCoreAt = { value: new THREE.Vector2(0, 0) }
        const m = new THREE.MeshPhysicalMaterial({ color: a.symbolColor, roughness: 0.28, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, bumpMap: bumpTex, bumpScale: 0.15, flatShading: true })
        m.onBeforeCompile = (sh) => {
            Object.assign(sh.uniforms, { uHot, uEdgeCol, uCoreCol, uShape, uCoreAt })
            sh.vertexShader = sh.vertexShader
                .replace("#include <common>", "#include <common>\nvarying vec3 vSymPos;")
                .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSymPos = position;")
            sh.fragmentShader = sh.fragmentShader
                .replace("#include <common>", "#include <common>\nvarying vec3 vSymPos;\nuniform float uHot;\nuniform vec3 uEdgeCol, uCoreCol;\nuniform vec2 uShape, uCoreAt;")
                .replace(
                    "#include <emissivemap_fragment>",
                    `#include <emissivemap_fragment>
        {
          float r = length((vSymPos.xy - uCoreAt) * uShape);
          float core = 1.0 - smoothstep(0.1, 1.0, r);
          totalEmissiveRadiance += mix(uEdgeCol, uCoreCol, pow(core, 1.5)) * uHot;
        }`
                )
        }
        return m
    }

    function buildGem(): Gem {
        const T = a.spec
        const rnd = mulberry(T.seed)
        const rand: Rand = (lo, hi) => lo + (hi - lo) * rnd()
        const L = STONE.shape
        const cuts: Cut[] = []
        const geo = hammerStone(stoneHull(L, rand), L, cuts, STONE.hammer, STONE.noise, rand)
        geo.computeBoundingBox()
        const K = geo.boundingBox as THREE.Box3
        const ht = K.max.y - K.min.y, wd = K.max.x - K.min.x, dp = K.max.z - K.min.z
        const sx = T.pos ? T.pos[0] : (K.min.x + K.max.x) / 2, sy = T.pos ? T.pos[1] : (K.min.y + K.max.y) / 2
        const stone = new THREE.Group(), body = new THREE.Group()
        body.rotation.z = T.tilt + a.tilt
        body.rotation.x = 0.06
        body.scale.setScalar(STONE.scale)
        stone.add(body)
        uCenter.value.set(sx, sy, 0)
        const crystal = new THREE.Mesh(geo, glassMaterial())
        body.add(crystal)
        const innerMat = new THREE.MeshStandardMaterial({ color: a.wallColor, map: wallTex, emissive: T.wallEm, roughness: 0.9, metalness: 0, side: THREE.BackSide, flatShading: true })
        const innerMesh = new THREE.Mesh(geo, innerMat)
        body.add(innerMesh)
        const veilLight = new THREE.MeshStandardMaterial({ color: a.veilColor, emissive: T.veilEm, roughness: 0.45, metalness: 0, side: THREE.DoubleSide, flatShading: true })
        const veilDark = new THREE.MeshStandardMaterial({ color: T.veilDark, roughness: 0.8, metalness: 0, side: THREE.DoubleSide })
        const vs = STONE.veils, veils: THREE.Mesh[] = []
        for (let i = 0; i < vs.n; i++) {
            const len = rand(vs.len[0], vs.len[1]), w = rand(0.02, 0.09)
            const m = new THREE.Mesh(new THREE.PlaneGeometry(len, w, 4, 1), i % 3 === 2 ? veilDark : veilLight)
            const p = m.geometry.attributes.position as THREE.BufferAttribute
            for (let k = 0; k < p.count; k++) p.setZ(k, rand(-0.02, 0.02))
            m.geometry.computeVertexNormals()
            m.position.set(rand(-vs.x, vs.x), rand(vs.y[0], vs.y[1]), rand(-vs.z, vs.z))
            m.rotation.set(rand(-0.6, 0.6), rand(-0.6, 0.6), rand(-1.2, 1.2))
            body.add(m)
            veils.push(m)
        }
        const lz = 0.55 * Math.min(1, dp / 2)
        const lights = [lz, -lz, 0].map((z) => {
            const l = new THREE.PointLight(a.lightColor, T.lightI, 5, 1.4)
            l.position.set(sx, sy, z)
            body.add(l)
            return l
        })
        const sym = symbolGeometry(a.symbolKind, a.text, a.font, doc)
        let gx: number, gy: number
        if (T.scale && a.symbolKind === T.symbol) [gx, gy] = T.scale
        else gx = gy = Math.min((0.52 * ht) / (2 * sym.half.y), (0.45 * wd) / (2 * sym.half.x))
        // The word's Font size scales it from the 128 px fit.
        if (sym.kind === "text") {
            const k = Math.max(1, fontLen(a.font.fontSize, 0, WORD_RASTER, false)) / WORD_RASTER
            gx *= k
            gy *= k
        }
        const symbolMesh = new THREE.Mesh(sym.geo, symbolMaterial(a.symbolKind, sym.half, a.symbolKind === T.symbol ? T.coreShape : undefined))
        symbolMesh.scale.set(gx * a.symbolSize, gy * a.symbolSize, 1)
        symbolMesh.position.set(sx, sy, 0)
        symbolMesh.rotation.z = T.rot + a.symbolTurn
        body.add(symbolMesh)
        placeInner.add(stone)
        return { stone, body, crystal, innerMat, innerMesh, veilLight, veilDark, veils, symbolMesh, symbolBaseQ: symbolMesh.quaternion.clone(), lights, lightI: T.lightI, centre: K.getCenter(new V3()) }
    }

    const composerTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
    const composer = new EffectComposer(renderer, composerTarget)
    composer.addPass(new RenderPass(scene, camera))
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), a.bloom, 0.25, 0.9)
    composer.addPass(bloom)
    composer.addPass(new OutputPass())

    // Listen on the root, not the canvas.
    const controls = new OrbitControls(camera, host)
    controls.enablePan = false
    controls.enableZoom = false
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.target.set(0, -0.45, 0)
    controls.enabled = a.orbit
    let orbitMoving = false
    controls.addEventListener("start", () => (orbitMoving = true))

    // Placement: Tilt turns the subject about the camera's right axis; Angle and offsets
    // act on the picture (see applyPlacement).
    const placeRoot = new THREE.Group()
    const placeInner = new THREE.Group()
    placeRoot.add(placeInner)
    scene.add(placeRoot)

    let layoutW = 1, layoutH = 1, quality = 1, ratio = 0, sizedW = 0, sizedH = 0
    function applySize() {
        const dpr = Math.min(win.devicePixelRatio || 1, 2)
        const r = host.getBoundingClientRect()
        // Never draw fewer pixels than the layout box; grow when zoomed in, up to 2×.
        const shown = clamp(layoutW > 0 ? r.width / layoutW : 1, 1, 2)
        const dense = Math.min(2, dpr * shown)
        let pr = dense * quality
        pr = Math.min(pr, Math.sqrt(MAX_PIXELS / (layoutW * layoutH)))
        // 4× MSAA where a CSS pixel gets one sample; on dense screens the pixel ratio
        // already samples each CSS pixel ~4×, and resolving a 4× half-float buffer
        // there was half the frame on an integrated GPU.
        const samples = dense >= 1.5 ? 0 : 4
        if (samples !== composer.renderTarget1.samples) {
            composer.renderTarget1.samples = composer.renderTarget2.samples = samples
            composer.renderTarget1.dispose()
            composer.renderTarget2.dispose()
            sizedW = 0
        }
        if (pr !== ratio || layoutW !== sizedW || layoutH !== sizedH) {
            ratio = pr
            sizedW = layoutW
            sizedH = layoutH
            renderer.setPixelRatio(pr)
            renderer.setSize(layoutW, layoutH, false)
            composer.setPixelRatio(pr)
            composer.setSize(layoutW, layoutH)
        }
        camera.aspect = layoutW / layoutH
        camera.updateProjectionMatrix()
        const dist = (13 / a.zoom) * Math.max(1, REF_ASPECT / camera.aspect)
        camera.position.sub(controls.target).setLength(dist).add(controls.target)
        dirty = true
    }
    const ro = new ResizeObserver((entries) => {
        const e = entries[0]
        layoutW = Math.max(1, e.contentRect.width)
        layoutH = Math.max(1, e.contentRect.height)
        applySize()
    })

    // Dust
    const dustGeo = new THREE.BufferGeometry()
    dustGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DUST_N * 3), 3))
    dustGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(DUST_N * 3), 3))
    const dustTex = (() => {
        const c = doc.createElement("canvas")
        c.width = c.height = 64
        const g = c.getContext("2d") as CanvasRenderingContext2D
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
        gr.addColorStop(0, "rgba(255,255,255,1)")
        gr.addColorStop(0.35, "rgba(255,255,255,.5)")
        gr.addColorStop(1, "rgba(255,255,255,0)")
        g.fillStyle = gr
        g.fillRect(0, 0, 64, 64)
        return new THREE.CanvasTexture(c)
    })()
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.03, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: dustTex }))
    dust.frustumCulled = false
    dust.visible = false
    scene.add(dust)
    const motes = Array.from({ length: DUST_N }, () => ({ p: new V3(), v: new V3(), c: new THREE.Color(), age: 0, life: 1 }))

    const q = {
        gem: null as Gem | null,
        mode: "whole" as "whole" | "pieces",
        world: null as CANNON.World | null,
        stone: null as CANNON.Body | null,
        mGlass: null as CANNON.Material | null,
        debris: [] as Debris[],
        slowT0: -1,
        reforming: false,
        t0: 0,
        floorY: 0,
        charge: null as { t0: number; dW: Vec3 } | null,
        glowT0: -1,
    }
    const chargeLevel = (t: number) => (q.charge ? Math.min(1, (t - q.charge.t0) / a.chargeTime) : 0)
    function flare(t: number) {
        const peak = Math.max(1, a.burst)
        return q.charge ? 1 + (peak - 1) * chargeLevel(t) ** 1.6 : q.glowT0 >= 0 ? 1 + (peak - 1) * Math.exp(-(t - q.glowT0) / 0.35) : 1
    }
    const wPos = new V3(), wQuat = new THREE.Quaternion(), wScale = new V3(), m4 = new THREE.Matrix4()

    function pieceGeometry(fr: Fracture, cell: { faces: Face[]; planes: Cut[] }) {
        const box = new THREE.Box3()
        for (const f of cell.faces) for (const p of f.v) box.expandByPoint(p)
        box.expandByScalar(0.02)
        const S = fr.surf, P: number[] = [], UV: number[] = [], C: number[] = []
        const push = (v: SurfVert) => (P.push(v.x, v.y, v.z), UV.push(v.u, v.v), C.push(v.c))
        for (let t = 0; t < S.T; t++) {
            if (S.max[t * 3] < box.min.x || S.min[t * 3] > box.max.x || S.max[t * 3 + 1] < box.min.y || S.min[t * 3 + 1] > box.max.y || S.max[t * 3 + 2] < box.min.z || S.min[t * 3 + 2] > box.max.z) continue
            let poly: SurfVert[] = [0, 1, 2].map((k) => {
                const i = t * 3 + k
                return { x: S.pos[i * 3], y: S.pos[i * 3 + 1], z: S.pos[i * 3 + 2], u: S.uv[i * 2], v: S.uv[i * 2 + 1], c: S.chip[i] }
            })
            for (const pl of cell.planes) if (((poly = clipPolygon(poly, pl.n, pl.d)), poly.length < 3)) break
            if (poly.length >= 3) for (let i = 1; i < poly.length - 1; i++) (push(poly[0]), push(poly[i]), push(poly[i + 1]))
        }
        const wallCount = P.length / 3
        for (const f of cell.faces) {
            if (!f.cap) continue
            const n = new V3().subVectors(f.v[1], f.v[0]).cross(new V3().subVectors(f.v[2], f.v[0]))
            const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z)
            for (let i = 1; i < f.v.length - 1; i++)
                for (const p of [f.v[0], f.v[i], f.v[i + 1]]) {
                    let u: number, v: number
                    if (ax >= ay && ax >= az) (u = p.z, v = p.y)
                    else if (ay >= az) (u = p.x, v = p.z)
                    else (u = p.x, v = p.y)
                    push({ x: p.x, y: p.y, z: p.z, u: u * 0.55, v: v * 0.55, c: 0.4 })
                }
        }
        if (!P.length) return null
        const g = new THREE.BufferGeometry()
        g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3))
        g.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2))
        g.setAttribute("chip", new THREE.Float32BufferAttribute(C, 1))
        g.computeVertexNormals()
        const wall = new THREE.BufferGeometry()
        for (const k of ["position", "uv", "normal"]) wall.setAttribute(k, g.getAttribute(k))
        wall.setDrawRange(0, wallCount)
        return { geo: g, wall }
    }

    function clipVeil(pos: ArrayLike<number>, planes: Cut[]) {
        const out: number[] = []
        for (let t = 0; t < pos.length / 9; t++) {
            let poly: SurfVert[] = [0, 1, 2].map((k) => ({ x: pos[t * 9 + k * 3], y: pos[t * 9 + k * 3 + 1], z: pos[t * 9 + k * 3 + 2], u: 0, v: 0, c: 0 }))
            for (const pl of planes) if (((poly = clipPolygon(poly, pl.n, pl.d)), poly.length < 3)) break
            if (poly.length >= 3) for (let i = 1; i < poly.length - 1; i++) for (const p of [poly[0], poly[i], poly[i + 1]]) out.push(p.x, p.y, p.z)
        }
        if (!out.length) return null
        const g = new THREE.BufferGeometry()
        g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3))
        g.computeVertexNormals()
        return g
    }

    function fractureOf(gem: Gem): Fracture {
        if (gem.fracture) return gem.fracture
        const g = gem.crystal.geometry
        const pos = g.attributes.position.array, uv = g.attributes.uv.array, chip = g.attributes.chip.array
        const seen = new Set<string>(), pts: Vec3[] = []
        for (let i = 0; i < pos.length; i += 3) {
            const k = `${Math.round(pos[i] * 1e3)},${Math.round(pos[i + 1] * 1e3)},${Math.round(pos[i + 2] * 1e3)}`
            if (!seen.has(k)) {
                seen.add(k)
                pts.push(new V3(pos[i], pos[i + 1], pos[i + 2]))
            }
        }
        const hull = new ConvexGeometry(pts)
        const hp = hull.attributes.position as THREE.BufferAttribute
        const faces: Face[] = [], planes: Cut[] = []
        for (let i = 0; i < hp.count; i += 3) {
            const v = [new V3().fromBufferAttribute(hp, i), new V3().fromBufferAttribute(hp, i + 1), new V3().fromBufferAttribute(hp, i + 2)]
            const n = new V3().subVectors(v[1], v[0]).cross(new V3().subVectors(v[2], v[0]))
            if (n.lengthSq() < 1e-14) continue
            n.normalize()
            faces.push({ v, cap: false })
            planes.push({ n, d: n.dot(v[0]) })
        }
        hull.computeBoundingBox()
        const bbox = (hull.boundingBox as THREE.Box3).clone()
        hull.dispose()
        const T = pos.length / 9, mn = new Float32Array(T * 3), mx = new Float32Array(T * 3)
        for (let t = 0; t < T; t++)
            for (let k = 0; k < 3; k++) {
                const x = pos[t * 9 + k], y = pos[t * 9 + 3 + k], z = pos[t * 9 + 6 + k]
                mn[t * 3 + k] = Math.min(x, y, z)
                mx[t * 3 + k] = Math.max(x, y, z)
            }
        const veils = gem.veils.map((m) => (m.updateMatrix(), { mat: m.material as THREE.Material, pos: m.geometry.toNonIndexed().applyMatrix4(m.matrix).attributes.position.array }))
        gem.fracture = { faces, planes, bbox, surf: { pos, uv, chip, T, min: mn, max: mx }, veils }
        return gem.fracture
    }

    /** Voronoi-fracture the stone into pieces, a few cells per frame. */
    function* fractureSteps(gem: Gem): Generator<void, void, void> {
        if (gem.chips) return
        const fr = fractureOf(gem)
        yield
        const want = Math.max(8, a.pieceCount)
        const spacing = Math.cbrt(centroidVolume(fr.faces).vol / want) * 0.87
        gem.chipScale = spacing / 0.447
        const cs = gem.chipScale
        const inside = (p: Vec3) => fr.planes.every((pl) => pl.n.dot(p) <= pl.d - 0.03 * cs)
        const rnd = mulberry(a.spec.seed ^ 24301)
        const bb = fr.bbox, seeds: Vec3[] = []
        for (let i = 0; i < 9e3 && seeds.length < want; i++) {
            const p = new V3(THREE.MathUtils.lerp(bb.min.x, bb.max.x, rnd()), THREE.MathUtils.lerp(bb.min.y, bb.max.y, rnd()), THREE.MathUtils.lerp(bb.min.z, bb.max.z, rnd()))
            if (inside(p) && seeds.every((s) => s.distanceToSquared(p) > spacing * spacing)) seeds.push(p)
        }
        gem.symbolMesh.updateMatrix()
        const sampler = new MeshSurfaceSampler(new THREE.Mesh(gem.symbolMesh.geometry)).build()
        const core: Vec3[] = []
        for (let i = 0; i < 600; i++) {
            const p = new V3()
            sampler.sample(p)
            core.push(p.applyMatrix4(gem.symbolMesh.matrix))
        }
        yield
        const pieces: Piece[] = [], byIndex = new Map<number, Piece>()
        for (let i = 0; i < seeds.length; i++) {
            const s = seeds[i]
            const near = seeds.map((o, j): [number, number] => [j, o.distanceToSquared(s)]).filter(([j]) => j !== i).sort((x, y) => x[1] - y[1]).slice(0, 30)
            let cell = fr.faces
            const cellPlanes: (Cut & { j: number })[] = []
            for (const [j] of near) {
                const n = seeds[j].clone().sub(s).normalize()
                const d = n.dot(seeds[j].clone().add(s).multiplyScalar(0.5))
                const clipped = clipPolyhedron(cell, n, d)
                if (clipped !== cell) {
                    cellPlanes.push({ n, d, j })
                    cell = clipped
                }
                if (cell.length < 4) break
            }
            if (cell.length >= 4) {
                const { c, vol } = centroidVolume(cell)
                const g = vol > 1e-4 ? pieceGeometry(fr, { faces: cell, planes: cellPlanes }) : null
                if (g) {
                    const holder = new THREE.Group()
                    holder.matrixAutoUpdate = false
                    const glass = new THREE.Mesh(g.geo, gem.crystal.material)
                    holder.add(glass, new THREE.Mesh(g.wall, gem.innerMat))
                    for (const v of fr.veils) {
                        const vg = clipVeil(v.pos, cellPlanes)
                        if (vg) holder.add(new THREE.Mesh(vg, v.mat))
                    }
                    const gp = g.geo.attributes.position.array, wallN = g.wall.drawRange.count
                    let hullPts: Vec3[] = []
                    for (let k = 0; k < gp.length / 3; k++) {
                        const p = new V3(gp[k * 3], gp[k * 3 + 1], gp[k * 3 + 2])
                        if (!(k >= wallN && fr.planes.some((pl) => Math.abs(pl.n.dot(p) - pl.d) < 1e-4))) hullPts.push(p.sub(c))
                    }
                    if (hullPts.length < 4) {
                        hullPts = []
                        for (const f of cell) for (const p of f.v) hullPts.push(p.clone().sub(c))
                    }
                    const glue: [number, number][] = []
                    for (const pl of cellPlanes) {
                        let area = 0
                        for (const f of cell) if (f.cap && Math.abs(pl.n.dot(f.v[0]) - pl.d) < 1e-5 && Math.abs(pl.n.dot(f.v[1]) - pl.d) < 1e-5) area += polyArea(f.v)
                        if (area > 0) glue.push([pl.j, area])
                    }
                    const holdsCore = core.some((p) => cellPlanes.every((pl) => pl.n.dot(p) <= pl.d + 1e-4))
                    const piece: Piece = { index: i, seed: s, cL: c, vol, hull: collisionHull(hullPts), holder, glass, attached: true, stoneShape: null, glue, holdsCore, adj: [] }
                    glass.userData.piece = piece
                    pieces.push(piece)
                    byIndex.set(i, piece)
                }
            }
            if (i % 6 === 5) yield
        }
        for (const p of pieces)
            for (const [j, area] of p.glue) {
                const o = byIndex.get(j)
                if (!o) continue
                const back = o.glue.find(([k]) => k === p.index)
                p.adj.push({ q: o, area: back ? Math.min(area, back[1]) : area })
            }
        gem.chips = pieces
    }
    let pending: Generator<void, void, void> | null = null
    function finishFracture(gem: Gem) {
        if (gem.chips) return
        const g = pending ?? fractureSteps(gem)
        while (!g.next().done) {
            /* run to the end */
        }
        if (g === pending) pending = null
    }

    function toPieces(gem: Gem) {
        if (q.mode === "pieces") return
        finishFracture(gem)
        if (!gem.chipRoot) {
            gem.chipRoot = new THREE.Group()
            gem.body.add(gem.chipRoot)
        }
        for (const p of gem.chips ?? []) {
            p.attached = true
            p.holder.matrix.identity()
            gem.chipRoot.add(p.holder)
        }
        gem.crystal.visible = gem.innerMesh.visible = false
        for (const v of gem.veils) v.visible = false
        q.gem = gem
        q.mode = "pieces"
    }
    function toWhole(gem: Gem) {
        if (gem.chipRoot) for (const p of gem.chips ?? []) gem.chipRoot.remove(p.holder)
        gem.crystal.visible = gem.innerMesh.visible = true
        for (const v of gem.veils) v.visible = true
        q.mode = "whole"
        q.gem = null
    }
    function bodyMatrix(gem: Gem) {
        gem.stone.updateMatrixWorld(true)
        gem.body.matrixWorld.decompose(wPos, wQuat, wScale)
        return gem.body.matrixWorld
    }

    function startWorld(gem: Gem) {
        if (q.world) return
        const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -a.gravity, 0) })
        world.broadphase = new CANNON.SAPBroadphase(world)
        world.allowSleep = true
        ;(world.solver as CANNON.GSSolver).iterations = 10
        const mGlass = new CANNON.Material("glass"), mFloor = new CANNON.Material("floor")
        world.addContactMaterial(new CANNON.ContactMaterial(mGlass, mFloor, { friction: 0.38, restitution: 0.22 }))
        world.addContactMaterial(new CANNON.ContactMaterial(mGlass, mGlass, { friction: 0.42, restitution: 0.1 }))
        q.floorY = new THREE.Box3().setFromObject(gem.crystal).min.y - 0.15
        const floor = new CANNON.Body({ mass: 0, material: mFloor, collisionFilterGroup: 4, collisionFilterMask: 1 })
        floor.addShape(new CANNON.Plane())
        floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0)
        floor.position.set(0, q.floorY, 0)
        world.addBody(floor)
        bodyMatrix(gem)
        const s = wScale.x
        const stoneBody = new CANNON.Body({ type: CANNON.Body.KINEMATIC, mass: 0, material: mGlass, collisionFilterGroup: 2, collisionFilterMask: 1 })
        for (const p of gem.chips ?? [])
            if (p.attached) {
                p.stoneShape = hullShape(p.hull, s)
                stoneBody.addShape(p.stoneShape, new CANNON.Vec3(p.cL.x * s, p.cL.y * s, p.cL.z * s))
            }
        world.addBody(stoneBody)
        q.world = world
        q.stone = stoneBody
        q.mGlass = mGlass
        syncStone(gem)
    }
    function syncStone(gem: Gem) {
        if (!q.stone || !q.stone.world) return
        bodyMatrix(gem)
        q.stone.position.set(wPos.x, wPos.y, wPos.z)
        q.stone.quaternion.set(wQuat.x, wQuat.y, wQuat.z, wQuat.w)
        q.stone.angularVelocity.set(0, spinState.speed, 0)
    }

    function detach(gem: Gem, groups: Piece[][], kind: "chip" | "burst" | "shatter" | "drop", at: Vec3, dir: Vec3, normal: Vec3 | null) {
        const M = bodyMatrix(gem)
        const s = wScale.x
        const rot = wQuat.clone()
        const reach = CHIP_RADIUS * a.chipRadius
        for (const grp of groups) {
            let vol = 0
            const cc = new V3()
            for (const p of grp) {
                vol += p.vol
                cc.addScaledVector(p.cL, p.vol)
            }
            cc.divideScalar(vol)
            const wc = cc.clone().applyMatrix4(M)
            const group = new THREE.Group()
            group.position.copy(wc)
            group.quaternion.copy(rot)
            const local = new THREE.Matrix4().makeScale(s, s, s).multiply(m4.makeTranslation(-cc.x, -cc.y, -cc.z))
            const body = new CANNON.Body({ mass: Math.max(0.01, vol * s * s * s), material: q.mGlass ?? undefined, linearDamping: 0.03, angularDamping: 0.06, allowSleep: true, sleepSpeedLimit: 0.2, sleepTimeLimit: 0.4, collisionFilterGroup: 1, collisionFilterMask: 7 })
            for (const p of grp) {
                p.attached = false
                if (p.stoneShape && q.stone) {
                    q.stone.removeShape(p.stoneShape)
                    p.stoneShape = null
                }
                p.holder.matrix.copy(local)
                group.add(p.holder)
                const off = p.cL.clone().sub(cc).multiplyScalar(s)
                body.addShape(hullShape(p.hull, s), new CANNON.Vec3(off.x, off.y, off.z))
            }
            scene.add(group)
            body.position.set(wc.x, wc.y, wc.z)
            body.quaternion.set(rot.x, rot.y, rot.z, rot.w)
            let vel: Vec3, spin: Vec3
            const dist = wc.distanceTo(at)
            if (kind === "chip" && normal) {
                vel = normal.clone().multiplyScalar((1.6 + Math.random() * 1.2) * (1 - 0.35 * Math.min(1, dist / reach))).add(new V3((Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 0.8))
                spin = new V3(gauss(), gauss(), gauss()).multiplyScalar(2.5)
            } else if (kind === "burst") {
                vel = wc.clone().sub(at).normalize().multiplyScalar(1.4 + Math.random() * 1.4).add(new V3(0, 0.5 + Math.random() * 0.6, 0))
                spin = new V3(gauss(), gauss(), gauss()).multiplyScalar(2 + 4 * Math.random())
            } else if (kind === "shatter") {
                const sp = 0.25 + 1.5 * Math.exp(-dist / 1)
                vel = wc.clone().sub(at).normalize().addScaledVector(dir, 0.55).add(new V3((Math.random() - 0.5) * 0.6, 0.3 + Math.random() * 0.45, (Math.random() - 0.5) * 0.6)).normalize().multiplyScalar(sp)
                spin = new V3(gauss(), gauss(), gauss()).multiplyScalar(1.2 + 5 * Math.exp(-dist / 1.2))
            } else {
                vel = new V3((Math.random() - 0.5) * 0.2, 0, (Math.random() - 0.5) * 0.2)
                spin = new V3(gauss(), gauss(), gauss()).multiplyScalar(0.5)
            }
            vel.add(new V3(spinState.speed * wc.z, 0, -spinState.speed * wc.x))
            const toward = vel.dot(dir) < 0 ? -vel.dot(dir) : 0
            vel.addScaledVector(dir, toward * (kind === "chip" || kind === "drop" ? 0.3 : 0.65))
            body.velocity.set(vel.x, vel.y, vel.z)
            body.angularVelocity.set(spin.x, spin.y, spin.z)
            q.world?.addBody(body)
            q.debris.push({ pieces: grp, cC: cc, group, body, t0: clock.elapsed })
        }
        if (q.stone && !q.stone.shapes.length && q.stone.world) q.world?.removeBody(q.stone)
    }

    /** Pieces no longer glued (through enough face area) to the core fall off. */
    function dropLoose(gem: Gem, dir: Vec3) {
        const att = (gem.chips ?? []).filter((p) => p.attached)
        const held = new Set(att.filter((p) => p.holdsCore))
        const stack = [...held]
        const min = CHIP_GLUE * (gem.chipScale ?? 1) ** 2
        while (stack.length) {
            const p = stack.pop() as Piece
            for (const { q: o, area } of p.adj)
                if (o.attached && area > min && !held.has(o)) {
                    held.add(o)
                    stack.push(o)
                }
        }
        const loose = new Set(att.filter((p) => !held.has(p)))
        if (!loose.size) return
        const groups: Piece[][] = []
        for (const p of [...loose]) {
            if (!loose.has(p)) continue
            const g = [p]
            loose.delete(p)
            for (let i = 0; i < g.length; i++)
                for (const { q: o, area } of g[i].adj)
                    if (loose.has(o) && area > min) {
                        loose.delete(o)
                        g.push(o)
                    }
            groups.push(g)
        }
        detach(gem, groups, "drop", new V3(), dir, null)
    }

    function spray(at: Vec3, dir: Vec3, k: number) {
        if (a.dustAmount <= 0) return
        const base = new THREE.Color(0.75, 1, 0.85)
        const amt = k * a.dustAmount
        for (const m of motes) {
            m.p.copy(at).add(new V3(gauss(), gauss(), gauss()).multiplyScalar(0.05))
            const v = new V3(gauss(), gauss(), gauss()).normalize()
            if (v.dot(dir) > 0) v.addScaledVector(dir, -2 * v.dot(dir))
            m.v.copy(v).multiplyScalar((0.5 + Math.random() * 2) * amt).add(new V3(0, Math.random() * 0.8, 0))
            m.c.copy(base).multiplyScalar((0.25 + Math.random() * 0.35) * amt)
            m.age = 0
            m.life = 0.4 + Math.random() * 0.8
        }
        dust.visible = true
    }
    function stepDust(dt: number) {
        const P = dustGeo.attributes.position as THREE.BufferAttribute, C = dustGeo.attributes.color as THREE.BufferAttribute
        let alive = false
        motes.forEach((m, i) => {
            m.age += dt
            const f = Math.max(0, 1 - m.age / m.life)
            if (f > 0) {
                alive = true
                m.v.y -= a.gravity * 0.3 * dt
                m.v.multiplyScalar(1 - 1.6 * dt)
                m.p.addScaledVector(m.v, dt)
                if (m.p.y < q.floorY + 0.01) {
                    m.p.y = q.floorY + 0.01
                    m.v.set(m.v.x * 0.5, -m.v.y * 0.2, m.v.z * 0.5)
                }
            }
            P.setXYZ(i, m.p.x, m.p.y, m.p.z)
            C.setXYZ(i, m.c.r * f, m.c.g * f, m.c.b * f)
        })
        P.needsUpdate = C.needsUpdate = true
        if (!alive) dust.visible = false
    }

    function stepBreak(dt: number, t: number) {
        const slow = q.slowT0 >= 0 ? 0.45 + 0.55 * THREE.MathUtils.smoothstep(t - q.slowT0, 0.05, 0.45) : 1
        if (dust.visible) stepDust(dt * slow)
        const gem = q.gem
        if (!gem) return
        if (q.reforming) {
            const M = bodyMatrix(gem)
            const el = t - q.t0
            let done = true
            for (const d of q.debris) {
                const k = THREE.MathUtils.clamp((el - (d.delay ?? 0)) / 0.95, 0, 1)
                if (k < 1) done = false
                const e = easeInOutCubic(k)
                d.group.position.lerpVectors(d.from as Vec3, d.cC.clone().applyMatrix4(M), e)
                d.group.position.y += Math.sin(Math.PI * e) * 0.45
                d.group.quaternion.slerpQuaternions(d.fromQ as THREE.Quaternion, wQuat, e)
            }
            if (done) reassemble(gem)
            return
        }
        if (q.charge && chargeLevel(t) >= 1) {
            const at = gem.symbolMesh.getWorldPosition(new V3())
            detach(gem, (gem.chips ?? []).filter((p) => p.attached).map((p) => [p]), "burst", at, q.charge.dW, null)
            spray(at, q.charge.dW, 1.2)
            q.charge = null
            q.slowT0 = q.glowT0 = t
        }
        if (!q.world) return
        syncStone(gem)
        if (!q.debris.some((d) => d.body && (d.body.sleepState !== CANNON.Body.SLEEPING || d.up))) return
        q.world.step(1 / 60, dt * slow, 3)
        const touching = new Set<CANNON.Body>()
        for (const c of q.world.contacts) {
            if (c.bi === q.stone) touching.add(c.bj)
            else if (c.bj === q.stone) touching.add(c.bi)
        }
        for (const d of q.debris) {
            const b = d.body
            if (!b) continue
            const age = t - d.t0
            d.up = touching.has(b) || b.position.y > q.floorY + 0.7
            if (d.up) {
                if (b.sleepState === CANNON.Body.SLEEPING) b.wakeUp()
            } else if (b.sleepState !== CANNON.Body.SLEEPING && ((age > 1.6 && b.velocity.lengthSquared() < 0.35 && b.angularVelocity.lengthSquared() < 1.2) || age > 8)) b.sleep()
            d.group.position.set(b.interpolatedPosition.x, b.interpolatedPosition.y, b.interpolatedPosition.z)
            d.group.quaternion.set(b.interpolatedQuaternion.x, b.interpolatedQuaternion.y, b.interpolatedQuaternion.z, b.interpolatedQuaternion.w)
        }
    }
    function startReform() {
        q.reforming = true
        q.t0 = clock.elapsed
        for (const d of q.debris) {
            d.from = d.group.position.clone()
            d.fromQ = d.group.quaternion.clone()
            d.delay = Math.random() * 0.35
            if (d.body && q.world) q.world.removeBody(d.body)
            d.body = null
        }
    }
    function reassemble(gem: Gem) {
        for (const d of q.debris) {
            if (d.body && q.world) q.world.removeBody(d.body)
            for (const p of d.pieces) {
                p.holder.matrix.identity()
                gem.chipRoot?.add(p.holder)
                p.attached = true
                p.stoneShape = null
            }
            scene.remove(d.group)
        }
        q.debris = []
        q.world = null
        q.stone = null
        q.reforming = false
        q.slowT0 = -1
        q.charge = null
        q.glowT0 = -1
        toWhole(gem)
    }
    function resetBreak() {
        if (q.gem) reassemble(q.gem)
        dust.visible = false
    }

    // The ray uses the camera exactly as last drawn (placement included).
    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    function strike(cx: number | undefined, cy: number | undefined, kind: "chip" | "shatter") {
        const gem = current
        if (!gem || !a.breakable || q.reforming || q.charge) return
        if (!(q.mode === "whole" || (gem.chips ?? []).some((p) => p.attached))) {
            if (kind === "shatter") startReform()
            wake()
            return
        }
        const r = host.getBoundingClientRect()
        const x = cx ?? r.left + r.width / 2, y = cy ?? r.top + r.height * 0.45
        ray.setFromCamera(ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera)
        let hit: THREE.Intersection | undefined
        if (q.mode === "whole") hit = ray.intersectObject(gem.crystal, false)[0]
        else {
            hit = ray.intersectObjects([...(gem.chips ?? []).filter((p) => p.attached).map((p) => p.glass), gem.symbolMesh], false)[0]
            if (hit && hit.object === gem.symbolMesh) hit = undefined
        }
        if (!hit && kind === "chip") return
        toPieces(gem)
        startWorld(gem)
        const dir = ray.ray.direction.clone().normalize()
        bodyMatrix(gem)
        const at = hit ? hit.point.clone() : ray.ray.closestPointToPoint(wPos.clone(), new V3())
        if (kind === "chip" && hit && hit.face) {
            const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
            const local = gem.body.worldToLocal(at.clone())
            const dirL = dir.clone().applyQuaternion(wQuat.clone().invert())
            const att = (gem.chips ?? []).filter((p) => p.attached)
            const first = (hit.object.userData.piece as Piece | undefined) ?? att.reduce((x, y) => (x.seed.distanceToSquared(local) <= y.seed.distanceToSquared(local) ? x : y))
            const cs = gem.chipScale ?? 1
            const more = att
                .filter((p) => p !== first && p.seed.distanceTo(local) < CHIP_RADIUS * a.chipRadius * cs && p.seed.clone().sub(local).dot(dirL) < CHIP_DEPTH * a.chipDepth * cs)
                .sort((x, y) => x.seed.distanceToSquared(local) - y.seed.distanceToSquared(local))
                .slice(0, Math.max(0, a.chipMax - 1))
            detach(gem, [first, ...more].map((p) => [p]), "chip", at, dir, normal)
            dropLoose(gem, dir)
            spray(at, dir, 0.9)
        } else q.charge = { t0: clock.elapsed, dW: dir }
        wake()
    }

    // Clicks: one click chips (after a short wait), a double click charges + bursts.
    let down: { x: number; y: number; type: string } | null = null
    let clickTimer: number | null = null
    let lastTap: { t: number; x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
        down = { x: e.clientX, y: e.clientY, type: e.pointerType }
        wake()
    }
    const single = (x: number, y: number) => {
        if (clickTimer !== null) win.clearTimeout(clickTimer)
        clickTimer = win.setTimeout(() => {
            clickTimer = null
            strike(x, y, "chip")
        }, CLICK_DELAY)
    }
    const double = (x: number, y: number) => {
        if (clickTimer !== null) win.clearTimeout(clickTimer)
        clickTimer = null
        strike(x, y, "shatter")
    }
    const onClick = (e: MouseEvent) => {
        if (!down || down.type !== "mouse" || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return
        if (e.detail === 1) single(e.clientX, e.clientY)
        else if (e.detail === 2) double(e.clientX, e.clientY)
    }
    const onUp = (e: PointerEvent) => {
        if (e.pointerType === "mouse" || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) return
        const now = performance.now()
        if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 24) {
            lastTap = null
            double(e.clientX, e.clientY)
        } else {
            lastTap = { t: now, x: e.clientX, y: e.clientY }
            single(e.clientX, e.clientY)
        }
    }
    host.addEventListener("pointerdown", onDown)
    host.addEventListener("click", onClick)
    host.addEventListener("pointerup", onUp)

    // Clock: integration is capped at 50 ms a step; elapsed is real time.
    const clock = { elapsed: 0, last: -1 }
    const spinState = { speed: SPIN_SPEED * a.spin, bob: 1, phase: 0 }
    const symSpin = { angle: 0, speed: 0, home: null as number | null }
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), yAxis = new V3(0, 1, 0)
    let current = buildGem()
    let enteredAt = 0
    let visible = true
    let lost = false
    let dirty = true
    const reduce = win.matchMedia ? win.matchMedia("(prefers-reduced-motion: reduce)") : null

    function applyLook() {
        const gem = current
        const m = gem.crystal.material
        m.color.set(a.stoneColor)
        m.attenuationColor.set(a.depthColor)
        m.attenuationDistance = a.depth
        m.thickness = a.thickness
        m.roughness = a.roughness
        gem.innerMat.color.set(a.wallColor)
        gem.veilLight.color.set(a.veilColor)
        gem.symbolMesh.material.color.set(a.symbolColor)
        uEdge.value.set(a.innerEdge[0], a.innerEdge[1], a.innerEdge[2])
        uCore.value.set(a.innerGlow[0], a.innerGlow[1], a.innerGlow[2])
        uFrost.value.set(a.frost[0] * a.frostAmount, a.frost[1] * a.frostAmount, a.frost[2] * a.frostAmount)
        uEdgeCol.value.set(a.symEdge[0] * a.glow, a.symEdge[1] * a.glow, a.symEdge[2] * a.glow)
        uCoreCol.value.set(a.symCore[0] * a.glow, a.symCore[1] * a.glow, a.symCore[2] * a.glow)
        for (const l of gem.lights) l.color.set(a.lightColor)
        gem.lightI = a.spec.lightI * a.glow
        gem.body.rotation.z = a.spec.tilt + a.tilt
        recentre(gem)
        bloom.strength = a.bloom
        renderer.toneMappingExposure = a.exposure
        renderer.setClearColor(a.bgColor, a.bgAlpha)
        fill.color.set(a.spec.fill)
        rim.color.set(a.spec.rim)
        controls.enabled = a.orbit
        host.style.touchAction = a.orbit ? "none" : "pan-y"
        if (q.world) q.world.gravity.set(0, -a.gravity, 0)
        applySize()
    }

    // Frame the stone's own middle: the orbit target (and the camera with it) sits at the
    // height of the stone's centre, so it is centred in the frame at any lean.
    const mid = new V3()
    function recentre(gem: Gem) {
        gem.body.updateMatrix()
        mid.copy(gem.centre).applyMatrix4(gem.body.matrix)
        const dy = mid.y - controls.target.y
        if (Math.abs(dy) < 1e-6) return
        controls.target.y += dy
        camera.position.y += dy
        // Tilt turns about the stone's centre too.
        placeRoot.position.y = controls.target.y
        placeInner.position.y = -controls.target.y
        wake()
    }

    function symbolSpinStep(gem: Gem, dt: number) {
        if (q.gem === gem && !q.reforming && !q.charge && gem.chips && !gem.chips.some((p) => p.attached)) {
            symSpin.home = null
            symSpin.speed += (BARE_SPIN * a.symbolSpin - symSpin.speed) * (1 - Math.exp(-dt * 1.2))
            symSpin.angle += symSpin.speed * dt
        } else if (symSpin.angle !== 0) {
            if (symSpin.home === null) symSpin.home = Math.ceil(symSpin.angle / TAU) * TAU
            const left = symSpin.home - symSpin.angle
            symSpin.angle += Math.min(left, Math.max(0.35, Math.min(4, left * 2.5)) * dt)
            if (symSpin.home - symSpin.angle < 1e-4) {
                symSpin.angle = 0
                symSpin.speed = 0
                symSpin.home = null
            }
        }
        if (symSpin.angle === 0) {
            gem.symbolMesh.quaternion.copy(gem.symbolBaseQ)
            return
        }
        gem.stone.updateMatrixWorld(true)
        gem.body.getWorldQuaternion(qa)
        qb.setFromAxisAngle(yAxis, symSpin.angle)
        gem.symbolMesh.quaternion.copy(qa).invert().multiply(qb).multiply(qa).multiply(gem.symbolBaseQ)
    }

    // Placement: Tilt about the camera's right axis; Angle + offsets as a picture-plane
    // transform about the stone's own centre, folded into the projection so the orbit,
    // the lighting and the raycaster all read one camera.
    const right = new V3(), centre = new V3(), place = new THREE.Matrix4(), tmp = new THREE.Matrix4()
    function applyPlacement() {
        right.set(1, 0, 0).applyQuaternion(camera.quaternion)
        placeRoot.quaternion.setFromAxisAngle(right, -a.ptilt)
        camera.updateMatrixWorld()
        camera.updateProjectionMatrix()
        if (a.angle === 0 && a.px === 0 && a.py === 0) return
        centre.copy(controls.target).project(camera)
        const asp = camera.aspect, c = Math.cos(a.angle), s = Math.sin(a.angle)
        // Clip space: x' = (x·asp rotated about (cx·asp, cy)) / asp, translation via w.
        const cx = centre.x, cy = centre.y
        const tx = 2 * a.px, ty = -2 * a.py
        place.set(
            c, (s / asp), 0, cx - c * cx - (s / asp) * cy + tx,
            -s * asp, c, 0, cy + s * asp * cx - c * cy + ty,
            0, 0, 1, 0,
            0, 0, 0, 1
        )
        // The 4th column multiplies w, so in clip space it is a translation in NDC.
        tmp.copy(place)
        camera.projectionMatrix.premultiply(tmp)
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    }

    function frame(dt: number, t: number) {
        const gem = current
        const enter = Math.min(1, (t - enteredAt) / 0.7)
        const ease = 1 - (1 - enter) ** 3
        const broken = q.gem === gem
        const still = !!reduce?.matches
        const k = 1 - Math.exp(-dt * (broken ? 7 : 2.5))
        const target = broken || still ? 0 : SPIN_SPEED * a.spin
        spinState.speed += (target - spinState.speed) * k
        spinState.bob += ((broken || still ? 0 : 1) - spinState.bob) * k
        gem.stone.rotation.y += spinState.speed * dt
        spinState.phase += dt * 1.1 * spinState.bob
        gem.stone.position.y = Math.sin(spinState.phase) * 0.05 * spinState.bob * a.bob
        const shake = 0.12 * chargeLevel(t) ** 1.6
        gem.stone.position.x = shake * (Math.sin(t * 71.3) * 0.6 + Math.sin(t * 113.7) * 0.4)
        gem.stone.position.y += shake * (Math.sin(t * 83.1 + 1.3) * 0.6 + Math.sin(t * 127.9) * 0.4)
        gem.stone.position.z = shake * (Math.sin(t * 67.7 + 2.1) * 0.6 + Math.sin(t * 97.3 + 0.7) * 0.4)
        gem.stone.rotation.x = shake * 0.5 * Math.sin(t * 89.9)
        gem.stone.rotation.z = shake * 0.5 * Math.sin(t * 79.1 + 0.5)
        gem.stone.scale.setScalar(0.86 + 0.14 * ease)
        stepBreak(dt, t)
        symbolSpinStep(gem, dt)
        const flicker = still ? 1 : (1 + Math.sin(t * 7.3) * 0.08 + Math.sin(t * 2.1) * 0.06) * (1 + 0.6 * (1 - ease))
        const boost = broken ? flare(t) : 1
        uGlow.value = flicker * boost
        uHot.value = flicker * boost
        for (const l of gem.lights) l.intensity = gem.lightI * flicker * boost
        if (a.breakable && !gem.chips) {
            pending ??= fractureSteps(gem)
            if (pending.next().done) pending = null
        }
        orbitMoving = controls.update()
        applyPlacement()
        composer.render(dt)
    }

    /** What still moves: decides 60 fps, 30 fps (glow drift only) or nothing. */
    function busy(t: number): 0 | 30 | 60 {
        if (dirty) return 60
        const still = !!reduce?.matches
        const gem = current
        if (t - enteredAt < 0.75 || q.charge || q.reforming || dust.visible || pending) return 60
        if (q.world && q.debris.some((d) => d.body && (d.body.sleepState !== CANNON.Body.SLEEPING || d.up))) return 60
        if (symSpin.angle !== 0 || (q.gem === gem && gem.chips && !gem.chips.some((p) => p.attached) && a.symbolSpin > 0)) return 60
        if (q.glowT0 >= 0 && t - q.glowT0 < 3) return 60
        if (orbitMoving) return 60
        if (Math.abs(spinState.speed) > 1e-4 || (spinState.bob > 1e-3 && a.bob > 0)) return 60
        return still ? 0 : 30
    }

    // Loop: elapsed-time motion, ≤60 fps, 30 fps for idle drift, nothing when settled.
    let raf = 0, lastDraw = -1, nextAt = -1, rafEma = 16.7, frameEma = 16.7, slowFrames = 0, fastFrames = 0
    function tick(now: number) {
        if (disposed || lost) return
        raf = win.requestAnimationFrame(tick)
        if (clock.last < 0) clock.last = now
        const raw = (now - clock.last) / 1000
        clock.last = now
        clock.elapsed += raw
        if (raw > 0 && raw < 0.1) rafEma += (raw * 1000 - rafEma) * 0.1
        if (!visible || doc.hidden) {
            lastDraw = nextAt = -1
            return
        }
        const t = clock.elapsed
        const fps = busy(t)
        if (fps === 0) {
            lastDraw = nextAt = -1
            return
        }
        const slot = 1000 / fps
        if (nextAt < 0 || now - nextAt > slot) nextAt = now
        if (now < nextAt - rafEma * 0.5) return
        nextAt += slot
        const dt = Math.min(lastDraw >= 0 ? (now - lastDraw) / 1000 : raw, 0.05)
        if (lastDraw >= 0 && fps === 60) {
            frameEma += (now - lastDraw - frameEma) * 0.1
            if (frameEma > 22) {
                if (++slowFrames > 45 && quality > QUALITY_FLOOR) {
                    quality = Math.max(QUALITY_FLOOR, quality * 0.85)
                    slowFrames = 0
                    applySize()
                }
            } else slowFrames = 0
            if (frameEma < 17.5 && quality < 1) {
                if (++fastFrames > 240) {
                    quality = Math.min(1, quality / 0.85)
                    fastFrames = 0
                    applySize()
                }
            } else fastFrames = 0
        }
        lastDraw = now
        dirty = false
        frame(dt, t)
    }
    function wake() {
        dirty = true
    }

    const io = new IntersectionObserver((es) => (visible = es.some((e) => e.isIntersecting)), { rootMargin: "80px" })
    io.observe(host)
    ro.observe(host)
    controls.addEventListener("change", wake)

    const onLost = (e: Event) => {
        e.preventDefault()
        lost = true
        win.cancelAnimationFrame(raf)
    }
    const onRestored = () => onRestore()
    canvas.addEventListener("webglcontextlost", onLost)
    canvas.addEventListener("webglcontextrestored", onRestored)

    layoutW = Math.max(1, host.clientWidth)
    layoutH = Math.max(1, host.clientHeight)
    applyLook()
    raf = win.requestAnimationFrame(tick)

    function rebuild(fullStone: boolean, soft = false) {
        resetBreak()
        const gem = current
        if (!fullStone) {
            if (gem.chipRoot) {
                gem.body.remove(gem.chipRoot)
                gem.chipRoot = undefined
            }
            gem.chips = undefined
            gem.fracture = undefined
            pending = null
        } else {
            placeInner.remove(gem.stone)
            gem.crystal.geometry.dispose()
            gem.crystal.material.dispose()
            gem.innerMat.dispose()
            gem.veilLight.dispose()
            gem.veilDark.dispose()
            gem.symbolMesh.geometry.dispose()
            gem.symbolMesh.material.dispose()
            for (const v of gem.veils) v.geometry.dispose()
            pending = null
            current = buildGem()
            if (soft) {
                // Same stone, sharper glyphs: carry the pose on, no second entrance.
                current.stone.rotation.copy(gem.stone.rotation)
                current.stone.position.copy(gem.stone.position)
            } else enteredAt = clock.elapsed
            symSpin.angle = 0
            symSpin.speed = 0
            symSpin.home = null
        }
        builtWith = wordState()
        applyLook()
    }

    // The word is rebuilt once its own face has loaded; other fonts landing on the page
    // change nothing.
    const wordKey = (d: Derived) => (d.symbolKind === "text" ? `${d.text}#${fontKeyOf(d.font)}` : "")
    function wordState() {
        if (a.symbolKind !== "text") return ""
        // fonts.check() is true before a family is even registered, so count its loaded faces.
        const fam = familyOf(a.font)
        let loaded = 0
        doc.fonts?.forEach((f) => {
            if (f.status === "loaded" && f.family.replace(/^["']|["']$/g, "") === fam) loaded++
        })
        return `${wordKey(a)}|${loaded}`
    }
    let builtWith = wordState()
    const refreshWord = () => {
        if (!disposed && a.symbolKind === "text" && wordState() !== builtWith) rebuild(true, true)
    }
    function requestFont() {
        if (a.symbolKind === "text") ensureFont(doc, a.font, refreshWord)
    }
    const onFontsDone = refreshWord
    doc.fonts?.addEventListener?.("loadingdone", onFontsDone)
    requestFont()

    return {
        setValues(next: Settings) {
            if (disposed) return
            const prev = a
            settings = next
            a = derive(settings)
            const symChanged = prev.gem !== a.gem || prev.symbolKind !== a.symbolKind || wordKey(prev) !== wordKey(a)
            if (symChanged) {
                rebuild(true)
                requestFont()
            } else if (prev.pieceCount !== a.pieceCount) rebuild(false)
            else applyLook()
            wake()
        },
        dispose() {
            if (disposed) return
            disposed = true
            win.cancelAnimationFrame(raf)
            if (clickTimer !== null) win.clearTimeout(clickTimer)
            io.disconnect()
            ro.disconnect()
            doc.fonts?.removeEventListener?.("loadingdone", onFontsDone)
            host.removeEventListener("pointerdown", onDown)
            host.removeEventListener("click", onClick)
            host.removeEventListener("pointerup", onUp)
            canvas.removeEventListener("webglcontextlost", onLost)
            canvas.removeEventListener("webglcontextrestored", onRestored)
            controls.dispose()
            composer.dispose()
            composerTarget.dispose()
            bloom.dispose()
            scene.traverse((o) => {
                const m = o as THREE.Mesh
                if (m.geometry) m.geometry.dispose()
                const mat = m.material
                if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
                else mat?.dispose()
            })
            bumpTex.dispose()
            roughTex.dispose()
            wallTex.dispose()
            dustTex.dispose()
            envRT.texture.dispose()
            pmrem.dispose()
            renderer.dispose()
            canvas.remove()
        },
    }
}

// ── component ────────────────────────────────────────────────────────────────

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight any
 * @framerIntrinsicWidth 720
 * @framerIntrinsicHeight 900
 */
export default function ChiselGem(props: ChiselGemProps) {
    const { style } = props
    const hostRef = useRef<HTMLDivElement>(null)
    const engineRef = useRef<Engine | null>(null)
    const propsRef = useRef(props)
    propsRef.current = props
    const [generation, setGeneration] = useState(0)

    useEffect(() => {
        const host = hostRef.current
        if (!host) return
        let engine: Engine | null = null
        try {
            engine = createGem(host, resolveSettings(propsRef.current), () => setGeneration((g) => g + 1))
        } catch {
            // No WebGL: the Background stays showing.
            host.querySelectorAll("canvas").forEach((c) => c.remove())
            return
        }
        engineRef.current = engine
        return () => {
            engine?.dispose()
            engineRef.current = null
        }
    }, [generation])

    useEffect(() => {
        engineRef.current?.setValues(resolveSettings(props))
    })

    const bg = props.background ?? "#000000"
    return (
        <div
            ref={hostRef}
            style={{
                position: "relative",
                width: "100%",
                height: "100%",
                aspectRatio: `${REF_W} / ${REF_H}`,
                overflow: "hidden",
                background: bg,
                ...style,
            }}
        />
    )
}

ChiselGem.displayName = "ChiselGem"

// Control order arranged in the builder.

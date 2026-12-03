"use client";

// Communication laboratory: AM, FM, PM, ASK, FSK, BPSK and QPSK as ideal, noiseless educational models with
// baseband-scaled frequencies (fs 51.2 kHz, 8192-sample records, 6.25 Hz FFT bins). Message, carrier and output share
// one time axis; the spectrum is the FFT of the output samples; PSK constellations are recovered from those samples
// by a correlation receiver.

import { useMemo, useState, type ReactNode } from "react";

import { amplitudeNear, amplitudeSpectrum, occupiedBandwidth, type Spectrum } from "@/lib/nexus/signal/fft";
import { BPSK_POINTS, QPSK_POINTS, am, ask, bpsk, demodulateIQ, fm, fsk, pm, prbs, qpsk } from "@/lib/nexus/signal/modulation";
import { Inspector, InspectorSection, PropRow } from "@/components/originkit/ui/shell/app-shell";
import { Assumptions, Equation, Slider, useFormat } from "@/components/originkit/ui/shell/controls";
import Constellation from "../constellation";
import { TRACE } from "../core";
import SpectrumView, { type SpectrumMarker } from "../spectrum-view";
import TraceStack, { type TraceRow } from "../trace-stack";
import { Flag, Group, LabFrame, Select, Stats } from "./frame";

const FS = 51200;
const N = 8192;
const BITS = prbs(512, 0x5a, 7);

type View = {
  rows: TraceRow[];
  window: number;
  spectrum: Spectrum;
  fLo: number;
  fHi: number;
  markers: SpectrumMarker[];
  stats: { k: ReactNode; v: ReactNode; color?: string }[];
  inspector: [string, string, boolean?][];
  flag?: { ok: boolean; text: ReactNode };
  extra?: ReactNode;
  equations: ReactNode[];
};

const DEMO_TITLE: Record<string, { title: string; subtitle: string }> = {
  am: { title: "Amplitude modulation", subtitle: "The message rides on the carrier's envelope; the spectrum is the carrier plus two sidebands at fc ± fm." },
  fm: { title: "Frequency modulation", subtitle: "The message sets the carrier's instantaneous frequency; the envelope stays constant and the spectrum spreads into Bessel sidebands." },
  pm: { title: "Phase modulation", subtitle: "The message sets the carrier's phase; for a tone message PM and FM differ only in how deviation scales with fm." },
  ask: { title: "Amplitude-shift keying", subtitle: "Bits switch the carrier amplitude (on-off keying at the extreme)." },
  fsk: { title: "Frequency-shift keying", subtitle: "Bits pick one of two tones; the phase runs on continuously across each bit edge." },
  bpsk: { title: "Binary phase-shift keying", subtitle: "Bits flip the carrier phase between 0 and π: two points on the I axis." },
  qpsk: { title: "Quadrature phase-shift keying", subtitle: "Two bits per symbol on I and Q, Gray-coded so neighbouring phases differ by one bit." },
};

export default function CommsLab({ demo }: { demo: string }) {
  const fmt = useFormat();
  const digital = demo === "ask" || demo === "fsk" || demo === "bpsk" || demo === "qpsk";
  // Digital demos start with a low carrier and a fast bit rate so each phase or tone change is a few cycles wide.
  const [fc, setFc] = useState(digital ? 2000 : 5000);
  const [fmHz, setFm] = useState(250);
  const [m, setM] = useState(0.6);
  const [Ac, setAc] = useState(1);
  const [dev, setDev] = useState(1000);
  const [kp, setKp] = useState(2);
  const [rb, setRb] = useState(demo === "ask" || demo === "fsk" ? 500 : 1000);
  const [low, setLow] = useState(0);
  const [f0, setF0] = useState(1000);
  const [f1, setF1] = useState(2000);
  const id = DEMO_TITLE[demo] ? demo : "am";

  const view = useMemo<View>(() => {
    const analogWin = Math.min(N / FS, 3 / fmHz);
    const digitalWin = Math.min(N / FS, 10 / rb);
    const centred = (lo: number, hi: number) => [Math.max(0, lo), Math.min(FS / 2, hi)] as const;
    switch (id) {
      case "fm":
      case "pm": {
        const r = id === "fm" ? fm({ Ac, fc, fm: fmHz, deviation: dev }, FS, N) : pm({ Ac, fc, fm: fmHz, kp }, FS, N);
        const spec = amplitudeSpectrum(r.output, FS);
        const obw = occupiedBandwidth(spec, 0.98);
        const [lo, hi] = centred(fc - 1.6 * (r.deviation + fmHz) - 500, fc + 1.6 * (r.deviation + fmHz) + 500);
        let fiLo = Infinity;
        let fiHi = -Infinity;
        for (const v of r.instFrequency) {
          fiLo = Math.min(fiLo, v);
          fiHi = Math.max(fiHi, v);
        }
        return {
          window: analogWin,
          rows: [
            { label: "message x(t)", range: [-1.3, 1.3], height: 80, series: [{ label: "x", color: TRACE.ch2Bright, samples: r.message, fs: FS }] },
            { label: "instantaneous frequency", unit: "Hz", range: [fc - 1.3 * Math.max(r.deviation, 50), fc + 1.3 * Math.max(r.deviation, 50)], height: 80, series: [{ label: "fi", color: TRACE.mathBright, samples: r.instFrequency, fs: FS }] },
            { label: "carrier", unit: "V", range: [-1.3 * Ac, 1.3 * Ac], height: 70, series: [{ label: "c", color: TRACE.muted, samples: r.carrier, fs: FS, opacity: 0.7, width: 1 }] },
            { label: `${id.toUpperCase()} output s(t)`, unit: "V", range: [-1.3 * Ac, 1.3 * Ac], height: 110, series: [{ label: "s", color: TRACE.ch1Bright, samples: r.output, fs: FS }] },
          ],
          spectrum: spec,
          fLo: lo,
          fHi: hi,
          markers: [
            { f: fc - r.carson / 2, label: "Carson", color: TRACE.math },
            { f: fc + r.carson / 2, color: TRACE.math },
          ],
          stats: [
            { k: id === "fm" ? "β = Δf/fm" : "Peak phase dev. kp", v: id === "fm" ? r.beta.toFixed(3) : `${r.beta.toFixed(3)} rad` },
            { k: "Peak deviation Δf", v: fmt(r.deviation, "Hz") },
            { k: "Carson 2(Δf + fm)", v: fmt(r.carson, "Hz"), color: TRACE.mathBright },
            { k: "98 % bandwidth (FFT)", v: fmt(obw.width, "Hz"), color: TRACE.ch1Bright },
            { k: "fi range", v: `${fmt(fiLo, "Hz", 4)} – ${fmt(fiHi, "Hz", 4)}` },
            { k: "Carrier line (FFT)", v: fmt(amplitudeNear(spec, fc, 0), "V", 3) },
            { k: "Envelope", v: `constant ${fmt(Ac, "V", 3)}` },
            { k: "Bin", v: fmt(spec.binHz, "Hz") },
          ],
          inspector: [
            ["fc", fmt(fc, "Hz")],
            ["fm", fmt(fmHz, "Hz")],
            [id === "fm" ? "β" : "kp", r.beta.toFixed(3), true],
            ["Carson BW", fmt(r.carson, "Hz"), true],
            ["98 % BW (FFT)", fmt(obw.width, "Hz")],
          ],
          equations:
            id === "fm"
              ? [<>s(t) = A<sub>c</sub>·cos(2πf<sub>c</sub>t + β·sin 2πf<sub>m</sub>t), β = Δf/f<sub>m</sub></>, <>f<sub>i</sub>(t) = f<sub>c</sub> + Δf·cos 2πf<sub>m</sub>t · B ≈ 2(Δf + f<sub>m</sub>) (Carson)</>]
              : [<>s(t) = A<sub>c</sub>·cos(2πf<sub>c</sub>t + k<sub>p</sub>·x(t)), x(t) = cos 2πf<sub>m</sub>t</>, <>f<sub>i</sub>(t) = f<sub>c</sub> − k<sub>p</sub>f<sub>m</sub>·sin 2πf<sub>m</sub>t · Δf = k<sub>p</sub>·f<sub>m</sub></>],
        };
      }
      case "ask":
      case "fsk": {
        const r = id === "ask" ? ask({ Ac, fc, bitRate: rb, lowLevel: low }, BITS, FS, N) : fsk({ Ac, f0, f1, bitRate: rb }, BITS, FS, N);
        const spec = amplitudeSpectrum(r.output, FS, { window: "hann" });
        const isF = id === "fsk";
        const lo = isF ? Math.min(f0, f1) - 4 * rb : fc - 6 * rb;
        const hi = isF ? Math.max(f0, f1) + 4 * rb : fc + 6 * rb;
        const instF = "instFrequency" in r ? (r as { instFrequency: Float64Array }).instFrequency : null;
        const rows: TraceRow[] = [{ label: "bits", range: [-0.3, 1.3], height: 60, series: [{ label: "b", color: TRACE.ch2Bright, samples: r.message, fs: FS, style: "step" }] }];
        if (instF) rows.push({ label: "tone", unit: "Hz", range: [Math.min(f0, f1) - 400, Math.max(f0, f1) + 400], height: 60, series: [{ label: "f", color: TRACE.mathBright, samples: instF, fs: FS, style: "step" }] });
        else rows.push({ label: "carrier", unit: "V", range: [-1.3 * Ac, 1.3 * Ac], height: 60, series: [{ label: "c", color: TRACE.muted, samples: r.carrier, fs: FS, opacity: 0.7, width: 1 }] });
        rows.push({ label: `${id.toUpperCase()} output`, unit: "V", range: [-1.3 * Ac, 1.3 * Ac], height: 110, series: [{ label: "s", color: TRACE.ch1Bright, samples: r.output, fs: FS }] });
        const shown = Array.from(BITS.slice(0, Math.min(10, Math.floor(digitalWin * rb)))).join("");
        return {
          window: digitalWin,
          rows,
          spectrum: spec,
          fLo: Math.max(0, lo),
          fHi: Math.min(FS / 2, hi),
          markers: isF ? [{ f: f0, label: "f0", color: TRACE.math }, { f: f1, label: "f1", color: TRACE.math }] : [{ f: fc, label: "fc", color: TRACE.math }],
          stats: [
            { k: "Bit rate Rb", v: fmt(rb, "bit/s") },
            { k: "Bit time Tb", v: fmt(1 / rb, "s") },
            { k: isF ? "Tone spacing |f1 − f0|" : "Null-to-null BW 2Rb", v: isF ? fmt(Math.abs(f1 - f0), "Hz") : fmt(2 * rb, "Hz") },
            { k: "Bits shown", v: shown },
          ],
          inspector: [
            ["Rb", fmt(rb, "bit/s")],
            isF ? ["f0 / f1", `${fmt(f0, "Hz", 3)} / ${fmt(f1, "Hz", 3)}`] : ["fc", fmt(fc, "Hz")],
            ["Bits (PRBS7)", shown, true],
          ],
          flag: isF && Math.abs(f1 - f0) < rb ? { ok: false, text: <>Tone spacing below Rb: the two tones are hard to tell apart within one bit (orthogonal CPFSK needs |f1 − f0| ≥ Rb/2).</> } : undefined,
          equations: isF
            ? [<>s(t) = A<sub>c</sub>·cos φ(t), dφ/dt = 2π·f<sub>b</sub> with f<sub>b</sub> = f0 for a 0, f1 for a 1 (continuous phase)</>]
            : [<>s(t) = A<sub>c</sub>·a(t)·cos 2πf<sub>c</sub>t, a = 1 for a 1, {low} for a 0{low === 0 ? " (OOK)" : ""}</>],
        };
      }
      case "bpsk":
      case "qpsk": {
        const isQ = id === "qpsk";
        const r = isQ ? qpsk({ Ac, fc, bitRate: rb }, BITS, FS, N) : bpsk({ Ac, fc, bitRate: rb }, BITS, FS, N);
        const spec = amplitudeSpectrum(r.output, FS, { window: "hann" });
        const rx = demodulateIQ(r.output, Ac, fc, FS, r.symbolRate);
        const winS = isQ ? Math.min(N / FS, 8 / r.symbolRate) : digitalWin;
        const rows: TraceRow[] = [{ label: "bits", range: [-0.3, 1.3], height: 50, series: [{ label: "b", color: TRACE.ch2Bright, samples: Float64Array.from({ length: Math.ceil(winS * rb) + 1 }, (_, k) => BITS[k]), fs: rb, style: "step" }] }];
        if (isQ)
          rows.push({
            label: "I(t), Q(t)",
            range: [-1, 1],
            height: 70,
            series: [
              { label: "I", color: TRACE.ch1, samples: r.iBase, fs: FS, style: "step" },
              { label: "Q", color: TRACE.mathBright, samples: r.qBase, fs: FS, style: "step" },
            ],
          });
        else rows.push({ label: "carrier", unit: "V", range: [-1.3 * Ac, 1.3 * Ac], height: 60, series: [{ label: "c", color: TRACE.muted, samples: r.carrier, fs: FS, opacity: 0.7, width: 1 }] });
        rows.push({ label: `${id.toUpperCase()} output`, unit: "V", range: [-1.3 * Ac, 1.3 * Ac], height: 110, series: [{ label: "s", color: TRACE.ch1Bright, samples: r.output, fs: FS }] });
        const shownSyms = r.symbols.slice(0, Math.min(8, Math.floor(winS * r.symbolRate))).map((s) => `${s.bits}→${Math.round(s.phaseDeg)}°`);
        const worst = rx.reduce((w, p, k) => Math.max(w, Math.hypot(p.i - r.symbols[k].i, p.q - r.symbols[k].q)), 0);
        const cyclesPerSymbol = fc / r.symbolRate;
        return {
          window: winS,
          rows,
          spectrum: spec,
          fLo: Math.max(0, fc - 6 * r.symbolRate),
          fHi: Math.min(FS / 2, fc + 6 * r.symbolRate),
          markers: [{ f: fc, label: "fc", color: TRACE.math }],
          stats: [
            { k: "Bit rate Rb", v: fmt(rb, "bit/s") },
            { k: "Symbol rate", v: fmt(r.symbolRate, "Bd") },
            { k: "Bits / symbol", v: isQ ? "2" : "1" },
            { k: "Carrier cycles / symbol", v: cyclesPerSymbol.toFixed(2) },
            { k: "Main lobe (null-to-null)", v: fmt(2 * r.symbolRate, "Hz") },
            { k: "Recovered symbols", v: String(rx.length) },
            { k: "Max I/Q error", v: worst.toExponential(1), color: TRACE.ch1Bright },
            { k: "Symbols shown", v: shownSyms.slice(0, 4).join(" ") },
          ],
          inspector: [
            ["Rb", fmt(rb, "bit/s")],
            ["Symbol rate", fmt(r.symbolRate, "Bd")],
            ["fc", fmt(fc, "Hz")],
            ["First symbols", shownSyms.slice(0, 3).join(" "), true],
          ],
          flag: Math.abs(cyclesPerSymbol - Math.round(cyclesPerSymbol)) > 1e-9 ? { ok: false, text: <>fc is not a whole number of cycles per symbol, so the correlation receiver leaves a small residue: the recovered points spread slightly.</> } : { ok: true, text: <>Whole carrier cycles per symbol: the receiver recovers each point exactly.</> },
          extra: <Constellation ideal={isQ ? QPSK_POINTS : BPSK_POINTS} received={rx} active={isQ ? QPSK_POINTS.findIndex((p) => p.bits === r.symbols[0]?.bits) : r.symbols[0]?.i > 0 ? 0 : 1} title={isQ ? "QPSK constellation (Gray)" : "BPSK constellation"} />,
          equations: isQ
            ? [<>s(t) = A<sub>c</sub>[I·cos 2πf<sub>c</sub>t − Q·sin 2πf<sub>c</sub>t], I = (1 − 2b<sub>0</sub>)/√2, Q = (1 − 2b<sub>1</sub>)/√2</>, <>00 → 45°, 10 → 135°, 11 → 225°, 01 → 315° (Gray: neighbours differ by one bit)</>]
            : [<>s(t) = A<sub>c</sub>·d·cos 2πf<sub>c</sub>t, d = +1 (bit 1, phase 0), −1 (bit 0, phase π)</>],
        };
      }
      default: {
        const r = am({ Ac, fc, fm: fmHz, m }, FS, N);
        const spec = amplitudeSpectrum(r.output, FS);
        const lsb = amplitudeNear(spec, fc - fmHz, 0);
        const usb = amplitudeNear(spec, fc + fmHz, 0);
        const car = amplitudeNear(spec, fc, 0);
        const etaMeasured = (lsb * lsb + usb * usb) / 2 / ((lsb * lsb + usb * usb) / 2 + (car * car) / 2);
        const negEnv = Float64Array.from(r.envelope, (v) => -v);
        return {
          window: analogWin,
          rows: [
            { label: "message x(t)", range: [-1.3, 1.3], height: 80, series: [{ label: "x", color: TRACE.ch2Bright, samples: r.message, fs: FS }] },
            { label: "carrier", unit: "V", range: [-1.3 * Ac, 1.3 * Ac], height: 70, series: [{ label: "c", color: TRACE.muted, samples: r.carrier, fs: FS, opacity: 0.7, width: 1 }] },
            {
              label: "AM output s(t)",
              unit: "V",
              range: [-Ac * (1 + m) * 1.1, Ac * (1 + m) * 1.1],
              height: 130,
              series: [
                { label: "s", color: TRACE.ch1Bright, samples: r.output, fs: FS, width: 1.2 },
                { label: "envelope", color: TRACE.ch2, samples: r.envelope, fs: FS, style: "dashed", width: 1.2 },
                { label: "", color: TRACE.ch2, samples: negEnv, fs: FS, style: "dashed", width: 1.2 },
              ],
            },
          ],
          spectrum: spec,
          fLo: Math.max(0, fc - 4 * fmHz),
          fHi: Math.min(FS / 2, fc + 4 * fmHz),
          markers: [
            { f: fc - fmHz, label: "fc−fm", color: TRACE.math },
            { f: fc + fmHz, label: "fc+fm", color: TRACE.math },
          ],
          stats: [
            { k: "Sidebands (theory m·Ac/2)", v: fmt((m * Ac) / 2, "V", 4) },
            { k: "LSB / USB (FFT)", v: `${fmt(lsb, "V", 4)} / ${fmt(usb, "V", 4)}`, color: TRACE.ch1Bright },
            { k: "Carrier (FFT)", v: fmt(car, "V", 4) },
            { k: "Bandwidth 2fm", v: fmt(2 * fmHz, "Hz") },
            { k: "Efficiency m²/(2+m²)", v: `${((100 * m * m) / (2 + m * m)).toFixed(1)} %` },
            { k: "Efficiency (FFT)", v: `${(100 * etaMeasured).toFixed(1)} %`, color: TRACE.ch1Bright },
            { k: "Sideband freqs", v: `${fmt(fc - fmHz, "Hz", 4)}, ${fmt(fc + fmHz, "Hz", 4)}` },
            { k: "Bin", v: fmt(spec.binHz, "Hz") },
          ],
          inspector: [
            ["m", m.toFixed(2), m > 1],
            ["fc", fmt(fc, "Hz")],
            ["fm", fmt(fmHz, "Hz")],
            ["Sideband (FFT)", fmt(lsb, "V", 4), true],
            ["Efficiency", `${(100 * etaMeasured).toFixed(1)} %`],
          ],
          flag: r.overmodulated ? { ok: false, text: <>Over-modulated (m &gt; 1): the envelope crosses zero, so an envelope detector can no longer recover the message.</> } : { ok: true, text: <>m ≤ 1: the envelope follows the message.</> },
          equations: [<>s(t) = A<sub>c</sub>[1 + m·x(t)]·cos 2πf<sub>c</sub>t, x(t) = cos 2πf<sub>m</sub>t</>, <>sidebands at f<sub>c</sub> ± f<sub>m</sub>, amplitude m·A<sub>c</sub>/2 · η = m²/(2 + m²)</>],
        };
      }
    }
  }, [id, fc, fmHz, m, Ac, dev, kp, rb, low, f0, f1, fmt]);

  const analog = id === "am" || id === "fm" || id === "pm";
  const controls = (
    <>
      <Group title="Carrier">
        {id !== "fsk" && <Slider label="Carrier fc" min={500} max={12000} step={100} value={fc} onChange={(v) => setFc(Math.round(v / 100) * 100)} display={fmt(fc, "Hz")} />}
        <Slider label="Carrier amplitude Ac" min={0.25} max={2} step={0.05} value={Ac} onChange={(v) => setAc(Math.round(v * 20) / 20)} display={fmt(Ac, "V", 3)} />
      </Group>
      {analog ? (
        <Group title="Message (tone)">
          <Slider label="Message fm" min={50} max={1000} step={25} value={fmHz} onChange={(v) => setFm(Math.round(v / 25) * 25)} display={fmt(fmHz, "Hz")} />
          {id === "am" && <Slider label="Modulation index m" min={0} max={1.5} step={0.01} value={m} onChange={(v) => setM(Math.round(v * 100) / 100)} display={m.toFixed(2)} />}
          {id === "fm" && <Slider label="Peak deviation Δf" min={0} max={3000} step={25} value={dev} onChange={(v) => setDev(Math.round(v / 25) * 25)} display={`${fmt(dev, "Hz")} · β ${(dev / fmHz).toFixed(2)}`} />}
          {id === "pm" && <Slider label="Phase sensitivity kp" min={0} max={5} step={0.05} value={kp} onChange={(v) => setKp(Math.round(v * 20) / 20)} display={`${kp.toFixed(2)} rad`} />}
        </Group>
      ) : (
        <Group title="Data (PRBS7, seeded)">
          <Select label="Bit rate Rb" value={rb} onChange={setRb} options={[100, 200, 250, 400, 500, 800, 1000, 1600].map((v) => ({ v, label: `${v} bit/s` }))} />
          {id === "ask" && <Select label="Level for a 0" value={low} onChange={setLow} options={[{ v: 0, label: "0 (on-off keying)" }, { v: 0.25, label: "0.25 Ac" }, { v: 0.5, label: "0.5 Ac" }]} />}
          {id === "fsk" && (
            <>
              <Slider label="Tone for 0 (f0)" min={500} max={10000} step={100} value={f0} onChange={(v) => setF0(Math.round(v / 100) * 100)} display={fmt(f0, "Hz")} />
              <Slider label="Tone for 1 (f1)" min={500} max={10000} step={100} value={f1} onChange={(v) => setF1(Math.round(v / 100) * 100)} display={fmt(f1, "Hz")} />
            </>
          )}
        </Group>
      )}
      {view.flag && <Flag ok={view.flag.ok}>{view.flag.text}</Flag>}
    </>
  );

  return (
    <LabFrame origin="educational-model" title={DEMO_TITLE[id].title} subtitle={DEMO_TITLE[id].subtitle} controls={controls}>
      <TraceStack tStart={0} tEnd={view.window} rows={view.rows} ariaLabel="Message, carrier and modulated output on a shared time axis" />
      <div className={view.extra ? "grid gap-[var(--space-4)] @3xl:grid-cols-[minmax(0,1fr)_300px]" : ""}>
        <SpectrumView spectrum={view.spectrum} fMin={view.fLo} fMax={view.fHi} peaks={analog ? 5 : 1} dbRange={[-100, 10]} markers={view.markers} title={`Spectrum of the output (FFT, N ${N}, ${view.spectrum.window})`} height={200} />
        {view.extra}
      </div>
      <Stats items={view.stats} />
      <div className="flex flex-col gap-[var(--space-2)]">
        {view.equations.map((e, i) => (
          <Equation key={i}>{e}</Equation>
        ))}
      </div>
      <Assumptions items={["Ideal, noiseless channel and modulator; no filtering or pulse shaping (rectangular symbols).", `Frequencies scaled to the audio range so each cycle can be drawn: fs ${fmt(FS, "Hz")}, ${N}-sample record, ${fmt(FS / N, "Hz")} bins.`, "Bits come from a seeded PRBS7 generator, so every run shows the same sequence."]} />
      <Inspector>
        <InspectorSection title={DEMO_TITLE[id].title}>
          {view.inspector.map(([k, v, a]) => (
            <PropRow key={k} label={k} value={v} accent={a} />
          ))}
          <p className="m-0 text-[12px] leading-[1.5] text-[var(--muted)]">Educational model: ideal, noiseless, baseband-scaled.</p>
        </InspectorSection>
      </Inspector>
    </LabFrame>
  );
}

"use client";

// DSP laboratory: seven educational demos. Every trace, spectrum and number is computed from actual samples with
// lib/nexus/signal (dsp, fft, measure); the formulas appear beside the measured values so they can be compared.

import { useMemo, useRef, useState } from "react";

import { aliasFrequency, firFilter, firLowPass, frequencyResponse, gaussianNoise, linearPhaseDelay, measuredSqnr, movingAverage, movingAverageResponse, nyquistCheck, quantize, quantStep, sampleFunction, sincReconstruct, superpose, theoreticalSqnr, zeroOrderHold, type QuantizerMode, type Sinusoid } from "@/lib/nexus/signal/dsp";
import { WINDOWS, amplitudeSpectrum, findPeaks, type WindowKind } from "@/lib/nexus/signal/fft";
import { stats } from "@/lib/nexus/signal/measure";
import { Inspector, InspectorSection, PropRow } from "@/components/originkit/ui/shell/app-shell";
import { Assumptions, Equation, Segmented, Slider, ToolButton, useFormat } from "@/components/originkit/ui/shell/controls";
import { useReducedMotion } from "@/components/originkit/ui/shell/store";
import { TRACE, useLiveLoop } from "../core";
import SpectrumView from "../spectrum-view";
import TraceStack from "../trace-stack";
import { Flag, Group, LabFrame, Select, Stats } from "./frame";

const TWO_PI = 2 * Math.PI;
const sine = (f: number, A = 1, ph = 0) => (t: number) => A * Math.sin(TWO_PI * f * t + ph);

function InspectorList({ title, rows }: { title: string; rows: ReadonlyArray<[string, string, boolean?]> }) {
  return (
    <Inspector>
      <InspectorSection title={title}>
        {rows.map(([k, v, a]) => (
          <PropRow key={k} label={k} value={v} accent={a} />
        ))}
        <p className="m-0 text-[12px] leading-[1.5] text-[var(--muted)]">Educational model: ideal sampling and arithmetic, computed from the samples shown.</p>
      </InspectorSection>
    </Inspector>
  );
}

// ---------- Sampling & Nyquist ----------

function SamplingDemo() {
  const fmt = useFormat();
  const [f, setF] = useState(1000);
  const [fs, setFs] = useState(8000);
  const [recon, setRecon] = useState<"sinc" | "zoh">("sinc");
  const win = Math.min(0.04, Math.max(4 / f, 16 / fs));
  const data = useMemo(() => {
    const fn = sine(f);
    const hi = 4000 / win;
    const cont = sampleFunction(fn, hi, 4001);
    const margin = 64;
    const t0s = -margin / fs;
    const ns = Math.ceil(win * fs) + 2 * margin + 1;
    const smp = sampleFunction(fn, fs, ns, t0s);
    const rr = 1000 / win;
    const rec = new Float64Array(1001);
    for (let i = 0; i <= 1000; i++) rec[i] = recon === "sinc" ? sincReconstruct(smp, fs, t0s, i / rr) : zeroOrderHold(smp, fs, t0s, i / rr);
    const spec = amplitudeSpectrum(sampleFunction(fn, fs, 1024), fs, { window: "hann" });
    const peak = findPeaks(spec, { count: 1 })[0];
    return { cont, hi, smp, t0s, rec, rr, spec, peak };
  }, [f, fs, recon, win]);
  const ny = nyquistCheck(f, fs);
  return (
    <LabFrame
      origin="educational-model"
      title="Sampling & Nyquist"
      subtitle="A continuous sine, the instants an ideal sampler reads it at, and the signal rebuilt from those samples alone."
      controls={
        <>
          <Group title="Signal">
            <Slider label="Signal frequency f" log min={50} max={20000} value={f} onChange={(v) => setF(Math.round(v))} display={fmt(f, "Hz")} />
          </Group>
          <Group title="Sampler">
            <Slider label="Sample rate fs" log min={500} max={40000} value={fs} onChange={(v) => setFs(Math.round(v / 50) * 50)} display={fmt(fs, "Hz")} />
            <Segmented label="Reconstruction" size="sm" value={recon} onChange={setRecon} options={[{ v: "sinc", label: "Sinc (ideal)" }, { v: "zoh", label: "Zero-order hold" }]} />
          </Group>
          <Flag ok={ny.ok}>{ny.ok ? <>f &lt; fs/2: the samples determine the sine uniquely.</> : <>f ≥ fs/2 ({fmt(ny.nyquist, "Hz")}): the samples also fit a {fmt(ny.apparent, "Hz")} sine. That is what is rebuilt.</>}</Flag>
        </>
      }
    >
      <TraceStack
        tStart={0}
        tEnd={win}
        ariaLabel="Continuous signal, samples and reconstruction"
        rows={[
          {
            label: "x(t), x[n], x̂(t)",
            unit: "V",
            range: [-1.3, 1.3],
            height: 200,
            series: [
              { label: "x(t)", color: TRACE.ch2, samples: data.cont, fs: data.hi, opacity: 0.8 },
              { label: "samples", color: TRACE.ch1, samples: data.smp, fs, t0: data.t0s, style: "stems" },
              { label: recon === "sinc" ? "sinc rebuild" : "ZOH", color: TRACE.mathBright, samples: data.rec, fs: data.rr, style: recon === "sinc" ? "dashed" : "line", width: 1.4 },
            ],
          },
        ]}
      />
      <SpectrumView spectrum={data.spec} fMax={fs / 2} peaks={2} markers={[{ f: ny.apparent, label: "apparent f", color: TRACE.math }]} title="Spectrum of the samples (0 to fs/2, Hann, N 1024)" height={170} />
      <Stats
        items={[
          { k: "fs/2 (Nyquist)", v: fmt(ny.nyquist, "Hz") },
          { k: "Samples per cycle", v: (fs / f).toFixed(2) },
          { k: "Apparent |f − fs·round(f/fs)|", v: fmt(ny.apparent, "Hz"), color: TRACE.mathBright },
          { k: "FFT peak (measured)", v: data.peak ? fmt(data.peak.frequency, "Hz") : "—", color: TRACE.ch1Bright },
        ]}
      />
      <Equation label="Sampling">x[n] = x(n/fs) · alias f<sub>a</sub> = |f − fs·round(f/fs)| · x̂(t) = Σ x[n]·sinc(fs·t − n)</Equation>
      <Assumptions items={["Ideal instantaneous sampler, no jitter, no anti-alias filter.", "Sinc reconstruction sums the finite record (64 extra samples each side), so it is exact only inside the window; a real DAC uses a reconstruction filter instead."]} />
      <InspectorList title="Sampling" rows={[["f", fmt(f, "Hz")], ["fs", fmt(fs, "Hz")], ["Nyquist", ny.ok ? "satisfied" : "violated", !ny.ok], ["Apparent f", fmt(ny.apparent, "Hz"), true], ["FFT peak", data.peak ? fmt(data.peak.frequency, "Hz") : "—"]]} />
    </LabFrame>
  );
}

// ---------- Aliasing ----------

function FoldDiagram({ f, fs }: { f: number; fs: number }) {
  const W = 1000, H = 260;
  const x = (v: number) => (v / (2 * fs)) * W;
  const y = (v: number) => H - (v / (fs / 2)) * (H - 20);
  const pts: string[] = [];
  for (let i = 0; i <= 400; i++) {
    const v = (i / 400) * 2 * fs;
    pts.push(`${x(v).toFixed(1)},${y(aliasFrequency(v, fs)).toFixed(1)}`);
  }
  const fa = aliasFrequency(f, fs);
  return (
    <div className="screen flex flex-col gap-[var(--space-2)] p-[var(--space-3)]">
      <span className="font-[family-name:var(--font-mono)] text-[11px] tracking-[0.12em] text-[var(--muted)] uppercase">Folding: apparent vs input frequency</span>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-[130px] w-full" role="img" aria-label={`Input ${Math.round(f)} hertz appears at ${Math.round(fa)} hertz; the apparent frequency folds at every multiple of fs/2.`}>
          <g className="nx-graticule">
            {[0.5, 1, 1.5].map((k) => (
              <line key={k} x1={x(k * fs)} x2={x(k * fs)} y1={0} y2={H} stroke={k === 0.5 ? TRACE.axis : TRACE.grid} strokeDasharray={k === 0.5 ? "5 5" : undefined} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
          <polyline points={pts.join(" ")} fill="none" stroke={TRACE.math} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          <line x1={x(f)} x2={x(f)} y1={y(fa)} y2={H} stroke={TRACE.ch2} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        </svg>
        <span aria-hidden="true" className="absolute size-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#03060c]" style={{ left: `${(x(f) / W) * 100}%`, top: `${(y(fa) / H) * 100}%`, background: TRACE.ch2 }} />
      </div>
      <div aria-hidden="true" className="flex justify-between font-[family-name:var(--font-mono)] text-[10px] text-[var(--muted)]"><span>0</span><span>fs/2</span><span>fs</span><span>3fs/2</span><span>2fs</span></div>
    </div>
  );
}

function AliasingDemo() {
  const fmt = useFormat();
  const reduced = useReducedMotion();
  const [fs, setFs] = useState(8000);
  const [ratio, setRatio] = useState(0.875); // f / fs
  const [sweep, setSweep] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  useLiveLoop(boxRef, sweep && !reduced, (dt) => setRatio((r) => (r + dt / 1000 / 16 > 1.95 ? 0.05 : r + dt / 1000 / 16)));
  const f = ratio * fs;
  const fa = aliasFrequency(f, fs);
  const win = 12 / fs;
  const data = useMemo(() => {
    const fn = sine(f);
    const hi = 4000 / win;
    const cont = sampleFunction(fn, hi, 4001);
    const margin = 96;
    const t0s = -margin / fs;
    const smp = sampleFunction(fn, fs, 12 + 2 * margin + 1, t0s);
    const rr = 1000 / win;
    const rec = new Float64Array(1001);
    for (let i = 0; i <= 1000; i++) rec[i] = sincReconstruct(smp, fs, t0s, i / rr);
    const spec = amplitudeSpectrum(sampleFunction(fn, fs, 2048), fs, { window: "hann" });
    const peak = findPeaks(spec, { count: 1, includeDc: true })[0];
    return { cont, hi, smp, t0s, rec, rr, spec, peak };
  }, [f, fs, win]);
  return (
    <LabFrame
      origin="educational-model"
      title="Aliasing"
      subtitle="Push the input past fs/2: the same samples now describe a lower frequency, and nothing after the sampler can tell the difference."
      controls={
        <>
          <Group title="Input">
            <Slider label="Input f (as a fraction of fs)" min={0.02} max={1.98} step={0.005} value={ratio} onChange={(v) => setRatio(Math.round(v * 1000) / 1000)} display={`${fmt(f, "Hz")} · ${ratio.toFixed(3)} fs`} />
            <ToolButton onClick={() => setSweep((s) => !s)} pressed={sweep} disabled={reduced} title={reduced ? "Sweep is off with reduced motion" : "Sweep f from 0.05 fs to 1.95 fs"}>{sweep ? "Stop sweep" : "Sweep f"}</ToolButton>
          </Group>
          <Group title="Sampler">
            <Slider label="Sample rate fs" min={1000} max={20000} step={500} value={fs} onChange={(v) => setFs(Math.round(v / 500) * 500)} display={fmt(fs, "Hz")} />
          </Group>
          <Flag ok={f < fs / 2}>{f < fs / 2 ? "Below fs/2: no aliasing." : `Aliased: ${fmt(f, "Hz")} reads as ${fmt(fa, "Hz")}.`}</Flag>
        </>
      }
    >
      <div ref={boxRef} className="flex min-w-0 flex-col gap-[var(--space-4)]">
        <TraceStack
          tStart={0}
          tEnd={win}
          ariaLabel="Input, samples and the sine the samples describe"
          rows={[
            {
              label: "input, samples, rebuilt",
              unit: "V",
              range: [-1.3, 1.3],
              height: 200,
              series: [
                { label: `input ${fmt(f, "Hz", 3)}`, color: TRACE.ch2, samples: data.cont, fs: data.hi, opacity: 0.75, width: 1.2 },
                { label: "samples", color: TRACE.ch1, samples: data.smp, fs, t0: data.t0s, style: "stems" },
                { label: `rebuilt ${fmt(fa, "Hz", 3)}`, color: TRACE.mathBright, samples: data.rec, fs: data.rr, style: "dashed", width: 1.6 },
              ],
            },
          ]}
        />
        <div className="grid gap-[var(--space-4)] @3xl:grid-cols-2">
          <SpectrumView spectrum={data.spec} fMax={fs / 2} peaks={1} markers={[{ f: fa, label: "predicted", color: TRACE.math }]} title="Spectrum of the samples" height={150} controls={false} />
          <FoldDiagram f={f} fs={fs} />
        </div>
      </div>
      <Stats
        items={[
          { k: "Input f", v: fmt(f, "Hz"), color: TRACE.ch2Bright },
          { k: "fs/2", v: fmt(fs / 2, "Hz") },
          { k: "Predicted alias", v: fmt(fa, "Hz"), color: TRACE.mathBright },
          { k: "FFT peak (measured)", v: data.peak ? fmt(data.peak.frequency, "Hz") : "—", color: TRACE.ch1Bright },
        ]}
      />
      <Equation label="Alias">f<sub>a</sub> = |f − fs·round(f/fs)|, 0 ≤ f<sub>a</sub> ≤ fs/2</Equation>
      <InspectorList title="Aliasing" rows={[["Input f", fmt(f, "Hz")], ["fs", fmt(fs, "Hz")], ["Predicted alias", fmt(fa, "Hz"), true], ["FFT peak", data.peak ? fmt(data.peak.frequency, "Hz") : "—", true]]} />
    </LabFrame>
  );
}

// ---------- Quantization ----------

function QuantizationDemo() {
  const fmt = useFormat();
  const [bits, setBits] = useState(4);
  const [amp, setAmp] = useState(1);
  const [mode, setMode] = useState<QuantizerMode>("mid-rise");
  const q = { bits, fullScale: 1, mode };
  const data = useMemo(() => {
    const fsD = 8000;
    const x = sampleFunction(sine(100, amp), fsD, 161);
    const xq = quantize(x, q);
    const err = Float64Array.from(x, (v, i) => v - xq[i]);
    // SQNR over a long, non-coherent record
    const fsL = 48000;
    const xl = sampleFunction(sine(997, amp), fsL, 16384);
    const ql = quantize(xl, q);
    const sq = measuredSqnr(xl, ql);
    const el = Float64Array.from(xl, (v, i) => v - ql[i]);
    const spec = amplitudeSpectrum(ql, fsL, { window: "blackman-harris" });
    return { fsD, x, xq, err, sq, erms: stats(el).rms, spec };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bits, amp, mode]);
  const d = quantStep(q);
  const theory = theoreticalSqnr(bits);
  const theoryAtAmp = theory + 20 * Math.log10(amp);
  return (
    <LabFrame
      origin="educational-model"
      title="Quantization"
      subtitle="An ideal N-bit converter rounds every sample to one of 2^N levels. The rounding error behaves like noise of RMS Δ/√12."
      controls={
        <>
          <Group title="Converter">
            <Slider label="Resolution N" min={1} max={12} step={1} value={bits} onChange={(v) => setBits(Math.round(v))} display={`${bits} bit · ${2 ** bits} levels`} />
            <Segmented label="Quantizer" size="sm" value={mode} onChange={setMode} options={[{ v: "mid-rise", label: "Mid-rise" }, { v: "mid-tread", label: "Mid-tread" }]} />
          </Group>
          <Group title="Input">
            <Slider label="Amplitude (fraction of full scale ±1 V)" min={0.05} max={1} step={0.01} value={amp} onChange={(v) => setAmp(Math.round(v * 100) / 100)} display={`${amp.toFixed(2)} FS`} />
          </Group>
        </>
      }
    >
      <TraceStack
        tStart={0}
        tEnd={0.02}
        ariaLabel="Original, quantised and error signals"
        rows={[
          { label: "x and Q(x)", unit: "V", range: [-1.15, 1.15], height: 170, series: [{ label: "x", color: TRACE.ch2, samples: data.x, fs: data.fsD, opacity: 0.85 }, { label: "Q(x)", color: TRACE.ch1Bright, samples: data.xq, fs: data.fsD, style: "step" }] },
          { label: "error e = x − Q(x)", unit: "V", range: [-d * 0.75, d * 0.75], height: 90, series: [{ label: "e", color: TRACE.mathBright, samples: data.err, fs: data.fsD }] },
        ]}
      />
      <SpectrumView spectrum={data.spec} peaks={1} dbRange={[-140, 10]} title="Spectrum of the quantised 997 Hz sine (Blackman-Harris, N 16384)" height={160} />
      <Stats
        items={[
          { k: "Step Δ = 2FS/2^N", v: fmt(d, "V") },
          { k: "Error RMS (Δ/√12)", v: `${fmt(data.erms, "V", 3)} (${fmt(d / Math.sqrt(12), "V", 3)})` },
          { k: "SQNR theory (6.02N+1.76)", v: `${theory.toFixed(2)} dB` },
          { k: "SQNR measured", v: `${data.sq.toFixed(2)} dB`, color: TRACE.ch1Bright },
        ]}
      />
      {amp < 1 && <p className="m-0 text-[13px] text-[var(--muted)]">Below full scale the theory drops by 20·log10(amplitude): {theoryAtAmp.toFixed(2)} dB at {amp.toFixed(2)} FS.</p>}
      <Equation label="SQNR">Δ = 2·FS / 2<sup>N</sup> · e<sub>rms</sub> = Δ/√12 · SQNR = 6.02·N + 1.76 dB (full-scale sine)</Equation>
      <InspectorList title="Quantization" rows={[["N", `${bits} bit`], ["Δ", fmt(d, "V")], ["Theory SQNR", `${theory.toFixed(2)} dB`], ["Measured SQNR", `${data.sq.toFixed(2)} dB`, true]]} />
    </LabFrame>
  );
}

// ---------- FFT ----------

type Mix = "tone" | "two" | "square" | "noisy";

function FftDemo() {
  const fmt = useFormat();
  const fs = 8192;
  const [N, setN] = useState(1024);
  const [f1, setF1] = useState(1000);
  const [mix, setMix] = useState<Mix>("two");
  const [win, setWin] = useState<WindowKind>("hann");
  const data = useMemo(() => {
    let fn: (t: number) => number;
    switch (mix) {
      case "tone":
        fn = sine(f1);
        break;
      case "two":
        fn = (t) => Math.sin(TWO_PI * f1 * t) + 0.01 * Math.sin(TWO_PI * (f1 * 1.31) * t);
        break;
      case "square":
        fn = (t) => (((f1 * t) % 1) + 1) % 1 < 0.5 ? 1 : -1;
        break;
      case "noisy":
        fn = sine(f1);
        break;
    }
    const x = sampleFunction(fn, fs, N);
    if (mix === "noisy") {
      const nz = gaussianNoise(N, 0.3, 11);
      for (let i = 0; i < N; i++) x[i] += nz[i];
    }
    const spec = amplitudeSpectrum(x, fs, { window: win });
    const peaks = findPeaks(spec, { count: 4, relativeFloorDb: -70 });
    return { x, spec, peaks };
  }, [N, f1, mix, win]);
  const bin = fs / N;
  const binsPerTone = f1 / bin;
  const coherent = Math.abs(binsPerTone - Math.round(binsPerTone)) < 1e-9;
  const main = data.peaks.reduce((a, p) => (Math.abs(p.frequency - f1) < Math.abs((a?.frequency ?? Infinity) - f1) ? p : a), data.peaks[0]);
  const expectA = mix === "square" ? 4 / Math.PI : 1;
  return (
    <LabFrame
      origin="educational-model"
      title="FFT spectrum"
      subtitle="The spectrum of the record below, computed with a radix-2 FFT. Move f off a bin and watch the energy leak; a window trades that leakage for a wider peak."
      controls={
        <>
          <Group title="Signal">
            <Select label="Signal" value={mix} onChange={setMix} options={[{ v: "tone", label: "One tone" }, { v: "two", label: "Two tones (0 dB and −40 dB)" }, { v: "square", label: "Square wave" }, { v: "noisy", label: "Tone + noise (σ 0.3 V)" }]} />
            <Slider label="Frequency f₁" min={50} max={3000} step={0.5} value={f1} onChange={(v) => setF1(Math.round(v * 2) / 2)} display={fmt(f1, "Hz", 5)} />
            <ToolButton onClick={() => setF1(Math.max(bin, Math.round(f1 / bin) * bin))}>Snap f₁ to a bin</ToolButton>
          </Group>
          <Group title="Analysis">
            <Select label="Window" value={win} onChange={setWin} options={WINDOWS.map((w) => ({ v: w.id, label: w.label }))} />
            <Select label="Record length N" value={N} onChange={setN} options={[256, 512, 1024, 2048, 4096, 8192].map((n) => ({ v: n, label: `${n} samples` }))} />
          </Group>
          <Flag ok={coherent}>{coherent ? "Coherent: f₁ is exactly on a bin." : `Not coherent: f₁ sits ${binsPerTone.toFixed(2)} bins, between two bins.`}</Flag>
        </>
      }
    >
      <TraceStack tStart={0} tEnd={Math.min(N / fs, 0.02)} ariaLabel="Time-domain record (first 20 ms)" rows={[{ label: `record x[n], fs ${fmt(fs, "Hz")} (first ${fmt(Math.min(N / fs, 0.02), "s", 2)})`, unit: "V", range: mix === "noisy" ? [-2.2, 2.2] : [-1.4, 1.4], height: 130, series: [{ label: "x[n]", color: TRACE.ch1Bright, samples: data.x, fs, }] }]} />
      <SpectrumView spectrum={data.spec} fMax={fs / 2} peaks={4} dbRange={[-140, 10]} markers={[{ f: f1, label: "f₁", color: TRACE.math }]} title={`Amplitude spectrum · ${win}`} height={230} />
      <Stats
        items={[
          { k: "Bin fs/N", v: fmt(bin, "Hz") },
          { k: "f₁ in bins", v: binsPerTone.toFixed(3) },
          { k: "Peak (interpolated)", v: main ? fmt(main.frequency, "Hz", 5) : "—", color: TRACE.ch1Bright },
          { k: `Peak amplitude (true ${fmt(expectA, "V", 3)})`, v: main ? `${fmt(main.amplitude, "V", 4)} · ${(20 * Math.log10(main.amplitude / expectA)).toFixed(2)} dB` : "—" },
        ]}
      />
      <Equation label="Scaling">A[k] = 2·|X[k]| / (N·CG), f<sub>k</sub> = k·fs/N · CG = Σw/N · δ = ½(α−γ)/(α−2β+γ)</Equation>
      <Assumptions items={["Single-sided amplitude in volts peak: a coherent sine of amplitude A reads A in its bin with any window.", "Peak frequency refined by parabolic interpolation on the dB values of three bins.", "Square wave: odd harmonics of 4/(πn) V peak; harmonics above fs/2 alias back into the band."]} />
      <InspectorList title="FFT" rows={[["N", String(N)], ["Bin", fmt(bin, "Hz")], ["Window", win], ["Coherent", coherent ? "yes" : "no"], ["Peak", main ? fmt(main.frequency, "Hz", 5) : "—", true]]} />
    </LabFrame>
  );
}

// ---------- Moving average ----------

function MovingAverageDemo() {
  const fmt = useFormat();
  const fs = 8000;
  const [M, setM] = useState(8);
  const [f, setF] = useState(200);
  const [sigma, setSigma] = useState(0.25);
  const data = useMemo(() => {
    const n = 1200;
    const clean = sampleFunction(sine(f), fs, n);
    const noise = gaussianNoise(n, sigma, 3);
    const x = Float64Array.from(clean, (v, i) => v + noise[i]);
    const y = movingAverage(x, M);
    const yc = movingAverage(clean, M);
    const yn = movingAverage(noise, M);
    const from = 200;
    const gainMeasured = stats(yc, from).rms / stats(clean, from).rms;
    const noiseRatio = sigma > 0 ? stats(yn, from).rms / stats(noise, from).rms : NaN;
    const freqs = new Float64Array(801);
    const mag = new Float64Array(801);
    for (let i = 0; i <= 800; i++) {
      freqs[i] = (i / 800) * (fs / 2);
      mag[i] = movingAverageResponse(freqs[i], M, fs);
    }
    return { x, y, gainMeasured, noiseRatio, resp: { freqs, mag, binHz: fs / 1600 } };
  }, [M, f, sigma]);
  const H = movingAverageResponse(f, M, fs);
  return (
    <LabFrame
      origin="educational-model"
      title="Moving average filter"
      subtitle="Each output is the mean of the last M inputs: a crude low-pass with nulls at every multiple of fs/M. The noise is seeded, so it is the same every time."
      controls={
        <>
          <Group title="Filter">
            <Slider label="Length M" min={1} max={64} step={1} value={M} onChange={(v) => setM(Math.round(v))} display={`${M} taps · null ${fmt(fs / M, "Hz", 3)}`} />
          </Group>
          <Group title="Input">
            <Slider label="Tone f" log min={20} max={3500} value={f} onChange={(v) => setF(Math.round(v))} display={fmt(f, "Hz")} />
            <Slider label="Noise σ (seeded)" min={0} max={0.6} step={0.01} value={sigma} onChange={(v) => setSigma(Math.round(v * 100) / 100)} display={fmt(sigma, "V", 2)} />
          </Group>
        </>
      }
    >
      <TraceStack
        tStart={0.005}
        tEnd={0.005 + Math.max(2 / f, 0.01)}
        ariaLabel="Noisy input and moving-average output"
        rows={[
          { label: "input x[n]", unit: "V", range: [-2, 2], height: 120, series: [{ label: "x", color: TRACE.ch2, samples: data.x, fs, opacity: 0.85 }] },
          { label: "output y[n]", unit: "V", range: [-2, 2], height: 120, series: [{ label: "y", color: TRACE.ch1Bright, samples: data.y, fs }] },
        ]}
      />
      <SpectrumView spectrum={data.resp} fMax={fs / 2} peaks={0} dbRange={[-60, 5]} markers={[{ f, label: "tone", color: TRACE.ch2 }, { f: fs / M, label: "fs/M", color: TRACE.math }]} title="Magnitude response |H(f)|" dbLabel="dB (|H|, re 1)" linLabel="|H|" height={170} />
      <Stats
        items={[
          { k: "|H(f)| formula", v: `${H.toFixed(4)} · ${(20 * Math.log10(Math.max(H, 1e-9))).toFixed(2)} dB` },
          { k: "Tone gain measured", v: data.gainMeasured.toFixed(4), color: TRACE.ch1Bright },
          { k: "Noise σ out/in (1/√M)", v: sigma > 0 ? `${data.noiseRatio.toFixed(3)} (${(1 / Math.sqrt(M)).toFixed(3)})` : "—" },
          { k: "Delay (M−1)/2", v: `${((M - 1) / 2).toFixed(1)} samples · ${fmt((M - 1) / 2 / fs, "s", 3)}` },
        ]}
      />
      <Equation label="Moving average">y[n] = (1/M)·Σ<sub>k=0</sub><sup>M−1</sup> x[n−k] · |H(f)| = |sin(πfM/fs) / (M·sin(πf/fs))|</Equation>
      <InspectorList title="Moving average" rows={[["M", String(M)], ["fs", fmt(fs, "Hz")], ["First null", fmt(fs / M, "Hz"), true], ["|H| at tone", H.toFixed(4)], ["Measured gain", data.gainMeasured.toFixed(4), true]]} />
    </LabFrame>
  );
}

// ---------- FIR low-pass ----------

function FirDemo() {
  const fmt = useFormat();
  const fs = 8000;
  const [taps, setTaps] = useState(61);
  const [fc, setFc] = useState(1000);
  const [win, setWin] = useState<WindowKind>("blackman");
  const [f2, setF2] = useState(2500);
  const data = useMemo(() => {
    const h = firLowPass(taps, fc, fs, win);
    const freqs = new Float64Array(1025);
    const mag = new Float64Array(1025);
    for (let i = 0; i <= 1024; i++) {
      freqs[i] = (i / 1024) * (fs / 2);
      mag[i] = frequencyResponse(h, fs, freqs[i]).mag;
    }
    const n = 800;
    const x = superpose([{ frequency: 300, amplitude: 1, phaseDeg: 0 }, { frequency: f2, amplitude: 0.6, phaseDeg: 0 }], fs, n);
    const y = firFilter(x, h);
    let sum = 0;
    for (const v of h) sum += v;
    let hmax = 0;
    for (const v of h) hmax = Math.max(hmax, Math.abs(v));
    return { h, x, y, sum, hmax, resp: { freqs, mag, binHz: fs / 2048 } };
  }, [taps, fc, win, f2]);
  const at = (f: number) => frequencyResponse(data.h, fs, f).db;
  const delay = linearPhaseDelay(taps);
  return (
    <LabFrame
      origin="educational-model"
      title="FIR low-pass filter"
      subtitle="A windowed-sinc design: truncate the ideal low-pass impulse response to M taps, shape it with a window, normalise for unity DC gain."
      controls={
        <>
          <Group title="Design">
            <Slider label="Taps M" min={5} max={201} step={2} value={taps} onChange={(v) => setTaps(Math.round(v) | 1)} display={`${taps}`} />
            <Slider label="Cutoff fc" min={100} max={3500} step={50} value={fc} onChange={(v) => setFc(Math.round(v / 50) * 50)} display={fmt(fc, "Hz")} />
            <Select label="Window" value={win} onChange={setWin} options={WINDOWS.map((w) => ({ v: w.id, label: w.label }))} />
          </Group>
          <Group title="Test input">
            <Slider label="Second tone f₂ (first is 300 Hz)" min={400} max={3900} step={50} value={f2} onChange={(v) => setF2(Math.round(v / 50) * 50)} display={fmt(f2, "Hz")} />
          </Group>
        </>
      }
    >
      <div className="grid gap-[var(--space-4)] @3xl:grid-cols-2">
        <TraceStack tStart={0} tEnd={taps / fs} ariaLabel="Impulse response" rows={[{ label: "h[n]", range: [-data.hmax * 0.4, data.hmax * 1.15], height: 160, series: [{ label: "taps", color: TRACE.ch1, samples: data.h, fs, style: "stems" }] }]} />
        <SpectrumView spectrum={data.resp} fMax={fs / 2} peaks={0} dbRange={[-120, 5]} markers={[{ f: fc, label: "fc", color: TRACE.math }, { f: f2, label: "f₂", color: TRACE.ch2 }]} title="Magnitude response (from the taps)" dbLabel="dB (|H|, re 1)" linLabel="|H|" height={160} />
      </div>
      <TraceStack
        tStart={0}
        tEnd={0.06}
        ariaLabel="Input and filtered output"
        rows={[
          { label: "input x[n] = 300 Hz + f₂", unit: "V", range: [-1.8, 1.8], height: 110, series: [{ label: "x", color: TRACE.ch2, samples: data.x, fs }] },
          { label: `output y[n] (delayed ${delay} samples)`, unit: "V", range: [-1.8, 1.8], height: 110, series: [{ label: "y", color: TRACE.ch1Bright, samples: data.y, fs }] },
        ]}
      />
      <Stats
        items={[
          { k: "DC gain Σh", v: data.sum.toFixed(6) },
          { k: "|H| at fc", v: `${at(fc).toFixed(2)} dB` },
          { k: "|H| at f₂", v: `${at(f2).toFixed(1)} dB`, color: TRACE.ch1Bright },
          { k: "Delay (M−1)/2", v: `${delay} samples · ${fmt(delay / fs, "s", 3)}` },
        ]}
      />
      <Equation label="Windowed sinc">h[n] = 2(fc/fs)·sinc(2(fc/fs)(n − (M−1)/2))·w[n], scaled so Σh = 1</Equation>
      <InspectorList title="FIR low-pass" rows={[["Taps", String(taps)], ["fc", fmt(fc, "Hz")], ["Window", win], ["At f₂", `${at(f2).toFixed(1)} dB`, true], ["Delay", `${delay} samples`]]} />
    </LabFrame>
  );
}

// ---------- Superposition ----------

function SuperpositionDemo() {
  const fmt = useFormat();
  const fs = 8192;
  const N = 8192;
  const [comps, setComps] = useState<Array<Sinusoid & { on: boolean }>>([
    { frequency: 200, amplitude: 1, phaseDeg: 0, on: true },
    { frequency: 600, amplitude: 0.33, phaseDeg: 0, on: true },
    { frequency: 1000, amplitude: 0.2, phaseDeg: 0, on: true },
  ]);
  const active = comps.filter((c) => c.on);
  const data = useMemo(() => {
    const parts = active.map((c) => superpose([c], fs, N));
    const sum = superpose(active, fs, N);
    const spec = amplitudeSpectrum(sum, fs);
    return { parts, sum, spec, st: stats(sum) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(comps)]);
  const set = (i: number, patch: Partial<Sinusoid & { on: boolean }>) => setComps((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const colors = [TRACE.ch1Bright, TRACE.ch2Bright, TRACE.mathBright];
  const rmsTheory = Math.sqrt(active.reduce((s, c) => s + (c.amplitude * c.amplitude) / 2, 0));
  const fLow = Math.max(1, Math.min(...active.map((c) => c.frequency), 200));
  return (
    <LabFrame
      origin="educational-model"
      title="Signal addition & superposition"
      subtitle="Add up to three sinusoids sample by sample. The FFT of the sum shows each one back at its own frequency and amplitude."
      controls={comps.map((c, i) => (
        <Group key={i} title={`Component ${i + 1}`}>
          <label className="flex items-center gap-2 text-[13px] text-[var(--muted)]">
            <input type="checkbox" checked={c.on} onChange={(e) => set(i, { on: e.target.checked })} className="size-4 accent-[var(--accent)]" />
            Include
          </label>
          <Slider label="f" min={10} max={2000} step={1} value={c.frequency} onChange={(v) => set(i, { frequency: Math.round(v) })} display={fmt(c.frequency, "Hz")} />
          <Slider label="A (peak)" min={0} max={1.5} step={0.01} value={c.amplitude} onChange={(v) => set(i, { amplitude: Math.round(v * 100) / 100 })} display={fmt(c.amplitude, "V", 3)} />
          <Slider label="Phase" min={-180} max={180} step={1} value={c.phaseDeg} onChange={(v) => set(i, { phaseDeg: Math.round(v) })} display={`${c.phaseDeg}°`} />
        </Group>
      ))}
    >
      <TraceStack
        tStart={0}
        tEnd={2 / fLow}
        ariaLabel="Components and their sum"
        rows={[
          { label: "components", unit: "V", range: [-1.6, 1.6], height: 130, series: active.map((c, k) => ({ label: fmt(c.frequency, "Hz", 3), color: colors[comps.indexOf(c)], samples: data.parts[k], fs, width: 1.1, opacity: 0.85 })) },
          { label: "sum", unit: "V", range: [-3, 3], height: 150, series: [{ label: "Σ", color: TRACE.fg, samples: data.sum, fs, width: 1.8 }] },
        ]}
      />
      <SpectrumView spectrum={data.spec} fMax={2200} peaks={3} scale="linear" title="Spectrum of the sum (rectangular, coherent: 1 Hz bins)" height={170} />
      <Stats
        items={[
          { k: "Vpp of sum (measured)", v: fmt(data.st.max - data.st.min, "V") },
          { k: "Vrms measured", v: fmt(data.st.rms, "V") },
          { k: "√(ΣA²/2) theory", v: fmt(rmsTheory, "V") },
          { k: "Components", v: String(active.length) },
        ]}
      />
      <Equation label="Superposition">x(t) = Σ A<sub>i</sub>·sin(2πf<sub>i</sub>t + φ<sub>i</sub>) · V<sub>rms</sub> = √(Σ A<sub>i</sub>²/2) for distinct frequencies</Equation>
      <InspectorList title="Superposition" rows={active.map((c, k) => [`f${k + 1}`, `${fmt(c.frequency, "Hz", 4)} · ${fmt(c.amplitude, "V", 3)}`] as [string, string])} />
    </LabFrame>
  );
}

export default function DspLab({ demo }: { demo: string }) {
  switch (demo) {
    case "aliasing":
      return <AliasingDemo />;
    case "quantization":
      return <QuantizationDemo />;
    case "fft":
      return <FftDemo />;
    case "moving-average":
      return <MovingAverageDemo />;
    case "fir":
      return <FirDemo />;
    case "superposition":
      return <SuperpositionDemo />;
    default:
      return <SamplingDemo />;
  }
}

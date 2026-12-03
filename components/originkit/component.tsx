import Pinout from "@/components/originkit/ui/component/pinout";

const SPECS: [string, string][] = [
  ["CPU", "2× Xtensa LX6 · up to 240 MHz"],
  ["Wireless", "Wi-Fi 802.11 b/g/n · Bluetooth v4.2 BR/EDR + BLE"],
  ["Memory", "520 KB SRAM · 4 MB flash"],
  ["Logic", "3.3 V (not 5 V tolerant)"],
  ["ADC", "18 channels, 12-bit (ADC2 unavailable while Wi-Fi is on)"],
  ["GPIO", "34 on the chip · 32 on the module pads"],
];

export default function Component() {
  return (
    <section id="component" className="section overflow-x-clip bg-[var(--bg)] text-[var(--fg)]">
      <div className="container grid items-start gap-[var(--space-7)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-[var(--space-8)]">
        <div className="flex min-w-0 flex-col gap-[var(--space-6)] lg:sticky lg:top-24">
          <div className="flex flex-col gap-[var(--space-3)]" data-reveal>
            <span className="label">Featured component</span>
            <h2>ESP32, pin by pin.</h2>
            <p className="lead">
              The ESP32-WROOM-32 module: a dual-core Xtensa LX6 SoC up to 240 MHz with 2.4 GHz Wi-Fi and Bluetooth
              (Classic + BLE), 520 KB SRAM, 4 MB flash on the module and 3.3 V logic. It&rsquo;s the brain of most IoT
              builds in the Project Hub.
            </p>
          </div>

          <dl
            className="grid grid-cols-[auto_minmax(0,1fr)] border-t border-[var(--border)] font-[family-name:var(--font-mono)] text-[13px]"
            data-reveal
            data-reveal-delay="1"
          >
            {SPECS.map(([k, v]) => (
              <div key={k} className="col-span-2 grid grid-cols-subgrid border-b border-[var(--border)] py-[var(--space-3)]">
                <dt className="pr-[var(--space-5)] uppercase tracking-[0.12em] text-[var(--muted)]">{k}</dt>
                <dd className="m-0 text-[var(--fg)]">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-col items-start gap-[var(--space-3)]" data-reveal data-reveal-delay="2">
            <a className="btn btn-ghost" href="/components/esp32-devkitc-v4">
              Open the full ESP32 page <span aria-hidden="true" className="arrow">→</span>
            </a>
            <p className="max-w-[44ch]">
              The <a href="/components" className="text-[var(--fg)] underline decoration-[var(--border)] underline-offset-4 hover:text-[var(--accent)]">Component Explorer</a> has 21 parts, from the 555 timer and transistors to the Pico, each pin by pin.
            </p>
          </div>
        </div>

        <div className="min-w-0" data-reveal data-reveal-delay="1">
          <Pinout />
        </div>
      </div>
    </section>
  );
}

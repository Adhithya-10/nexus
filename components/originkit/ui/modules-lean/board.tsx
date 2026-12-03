/* Project Hub preview: a top-down ESP32 DevKit with its onboard LED (GPIO 2) blinking in step
   with the sketch beside it. Pure CSS animation; static (LED on, HIGH line lit) with reduced motion. */

const PINS = Array.from({ length: 15 }, (_, k) => 40 + k * 10);

export function DevBoard() {
  return (
    <svg viewBox="0 0 140 214" className="block h-auto w-full max-w-[200px]" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="nxm-board-led">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.7" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* PCB */}
      <rect
        x="14"
        y="6"
        width="112"
        height="196"
        rx="6"
        style={{
          fill: "color-mix(in oklab, var(--accent-2) 9%, var(--bg))",
          stroke: "color-mix(in oklab, var(--accent-2) 30%, var(--border))",
        }}
      />
      {[
        [22, 14],
        [118, 14],
        [22, 194],
        [118, 194],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="3" stroke="var(--border)" />
      ))}

      {/* WROOM module: antenna + shield */}
      <rect x="38" y="10" width="64" height="86" rx="2" fill="var(--bg)" stroke="var(--border)" />
      <path d="M44 27V16h8v11h8V16h8v11h8V16h8v11h8V16" stroke="var(--muted)" strokeOpacity="0.45" />
      <rect x="42" y="33" width="56" height="59" rx="2" fill="var(--surface)" stroke="var(--muted)" strokeOpacity="0.4" />
      <text
        x="70"
        y="60"
        textAnchor="middle"
        fontSize="6"
        fill="var(--muted)"
        style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.06em" }}
      >
        ESP32
      </text>
      <text x="70" y="69" textAnchor="middle" fontSize="4" fill="var(--muted)" fillOpacity="0.7" style={{ fontFamily: "var(--font-mono)" }}>
        WROOM-32
      </text>

      {/* pin headers */}
      {[24, 116].map((x) => (
        <g key={x}>
          <rect x={x - 5} y="34" width="10" height="152" rx="1" fill="var(--bg)" stroke="var(--border)" />
          {PINS.map((y) => (
            <g key={y}>
              <rect x={x - 3} y={y - 3} width="6" height="6" stroke="var(--muted)" strokeOpacity="0.35" />
              <circle cx={x} cy={y} r="1.4" fill="var(--muted)" fillOpacity="0.7" />
            </g>
          ))}
        </g>
      ))}

      {/* USB-UART bridge, regulator */}
      <rect x="62" y="136" width="16" height="16" rx="1" fill="var(--bg)" stroke="var(--muted)" strokeOpacity="0.4" />
      <rect x="44" y="108" width="12" height="8" rx="1" fill="var(--bg)" stroke="var(--muted)" strokeOpacity="0.4" />

      {/* EN / BOOT buttons */}
      <rect x="38" y="170" width="12" height="9" rx="1.5" stroke="var(--muted)" strokeOpacity="0.5" />
      <rect x="90" y="170" width="12" height="9" rx="1.5" stroke="var(--muted)" strokeOpacity="0.5" />
      <g fontSize="4" fill="var(--muted)" style={{ fontFamily: "var(--font-mono)" }}>
        <text x="44" y="166" textAnchor="middle">EN</text>
        <text x="96" y="166" textAnchor="middle">BOOT</text>
        <text x="94" y="113" textAnchor="middle">IO2</text>
      </g>

      {/* onboard LED on GPIO 2 */}
      <circle cx="94" cy="122" r="12" fill="url(#nxm-board-led)" className="nxm-on" />
      <rect x="90.5" y="119.5" width="7" height="5" rx="1" fill="var(--bg)" stroke="var(--muted)" strokeOpacity="0.5" />
      <rect x="91.5" y="120.5" width="5" height="3" rx="0.5" fill="var(--accent)" className="nxm-on" />

      {/* micro-USB */}
      <rect x="56" y="190" width="28" height="18" rx="2" fill="var(--surface)" stroke="var(--muted)" strokeOpacity="0.6" />
      <rect x="61" y="196" width="18" height="6" rx="1" fill="var(--bg)" />
    </svg>
  );
}

const LINE = "relative block whitespace-pre px-[var(--space-3)] py-0.5";
const LIT =
  "pointer-events-none absolute inset-0 border-l-2 border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_10%,transparent)]";

export function BlinkCode() {
  return (
    <pre className="m-0 overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] py-[var(--space-2)] font-[family-name:var(--font-mono)] text-[13px] leading-[1.6] text-[var(--muted)]">
      <code>
        <span className={LINE}>
          <span aria-hidden="true" className={`${LIT} nxm-on`} />
          <span className="relative">
            <span className="text-[var(--fg)]">digitalWrite</span>(LED, <span className="text-[var(--accent)]">HIGH</span>);
          </span>
        </span>
        <span className={LINE}>
          <span className="relative">
            <span className="text-[var(--fg)]">delay</span>(1000);
          </span>
        </span>
        <span className={LINE}>
          <span aria-hidden="true" className={`${LIT} nxm-off`} />
          <span className="relative">
            <span className="text-[var(--fg)]">digitalWrite</span>(LED, <span className="text-[var(--accent)]">LOW</span>);
          </span>
        </span>
        <span className={LINE}>
          <span className="relative">
            <span className="text-[var(--fg)]">delay</span>(1000);
          </span>
        </span>
      </code>
    </pre>
  );
}

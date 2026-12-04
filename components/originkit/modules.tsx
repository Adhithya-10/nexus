import Chat from "@/components/originkit/ui/modules-lean/chat";
import Circuit from "@/components/originkit/ui/modules-lean/circuit";
import Explorer from "@/components/originkit/ui/modules-lean/explorer";
import ResistorCode from "@/components/originkit/ui/modules-lean/resistor";
import Signal from "@/components/originkit/ui/modules-lean/signal";
import { BlinkCode, DevBoard } from "@/components/originkit/ui/modules-lean/board";
import { Fig, Head, MODULES_CSS, Tile } from "@/components/originkit/ui/modules-lean/tile";

const PAD = "p-[var(--space-5)]";
const WELL = "relative rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg)]";
const TAGS = ["Arduino", "ESP32", "Raspberry Pi", "IoT"];

export default function Modules() {
  return (
    <section id="modules" className="section" style={{ overflowX: "clip" }} aria-labelledby="modules-title">
      <style dangerouslySetInnerHTML={{ __html: MODULES_CSS }} />
      <div className="container flex flex-col gap-[var(--space-7)]">
        <div className="flex flex-col gap-[var(--space-4)] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end lg:gap-[var(--space-7)]">
          <div className="flex flex-col gap-[var(--space-4)]">
            <span className="label">Shared instruments</span>
            <h2 id="modules-title">Six instruments. One workspace.</h2>
          </div>
          <p className="lead lg:justify-self-end">
            The services Learn, Build and Simulate share. Every preview is live; each badge says how far that instrument has come.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-6 lg:grid-cols-12">
          {/* 01 — the largest tile: picker + spec sheet */}
          <Tile span="md:col-span-6 lg:col-span-7 lg:row-span-2" className={`gap-[var(--space-5)] ${PAD}`}>
            <Head
              n="01"
              title="Component Explorer"
              status="available"
              link={{ href: "/components", label: "Open the Component Explorer" }}
            >
              Every part with its symbol, its pins and the one idea that makes it work.
            </Head>
            <Explorer />
          </Tile>

          {/* 02 — schematic bleeds to the tile's edges */}
          <Tile span="md:col-span-3 lg:col-span-5" delay={1}>
            <div className={PAD}>
              <Head n="02" title="Virtual Circuit Lab" status="available" link={{ href: "/build", label: "Open the Build workspace" }}>
                Close the switch, swap the resistor, and watch Ohm&rsquo;s law decide how bright the LED gets.
              </Head>
            </div>
            <div className="mt-auto overflow-hidden rounded-b-[calc(var(--radius-lg)_-_1px)] border-t border-[var(--border)] bg-[var(--bg)]">
              <Circuit />
            </div>
          </Tile>

          {/* 03 — text left, scope right */}
          <Tile span="md:col-span-3 lg:col-span-5" delay={2} className={PAD}>
            <div className="grid gap-[var(--space-5)] @sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <Head
                n="03"
                title="Signal Visualizer"
                status="available"
                link={{ href: "/simulate", label: "Open the oscilloscope" }}
              >
                Sweep across the screen to shift the phase of an X–Y trace.
              </Head>
              <div className="@container min-w-0">
                <Signal />
              </div>
            </div>
          </Tile>

          {/* 04 — tall: board, sketch, tags */}
          <Tile span="md:col-span-3 md:row-span-2 lg:col-span-4 lg:row-span-2" delay={1} className={`gap-[var(--space-5)] ${PAD}`}>
            <Head n="04" title="Project Hub" status="available" link={{ href: "/projects", label: "Browse projects" }}>
              Real builds, step by step, from the first blink to a connected sensor network.
            </Head>
            <div className={`${WELL} flex flex-1 items-center justify-center px-[var(--space-5)] pb-[var(--space-5)] pt-[var(--space-7)]`}>
              <span aria-hidden="true" className="absolute inset-x-[var(--space-4)] top-[var(--space-4)] flex justify-between">
                <Fig n="04" />
                <span className="label-muted text-[11px] leading-none">DEVKIT V1 · IO2</span>
              </span>
              <DevBoard />
            </div>
            <BlinkCode />
            <ul className="m-0 flex list-none flex-wrap gap-[var(--space-2)] p-0" aria-label="Platforms">
              {TAGS.map((t) => (
                <li
                  key={t}
                  className="inline-flex h-7 items-center rounded-[var(--radius-pill)] border border-[var(--border)] px-3 font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]"
                >
                  {t}
                </li>
              ))}
            </ul>
          </Tile>

          {/* 05 — wide: text left, instrument right */}
          <Tile span="md:col-span-3 lg:col-span-8" delay={2} className={PAD}>
            <div className="grid flex-1 gap-[var(--space-5)] @xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] @xl:items-center @xl:gap-[var(--space-6)]">
              <Head
                n="05"
                title="Engineering Toolkit"
                status="available"
                link={{ href: "/toolkit", label: "Open all 27 calculators" }}
              >
                Ohm’s law, voltage divider and LED resistor calculators work today. The colour code is next.
              </Head>
              <div className={`${WELL} p-[var(--space-5)] pt-[var(--space-7)]`}>
                <span aria-hidden="true" className="absolute inset-x-[var(--space-4)] top-[var(--space-4)] flex justify-between">
                  <Fig n="05" />
                  <span className="label-muted text-[11px] leading-none">E12 · 4-BAND</span>
                </span>
                <ResistorCode />
              </div>
            </div>
          </Tile>

          {/* 06 — wide, mirrored: conversation left, text right */}
          <Tile span="md:col-span-3 lg:col-span-8" delay={3} className={PAD}>
            <div className="grid flex-1 gap-[var(--space-5)] @xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] @xl:items-center @xl:gap-[var(--space-6)]">
              <div className="@xl:order-last">
                <Head n="06" title="NEXUS AI" status="planned" link={{ href: "#ai", label: "See the preview" }}>
                  Describe the fault in plain words. Get back a probe-by-probe plan.
                </Head>
              </div>
              <div className={`${WELL} flex flex-col justify-center p-[var(--space-5)] pt-[var(--space-7)] @xl:self-stretch`}>
                <span aria-hidden="true" className="absolute inset-x-[var(--space-4)] top-[var(--space-4)] flex justify-between">
                  <Fig n="06" />
                  <span className="label-muted text-[11px] leading-none">ILLUSTRATIVE</span>
                </span>
                <Chat />
              </div>
            </div>
          </Tile>
        </div>
      </div>
    </section>
  );
}

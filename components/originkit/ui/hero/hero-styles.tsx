// The hero's entrance: a pure-CSS stagger (no JS), only for visitors who allow motion. Everything is visible by default.

const CSS = `
@media (prefers-reduced-motion:no-preference){
  .nx-hero-in{animation:nx-hero-in 900ms var(--ease-out) both;animation-delay:calc(var(--i,0) * 80ms + 40ms)}
  .nx-hero-visual{animation:nx-hero-fade 1200ms var(--ease-out) 200ms both}
  @keyframes nx-hero-in{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
  @keyframes nx-hero-fade{from{opacity:0}to{opacity:1}}
}
/* Pinned separation: desktop screens tall enough to hold the whole hero, motion allowed. */
.nx-hero-spacer{display:none}
@media (min-width:1024px) and (min-height:680px) and (prefers-reduced-motion:no-preference){
  .nx-hero-sticky{position:sticky;top:0}
  .nx-hero-spacer{display:block;height:42svh}
}`;

export default function HeroStyles() {
  return <style>{CSS}</style>;
}

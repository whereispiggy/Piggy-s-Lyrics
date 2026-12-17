// The now-playing card, in five looks. Plain DOM, no dependencies.
// Used by the desktop overlay, the dashboard preview AND the Wallpaper Engine page (inlined by scripts/sync-wallpaper.cjs),
// so keep this file free of imports and anything that isn't valid once `export ` is stripped.
//
// Sizes are in `em` (scaled by the host through `fs`) and in `--u` (1 % of the stage width, set by the host through `unit`),
// so the card looks the same in a 1080p overlay, a 4K wallpaper and the small dashboard preview.

export type CardMode = 'glass' | 'vinyl' | 'pill' | 'backdrop' | 'bar'
export type CardPos = 'tl' | 'tr' | 'bl' | 'br'
export const CARD_MODES: [CardMode, string, string][] = [
  ['glass', 'Glass', 'Floating tilted card with cover, title and progress'],
  ['vinyl', 'Vinyl', 'A spinning record sliding out of the cover'],
  ['pill', 'Pill', 'Tiny one-line pill, stays out of the way'],
  ['backdrop', 'Background', 'Giant ghost lettering that sits in the wallpaper itself'],
  ['bar', 'Bar', 'A slim now-playing strip along the screen edge'],
]
export type CardData = {
  show: boolean; mode: CardMode; pos: CardPos
  fs: string        // base font size of the card, e.g. "16px"
  unit: number      // px per 1 % of stage width (used by the Background look)
  scale: number     // user size multiplier (for the Background look; the others get it through `fs`)
  opacity: number; accent: string
  title: string; artist: string; album: string; artUrl: string
  paused: boolean; prog: number; dur: number; lowRes: boolean
}
export type CardHandle = { update(d: CardData): void; pulse(strong: boolean): void; destroy(): void }

const EQ = '<span class="pc-eq"><i></i><i></i><i></i></span>'
const BAR = '<div class="pc-barrow"><span class="pc-tc">0:00</span><div class="pc-tr"><div class="pc-fl"></div></div><span class="pc-td">0:00</span></div>'
const T: Record<string, string> = {
  glass: '<div class="pc pc-glass"><div class="pc-main"><div class="pc-art"></div><div class="pc-meta"><div class="pc-eye">' + EQ + 'NOW PLAYING</div><div class="pc-t"></div><div class="pc-a"></div></div></div>' + BAR + '</div>',
  vinyl: '<div class="pc pc-vinyl"><div class="pc-rec"><div class="pc-disc"><div class="pc-label"></div></div><div class="pc-art"></div></div><div class="pc-meta"><div class="pc-eye">' + EQ + 'NOW PLAYING</div><div class="pc-t"></div><div class="pc-a"></div><div class="pc-pbar"><div class="pc-fl"></div></div></div></div>',
  pill: '<div class="pc pc-pill"><div class="pc-art"></div><div class="pc-meta"><div class="pc-t"></div><div class="pc-a"></div></div>' + EQ + '<div class="pc-pbar"><div class="pc-fl"></div></div></div>',
  backdrop: '<div class="pc pc-back"><div class="pc-glow"></div><div class="pc-art"></div><div class="pc-meta"><div class="pc-eye">' + EQ + 'NOW PLAYING</div><div class="pc-t"></div><div class="pc-a"></div><div class="pc-pbar"><div class="pc-fl"></div></div></div></div>',
  bar: '<div class="pc pc-strip"><div class="pc-art"></div><div class="pc-meta"><div class="pc-t"></div><div class="pc-a"></div></div>' + BAR + '</div>',
}

export const CARD_CSS = `
.pc-host{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}
.pc{position:absolute;font-family:"Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;font-size:var(--fs,16px);color:#fff;text-shadow:0 1px 10px rgba(0,0,0,.6);animation:pc-in .55s cubic-bezier(.2,.9,.3,1) both;--m:1.75em;z-index:6}
@keyframes pc-in{from{opacity:0;margin-top:.8em;filter:blur(6px)}to{opacity:1;margin-top:0;filter:blur(0)}}
.pc.pos-tl{left:var(--m);top:var(--m)}.pc.pos-tr{right:var(--m);top:var(--m)}.pc.pos-bl{left:var(--m);bottom:var(--m)}.pc.pos-br{right:var(--m);bottom:var(--m)}
.pc-art{flex:none;background:#222 center/cover no-repeat;border-radius:.65em;box-shadow:0 .5em 1.4em rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.14)}
.pc-meta{min-width:0}
.pc-t{font-weight:800;letter-spacing:-.01em;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc-a{font-weight:500;opacity:.62;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:.1em}
.pc-eye{display:flex;align-items:center;gap:.5em;font-size:.56em;font-weight:700;letter-spacing:.24em;opacity:.6;margin-bottom:.4em}
.pc-eq{display:inline-flex;align-items:flex-end;gap:2px;height:.7em}
.pc-eq i{width:2px;min-width:1px;height:35%;border-radius:1px;background:var(--ac);box-shadow:0 0 6px var(--ac);animation:pc-eq .9s ease-in-out infinite}
.pc-eq i:nth-child(2){animation-delay:-.3s}.pc-eq i:nth-child(3){animation-delay:-.6s}
@keyframes pc-eq{0%,100%{height:25%}50%{height:100%}}
.pc.paused .pc-eq i,.pc.lowres .pc-eq i{animation:none;height:35%}
.pc.paused .pc-art,.pc.paused .pc-label{filter:grayscale(.5) brightness(.7)}
.pc-barrow{display:flex;align-items:center;gap:.7em;font-size:.62em;font-weight:600;opacity:.85;font-variant-numeric:tabular-nums}
.pc-tr{flex:1;height:3px;border-radius:3px;background:rgba(255,255,255,.2);overflow:hidden}
.pc-fl{height:100%;width:0;border-radius:3px;background:var(--ac);box-shadow:0 0 10px var(--ac)}
.pc-pbar{height:3px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden;margin-top:.7em}

/* glass */
.pc-glass{max-width:22em;padding:.85em 1em .8em;border-radius:1.1em;background:linear-gradient(160deg,rgba(28,28,40,.62),rgba(14,14,22,.42));border:1px solid rgba(255,255,255,.13);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 1em 2.6em rgba(0,0,0,.4)}
.pc-glass.pos-tl{transform:perspective(900px) rotateY(-8deg) rotateX(2deg);transform-origin:left top}
.pc-glass.pos-tr{transform:perspective(900px) rotateY(8deg) rotateX(2deg);transform-origin:right top}
.pc-glass.pos-bl{transform:perspective(900px) rotateY(-8deg) rotateX(-2deg);transform-origin:left bottom}
.pc-glass.pos-br{transform:perspective(900px) rotateY(8deg) rotateX(-2deg);transform-origin:right bottom}
.pc-glass .pc-main{display:flex;gap:.8em;align-items:center}
.pc-glass .pc-art{width:3.8em;height:3.8em}
.pc-glass .pc-t{font-size:1.05em;max-width:13.5em}.pc-glass .pc-a{font-size:.78em;max-width:17em}
.pc-glass .pc-barrow{margin-top:.8em}

/* vinyl */
.pc-vinyl{display:flex;align-items:center;gap:1em;max-width:26em}
.pc-vinyl.pos-tr,.pc-vinyl.pos-br{flex-direction:row-reverse;text-align:right}
.pc-vinyl.pos-tr .pc-art,.pc-vinyl.pos-br .pc-art{left:auto;right:0}
.pc-vinyl.pos-tr .pc-disc,.pc-vinyl.pos-br .pc-disc{left:auto;right:2.6em}
.pc-rec{position:relative;width:8.6em;height:5em;flex:none}
.pc-vinyl .pc-art{position:absolute;left:0;top:0;width:5em;height:5em;z-index:2;border-radius:.4em}
.pc-disc{position:absolute;left:2.6em;top:0;width:5em;height:5em;border-radius:50%;z-index:1;animation:pc-spin 5s linear infinite;
  background:conic-gradient(from 0deg,rgba(255,255,255,0) 0deg,rgba(255,255,255,.16) 28deg,rgba(255,255,255,0) 70deg,rgba(255,255,255,0) 180deg,rgba(255,255,255,.12) 210deg,rgba(255,255,255,0) 250deg),repeating-radial-gradient(circle at center,#0c0c10 0 1.5px,#1b1b22 1.5px 2.6px);box-shadow:0 .4em 1.2em rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.08)}
.pc-label{position:absolute;left:32%;top:32%;width:36%;height:36%;border-radius:50%;background:#444 center/cover no-repeat;box-shadow:0 0 0 .12em rgba(0,0,0,.6)}
.pc-label:after{content:"";position:absolute;left:44%;top:44%;width:12%;height:12%;border-radius:50%;background:#0b0b0f}
@keyframes pc-spin{to{transform:rotate(360deg)}}
.pc-vinyl.paused .pc-disc,.pc-vinyl.lowres .pc-disc{animation-play-state:paused}
.pc-vinyl .pc-t{font-size:1.15em;max-width:12em}.pc-vinyl .pc-a{font-size:.8em;max-width:15em}
.pc-vinyl .pc-pbar{width:11em}.pc-vinyl.pos-tr .pc-pbar,.pc-vinyl.pos-br .pc-pbar{margin-left:auto}

/* pill */
.pc-pill{display:flex;align-items:center;gap:.7em;padding:.4em 1.1em .4em .4em;border-radius:99em;background:rgba(14,14,22,.66);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);overflow:hidden;max-width:24em;box-shadow:0 .5em 1.4em rgba(0,0,0,.4)}
.pc-pill .pc-art{width:2.5em;height:2.5em;border-radius:50%}
.pc-pill .pc-t{font-size:.9em;max-width:11em}.pc-pill .pc-a{font-size:.7em;max-width:11em}
.pc-pill .pc-pbar{position:absolute;left:0;right:0;bottom:0;margin:0;height:2px;border-radius:0}
.pc-pill .pc-fl{box-shadow:none}

/* background: giant ghost lettering that lives in the wallpaper */
.pc-back{z-index:2;max-width:calc(var(--u,16px)*var(--s,1)*56);transform-style:preserve-3d;--m:calc(var(--u,16px)*var(--s,1)*3)}
.pc-back.pos-tl{transform:perspective(calc(var(--u,16px)*80)) rotateY(7deg);transform-origin:left center}
.pc-back.pos-bl{transform:perspective(calc(var(--u,16px)*80)) rotateY(7deg);transform-origin:left center}
.pc-back.pos-tr,.pc-back.pos-br{transform:perspective(calc(var(--u,16px)*80)) rotateY(-7deg);transform-origin:right center;text-align:right}
.pc-back .pc-art{position:absolute;left:calc(var(--u,16px)*var(--s,1)*-2);top:calc(var(--u,16px)*var(--s,1)*-3);width:calc(var(--u,16px)*var(--s,1)*18);height:calc(var(--u,16px)*var(--s,1)*18);border-radius:calc(var(--u,16px)*var(--s,1)*.8);opacity:.4;box-shadow:none;filter:blur(calc(var(--u,16px)*var(--s,1)*.25));-webkit-mask-image:radial-gradient(circle closest-side at 50% 50%,#000 22%,transparent 100%);mask-image:radial-gradient(circle closest-side at 50% 50%,#000 22%,transparent 100%)}
.pc-back.pos-tr .pc-art,.pc-back.pos-br .pc-art{left:auto;right:calc(var(--u,16px)*var(--s,1)*-2);-webkit-mask-image:radial-gradient(circle closest-side at 50% 50%,#000 22%,transparent 100%);mask-image:radial-gradient(circle closest-side at 50% 50%,#000 22%,transparent 100%)}
.pc-glow{position:absolute;left:calc(var(--u,16px)*var(--s,1)*-6);top:calc(var(--u,16px)*var(--s,1)*-7);width:calc(var(--u,16px)*var(--s,1)*28);height:calc(var(--u,16px)*var(--s,1)*28);border-radius:50%;background:var(--ac) center/cover no-repeat;opacity:.22;filter:blur(calc(var(--u,16px)*var(--s,1)*4))}
.pc-back .pc-meta{position:relative;text-shadow:none}
.pc-back .pc-eye{font-size:calc(var(--u,16px)*var(--s,1)*.75);opacity:.45}
.pc-back .pc-t{font-size:calc(var(--u,16px)*var(--s,1)*5);line-height:1.02;white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;color:rgba(255,255,255,.07);-webkit-text-stroke:calc(var(--u,16px)*var(--s,1)*.09) rgba(255,255,255,.34);letter-spacing:-.02em;text-transform:uppercase}
.pc-back .pc-a{font-size:calc(var(--u,16px)*var(--s,1)*1.5);letter-spacing:.42em;text-transform:uppercase;opacity:.5;margin-top:.5em}
.pc-back .pc-pbar{width:calc(var(--u,16px)*var(--s,1)*30);height:2px;margin-top:calc(var(--u,16px)*var(--s,1)*1.4);opacity:.65}
.pc-back.pos-tr .pc-pbar,.pc-back.pos-br .pc-pbar{margin-left:auto}
.pc-back .pc-fl{box-shadow:none}

/* bar (full-width strip along the top or bottom edge) */
.pc-strip{left:0;right:0;display:flex;align-items:center;gap:1em;padding:1em 2em;--m:0;z-index:6}
.pc-strip.pos-bl,.pc-strip.pos-br{top:auto;bottom:0;background:linear-gradient(0deg,rgba(0,0,0,.62),rgba(0,0,0,0))}
.pc-strip.pos-tl,.pc-strip.pos-tr{bottom:auto;top:0;background:linear-gradient(180deg,rgba(0,0,0,.62),rgba(0,0,0,0))}
.pc-strip .pc-art{width:2.8em;height:2.8em;border-radius:.45em}
.pc-strip .pc-t{font-size:1em;max-width:18em}.pc-strip .pc-a{font-size:.74em;max-width:18em}
.pc-strip .pc-barrow{flex:1;font-size:.7em;margin-left:1.5em}
`

function cssUrl(u: string): string { return u ? 'url("' + u.replace(/["\\\n\r]/g, (c) => encodeURIComponent(c)) + '")' : 'none' }
function ensureCss() {
  if (document.getElementById('pc-css')) return
  const s = document.createElement('style'); s.id = 'pc-css'; s.textContent = CARD_CSS; document.head.appendChild(s)
}
const mm = (s: number) => { const n = Math.max(0, Math.floor(s / 1000)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0') }

export function createCard(host: HTMLElement): CardHandle {
  ensureCss()
  host.classList.add('pc-host')
  let mode = '', pos = '', root: HTMLElement | null = null
  let eArt: HTMLElement | null = null, eLabel: HTMLElement | null = null, eGlow: HTMLElement | null = null, eT: HTMLElement | null = null, eA: HTMLElement | null = null
  let eFl: HTMLElement | null = null, eTc: HTMLElement | null = null, eTd: HTMLElement | null = null
  let art = '\u0000', title = '\u0000', artist = '\u0000', tc = '', td = '', fill = ''

  function build(m: string, p: string) {
    host.textContent = ''
    host.insertAdjacentHTML('beforeend', T[m] || T.glass)
    root = host.firstElementChild as HTMLElement
    root.classList.add('pos-' + p)
    const q = (c: string) => root!.querySelector(c) as HTMLElement | null
    eArt = q('.pc-art'); eLabel = q('.pc-label'); eGlow = q('.pc-glow'); eT = q('.pc-t'); eA = q('.pc-a'); eFl = q('.pc-fl'); eTc = q('.pc-tc'); eTd = q('.pc-td')
    mode = m; pos = p; art = title = artist = '\u0000'; tc = td = fill = ''
  }

  return {
    update(d) {
      if (!d.show) { if (root) root.style.display = 'none'; return }
      if (!root || d.mode !== mode || d.pos !== pos) build(d.mode, d.pos)
      const r = root as HTMLElement
      r.style.display = ''
      r.style.setProperty('--fs', d.fs); r.style.setProperty('--u', d.unit + 'px'); r.style.setProperty('--s', String(d.scale)); r.style.setProperty('--ac', d.accent)
      r.style.opacity = String(d.opacity)
      r.classList.toggle('paused', d.paused); r.classList.toggle('lowres', d.lowRes)
      if (d.title !== title) { title = d.title; if (eT) eT.textContent = title }
      if (d.artist !== artist) { artist = d.artist; if (eA) eA.textContent = artist }
      if (d.artUrl !== art) {
        art = d.artUrl
        const u = cssUrl(art)
        if (eArt) eArt.style.backgroundImage = u
        if (eLabel) eLabel.style.backgroundImage = u
        if (eGlow) eGlow.style.backgroundImage = u
      }
      const pct = Math.min(100, (d.prog / (d.dur || 1)) * 100).toFixed(1) + '%'
      if (eFl && pct !== fill) { fill = pct; eFl.style.width = pct }
      const a = mm(d.prog), b = mm(d.dur)
      if (eTc && a !== tc) { tc = a; eTc.textContent = a }
      if (eTd && b !== td) { td = b; eTd.textContent = b }
    },
    pulse(strong) {
      if (!root || root.style.display === 'none' || typeof root.animate !== 'function') return
      const o = { duration: strong ? 360 : 240, easing: 'ease-out' }
      if (eArt && mode !== 'backdrop') eArt.animate([{ transform: 'scale(' + (strong ? 1.14 : 1.07) + ')' }, { transform: 'scale(1)' }], o)
      if (mode === 'backdrop') root.animate([{ filter: 'brightness(' + (strong ? 2.2 : 1.5) + ')' }, { filter: 'brightness(1)' }], { duration: strong ? 520 : 320, easing: 'ease-out' })
    },
    destroy() { host.textContent = ''; root = null; mode = pos = '' },
  }
}

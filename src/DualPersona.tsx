import { useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { createPersonaFx } from './personaFx'
import type { FxCfg, FxInput } from './personaFx'
import type { Settings } from './types'

const PERSONA_ART_URL = new URL('./dual-persona.png', import.meta.url).href

function Silhouettes({ s }: { s: Settings }) {
  if (s.dualGirlImage || s.dualBoyImage) {
    return (
      <div className="dp-uploads">
        {s.dualGirlOn && (s.dualGirlImage ? <img className="dp-custom dp-girl-img" src={s.dualGirlImage} alt="" /> : <DefaultGirl />)}
        {s.dualBoyOn && (s.dualBoyImage ? <img className="dp-custom dp-boy-img" src={s.dualBoyImage} alt="" /> : <DefaultBoy />)}
      </div>
    )
  }
  if (s.dualGirlOn && s.dualBoyOn) {
    return <img className="dp-illustration" src={PERSONA_ART_URL} alt="" />
  }
  return (
    <svg className="dp-silhouettes" viewBox="0 0 1000 560" aria-hidden="true">
      <defs>
        <linearGradient id="dp-pink-hair" x1="0" x2="1"><stop stopColor="var(--dp-pink)" stopOpacity=".02" /><stop offset="1" stopColor="var(--dp-pink)" stopOpacity=".65" /></linearGradient>
        <linearGradient id="dp-blue-hair" x1="0" x2="1"><stop stopColor="var(--dp-blue)" stopOpacity=".65" /><stop offset="1" stopColor="var(--dp-blue)" stopOpacity=".02" /></linearGradient>
      </defs>
      {s.dualGirlOn && <g className="dp-person dp-person-girl">
        <path className="dp-shape" d="M470 174c-10-25-30-42-57-41-34 2-51 26-51 58 0 24 11 42 27 53l-5 25c-8 9-28 15-49 25-32 15-46 43-50 79l-9 58c-30 20-67 34-111 48-17 6-28 20-28 36 0 12 9 21 24 21h193c20 0 37-8 49-22l72-87 67 90c13 17 33 27 55 27h50c16 0 25-9 24-22-1-12-10-20-26-26l-70-34c-19-9-33-22-40-41l-15-41c-8-22-13-41-10-62l8-53c3-18 2-40-8-58-11-19-27-31-40-43z" />
        <path className="dp-hair" d="M461 162c-9-28-30-48-60-49-33-1-58 20-61 54-3 27 6 48 22 64-9 36-32 61-61 83-28 22-49 51-53 93 21-24 43-39 69-49-26 28-42 61-48 103 35-30 64-48 100-59-29 24-47 52-57 86 31-20 66-31 99-33l23-52c-12-24-17-48-12-74l8-52c4-26-2-49-15-67l-20-27z" />
        <path className="dp-profile" d="M405 151c23 4 41 22 44 45l3 18-13 9 3 8-8 3c5 12 0 21-14 23l-13-2-8 19" />
        <path className="dp-hairline" d="M387 185c-3 42-19 72-48 101m71-101c-4 47-18 82-46 112m65-99c-1 35-10 65-27 90" />
        <path className="dp-detail" d="M337 310c-21 25-34 54-39 86m73-62c-18 20-29 42-35 67m-94 95 108-2m55-67 25 40" />
      </g>}
      {s.dualBoyOn && <g className="dp-person dp-person-boy">
        <path className="dp-shape" d="M530 174c10-25 30-42 57-41 34 2 51 26 51 58 0 24-11 42-27 53l5 25c8 9 28 15 49 25 32 15 46 43 50 79l9 58c30 20 67 34 111 48 17 6 28 20 28 36 0 12-9 21-24 21H646c-20 0-37-8-49-22l-72-87-67 90c-13 17-33 27-55 27h-50c-16 0-25-9-24-22 1-12 10-20 26-26l70-34c19-9 33-22 40-41l15-41c8-22 13-41 10-62l-8-53c-3-18-2-40 8-58 11-19 27-31 40-43z" />
        <path className="dp-hair" d="M539 160c3-20 15-33 31-37l8-15 16 8 13-11 13 14 17-3 5 18c12 7 19 18 18 33l-13 2-5 15-13-9-12 10-13-13-13 8-8-12-16 6-7-13-20 3z" />
        <path className="dp-profile" d="M595 151c-23 4-41 22-44 45l-3 18 13 9-3 8 8 3c-5 12 0 21 14 23l13-2 8 19" />
        <path className="dp-hairline" d="M613 160c-4 11-11 19-23 24m39-20c-4 13-12 24-25 31m40-20c-2 12-8 21-18 28" />
        <path className="dp-detail" d="M663 310c21 25 34 54 39 86m-73-62c18 20 29 42 35 67m94 95-108-2m-55-67-25 40" />
      </g>}
      {s.dualGirlOn && s.dualBoyOn && <path className="dp-contact" d="M499 262v74" />}
    </svg>
  )
}

function DefaultGirl() {
  return <svg className="dp-custom-fallback dp-girl-img" viewBox="0 0 500 560" aria-hidden="true"><path d="M425 125c-9-37-44-57-78-47-39 12-47 54-32 82l-15 42c-32 12-64 33-79 69l-17 71c-29 29-78 48-151 75-20 8-30 21-27 34 2 12 17 18 40 18h173c29 0 49-12 65-38l49-75 41 74c11 19 32 31 53 31h37c18 0 28-11 22-25-7-16-28-24-48-34-21-10-32-26-41-52l-18-54c-8-23-8-44-1-68l7-29c21-17 30-43 20-74z" fill="#030307" /></svg>
}

function DefaultBoy() {
  return <svg className="dp-custom-fallback dp-boy-img" viewBox="0 0 500 560" aria-hidden="true"><path d="M75 125c9-37 44-57 78-47 39 12 47 54 32 82l15 42c32 12 64 33 79 69l17 71c29 29 78 48 151 75 20 8 30 21 27 34-2 12-17 18-40 18H261c-29 0-49-12-65-38l-49-75-41 74c-11 19-32 31-53 31H16c-18 0-28-11-22-25 7-16 28-24 48-34 21-10 32-26 41-52l18-54c8-23 8-44 1-68l-7-29c-21-17-30-43-20-74z" fill="#030307" /></svg>
}

const PERSONA_FONT: Record<Settings['dualFont'], string> = {
  sans: '"Segoe UI Variable Display","Segoe UI",system-ui,sans-serif',
  serif: 'Georgia,"Times New Roman",serif',
  mono: '"Cascadia Code",Consolas,monospace',
}

/** Lyrics of the Dual Persona look. `input()` is read every frame, so word highlighting follows the song clock instead of the 100 ms UI tick. */
export function DualPersona({ s, input }: { s: Settings; input: () => FxInput }) {
  const cv = useRef<HTMLCanvasElement>(null), root = useRef<HTMLDivElement>(null)
  const cfg: FxCfg = {
    girlColor: s.dualGirlColor, boyColor: s.dualBoyColor, girlOn: s.dualGirlOn, boyOn: s.dualBoyOn, lyricSize: s.dualLyricSize, glow: s.dualLyricGlow,
    speed: s.dualAnimationSpeed, trail: s.dualTrail, particles: s.dualParticles, fontFamily: PERSONA_FONT[s.dualFont], lowRes: s.lowRes, x: s.dualX, y: s.dualY, size: s.dualSize,
    forced: s.dualVoiceMode === 'auto' ? null : s.dualVoiceMode === 'female' ? 'female' : s.dualVoiceMode === 'male' ? 'male' : 'duet', autoVoice: s.dualAutoVoice,
  }
  const live = useRef({ cfg, input, reactive: s.dualAudioReactive }); live.current = { cfg, input, reactive: s.dualAudioReactive }

  useEffect(() => {
    const c = cv.current, el = root.current
    if (!c || !el) return
    const fx = createPersonaFx(c)
    const fit = () => { const r = el.getBoundingClientRect(); fx.resize(Math.max(2, el.clientWidth || r.width), Math.max(2, el.clientHeight || r.height), Math.min(window.devicePixelRatio || 1, live.current.cfg.lowRes ? 1 : 1.5)) }
    fit()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
    ro?.observe(el)
    const offBins = window.pl?.onAudioBins?.((b: Uint8Array) => { if (!live.current.reactive) return; let sum = 0; for (let i = 6; i < 30; i++) sum += b[i] || 0; fx.energy(Math.min(1, sum / (24 * 140))) })
    const offEv = window.pl?.onAudioEvent?.((e: { beat?: boolean; drop?: boolean; bass?: number }) => { if (live.current.reactive && (e.beat || e.drop)) fx.beat(e.bass || 0.7, !!e.drop) })
    let raf = 0, last = 0, dead = false, glowSet = 0
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      if (dead) return
      const L = live.current
      if (t - last < (L.cfg.lowRes ? 42 : 15)) return   // ~60 fps (24 fps in low-resource mode); the engine does no drawing while nothing is on screen
      last = t
      fx.frame(t, L.input(), L.cfg)
    }
    raf = requestAnimationFrame(loop)
    void glowSet
    return () => { dead = true; cancelAnimationFrame(raf); ro?.disconnect(); offBins?.(); offEv?.(); fx.destroy() }
  }, [])

  const style = {
    '--dp-pink': s.dualGirlColor, '--dp-blue': s.dualBoyColor, '--dp-outline': s.dualOutline, '--dp-char': s.dualSize * 0.82,
    '--dp-x': `${s.dualX}%`, '--dp-y': `${s.dualY}%`, '--dp-opacity': s.dualOpacity, '--dp-energy': 0.2,
  } as CSSProperties
  return (
    <div ref={root} className="dual-persona" style={style}>
      <div className="dp-composition"><Silhouettes s={s} /></div>
      <canvas ref={cv} className="dp-fx" aria-hidden="true" />
    </div>
  )
}

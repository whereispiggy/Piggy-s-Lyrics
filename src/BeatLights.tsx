import { useEffect, useRef } from 'react'
import type { Settings } from './types'

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const MIN_BEAT_GAP = 330  // ms between beat flashes: keeps flashing under ~3 per second (drops always flash)

/**
 * Stage-style flash: the whole screen flashes a colour on beats (colour changes every beat) and goes white-hot on drops.
 * Events come from the hidden audio window via the main process. Driven imperatively, so React doesn't re-render per frame.
 */
export function BeatLights({ s }: { s: Settings }) {
  const root = useRef<HTMLDivElement>(null)
  const cfg = useRef(s)
  cfg.current = s
  const on = s.beatsOn

  useEffect(() => {
    const el = root.current
    if (!el || !on) return
    const flashEl = el.querySelector('.bl-flash') as HTMLElement
    let flash = 0, tau = 120, hue = Math.random() * 360, lastBeat = 0, last = performance.now(), raf = 0, ticks = 0
    const timers: number[] = []

    const fire = (drop: boolean, strength: number) => {
      const c = cfg.current, now = performance.now()
      if (drop) {
        flashEl.style.setProperty('--fl', '#fff'); flash = 1; tau = 300
        // a quick second hit, like a stage strobe punch
        timers.push(window.setTimeout(() => { flashEl.style.setProperty('--fl', c.beatColors === 'rainbow' ? `hsl(${hue} 100% 60%)` : cfg.current.color); flash = Math.max(flash, 0.7); tau = 220 }, 190))
        hue = (hue + 120) % 360
        return
      }
      if (!c.beatFlash || now - lastBeat < MIN_BEAT_GAP) return
      lastBeat = now
      hue = (hue + 47) % 360
      flashEl.style.setProperty('--fl', c.beatColors === 'rainbow' ? `hsl(${hue} 100% 58%)` : c.color)
      flash = Math.max(flash, 0.5 * clamp(0.5 + strength, 0.6, 1)); tau = 120
    }

    const off = window.pl?.onAudioEvent?.((ev: { beat: boolean; drop: boolean; bass: number }) => fire(!!ev.drop, +ev.bass || 1))

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame)
      if (cfg.current.lowRes && (ticks++ & 1)) return
      const dt = Math.min(100, t - last); last = t
      flash *= Math.exp(-dt / tau)
      flashEl.style.opacity = flash < 0.004 ? '0' : String(clamp(flash * clamp(cfg.current.beatIntensity, 0.05, 1), 0, 1))
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); off?.(); timers.forEach(clearTimeout); flashEl.style.opacity = '0' }
  }, [on])

  if (!on) return null
  return <div ref={root} className="beat-layer" aria-hidden="true"><div className="bl-flash" /></div>
}

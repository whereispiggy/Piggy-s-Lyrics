import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { playLine } from './fx'
import { createScene, createDemo, backdropCss } from './scenes'
import { createCard } from './card'
import { artColor, demoState, fmt, introVisible, lineAt, lyricsOk, progressOf } from './core'
import { BeatLights } from './BeatLights'
import { DualPersona } from './DualPersona'
import type { FxInput } from './personaFx'
import type { PState, Settings } from './types'

export { lineAt, progressOf, fmt }
/** Speaker tags in the lyrics themselves (used when the app has not resolved voices, e.g. the demo song). */
const tagCache = new WeakMap<object, any>()
const voicesFromTags = (ls: { spk?: string }[]) => { let v = tagCache.get(ls); if (!v) { v = ls.map((l) => (l.spk ? { side: l.spk, conf: 1, src: 'tag' } : null)); tagCache.set(ls, v) } return v }
const HINT: Record<string, string> = { loading: 'Searching for lyrics…', none: 'No synced lyrics found', instrumental: 'Instrumental', unsynced: 'Only unsynced lyrics exist', error: 'Lyrics lookup failed', disabled: 'Lyrics lookup is off' }

// One lyric line. React never touches its children: the effect engine owns them, so the 100 ms re-render tick can't restart the animation.
function FxLine({ text, effect, speed, lowRes, budgetMs, avoid, className, style }: { text: string; effect: string; speed: number; lowRes: boolean; budgetMs: number; avoid: string; className: string; style: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    return playLine(el, text, effect, { speed, lowRes, budgetMs, avoid })
    // budgetMs is read once when the line appears; it must not restart the animation as the song plays
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, effect, speed, lowRes, avoid])
  return <div ref={ref} className={className} style={style} aria-label={text} />
}

/** The accent colour: the user's, or (if enabled) one picked from the current cover. */
export function useAccent(s: Settings, artUrl: string | undefined): string {
  const [c, setC] = useState<string | null>(null)
  useEffect(() => {
    let dead = false
    if (!s.artColors || !artUrl) { setC(null); return }
    artColor(artUrl).then((v) => { if (!dead) setC(v) })
    return () => { dead = true }
  }, [s.artColors, artUrl])
  return s.artColors && c ? c : s.color
}

/** The scene's own colour: your custom one, or (default) the lyric/accent colour. Rainbow starts from the accent and cycles. */
const sceneColor = (s: Settings, accent: string) => (s.sceneColorMode === 'custom' ? s.sceneColor : accent)

/** Reactive scene on a canvas: listens to the spectrum relayed by the audio window (or fake demo audio in the dashboard preview). */
function SceneLayer({ s, accent, active, demo, quality }: { s: Settings; accent: string; active: boolean; demo: boolean; quality: number }) {
  const cv = useRef<HTMLCanvasElement>(null), bg = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null)
  const sc = useRef<ReturnType<typeof createScene> | null>(null)
  const cfg = useRef({ s, accent, demo }); cfg.current = { s, accent, demo }
  const on = active && s.scene !== 'off'
  useEffect(() => {
    const c = cv.current, b = box.current
    if (!on || !c || !b) return
    const h = createScene(c); sc.current = h
    const fit = () => { const r = b.getBoundingClientRect(), q = (cfg.current.s.lowRes ? 0.5 : 1) * quality; h.resize(Math.max(2, r.width * q), Math.max(2, r.height * q)) }
    fit()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
    ro?.observe(b)
    let lastReal = 0
    const offBins = window.pl?.onAudioBins?.((u8: Uint8Array) => { lastReal = performance.now(); h.feed(u8, 1 / 255) })
    const offEv = window.pl?.onAudioEvent?.((e: { beat: boolean; drop: boolean; bass: number }) => h.hit(e.drop ? 'drop' : 'beat', e.bass || 0.8))
    const demoAudio = createDemo()
    let raf = 0, last = 0
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      const c2 = cfg.current
      const min = c2.s.lowRes ? 48 : c2.s.sceneSmooth ? 0 : 28
      if (t - last < min) return
      last = t
      h.set(c2.s.scene, { color: sceneColor(c2.s, c2.accent), intensity: c2.s.sceneIntensity, lowRes: c2.s.lowRes, rainbow: c2.s.sceneColorMode === 'rainbow' })
      if (c2.demo && t - lastReal > 1500) { const d = demoAudio(t); h.feed(d.bins); if (d.drop) h.hit('drop', 1); else if (d.beat) h.hit('beat', 0.8) }
      h.frame(t)
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); offBins?.(); offEv?.(); h.clear(); sc.current = null }
  }, [on, quality, s.lowRes])
  useEffect(() => { if (bg.current) bg.current.style.background = backdropCss(s.sceneBgColor || sceneColor(s, accent), !!s.sceneBgColor) }, [accent, on, s.sceneColorMode, s.sceneColor, s.sceneBgColor])
  if (!on) return null
  return (
    <div ref={box} className="scene-box" aria-hidden="true">
      <div ref={bg} className="scene-bg" style={{ opacity: s.sceneBg }} />
      <canvas ref={cv} className="scene-cv" />
    </div>
  )
}

/** The user's "before the lyrics" words: appear with the lyric effect, animate away when the first lyric line begins. */
function IntroWords({ text, visible, s, avoid, style }: { text: string; visible: boolean; s: Settings; avoid: string; style: CSSProperties }) {
  const [mounted, setMounted] = useState(visible)
  useEffect(() => {
    if (visible) { setMounted(true); return }
    const id = setTimeout(() => setMounted(false), 500)
    return () => clearTimeout(id)
  }, [visible])
  if (!mounted) return null
  return (
    <div className={'intro' + (visible ? '' : ' out')} style={style}>
      {text.split('\n').map((t) => t.trim()).filter(Boolean).map((t, i) => (
        <FxLine key={i + t} className="l-cur" text={t} effect={s.effect || 'typewriter'} speed={s.speed} lowRes={s.lowRes} budgetMs={2600} avoid={avoid} style={{ fontSize: s.fontSize }} />))}
    </div>
  )
}

/**
 * The whole screen: scene, beat flash, now-playing card, intro words and lyrics.
 * `preview` (dashboard): always draws the scene on a dark backdrop, and plays a demo song while nothing is playing.
 */
export function Overlay({ s: s0, st: st0, preview, demoWindow }: { s: Settings; st: PState; preview?: boolean; demoWindow?: [number, number] }) {
  const [, tick] = useState(0)
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), s0.lowRes ? 500 : 100); return () => clearInterval(id) }, [s0.lowRes])
  const real = st0.status === 'playing' || st0.status === 'paused'
  const demo = !!preview && !real
  const st: PState = demo ? (demoState(undefined, demoWindow) as PState) : st0
  const accent = useAccent(s0, st.artUrl)
  const s: Settings = { ...s0, color: accent }
  const live = st.status === 'playing' || st.status === 'paused'
  // Safety: only ever show lyrics that were resolved for the track that is playing right now.
  const ok = lyricsOk(st as any)
  const prog = progressOf(st)
  const ls = ok ? st.lyrics! : []
  const idx = ok ? lineAt(ls, prog + s.lyricOffsetMs) : -1
  const cur = idx >= 0 ? ls[idx].text : ''
  // time left before the next line replaces this one: typing/scatter always finish inside it
  const budgetMs = idx >= 0 && idx + 1 < ls.length ? ls[idx + 1].t - (prog + s.lyricOffsetMs) : 3000
  let prev = '', next = ''
  for (let k = idx - 1; k >= 0; k--) if (ls[k].text) { prev = ls[k].text; break }
  for (let k = idx + 1; k < ls.length; k++) if (ls[k].text) { next = ls[k].text; break }
  const intro = introVisible(s, st as any, prog)
  // read every animation frame by the Dual Persona engine (kept in refs so it always sees the newest state)
  const pin = useRef({ st, ok, ls, off: s.lyricOffsetMs }); pin.current = { st, ok, ls, off: s.lyricOffsetMs }
  const personaInput = useRef((): FxInput => { const L = pin.current; return { lines: L.ls, voices: (L.st.voices as any) || voicesFromTags(L.ls), prog: progressOf(L.st as any) + L.off, playing: L.st.status === 'playing', ok: L.ok } }).current

  // card
  const stage = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), card = useRef<ReturnType<typeof createCard> | null>(null)
  const [unit, setUnit] = useState(19.2)
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const f = () => setUnit(Math.max(4, el.clientWidth / 100))
    f()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(f) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [])
  useEffect(() => { if (!host.current) return; card.current = createCard(host.current); return () => { card.current?.destroy(); card.current = null } }, [])
  useEffect(() => { return window.pl?.onAudioEvent?.((e: { drop: boolean }) => card.current?.pulse(!!e.drop)) }, [])
  const cardShown = live && s.cardOn
  const avoid = cardShown && s.cardMode !== 'backdrop' ? (s.cardMode === 'bar' ? (s.cardPos.charAt(0) === 't' ? 'tl' : 'bl') : s.cardPos) : ''
  useEffect(() => {
    card.current?.update({
      show: cardShown, mode: s.cardMode, pos: s.cardPos, fs: `${16 * s.cardScale}px`, unit: unit * s.cardScale, scale: 1, opacity: s.cardOpacity, accent,
      title: st.title || '', artist: st.artist || '', album: st.album || '', artUrl: st.artUrl || '', paused: st.status === 'paused', prog, dur: st.durationMs || 0, lowRes: s.lowRes,
    })
  })

  const m = s.mode
  const font = m === 'minecraft' ? 'PixelFont, ui-monospace, Consolas, monospace' : m === 'minimal' ? 'Georgia, serif' : 'Segoe UI, system-ui, sans-serif'
  const col = m === 'custom' || m === 'minecraft' ? s.color : '#f4f4f8'
  const glow = s.glow && m !== 'minimal' ? `0 0 6px ${s.color}, 0 0 18px ${s.color}88, 0 2px 0 #0008` : '0 2px 8px #000a'
  const dim = s.glow && m !== 'minimal' ? `0 0 8px ${s.color}55, 0 2px 0 #0006` : '0 2px 6px #0008'
  const al = s.align === 'left' ? 'flex-start' : s.align === 'right' ? 'flex-end' : 'center'
  const wrap: CSSProperties = { ...(m === 'space' ? { left: '6%', top: `${s.y}%`, transform: 'translate(0,-50%)' } : { left: `${s.x}%`, top: `${s.y}%`, transform: 'translate(-50%,-50%)' }),
    fontFamily: font, color: col, textAlign: s.align, alignItems: al, gap: s.fontSize * 0.28, textTransform: m === 'space' ? 'uppercase' : 'none', ['--sp' as any]: s.speed }
  const introStyle: CSSProperties = { ...wrap, textShadow: glow }
  const showScene = m !== 'dual-persona' && (!!preview || s.sceneOverlay)

  return (
    <div ref={stage} className={'stage' + (s.lowRes ? ' lowres' : '')}>
      <SceneLayer s={s} accent={accent} active={showScene} demo={demo || !!preview} quality={preview ? 0.5 : 1} />
      <BeatLights s={s} />
      <div ref={host} className="card-layer" style={{ ['--ac' as any]: accent }} />
      {m !== 'dual-persona' && <IntroWords text={s.introText} visible={intro} s={s} avoid={avoid} style={{ ...introStyle, textShadow: glow }} />}
      {m === 'dual-persona' && <DualPersona s={s} input={personaInput} />}
      {m !== 'dual-persona' && ok && !intro && (prev || cur || next) && (
        <div className="lyr" style={wrap}>
          <div key={'p' + prev} className="l-ad" style={{ fontSize: s.fontSize * 0.55, textShadow: dim }}>{prev}</div>
          <FxLine key={'c' + idx} className="l-cur" text={cur} effect={s.effect || 'typewriter'} speed={s.speed} lowRes={s.lowRes} budgetMs={budgetMs} avoid={avoid} style={{ fontSize: s.fontSize, textShadow: glow }} />
          <div key={'n' + next} className="l-ad" style={{ fontSize: s.fontSize * 0.55, textShadow: dim }}>{next}</div>
        </div>
      )}
      {m !== 'dual-persona' && live && !ok && !intro && st.lyr && <div className="hint">{HINT[st.lyr.status] || ''}</div>}
    </div>
  )
}

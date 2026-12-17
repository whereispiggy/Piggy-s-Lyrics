import { useEffect, useRef, useState } from 'react'
import { Overlay, lineAt, progressOf, fmt } from './Overlay'
import { Status, LyricsTools, Logs } from './Status'
import { useAudioStatus } from './audio'
import { SCENES } from './scenes'
import { CARD_MODES } from './card'
import { Icon, Toggle, Slider, Seg, Section, Hint, Field, Pill, Swatches, CopyBtn, DebouncedText } from './ui'
import { lineKey as lineKeyOf } from './timing'
import type { Info, PState, Settings } from './types'

type Page = 'home' | 'look' | 'dual' | 'scene' | 'card' | 'intro' | 'lyrics' | 'beats' | 'connect' | 'advanced'
const NAV: [Page, string, string][] = [['home', 'Home', 'home'], ['look', 'Lyrics look', 'look'], ['dual', 'Dual Persona', 'spark'], ['scene', 'Reactive scene', 'scene'], ['card', 'Now-playing card', 'card'], ['intro', 'Intro words', 'intro'], ['beats', 'Beats & flashes', 'beats'], ['lyrics', 'Lyrics & timing', 'lyrics'], ['connect', 'Connect', 'connect'], ['advanced', 'Advanced', 'gear']]
const WITH_PREVIEW: Page[] = ['home', 'look', 'dual', 'scene', 'card', 'intro', 'beats']
type Set = (p: Partial<Settings>) => any

const DUAL_DEFAULTS: Pick<Settings, 'dualGirlOn' | 'dualBoyOn' | 'dualGirlColor' | 'dualBoyColor' | 'dualOutline' | 'dualSize' | 'dualX' | 'dualY' | 'dualFont' | 'dualLyricSize' | 'dualLyricGlow' | 'dualAnimationSpeed' | 'dualParticles' | 'dualAudioReactive' | 'dualTrail' | 'dualOpacity' | 'dualGirlImage' | 'dualBoyImage' | 'dualVoiceMode' | 'dualAutoVoice'> = {
  dualGirlOn: true, dualBoyOn: true, dualGirlColor: '#ff5fb7', dualBoyColor: '#60aaff', dualOutline: 0.8, dualSize: 1, dualX: 50, dualY: 52,
  dualFont: 'sans', dualLyricSize: 42, dualLyricGlow: 0.8, dualAnimationSpeed: 1, dualParticles: 0.55, dualAudioReactive: true, dualTrail: 0.8, dualOpacity: 1,
  dualGirlImage: '', dualBoyImage: '', dualVoiceMode: 'auto', dualAutoVoice: true,
}

const EFFECT_INFO: Record<string, [string, string]> = {
  typewriter: ['Typewriter', 'Letters type in with a cursor'], scatter: ['Scatter', 'Words fly all over the screen'], letters: ['Letter storm', 'Letters swoop into place'],
  'scatter-type': ['Storm + type', 'Swoops in one letter at a time'], blur: ['Blur focus', 'Fades in from a blur'], wave: ['Wave', 'Rises up in a ripple'],
  glitch: ['Glitch', 'RGB-split flicker'], bounce: ['Bounce', 'Drops in with a bounce'], random: ['Surprise me', 'A new effect every line'],
}
const SPECTRUM_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 40' preserveAspectRatio='none'><defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#ffb06a'/><stop offset='1' stop-color='#ff4fa3'/></linearGradient></defs><g fill='url(#g)'>"
  + [22, 30, 14, 34, 26, 18, 32, 24, 12, 28, 20, 16].map((h, i) => "<rect x='" + (4 + i * 8) + "' y='" + (40 - h) + "' width='5' height='" + h + "' rx='2'/>").join('') + '</g></svg>'
const SCENE_ART: Record<string, string> = {
  off: 'linear-gradient(135deg,#15151d,#0d0d13)',
  aurora: 'linear-gradient(180deg,#0a1230 0%,#12806e 55%,#7a3dff 100%)',
  spectrum: 'url("data:image/svg+xml;utf8,' + encodeURIComponent(SPECTRUM_SVG) + '") center/100% 100% no-repeat,#0d0d16',
  scatter: 'radial-gradient(circle at 20% 30%,#ffd23d 0 3px,transparent 4px),radial-gradient(circle at 70% 25%,#ff7a3d 0 4px,transparent 5px),radial-gradient(circle at 45% 70%,#ff2bd6 0 3px,transparent 4px),radial-gradient(circle at 85% 75%,#3ddcff 0 3px,transparent 4px),#0d0d16',
  rings: 'radial-gradient(circle,#ff7a3d 0 8%,transparent 9% 22%,#ff7a3d55 23% 25%,transparent 26% 40%,#ff7a3d33 41% 43%,transparent 44%),#0d0d16',
  starfield: 'radial-gradient(circle at 50% 50%,transparent 0 18%,#7aa7ff22 19%,transparent 60%),repeating-conic-gradient(from 0deg,#fff0 0 8deg,#fff6 8deg 8.6deg),#070812',
  blocks: 'linear-gradient(0deg,#6b2a0e 0 22%,#c2531a 22% 40%,#ff7a3d 40% 48%,transparent 48%),repeating-linear-gradient(90deg,transparent 0 17px,#0006 17px 18px),#0d0d16',
}
const DARKS = ['#000000', '#1c1c24', '#3a3a46', '#6b6b78', '#0b1020', '#1a0b2e', '#2a0f0f', '#0b2a20']
const SWATCHES = ['#ff7a3d', '#ffd23d', '#6ef0c4', '#3ddcff', '#7aa7ff', '#b07aff', '#ff2bd6', '#ff5d7a', '#ffffff']
const SCENE_SWATCHES = [...SWATCHES, '#b4b4c0', '#6b6b78', '#2a2a32']   // + greys; the darkest is a very dim scene
const LOOKS: { name: string; sub: string; g: string; p: Partial<Settings> }[] = [
  { name: 'Minecraft Classic', sub: 'Glowing pixels over block columns', g: 'linear-gradient(135deg,#ff7a3d,#5c230c)', p: { mode: 'minecraft', effect: 'typewriter', color: '#ff7a3d', glow: true, scene: 'blocks', cardMode: 'glass', cardPos: 'tl', beatColors: 'accent' } },
  { name: 'Neon Club', sub: 'Spectrum bars, rainbow flashes', g: 'linear-gradient(135deg,#ff2bd6,#3b0a4d)', p: { mode: 'custom', effect: 'scatter-type', color: '#ff2bd6', glow: true, scene: 'spectrum', cardMode: 'pill', cardPos: 'tl', beatColors: 'rainbow' } },
  { name: 'Deep Space', sub: 'Warp stars, ghost title', g: 'linear-gradient(135deg,#7aa7ff,#0b1233)', p: { mode: 'space', effect: 'blur', color: '#7aa7ff', glow: true, scene: 'starfield', cardMode: 'backdrop', cardPos: 'bl', beatColors: 'accent' } },
  { name: 'Aurora Chill', sub: 'Calm ribbons and a spinning record', g: 'linear-gradient(135deg,#6ef0c4,#14304a)', p: { mode: 'minimal', effect: 'wave', color: '#6ef0c4', glow: false, scene: 'aurora', cardMode: 'vinyl', cardPos: 'br', beatColors: 'accent' } },
  { name: 'Scatter Party', sub: 'Words fly, sparks burst', g: 'linear-gradient(135deg,#ffd23d,#6a3b00)', p: { mode: 'custom', effect: 'scatter', color: '#ffd23d', glow: true, scene: 'scatter', cardMode: 'bar', cardPos: 'bl', beatColors: 'rainbow' } },
  { name: 'Pulse', sub: 'Shockwave rings and bouncy lines', g: 'linear-gradient(135deg,#3ddcff,#0a2a3a)', p: { mode: 'custom', effect: 'bounce', color: '#3ddcff', glow: true, scene: 'rings', cardMode: 'glass', cardPos: 'tr', beatColors: 'accent' } },
  { name: 'Clean & Quiet', sub: 'Just the words, nothing else', g: 'linear-gradient(135deg,#d8d8e4,#3a3a48)', p: { mode: 'minimal', effect: 'blur', color: '#ffffff', glow: false, scene: 'off', cardMode: 'pill', cardPos: 'tl', beatColors: 'accent' } },
]

/** A 1920x1080 stage drawn small: fonts, positions and the card look exactly like on a real full-HD screen. */
function Preview({ s, st, demoWindow }: { s: Settings; st: PState; demoWindow?: [number, number] }) {
  const box = useRef<HTMLDivElement>(null), [k, setK] = useState(0.25)
  useEffect(() => {
    const el = box.current; if (!el) return
    const f = () => setK(el.clientWidth / 1920)
    f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect()
  }, [])
  const real = st.status === 'playing' || st.status === 'paused'
  return (
    <div className="pv" ref={box}>
      <div className="pv-in" style={{ transform: `scale(${k})` }}><Overlay s={s} st={st} preview demoWindow={demoWindow} /></div>
      <span className={'pv-tag' + (real ? ' live' : '')}>{real ? 'Live' : 'Demo song'}</span>
    </div>)
}

export function Dash({ s, st }: { s: Settings; st: PState }) {
  const [page, setPage] = useState<Page>('home'), [info, setInfo] = useState<Info | null>(null)
  const au = useAudioStatus()
  const set: Set = (p) => window.pl.setSettings(p)
  useEffect(() => { const f = () => window.pl.info().then(setInfo); f(); const id = setInterval(f, 3000); return () => clearInterval(id) }, [st.status])
  const live = st.status === 'playing' || st.status === 'paused'
  const audioText: ['g' | 'r' | 'y' | 'x', string] = !s.beatsOn ? ['x', 'Off (beats switched off)'] : au.state === 'on' ? ['g', 'Listening'] : au.state === 'error' ? ['r', au.message] : ['y', au.message || 'Starting…']
  const ctx = { s, st, set, info, au, audioText, go: setPage }
  return (
    <div className="app">
      <nav className="side-nav">
        <div className="brand"><span className="logo">🐷</span><div><b>PiggyLyrics</b><small>lyrics · scenes · beats</small></div></div>
        {NAV.map(([id, label, ic]) => <button key={id} className={'nav' + (page === id ? ' on' : '')} onClick={() => setPage(id)}><Icon n={ic} />{label}</button>)}
        <div className="nav-foot">
          <Toggle on={s.overlayOn} onChange={(v) => set({ overlayOn: v })} label="Desktop overlay" hint={s.overlayOn ? 'Showing on your screen' : 'Off'} />
          <div className="mini-st"><Pill c={st.status === 'disconnected' ? 'r' : 'g'}>Spotify</Pill><Pill c={live ? 'g' : 'x'}>{live ? 'Playing' : 'Idle'}</Pill></div>
        </div>
      </nav>
      <main className={'content' + (WITH_PREVIEW.includes(page) ? ' with-pv' : '')}>
        <div className="page" key={page}>
          {page === 'home' && <Home {...ctx} />}
          {page === 'look' && <Look {...ctx} />}
          {page === 'dual' && <DualSettings {...ctx} />}
          {page === 'scene' && <SceneP {...ctx} />}
          {page === 'card' && <CardP {...ctx} />}
          {page === 'intro' && <Intro {...ctx} />}
          {page === 'beats' && <Beats {...ctx} />}
          {page === 'lyrics' && <LyricsTools st={st} s={s} set={set} />}
          {page === 'connect' && <Connect {...ctx} />}
          {page === 'advanced' && <Advanced {...ctx} />}
        </div>
        {WITH_PREVIEW.includes(page) && (
          <aside className="pv-col">
            <Preview s={s} st={st} demoWindow={page === 'intro' ? [5000, 11500] : undefined} />
            <div className="pv-bar">
              <button className="btn" onClick={() => window.pl.testBeat('beat')}>Test beat</button>
              <button className="btn" onClick={() => window.pl.testBeat('drop')}>Test drop</button>
            </div>
            <div className="vu"><div style={{ width: `${Math.round(au.level * 100)}%` }} /></div>
            <Hint>{live ? 'This mirrors what your screen shows.' : page === 'intro' ? 'Demo loop: your words, then the first lyric line takes over.' : 'Nothing is playing, so a demo song loops here.'}</Hint>
          </aside>
        )}
      </main>
    </div>)
}

type P = { s: Settings; st: PState; set: Set; info: Info | null; au: ReturnType<typeof useAudioStatus>; audioText: ['g' | 'r' | 'y' | 'x', string]; go: (p: Page) => void }

function Home({ s, st, set, info, audioText, go }: P) {
  const connected = st.status !== 'disconnected'
  const steps: [boolean, string, string, Page][] = [
    [connected, 'Connect Spotify', 'Paste your Client ID and sign in', 'connect'],
    [s.overlayOn, 'Turn on the desktop overlay', 'Lyrics and effects on top of your screen', 'home'],
    [!!info && info.wsClients > 0, 'Wallpaper Engine (optional)', 'Paste the token into the wallpaper’s properties', 'connect'],
  ]
  return (<>
    <Section title="Get started" sub={steps.every((x) => x[0]) ? 'Everything is connected. Enjoy!' : 'Three quick steps.'}>
      <ol className="steps">{steps.map(([done, t, d, pg], i) => (
        <li key={i} className={done ? 'done' : ''} onClick={() => go(pg)}><span className="num">{done ? <Icon n="check" size={14} /> : i + 1}</span><div><b>{t}</b><small>{d}</small></div></li>))}</ol>
    </Section>
    <Section title="Looks" sub="One click sets the lyric style, effect, scene and card together. Fine-tune afterwards.">
      <div className="looks">{LOOKS.map((l) => (
        <button key={l.name} className="look" onClick={() => set(l.p)}><span className="look-art" style={{ background: l.g }} /><b>{l.name}</b><small>{l.sub}</small></button>))}</div>
    </Section>
    <Section title="Quick switches">
      <div className="grid2">
        <Toggle on={s.overlayOn} onChange={(v) => set({ overlayOn: v })} label="Desktop overlay" />
        <Toggle on={s.cardOn} onChange={(v) => set({ cardOn: v })} label="Now-playing card" />
        <Toggle on={s.beatsOn} onChange={(v) => set({ beatsOn: v })} label="Beat flashes" />
        <Toggle on={s.sceneOverlay} onChange={(v) => set({ sceneOverlay: v })} label="Scene on desktop" hint={s.scene === 'off' ? 'Pick a scene first' : undefined} />
        <Toggle on={s.introOn} onChange={(v) => set({ introOn: v })} label="Intro words" />
        <Toggle on={s.artColors} onChange={(v) => set({ artColors: v })} label="Colours from album art" />
      </div>
    </Section>
    <Section title="Status"><Status st={st} s={s} audioText={audioText} /></Section>
  </>)
}

function Look({ s, set }: P) {
  return (<>
    <Section title="Style" sub="The font and colour treatment of the lyric lines.">
      <Seg label="Mode" value={s.mode} onChange={(v) => set({ mode: v })} options={[['minecraft', 'Minecraft'], ['space', 'Space'], ['minimal', 'Minimal'], ['custom', 'Custom'], ['dual-persona', 'Dual Persona']]} />
      <Field label="Colour"><Swatches value={s.color} colors={SWATCHES} onChange={(c) => set({ color: c })} /></Field>
      <Toggle on={s.artColors} onChange={(v) => set({ artColors: v })} label="Match colours to the album art" hint="Lyrics, scene, card and flashes follow each cover. Falls back to your colour." />
      <Toggle on={s.glow} onChange={(v) => set({ glow: v })} label="Glow" />
    </Section>
    <Section title="Effect" sub="How each new line arrives.">
      <div className="tiles">{Object.entries(EFFECT_INFO).map(([v, [n, d]]) => (
        <button key={v} className={'tile' + (s.effect === v ? ' on' : '')} onClick={() => set({ effect: v as Settings['effect'] })}><b>{n}</b><small>{d}</small></button>))}</div>
    </Section>
    <Section title="Layout">
      <Seg label="Align" value={s.align} onChange={(v) => set({ align: v })} options={[['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]} />
      <Slider label="Font size" value={s.fontSize} min={16} max={200} def={56} unit=" px" onChange={(v) => set({ fontSize: v })} />
      <Slider label="Horizontal position" value={s.x} min={0} max={100} def={50} unit=" %" onChange={(v) => set({ x: v })} />
      <Slider label="Vertical position" value={s.y} min={0} max={100} def={42} unit=" %" onChange={(v) => set({ y: v })} />
      <Slider label="Animation speed" value={s.speed} min={0.2} max={3} step={0.1} def={1} show={(v) => `${v.toFixed(1)}×`} onChange={(v) => set({ speed: v })} />
    </Section>
  </>)
}

const SIDE_LABEL: Record<string, string> = { female: 'Girl', male: 'Boy', duet: 'Both', unknown: 'Unclear' }
const SRC_LABEL: Record<string, string> = { manual: 'you', tag: 'lyrics tag', audio: 'audio', none: '' }

/** Per-line singer list for the playing song: shows what was decided and why, and lets you override any line. */
function Singers({ s, st }: Pick<P, "s" | "st" | "set">) {
  const [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const [, tick] = useState(0)
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(id) }, [])
  const ls = st.lyrics, vs = st.voices, info = st.voiceInfo
  const ok = !!ls && !!vs && st.lyr?.status === 'found'
  const cur = ok ? lineAt(ls!, progressOf(st) + s.lyricOffsetMs) : -1
  const act = async (name: string, f: () => Promise<any>) => { setBusy(name); setErr(''); try { const r = await f(); if (r && r.ok === false) setErr(r.error || 'Failed') } catch (e) { setErr(e instanceof Error ? e.message : 'Failed') } setBusy('') }
  const keyOf = (i: number) => lineKeyOf(ls![i])
  const rows = ok ? ls!.map((l, i) => ({ l, i })).filter((r) => r.l.text) : []
  return (
    <Section title="Singers in this song" sub={ok ? `${info?.total ?? rows.length} lines · ${info?.tagged ?? 0} from tags · ${info?.audio ?? 0} from audio · ${info?.manual ?? 0} set by you · ${info?.neutral ?? 0} neutral` : 'Play a song with synced lyrics to assign singers.'}>
      {ok && (<>
        <div className="vo-quick">
          <span>Current line:</span>
          {(['female', 'male', 'duet', 'auto'] as const).map((v) => <button key={v} className="mini" disabled={cur < 0 || !!busy} onClick={() => act('cur', () => window.pl.setVoice(keyOf(cur), v))}>{v === 'auto' ? 'Auto' : SIDE_LABEL[v]}</button>)}
        </div>
        <div className="vo-quick">
          <button className={'mini' + (info?.swapped ? ' on' : '')} disabled={!!busy} onClick={() => act('swap', () => window.pl.swapVoices())} title="If the detected voices are the wrong way round">Swap detected girl / boy</button>
          <button className="mini" disabled={!!busy} onClick={() => act('reset', () => window.pl.resetVoices(false))}>Forget detected voices</button>
          <button className="mini" disabled={!!busy} onClick={() => act('resetall', () => window.pl.resetVoices(true))}>Clear everything</button>
        </div>
        {err && <p className="msg bad" role="alert">{err}</p>}
        <div className="vo-list" role="list">
          {rows.map(({ l, i }) => {
            const v = vs![i]
            return (
              <div key={i} role="listitem" className={'vo-row' + (i === cur ? ' cur' : '')}>
                <span className="vo-t">{fmt(l.t)}</span>
                <span className="vo-x" title={l.text}>{l.text}</span>
                <span className={'vo-b ' + (v.side === 'unknown' ? 'u' : v.side)} title={v.src === 'none' ? 'Not sure — shown neutrally in the centre' : `Decided by ${SRC_LABEL[v.src]}${v.src === 'audio' ? ` (${Math.round(v.conf * 100)} % sure)` : ''}`}>{SIDE_LABEL[v.side]}{SRC_LABEL[v.src] ? ` · ${SRC_LABEL[v.src]}` : ''}</span>
                <span className="vo-bt">
                  {(['female', 'male', 'duet', 'auto'] as const).map((x) => <button key={x} className={'mini' + (v.src === 'manual' && v.side === x ? ' on' : '')} disabled={!!busy} onClick={() => act('l' + i, () => window.pl.setVoice(keyOf(i), x))} aria-label={`${x === 'auto' ? 'Auto' : SIDE_LABEL[x]} for: ${l.text}`}>{x === 'female' ? 'G' : x === 'male' ? 'B' : x === 'duet' ? '2' : '↺'}</button>)}
                </span>
              </div>)
          })}
        </div>
        <Hint>G = girl (pink, left) · B = boy (blue, right) · 2 = both · ↺ = back to automatic. Lines you set also teach the audio analysis which voice is which for the rest of the song.</Hint>
      </>)}
    </Section>)
}

function DualSettings({ s, st, set }: P) {
  const [imageError, setImageError] = useState('')
  const upload = async (side: 'girl' | 'boy') => {
    setImageError('')
    try {
      const result = await window.pl.choosePersonaImage(side)
      if (result?.ok) set(side === 'girl' ? { dualGirlImage: result.dataUrl } : { dualBoyImage: result.dataUrl })
      else if (!result?.cancelled) setImageError(result?.error || 'Could not load that PNG.')
    } catch (error) {
      setImageError(error instanceof Error ? error.message : 'Could not load that PNG.')
    }
  }
  return (<>
    <Section title="Dual Persona" sub="Two voices, one shared silence. The desktop overlay stays transparent; choose this mode under Lyrics look to make it active." right={<button className={'mini' + (s.mode === 'dual-persona' ? ' on' : '')} onClick={() => set({ mode: 'dual-persona' })}>{s.mode === 'dual-persona' ? 'Selected' : 'Use this mode'}</button>}>
      <div className="grid2">
        <Toggle on={s.dualGirlOn} onChange={(v) => set({ dualGirlOn: v })} label="Show the girl" hint="Pink lyrics and particles" />
        <Toggle on={s.dualBoyOn} onChange={(v) => set({ dualBoyOn: v })} label="Show the boy" hint="Blue lyrics and particles" />
      </div>
      <Field label="Who sings">
        <Seg label="Voice" value={s.dualVoiceMode} onChange={(v) => set({ dualVoiceMode: v })} options={[['auto', 'Automatic'], ['female', 'All girl'], ['male', 'All boy'], ['duet', 'All duet']]} />
      </Field>
      <Toggle on={s.dualAutoVoice} onChange={(v) => set({ dualAutoVoice: v })} label="Detect singers from the audio" hint="Listens to the system audio (no microphone, nothing recorded) and learns the voices of the song" />
      <Hint>Order of trust: your manual choice, then [F] / [M] / [D] tags in the .lrc, then audio analysis. If none of them is sure, the line is shown neutrally in the centre instead of guessing. Pitch alone is never used, and singers are never alternated by lyric order. Spotify does not provide who sings what. Detection needs a few sung lines before it is confident, and is remembered for next time. Singing at the same time cannot be heard apart reliably: use tags or the Duet button.</Hint>
      <Toggle on={s.dualAudioReactive} onChange={(v) => set({ dualAudioReactive: v })} label="Audio-reactive glow and particles" hint="Uses the existing system-audio loopback; no microphone or recording." />
    </Section>
    <Singers s={s} st={st} set={set} />
    <Section title="Silhouettes" sub="Custom artwork is stored locally in settings. Transparent PNG only, up to 2 MB per image.">
      <div className="grid2">
        <div className="dp-upload-card">
          <b>Girl · left</b><small>{s.dualGirlImage ? 'Custom silhouette loaded' : 'Long flowing hair · built-in artwork'}</small>
          <div className="btn-row"><button className="btn" onClick={() => upload('girl')}>Upload PNG…</button>{s.dualGirlImage && <button className="btn" onClick={() => set({ dualGirlImage: '' })}>Reset</button>}</div>
        </div>
        <div className="dp-upload-card">
          <b>Boy · right</b><small>{s.dualBoyImage ? 'Custom silhouette loaded' : 'Messy short hair · built-in artwork'}</small>
          <div className="btn-row"><button className="btn" onClick={() => upload('boy')}>Upload PNG…</button>{s.dualBoyImage && <button className="btn" onClick={() => set({ dualBoyImage: '' })}>Reset</button>}</div>
        </div>
      </div>
      {imageError && <p className="msg bad" role="alert">{imageError}</p>}
      <Field label="Pink lyric colour"><input className="color-input" type="color" value={s.dualGirlColor} onChange={(e) => set({ dualGirlColor: e.target.value })} /></Field>
      <Field label="Blue lyric colour"><input className="color-input" type="color" value={s.dualBoyColor} onChange={(e) => set({ dualBoyColor: e.target.value })} /></Field>
    </Section>
    <Section title="Light & motion">
      <Slider label="Character outline intensity" value={s.dualOutline} min={0} max={1.5} step={0.05} def={0.8} show={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ dualOutline: v })} />
      <Slider label="Character size" value={s.dualSize} min={0.55} max={1.5} step={0.05} def={1} show={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ dualSize: v })} />
      <Slider label="Animation speed" value={s.dualAnimationSpeed} min={0.25} max={2.5} step={0.05} def={1} show={(v) => `${v.toFixed(2)}×`} onChange={(v) => set({ dualAnimationSpeed: v })} />
      <Slider label="Particle intensity" value={s.dualParticles} min={0} max={1} step={0.05} def={0.55} show={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ dualParticles: v })} />
      <Slider label="Lyrics light trails" value={s.dualTrail} min={0} max={1} step={0.05} def={0.8} show={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ dualTrail: v })} />
    </Section>
    <Section title="Lyrics & placement">
      <Seg label="Lyrics font" value={s.dualFont} onChange={(v) => set({ dualFont: v })} options={[['sans', 'Modern'], ['serif', 'Editorial'], ['mono', 'Mono']]} />
      <Slider label="Lyrics size" value={s.dualLyricSize} min={18} max={88} step={1} def={42} unit=" px" onChange={(v) => set({ dualLyricSize: v })} />
      <Slider label="Lyrics glow intensity" value={s.dualLyricGlow} min={0} max={1.5} step={0.05} def={0.8} show={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ dualLyricGlow: v })} />
      <Slider label="Horizontal position" value={s.dualX} min={0} max={100} step={1} def={50} unit=" %" onChange={(v) => set({ dualX: v })} />
      <Slider label="Vertical position" value={s.dualY} min={0} max={100} step={1} def={52} unit=" %" onChange={(v) => set({ dualY: v })} />
      <Slider label="Overall transparency" value={s.dualOpacity} min={0} max={1} step={0.05} def={1} show={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ dualOpacity: v })} />
      <button className="btn ghost" onClick={() => set(DUAL_DEFAULTS)}>Reset Dual Persona settings</button>
    </Section>
  </>)
}

function SceneP({ s, set, audioText, go }: P) {
  return (<>
    <Section title="Reactive scene" sub="A living background that dances to whatever your PC is playing.">
      <div className="tiles scenes">
        <button className={'tile art' + (s.scene === 'off' ? ' on' : '')} onClick={() => set({ scene: 'off' })}><span className="t-art" style={{ background: SCENE_ART.off }} /><b>None</b><small>No background</small></button>
        {SCENES.map(([v, n, d]) => (
          <button key={v} className={'tile art' + (s.scene === v ? ' on' : '')} onClick={() => set({ scene: v })}><span className="t-art" style={{ background: SCENE_ART[v] }} /><b>{n}</b><small>{d}</small></button>))}
      </div>
    </Section>
    <Section title="Colours" sub="Pick the scene's colour on its own, so it doesn't have to match your lyrics.">
      <Seg label="Scene colour" value={s.sceneColorMode} onChange={(v) => set({ sceneColorMode: v })} options={[['lyrics', 'Match lyrics'], ['custom', 'Custom'], ['rainbow', 'Rainbow']]} />
      {s.sceneColorMode === 'custom' && <Field label="Pick a colour"><Swatches value={s.sceneColor} colors={SCENE_SWATCHES} onChange={(c) => set({ sceneColor: c })} /></Field>}
      {s.sceneColorMode === 'rainbow' && <Hint>The scene slowly cycles through every colour.</Hint>}
      <Seg label="Backdrop colour" value={s.sceneBgColor ? 'custom' : 'match'} onChange={(v) => set(v === 'match' ? { sceneBgColor: '' } : { sceneBgColor: '#0b1020', ...(s.sceneBg === 0 ? { sceneBg: 0.6 } : {}) })} options={[['match', 'Match scene'], ['custom', 'Custom']]} />
      {s.sceneBgColor && <Field label="Pick a backdrop colour"><Swatches value={s.sceneBgColor} colors={DARKS} onChange={(c) => set({ sceneBgColor: c, ...(s.sceneBg === 0 ? { sceneBg: 0.6 } : {}) })} /></Field>}
      <Hint>The backdrop is the dark layer behind the scene. Use “Background darkness” below to make it visible; on the desktop overlay it starts see-through.</Hint>
    </Section>
    <Section title="Where to show it">
      <Toggle on={s.sceneWallpaper} onChange={(v) => set({ sceneWallpaper: v })} label="Wallpaper Engine wallpaper" hint="The wallpaper draws it on its own dark background." />
      <Toggle on={s.sceneOverlay} onChange={(v) => set({ sceneOverlay: v })} label="Desktop overlay" hint="Glows on top of your windows (see-through). Use the darkness slider to dim the desktop behind it." />
      <div className="audio-line"><Pill c={audioText[0]}>Audio</Pill><span>{audioText[1]}</span>{!s.beatsOn && <button className="mini" onClick={() => go('beats')}>Turn on</button>}</div>
    </Section>
    <Section title="Fine-tune">
      <Slider label="Intensity" value={s.sceneIntensity} min={0.2} max={1.5} step={0.05} def={0.8} show={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ sceneIntensity: v })} />
      <Slider label="Background darkness" value={s.sceneBg} min={0} max={0.95} step={0.05} def={0} show={(v) => (v === 0 ? 'see-through' : `${Math.round(v * 100)} %`)} onChange={(v) => set({ sceneBg: v })} />
      <Toggle on={s.sceneSmooth} onChange={(v) => set({ sceneSmooth: v })} label="Smooth 60 fps on the desktop" hint="Looks silkier, uses more GPU. Default is 30 fps." />
    </Section>
  </>)
}

function MiniCard({ m }: { m: string }) { return <span className={'cm cm-' + m}><i /><b /><b /></span> }

function CardP({ s, set }: P) {
  const bar = s.cardMode === 'bar'
  return (<>
    <Section title="Now-playing card" right={<Toggle on={s.cardOn} onChange={(v) => set({ cardOn: v })} label="Show" />}>
      <div className="tiles cards">{CARD_MODES.map(([v, n, d]) => (
        <button key={v} className={'tile art' + (s.cardMode === v ? ' on' : '')} onClick={() => set({ cardMode: v })}><MiniCard m={v} /><b>{n}</b><small>{d}</small></button>))}</div>
      {s.cardMode === 'backdrop' && <Hint>Background looks best with a reactive scene behind it. It sits under the lyrics like part of the wallpaper.</Hint>}
    </Section>
    <Section title="Position & size">
      <Field label={bar ? 'Edge' : 'Corner'}>
        <div className="pos">
          {(['tl', 'tr', 'bl', 'br'] as const).map((p) => <button key={p} aria-label={p} className={(s.cardPos === p || (bar && s.cardPos.charAt(0) === p.charAt(0)) ? 'on ' : '') + p} onClick={() => set({ cardPos: p })} />)}
          <span>screen</span>
        </div>
      </Field>
      <Slider label="Size" value={s.cardScale} min={0.5} max={2.5} step={0.1} def={1} show={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ cardScale: v })} />
      <Slider label="Opacity" value={s.cardOpacity} min={0.2} max={1} step={0.05} def={1} show={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ cardOpacity: v })} />
    </Section>
  </>)
}

function Intro({ s, set }: P) {
  return (<>
    <Section title="Intro words" sub="Your own words on screen before the lyrics start. They vanish the moment the first lyric line appears.">
      <Toggle on={s.introOn} onChange={(v) => set({ introOn: v })} label="Show my words before the lyrics" />
      <Field label="Your words (up to 3 lines)"><DebouncedText multiline max={160} value={s.introText} placeholder="e.g. Now playing…" onCommit={(v) => set({ introText: v })} /></Field>
      <div className="timeline" aria-hidden="true"><span className="t1">Song starts</span><span className="t2">your words</span><span className="t3">first lyric</span><span className="t4">lyrics take over</span></div>
    </Section>
    <Section title="When exactly?">
      <Toggle on={s.introIdle} onChange={(v) => set({ introIdle: v })} label="Also show while nothing is playing" hint="Between songs, or before you press play." />
      <Slider label="If a song has no synced lyrics, hide my words after" value={s.introFallbackSec} min={0} max={60} step={1} def={10} show={(v) => (v === 0 ? 'right away' : `${v} s`)} onChange={(v) => set({ introFallbackSec: v })} />
      <Hint>Your words use the same effect, font, colour and position as the lyrics, so change those on the “Lyrics look” page.</Hint>
    </Section>
  </>)
}

function Beats({ s, set, au }: P) {
  return (<>
    <Section title="Beat & drop flashes" sub="PiggyLyrics hears what your PC plays (nothing is recorded) and lights up the screen.">
      <Toggle on={s.beatsOn} onChange={(v) => set({ beatsOn: v })} label="Listen for beats" hint="Also powers the reactive scene on the desktop." />
      <Toggle on={s.beatFlash} onChange={(v) => set({ beatFlash: v })} label="Flash on every beat" hint="Off = only on big drops. Flashes are limited to ~3 per second." />
      <Seg label="Light colours" value={s.beatColors} onChange={(v) => set({ beatColors: v })} options={[['rainbow', 'Rainbow'], ['accent', 'My colour']]} />
      <Slider label="Brightness" value={s.beatIntensity} min={0.1} max={1} step={0.05} def={0.8} show={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ beatIntensity: v })} />
      <Slider label="Sensitivity" value={s.beatSens} min={0.4} max={2.5} step={0.1} def={1} show={(v) => `${v.toFixed(1)}× (higher = more beats)`} onChange={(v) => set({ beatSens: v })} />
    </Section>
    <Section title="Check the sound">
      <div className="audio-line"><Pill c={!s.beatsOn ? 'x' : au.state === 'on' ? 'g' : au.state === 'error' ? 'r' : 'y'}>Audio</Pill><span>{au.message}</span></div>
      <div className="vu big"><div style={{ width: `${Math.round(au.level * 100)}%` }} /></div>
      <Hint>If the bar doesn’t move while music plays, check Windows’ output device and volume.</Hint>
      <div className="btn-row"><button className="btn" onClick={() => window.pl.testBeat('beat')}>Test beat</button><button className="btn" onClick={() => window.pl.testBeat('drop')}>Test drop</button></div>
    </Section>
  </>)
}

function Connect({ s, st, set, info }: P) {
  const [cid, setCid] = useState(s.clientId), [msg, setMsg] = useState(''), [show, setShow] = useState(false)
  useEffect(() => { setCid(s.clientId) }, [s.clientId])
  return (<>
    <Section title="Spotify" sub="Create a free app at developer.spotify.com/dashboard, then paste its Client ID.">
      <Field label="Client ID"><input className="txt" value={cid} onChange={(e) => setCid(e.target.value.trim())} onBlur={() => set({ clientId: cid })} placeholder="Client ID" /></Field>
      <div className="btn-row">
        <button className="btn primary" onClick={async () => { await set({ clientId: cid }); const r = await window.pl.connect(); setMsg(r.ok ? 'Connected' : r.error) }}>Connect</button>
        <button className="btn" onClick={() => window.pl.disconnect()}>Disconnect</button>
      </div>
      <p className="msg">Status: <b>{st.status}</b>{msg && ` · ${msg}`}{st.error && ` · ${st.error}`}</p>
      <Field label="Redirect URI to register in your Spotify app"><div className="code"><code>{info?.redirect}</code><CopyBtn text={info?.redirect || ''} /></div></Field>
    </Section>
    <Section title="Wallpaper Engine" sub="Copy the wallpaper folder into Wallpaper Engine, select it, and paste the token into its properties." right={<Pill c={info && info.wsClients > 0 ? 'g' : 'x'}>{info && info.wsClients > 0 ? 'Connected' : 'Waiting'}</Pill>}>
      <Field label="WebSocket"><div className="code"><code>ws://127.0.0.1:{info?.wsPort}</code><CopyBtn text={`ws://127.0.0.1:${info?.wsPort}`} /></div></Field>
      <Field label="Auth token"><div className="code"><code>{show ? info?.wsToken : '•'.repeat(24)}</code><button className="mini" onClick={() => setShow(!show)}><Icon n="eye" size={14} />{show ? 'Hide' : 'Show'}</button><CopyBtn text={info?.wsToken || ''} /></div></Field>
    </Section>
  </>)
}

function Advanced({ s, set }: P) {
  const [perf, setPerf] = useState<any[]>([])
  useEffect(() => { const f = () => window.pl.perf().then(setPerf); f(); const id = setInterval(f, 3000); return () => clearInterval(id) }, [])
  return (<>
    <Section title="App">
      <Toggle on={s.startup} onChange={(v) => set({ startup: v })} label="Start with Windows" />
      <Toggle on={s.lowRes} onChange={(v) => set({ lowRes: v })} label="Low-resource mode" hint="Fewer animations, half-resolution scenes, slower updates." />
    </Section>
    <Section title="Activity log"><Logs /></Section>
    <Section title="Performance"><div className="perf">{perf.map((p, i) => <div key={i}><span>{p.type}</span><b>{p.cpu.toFixed(1)}% CPU · {p.memMB} MB</b></div>)}</div></Section>
  </>)
}

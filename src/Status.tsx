import { useEffect, useState } from 'react'
import { lineAt, progressOf } from './core'
import { Pill, Section, Toggle, Slider, Hint, Icon } from './ui'
import type { PState, Settings } from './types'

type C = 'g' | 'r' | 'y' | 'x'
const Row = ({ c, k, v, sub }: { c: C; k: string; v: string; sub?: string }) => (
  <div className="st-row"><Pill c={c}>{k}</Pill><div className="st-v"><span>{v}</span>{sub && <small>{sub}</small>}</div></div>)

export function Status({ st, s, audioText }: { st: PState; s: Settings; audioText?: [C, string] }) {
  const [, tick] = useState(0)
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(id) }, [])
  const conn = st.status !== 'disconnected', live = st.status === 'playing' || st.status === 'paused', l = st.lyr
  const found = live && l?.status === 'found' && l.id === st.id
  const n = st.lyrics?.length || 0
  const idx = found ? lineAt(st.lyrics, progressOf(st as any) + s.lyricOffsetMs) : -1
  const lyc: Record<string, [C, string]> = { loading: ['y', 'Searching…'], found: ['g', 'Found'], none: ['r', 'Not found'], instrumental: ['x', 'Instrumental'], unsynced: ['y', 'Only unsynced lyrics exist'], error: ['r', 'Lookup failed'], disabled: ['y', 'Lookup off'] }
  const [lc, lt] = live && l ? lyc[l.status] : (['x', 'No song'] as [C, string])
  let sync = '—', sc: C = 'x'
  if (found) { sc = 'g'; sync = st.status === 'paused' ? `Paused (line ${Math.max(idx + 1, 0)}/${n})` : idx < 0 ? 'Waiting for first line' : `In sync · line ${idx + 1}/${n}` }
  return (
    <div className="status">
      <Row c={conn ? (st.status === 'error' ? 'r' : 'g') : 'r'} k="Spotify" v={conn ? (st.status === 'error' ? 'Connected, but errors' : 'Connected') : 'Disconnected'} sub={st.status === 'error' || st.error ? st.error : undefined} />
      <Row c={live ? 'g' : conn ? 'y' : 'x'} k="Song" v={live ? `${st.title} — ${st.artist}` : conn ? 'Nothing playing right now' : 'Not detected'} sub={live ? `${st.album || 'Unknown album'} · ${st.status}` : undefined} />
      <Row c={lc} k="Lyrics" v={lt} sub={live && l && l.status !== 'found' ? l.message : undefined} />
      <Row c={found ? 'g' : 'x'} k="Source" v={found ? l!.source : '—'} sub={found ? (l!.matched || '') : undefined} />
      <Row c={sc} k="Sync" v={sync} sub={found && s.lyricOffsetMs ? `offset ${s.lyricOffsetMs > 0 ? '+' : ''}${s.lyricOffsetMs} ms` : undefined} />
      {audioText && <Row c={audioText[0]} k="Audio" v={audioText[1]} />}
    </div>)
}

export function LyricsTools({ st, s, set }: { st: PState; s: Settings; set: (p: Partial<Settings>) => any }) {
  const [msg, setMsg] = useState(''), [paste, setPaste] = useState(false), [txt, setTxt] = useState('')
  const has = !!st.id && (st.status === 'playing' || st.status === 'paused')
  const run = async (f: () => Promise<any>) => { const r = await f(); setMsg(r?.canceled ? '' : r?.ok ? 'Done.' : r?.error || 'Failed'); return r }
  const nudge = (d: number) => set({ lyricOffsetMs: Math.max(-3000, Math.min(3000, s.lyricOffsetMs + d)) })
  return (
    <>
      <Section title="Finding lyrics" sub="Spotify has no lyrics API, so PiggyLyrics asks a free public database (LRCLIB).">
        <Toggle on={s.autoLookup} onChange={(v) => set({ autoLookup: v })} label="Look up synced lyrics automatically" hint="Sends the song title, artist, album and length to lrclib.net. Lyrics you import or paste always win." />
      </Section>
      <Section title="Timing" sub="Lines too early or too late? Nudge them.">
        <Slider label="Sync offset" value={s.lyricOffsetMs} min={-3000} max={3000} step={50} def={0} show={(v) => `${v > 0 ? '+' : ''}${v} ms`} onChange={(v) => set({ lyricOffsetMs: v })} />
        <div className="btn-row">
          <button className="btn" onClick={() => nudge(-100)}>−100 ms</button><button className="btn" onClick={() => nudge(100)}>+100 ms</button>
          <button className="btn ghost" onClick={() => set({ lyricOffsetMs: 0 })}><Icon n="reset" size={14} /> Reset</button>
        </div>
        <Hint>Positive = lyrics appear earlier.</Hint>
      </Section>
      <Section title="This song" sub={has ? `${st.title} — ${st.artist}` : 'Play a song in Spotify to use these.'}>
        <div className="btn-row">
          <button className="btn" disabled={!has} onClick={() => run(() => window.pl.importLrc())}>Import .lrc…</button>
          <button className="btn" disabled={!has} onClick={() => setPaste(!paste)}>Paste lyrics…</button>
        </div>
        <div className="btn-row">
          <button className="btn" disabled={!has} onClick={() => run(() => window.pl.retryLyrics())}>Search again</button>
          <button className="btn" disabled={!has} onClick={() => run(() => window.pl.removeLyrics())}>Remove saved</button>
        </div>
        {paste && (<>
          <textarea className="txt mono" rows={6} placeholder={'[00:12.30] First line\n[00:17.80] Second line'} value={txt} onChange={(e) => setTxt(e.target.value)} />
          <button className="btn primary" onClick={async () => { const r = await run(() => window.pl.pasteLyrics(txt)); if (r.ok) { setPaste(false); setTxt('') } }}>Save for this song</button>
        </>)}
        {msg && <p className={'msg ' + (msg === 'Done.' ? 'ok' : 'bad')}>{msg}</p>}
        <button className="btn ghost" onClick={() => window.pl.openLyricsFolder()}>Open lyrics folder</button>
      </Section>
    </>)
}

export function Logs() {
  const [l, setL] = useState<string[]>([])
  useEffect(() => { const f = () => window.pl.logs().then(setL); f(); const id = setInterval(f, 2000); return () => clearInterval(id) }, [])
  return <div className="logs">{l.slice(-40).reverse().join('\n') || 'No events yet'}</div>
}

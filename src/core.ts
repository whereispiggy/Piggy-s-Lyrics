// Small helpers shared by the dashboard, the desktop overlay and the Wallpaper Engine page.
// This file is ALSO inlined into wallpaper/PiggyLyrics/index.html by scripts/sync-wallpaper.cjs,
// so keep it free of imports and anything that isn't valid once `export ` is stripped.

export type CoreLine = { t: number; text: string; spk?: string }
export type CoreState = {
  status: string; id?: string; title?: string; artist?: string; album?: string; artUrl?: string
  durationMs?: number; progressMs?: number; ts?: number
  lyrics?: CoreLine[] | null
  lyr?: { id: string | null; status: string; source?: string; message?: string } | null
}
export type IntroCfg = { introOn?: boolean; introText?: string; introIdle?: boolean; introFallbackSec?: number; lyricOffsetMs?: number }

export const fmt = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

/** Index of the last lyric line whose time is <= p (or -1 before the first line). */
export function lineAt(ls: CoreLine[] | null | undefined, p: number): number {
  if (!ls) return -1
  let i = -1
  for (let k = 0; k < ls.length; k++) { if (ls[k].t <= p) i = k; else break }
  return i
}

/** Where the song is right now, interpolated between Spotify polls. */
export function progressOf(st: CoreState, now?: number): number {
  const n = now == null ? Date.now() : now
  if (st.status !== 'playing' && st.status !== 'paused') return 0
  const add = st.status === 'playing' ? n - (st.ts || n) : 0
  return Math.min(st.durationMs || 0, (st.progressMs || 0) + add)
}

/** True only when synced lyrics were resolved for the track that is playing right now. */
export function lyricsOk(st: CoreState): boolean {
  const live = st.status === 'playing' || st.status === 'paused'
  return live && !!st.lyrics && !!st.lyr && st.lyr.id === st.id && st.lyr.status === 'found'
}

/** Has any line with actual words been reached yet? (Empty lines are instrumental gaps, not lyrics.) */
export function lyricsStarted(ls: CoreLine[], idx: number): boolean {
  for (let k = 0; k <= idx && k < ls.length; k++) if (ls[k].text) return true
  return false
}

/**
 * Should the user's "intro words" be on screen?
 *  - nothing playing         -> yes (if `introIdle` is not switched off)
 *  - song playing, lyrics found -> yes until the first lyric line with words is reached, then never again for that song
 *  - song playing, lyrics still loading -> yes
 *  - song playing, no lyrics will come   -> yes for the first `introFallbackSec` seconds
 */
export function introVisible(c: IntroCfg, st: CoreState, prog: number): boolean {
  if (!c.introOn || !String(c.introText || '').trim()) return false
  const live = st.status === 'playing' || st.status === 'paused'
  if (!live) return c.introIdle !== false
  if (lyricsOk(st)) {
    const ls = st.lyrics as CoreLine[]
    return !lyricsStarted(ls, lineAt(ls, prog + (c.lyricOffsetMs || 0)))
  }
  if (!st.lyr || st.lyr.status === 'loading') return true
  const sec = c.introFallbackSec == null ? 10 : c.introFallbackSec
  return sec > 0 && prog < sec * 1000
}

// ---------------- demo song (used by the dashboard preview when nothing is playing, and by ?demo=1 in the wallpaper) ----------------
const DEMO_LEN = 40000
const DEMO_LINES: CoreLine[] = [
  { t: 8000, text: 'Turn it up and let it glow', spk: 'female' },
  { t: 12500, text: 'Words are flying everywhere', spk: 'male' },
  { t: 17000, text: 'Feel the bass inside your bones', spk: 'female' },
  { t: 21500, text: 'Pixels dancing in the light', spk: 'male' },
  { t: 26000, text: "Hold the moment, don't let go", spk: 'female' },
  { t: 26000, text: 'Never let the fire fade', spk: 'male' },
  { t: 31000, text: 'Piggy on the radio', spk: 'duet' },
  { t: 36000, text: '' },
]
const DEMO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9ac8"/><stop offset="1" stop-color="#7a4dff"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><polygon points="26,34 30,12 46,26" fill="#ff7fb6"/><polygon points="74,34 70,12 54,26" fill="#ff7fb6"/><circle cx="50" cy="54" r="30" fill="#ffb3d6"/><ellipse cx="50" cy="63" rx="14" ry="10" fill="#ff7fb6"/><circle cx="45" cy="63" r="2.4" fill="#8a2a5b"/><circle cx="55" cy="63" r="2.4" fill="#8a2a5b"/><circle cx="39" cy="48" r="3.2" fill="#3a1b4d"/><circle cx="61" cy="48" r="3.2" fill="#3a1b4d"/></svg>'
export const DEMO_ART = 'data:image/svg+xml;utf8,' + encodeURIComponent(DEMO_SVG)

/** A fake "now playing" state that loops every 40 s (or only the `win` part of it). The first lyric arrives at 8 s so the intro words are visible first. */
export function demoState(now?: number, win?: [number, number]): CoreState {
  const n = now == null ? Date.now() : now
  // `win` = loop only this part of the song (the Intro page loops "your words -> first lyric")
  const p = win ? win[0] + (n % Math.max(1000, win[1] - win[0])) : n % DEMO_LEN
  return {
    status: 'playing', id: 'demo', title: 'Piggy Anthem', artist: 'The Snouts', album: 'Oink!', artUrl: DEMO_ART,
    durationMs: DEMO_LEN, progressMs: p, ts: n, lyrics: DEMO_LINES,
    lyr: { id: 'demo', status: 'found', source: 'demo', message: 'Demo lyrics' },
  }
}

// ---------------- colour from album art ----------------
const artCache = new Map<string, string | null>()
function hsl2hex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => { const k = (n + h / 30) % 12; const v = l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1))); return Math.round(v * 255).toString(16).padStart(2, '0') }
  return '#' + f(0) + f(8) + f(4)
}
/**
 * Picks a vivid accent colour from a cover image. Uses its own CORS-enabled Image, so a failure (no CORS header, offline)
 * just resolves to null and never affects how the cover itself is displayed.
 */
export function artColor(url: string): Promise<string | null> {
  if (!url) return Promise.resolve(null)
  if (artCache.has(url)) return Promise.resolve(artCache.get(url) as string | null)
  return new Promise((resolve) => {
    const done = (c: string | null) => { artCache.set(url, c); if (artCache.size > 24) artCache.delete(artCache.keys().next().value as string); resolve(c) }
    try {
      const im = new Image()
      im.crossOrigin = 'anonymous'
      im.onload = () => {
        try {
          const N = 24, cv = document.createElement('canvas'); cv.width = N; cv.height = N
          const cx = cv.getContext('2d'); if (!cx) return done(null)
          cx.drawImage(im, 0, 0, N, N)
          const d = cx.getImageData(0, 0, N, N).data
          const wsum = new Float64Array(12), hs = new Float64Array(12), ss = new Float64Array(12)
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255
            const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn
            if (mx < 0.2 || c < 0.12) continue
            let h = c === 0 ? 0 : mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4
            h = (h * 60 + 360) % 360
            const s = c / (mx || 1), w = s * s * mx, bin = Math.floor(h / 30) % 12
            wsum[bin] += w; hs[bin] += h * w; ss[bin] += s * w
          }
          let best = -1, bw = 0
          for (let k = 0; k < 12; k++) if (wsum[k] > bw) { bw = wsum[k]; best = k }
          if (best < 0) return done(null)
          done(hsl2hex(hs[best] / wsum[best], Math.max(0.6, Math.min(1, ss[best] / wsum[best])), 0.58))
        } catch (e) { done(null) }
      }
      im.onerror = () => done(null)
      im.src = url
    } catch (e) { done(null) }
  })
}

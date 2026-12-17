// Lyric timing helpers shared by the voice tracker (audio window) and the Dual Persona renderer.
// Import-free on purpose. LRCLIB only has LINE timestamps, so how long a line is sung and when each word is sung is
// estimated here, unless the .lrc has word timestamps (enhanced LRC "<mm:ss.xx>"), in which case those are used exactly.

export type TWord = { t: number; text: string }
export type TLine = { t: number; text: string; words?: TWord[] | null; spk?: string | null }
export type WordSpan = { text: string; start: number; end: number }

/** Stable id of a lyric line inside one song (same algorithm as electron/voices.cjs). */
export function lineKey(l: { t: number; text: string }): string {
  let h = 0x811c9dc5
  const s = l.text || ''
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return Math.round(l.t) + ':' + h.toString(36)
}

const VOWELS = /[aeiouyàáâäãåæèéêëìíîïòóôöõøùúûüœ]+/gi
/** Rough syllable count (enough to weight how long a word takes to sing). */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^\p{L}]/gu, '')
  if (!w) return 1
  const groups = w.match(VOWELS)
  let n = groups ? groups.length : 1
  if (n > 1 && /[^aeiouy]e$/.test(w) && !/le$/.test(w)) n--   // silent final e: "love", "time"
  return Math.max(1, n)
}

/** Time (ms) when line i is done being sung: before the next later timestamp, or a length-based estimate. */
export function lineEnd(ls: TLine[], i: number): number {
  const l = ls[i]
  let next = -1
  for (let j = i + 1; j < ls.length; j++) if (ls[j].t > l.t) { next = ls[j].t; break }
  const text = l.text || ''
  let est = Math.min(9000, Math.max(1300, text.length * 78 + 600))
  if (l.words && l.words.length) {
    const last = l.words[l.words.length - 1], first = l.words[0]
    est = Math.max(700, last.t - l.t + Math.min(1100, ((last.t - first.t) / Math.max(1, l.words.length - 1)) * 1.3 + 250))
  }
  if (next < 0) return l.t + est
  const gap = next - l.t
  return Math.max(l.t + 400, gap <= est * 1.6 || gap <= 4500 ? next - 80 : l.t + est * 1.2)
}

/** Start/end of every word of a line. Uses real word timestamps when present, else spreads the words over the line by syllables. */
export function wordSpans(l: TLine, end: number): WordSpan[] {
  const text = (l.text || '').trim()
  if (!text) return []
  const toks = text.split(/\s+/)
  if (l.words && l.words.length === toks.length) {
    return l.words.map((w, i) => ({ text: toks[i], start: w.t, end: i + 1 < l.words!.length ? Math.max(w.t + 60, l.words![i + 1].t) : Math.max(w.t + 200, end) }))
  }
  const wt = toks.map((w) => syllables(w) + (/[,;:–—-]$/.test(w) ? 0.35 : /[.!?…]$/.test(w) ? 0.6 : 0))
  const sum = wt.reduce((a, b) => a + b, 0), span = Math.max(300, end - l.t)
  let c = l.t
  return toks.map((w, i) => {
    const d = (wt[i] / sum) * span, s = c
    c += d
    return { text: w, start: s, end: c }
  })
}

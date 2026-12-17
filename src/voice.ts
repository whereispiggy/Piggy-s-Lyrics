// Singer identification for Dual Persona: audio analysis + per-song voice clustering ("diarization-lite").
// Import-free except for ./timing. Runs in the hidden audio window on the system-audio loopback (nothing is recorded or uploaded).
//
// What it does NOT do: it does not decide "female" from pitch alone (singing pitch is set by the melody, not the singer),
// and it does not use lyric order or alternation. Evidence, strongest first (the order is applied in electron/voices.cjs):
//   manual assignment  >  speaker tag in the .lrc ([F] / [M] / [D])  >  this module (audio)  >  nothing (neutral, centre).
// Audio evidence per voiced frame: fundamental frequency + harmonic spectral envelope (brightness / formant-like centroid / tilt).
// Per song those frames are clustered into voices (1 or 2) and the clusters are named female/male only when
//   (a) lyric lines with a tag or a manual assignment vote for it, or (b) pitch AND timbre both agree, strongly, on the prior.
// Anything weaker stays 'unknown' and is drawn neutrally in the centre.
import { lineEnd, lineKey } from './timing'
import type { TLine } from './timing'

export type Side = 'female' | 'male' | 'duet' | 'unknown'
export type Voice = { f0: number; harm: number; sal: number; cent: number; tilt: number }
export type Frame = { a: Voice; b: Voice | null; rms: number }
export type Verdict = { key: string; side: Side; conf: number; final: boolean; frames: number }
export type Labels = Record<string, 'female' | 'male' | 'duet'>

const TAU = Math.PI * 2

/** In-place radix-2 complex FFT. */
export class Fft {
  readonly n: number
  private cos: Float64Array
  private sin: Float64Array
  private rev: Uint32Array
  constructor(n: number) {
    this.n = n
    this.cos = new Float64Array(n / 2); this.sin = new Float64Array(n / 2); this.rev = new Uint32Array(n)
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos((TAU * i) / n); this.sin[i] = -Math.sin((TAU * i) / n) }
    const bits = Math.log2(n)
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); this.rev[i] = r }
  }
  forward(re: Float64Array, im: Float64Array) {
    const n = this.n, rev = this.rev
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t } }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, step = n / len
      for (let i = 0; i < n; i += len) for (let k = 0, w = 0; k < half; k++, w += step) {
        const x = i + k, y = x + half, wr = this.cos[w], wi = this.sin[w]
        const tr = re[y] * wr - im[y] * wi, ti = re[y] * wi + im[y] * wr
        re[y] = re[x] - tr; im[y] = im[x] - ti; re[x] += tr; im[x] += ti
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------ frame analysis
const F_MIN = 75, F_MAX = 820, F_TOP = 4200, GRID_STEPS = 48   // 1/48 octave grid
const PRESENT = 1.9                                               // a harmonic peak counts when it is this far above its local floor
const MIN_RMS = 0.003

/** Turns the latest 4096 samples into the strongest harmonic voice (+ a second simultaneous one when there is clear evidence). */
export class FrameAnalyzer {
  readonly rate: number
  readonly win: number
  private nfft: number
  private fft: Fft
  private hann: Float64Array
  private re: Float64Array
  private im: Float64Array
  private mag: Float64Array
  private wh: Float64Array
  private ps: Float64Array
  private grid: Float64Array
  private binHz: number
  private K: number
  constructor(rate: number, win = 4096, nfft = 8192) {
    this.rate = rate; this.win = win; this.nfft = nfft; this.fft = new Fft(nfft)
    this.hann = new Float64Array(win); for (let i = 0; i < win; i++) this.hann[i] = 0.5 - 0.5 * Math.cos((TAU * i) / (win - 1))
    this.re = new Float64Array(nfft); this.im = new Float64Array(nfft)
    this.binHz = rate / nfft; this.K = Math.min(nfft / 2 - 2, Math.floor(5200 / this.binHz))
    this.mag = new Float64Array(this.K + 2); this.wh = new Float64Array(this.K + 2); this.ps = new Float64Array(this.K + 3)
    const n = Math.floor(Math.log2(F_MAX / F_MIN) * GRID_STEPS) + 1
    this.grid = new Float64Array(n); for (let i = 0; i < n; i++) this.grid[i] = F_MIN * Math.pow(2, i / GRID_STEPS)
  }

  private peakAt(wh: Float64Array, fc: number): number {
    const bh = this.binHz, tol = fc * 0.018 + bh * 0.8
    const lo = Math.max(1, Math.round((fc - tol) / bh)), hi = Math.min(this.K, Math.round((fc + tol) / bh))
    let pk = 0
    for (let k = lo; k <= hi; k++) if (wh[k] > pk) pk = wh[k]
    return pk
  }
  private salience(f0: number, wh: Float64Array): { s: number; harm: number } {
    let s = 0, ws = 0, hit = 0
    for (let h = 1; h <= 14 && h * f0 < F_TOP; h++) {
      const pk = this.peakAt(wh, h * f0), w = 1 / Math.pow(h, 0.6)
      s += w * Math.min(pk, 8); ws += w
      if (pk >= PRESENT) hit += w
    }
    // a candidate that is really a MULTIPLE of the true pitch (4x, 3x, 2x...) finds strong peaks halfway between its harmonics: penalise that
    let inter = 0, ni = 0
    for (let h = 1; h <= 6 && (h + 0.5) * f0 < F_TOP; h++) { inter += Math.min(this.peakAt(wh, (h + 0.5) * f0), 6); ni++ }
    const pen = ni ? Math.min(0.9, Math.max(0, (inter / ni - 1.25) / 2.2)) : 0
    return { s: (s / ws) * (1 - pen), harm: hit / ws }
  }
  private best(wh: Float64Array, skipNear: number): { f0: number; s: number; harm: number } | null {
    const g = this.grid
    let bi = -1, bs = 0, bh = 0
    const sc = new Float64Array(g.length)
    for (let i = 0; i < g.length; i++) {
      if (skipNear > 0 && Math.abs(Math.log2(g[i] / skipNear)) < 0.07) continue
      const r = this.salience(g[i], wh); sc[i] = r.s
      if (r.harm >= 0.4 && r.s > bs) { bs = r.s; bi = i; bh = r.harm }
    }
    if (bi < 0) return null
    let f0 = g[bi]
    if (bi > 0 && bi < g.length - 1) {   // parabolic refinement on the log grid
      const a = sc[bi - 1], b = sc[bi], c = sc[bi + 1], d = a - 2 * b + c
      if (d < 0) f0 = g[bi] * Math.pow(2, (0.5 * (a - c)) / d / GRID_STEPS)
    }
    return { f0, s: bs, harm: bh }
  }
  /**
   * Brightness (centroid of the spectral ENVELOPE, formant-like) and tilt of one voice. The envelope is read at the voice's harmonics and
   * interpolated between them, so the result does not simply grow with pitch (a plain harmonic centroid would, and then "high" would mean "female").
   */
  private timbre(f0: number, avoid: number): { cent: number; tilt: number } | null {
    const bh = this.binHz, K = this.K, mag = this.mag
    const fs: number[] = [], as: number[] = []
    let sx = 0, sy = 0, sxx = 0, sxy = 0, n = 0
    for (let h = 1; h <= 60 && h * f0 < 4300; h++) {
      const fc = h * f0
      if (fc < 180) continue
      if (avoid > 0) { const r = fc / avoid, q = Math.round(r); if (q >= 1 && Math.abs(r - q) < 0.03 * q) continue }  // harmonics shared with the other voice
      const tol = fc * 0.018 + bh * 0.8, lo = Math.max(1, Math.round((fc - tol) / bh)), hi = Math.min(K, Math.round((fc + tol) / bh))
      let pk = 0
      for (let k = lo; k <= hi; k++) if (mag[k] > pk) pk = mag[k]
      fs.push(fc); as.push(pk)
      if (fc >= 300 && fc <= 4000) { const x = Math.log2(fc), y = Math.log(pk + 1e-9); sx += x; sy += y; sxx += x * x; sxy += x * y; n++ }
    }
    if (fs.length < 4 || n < 3) return null
    let sw = 0, sf = 0, j = 0
    for (let f = 250; f <= 4000; f += 25) {
      while (j + 1 < fs.length && fs[j + 1] < f) j++
      let e: number
      if (f <= fs[0]) e = as[0]
      else if (j + 1 >= fs.length) e = as[fs.length - 1]
      else { const u = (f - fs[j]) / (fs[j + 1] - fs[j]); e = as[j] + (as[j + 1] - as[j]) * Math.min(1, Math.max(0, u)) }
      sw += e; sf += e * f
    }
    const den = n * sxx - sx * sx
    return { cent: sw > 0 ? sf / sw : 1000, tilt: den > 1e-9 ? (n * sxy - sx * sy) / den : -2 }
  }

  /** `x` holds at least `win` mono samples, newest last. Returns null for silence / no clear harmonic voice. */
  analyze(x: ArrayLike<number>): Frame | null {
    const win = this.win, off = x.length - win, K = this.K
    if (off < 0) return null
    let e = 0; for (let i = 0; i < win; i++) e += x[off + i] * x[off + i]
    const rms = Math.sqrt(e / win)
    if (rms < MIN_RMS) return null
    const { re, im, hann, mag, wh, ps } = this
    for (let i = 0; i < win; i++) re[i] = x[off + i] * hann[i]
    for (let i = win; i < this.nfft; i++) re[i] = 0
    im.fill(0)
    this.fft.forward(re, im)
    for (let k = 0; k <= K + 1; k++) mag[k] = Math.hypot(re[k], im[k]) / win
    ps[0] = 0; for (let k = 0; k <= K + 1; k++) ps[k + 1] = ps[k] + mag[k]
    const W = Math.max(6, Math.round(180 / this.binHz))
    for (let k = 0; k <= K + 1; k++) { const lo = Math.max(0, k - W), hi = Math.min(K + 1, k + W); wh[k] = mag[k] / ((ps[hi + 1] - ps[lo]) / (hi - lo + 1) + 1e-9) }
    const a = this.best(wh, 0)
    if (!a) return null
    const ta = this.timbre(a.f0, 0)
    if (!ta) return null
    const A: Voice = { f0: a.f0, harm: a.harm, sal: a.s, cent: ta.cent, tilt: ta.tilt }
    const B: Voice | null = null   // a second simultaneous voice cannot be separated reliably from a full mix, so none is reported
    return { a: A, b: B, rms }
  }
}

// ------------------------------------------------------------------------------------------------ voice model
/**
 * Feature point of a voice: [pitch, brightness, tilt], each scaled to roughly "1 unit = a clearly noticeable difference".
 * PRIOR (heuristic, NOT trained on real recordings): higher + brighter => more female-like. See `genderScore`.
 */
export const C0 = 880, ST0 = -15   // brightness centre (Hz, spectral-envelope centroid) and pitch centre (semitones re 440 Hz, ~175 Hz): heuristic starting values
export const stOf = (f0: number) => 12 * Math.log2(f0 / 440)
export function point(v: Voice): number[] { return [(stOf(v.f0) - ST0) / 12, Math.log(v.cent / C0) / 0.12, (v.tilt + 2) / 0.7] }
/** Prior "female-ness" in (-1, 1). Needs BOTH pitch and timbre to push hard; either alone is capped. */
export function genderScore(p: number[]): number {
  const pitch = Math.tanh(p[0] * (12 / 5) * 0.9), timbre = Math.tanh(p[1] * 0.9)
  const s = 0.5 * pitch + 0.5 * timbre
  return (Math.sign(pitch) === Math.sign(timbre) ? 1 : 0.45) * s
}

type Obs = { p: number[]; q: number[] | null }   // main voice point, optional second simultaneous voice point
type LineRec = { key: string; t0: number; t1: number; end: number; group: number; obs: Obs[]; voiced: number; total: number; finalized: boolean; emitted: boolean; finalSent: boolean; lastSide: Side; lastConf: number }
type Model = { k: number; centers: number[][]; side: (Side | null)[]; labelConf: number[]; sep: number }

const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const SEP_MIN = 2.2, SEP_LABELED = 1.0, MIN_CONF = 0.55, MIN_FRAMES = 10

/** Tracks the song's lyric windows, collects frames inside them and (re)computes a verdict for each line. */
export class VoiceTracker {
  private lines: LineRec[] = []
  private byKey = new Map<string, LineRec>()
  private labels: Labels = {}
  private onVerdict: (v: Verdict) => void
  private model: Model | null = null
  trackId = ''
  constructor(onVerdict: (v: Verdict) => void) { this.onVerdict = onVerdict }

  /** `lines` = the song's synced lyric lines. Resets everything learned for the previous song. */
  setTrack(id: string, lines: TLine[] | null, labels?: Labels) {
    this.trackId = id; this.lines = []; this.byKey.clear(); this.model = null; this.labels = labels || {}
    if (!lines) return
    let group = -1, lastT = -1
    lines.forEach((l, i) => {
      if (!l.text || !l.text.trim()) return
      if (l.t !== lastT) { group++; lastT = l.t }
      const end = lineEnd(lines, i)
      const rec: LineRec = { key: lineKey(l), t0: l.t + 180, t1: Math.max(l.t + 600, end - 60), end, group, obs: [], voiced: 0, total: 0, finalized: false, emitted: false, finalSent: false, lastSide: 'unknown', lastConf: 0 }
      this.lines.push(rec); this.byKey.set(rec.key, rec)
    })
  }
  setLabels(labels: Labels) { this.labels = labels || {} }
  get lineCount() { return this.lines.length }

  /** One analysed frame at song position `pos` (ms, in lyric time). `f` = null for silence / no clear voice. */
  frame(pos: number, f: Frame | null) {
    for (const r of this.lines) {
      if (pos < r.t0 || pos > r.t1) continue
      r.total++
      if (f) { r.voiced++; r.obs.push({ p: point(f.a), q: f.b ? point(f.b) : null }); if (r.obs.length > 400) r.obs.shift() }
    }
    this.tick(pos)
  }

  /** Emits provisional verdicts while a line is sung and final ones when its window ends. */
  tick(pos: number) {
    let changed = false
    for (const r of this.lines) {
      if (!r.finalized && pos > r.t1) { r.finalized = true; changed = true }
    }
    if (changed) { this.refit(); this.emitAll(true); return }
    for (const r of this.lines) {
      if (r.finalized || r.emitted || pos < r.t0 || pos > r.t1 || r.obs.length < MIN_FRAMES + 2) continue
      if (!this.model) this.refit()
      const v = this.verdictOf(r)
      if (v.side !== 'unknown' && v.conf >= MIN_CONF + 0.05) { r.emitted = true; r.lastSide = v.side; r.lastConf = v.conf; this.onVerdict({ key: r.key, side: v.side, conf: v.conf, final: false, frames: r.obs.length }) }
    }
  }

  // ---- clustering
  private points(): { p: number[]; w: number; line: LineRec }[] {
    const out: { p: number[]; w: number; line: LineRec }[] = []
    for (const r of this.lines) { if (r.obs.length < MIN_FRAMES) continue; const m = this.med(r); out.push({ p: m, w: Math.min(r.obs.length, 120), line: r }) }
    return out
  }
  private med(r: LineRec): number[] {
    const out: number[] = []
    for (let d = 0; d < 3; d++) { const a = r.obs.map((o) => o.p[d]).sort((x, y) => x - y); out.push(a[a.length >> 1]) }
    return out
  }
  /** Re-learns the voices of this song from every line heard so far. */
  refit() {
    const pts = this.points()
    const lab = (r: LineRec): 'female' | 'male' | null => { const l = this.labels[r.key]; return l === 'female' || l === 'male' ? l : null }
    if (!pts.length) { this.model = null; return }
    const wmean = (list: { p: number[]; w: number }[]) => { let s = [0, 0, 0], w = 0; for (const q of list) { for (let d = 0; d < 3; d++) s[d] += q.p[d] * q.w; w += q.w } return w ? s.map((v) => v / w) : [0, 0, 0] }
    const rms = (list: { p: number[]; w: number }[], c: number[]) => { let s = 0, w = 0; for (const q of list) { s += q.w * dist(q.p, c) ** 2; w += q.w } return Math.sqrt(s / Math.max(1, w)) }

    // supervised start: lines labelled female / male (tags or manual) define the two voices directly
    const fem = pts.filter((q) => lab(q.line) === 'female'), mal = pts.filter((q) => lab(q.line) === 'male')
    let centers: number[][] | null = null, supervised = false
    if (fem.length && mal.length) { centers = [wmean(fem), wmean(mal)]; supervised = true }
    if (!centers && pts.length >= 3) {
      // unsupervised: split along the principal direction, then a few Lloyd iterations
      const mu = wmean(pts)
      let v = [1, 0.3, 0.1]
      for (let it = 0; it < 12; it++) {
        const nv = [0, 0, 0]
        for (const q of pts) { const dpr = (q.p[0] - mu[0]) * v[0] + (q.p[1] - mu[1]) * v[1] + (q.p[2] - mu[2]) * v[2]; for (let d = 0; d < 3; d++) nv[d] += q.w * dpr * (q.p[d] - mu[d]) }
        const nn = Math.hypot(nv[0], nv[1], nv[2]) || 1; v = nv.map((x) => x / nn)
      }
      const proj = (p: number[]) => (p[0] - mu[0]) * v[0] + (p[1] - mu[1]) * v[1] + (p[2] - mu[2]) * v[2]
      let c = [wmean(pts.filter((q) => proj(q.p) >= 0)), wmean(pts.filter((q) => proj(q.p) < 0))]
      for (let it = 0; it < 8; it++) {
        const a = pts.filter((q) => dist(q.p, c[0]) <= dist(q.p, c[1])), b = pts.filter((q) => dist(q.p, c[0]) > dist(q.p, c[1]))
        if (!a.length || !b.length) break
        c = [wmean(a), wmean(b)]
      }
      centers = c
    }
    let k = 1, sep = 0
    let groups: { p: number[]; w: number; line: LineRec }[][] = [pts]
    if (centers) {
      const a = pts.filter((q) => dist(q.p, centers![0]) <= dist(q.p, centers![1])), b = pts.filter((q) => dist(q.p, centers![0]) > dist(q.p, centers![1]))
      if (a.length && b.length) {
        const ca = wmean(a), cb = wmean(b), within = Math.sqrt((rms(a, ca) ** 2 + rms(b, cb) ** 2) / 2 + 0.15 ** 2)
        sep = dist(ca, cb) / within
        const wa = a.reduce((s, q) => s + q.w, 0), wb = b.reduce((s, q) => s + q.w, 0), share = Math.min(wa, wb) / (wa + wb)
        if (supervised ? sep >= SEP_LABELED : sep >= SEP_MIN && share >= 0.12 && a.length + b.length >= 3 && Math.min(a.length, b.length) >= 1) { k = 2; centers = supervised ? centers : [ca, cb]; groups = supervised ? [fem, mal] : [a, b] }
      }
    }
    if (k === 1) { centers = [wmean(pts)]; sep = 0 }
    // name every voice
    const side: (Side | null)[] = [], labelConf: number[] = []
    const memberOf = (p: number[]) => (k === 2 ? (dist(p, centers![0]) <= dist(p, centers![1]) ? 0 : 1) : 0)
    for (let c = 0; c < k; c++) {
      let vf = 0, vm = 0
      for (const q of pts) { if (memberOf(q.p) !== c) continue; const l = lab(q.line); if (l === 'female') vf += 1; else if (l === 'male') vm += 1 }
      if (vf + vm > 0) { side.push(vf >= vm ? 'female' : 'male'); labelConf.push(Math.min(0.95, 0.55 + 0.2 * (Math.max(vf, vm) / (vf + vm)) + 0.08 * Math.min(3, Math.max(vf, vm))) * (vf && vm ? 0.6 : 1)); continue }
      side.push(null); labelConf.push(0)
    }
    // prior for voices nobody labelled (needs pitch AND timbre to agree, see genderScore)
    const g = centers!.map((c) => genderScore(c))
    if (k === 2) {
      const hi = g[0] >= g[1] ? 0 : 1, lo = 1 - hi, gap = g[hi] - g[lo]
      if (side[hi] == null && side[lo] == null && gap >= 0.5 && g[hi] > 0.2 && g[lo] < -0.2) {
        const cf = Math.min(0.9, 0.35 + gap * 0.55) * Math.min(1, sep / 3.5 + 0.3)
        side[hi] = 'female'; side[lo] = 'male'; labelConf[hi] = labelConf[lo] = cf
      } else if (side[hi] != null && side[lo] == null) { side[lo] = side[hi] === 'female' ? 'male' : 'female'; labelConf[lo] = labelConf[hi] * 0.8 }
      else if (side[lo] != null && side[hi] == null) { side[hi] = side[lo] === 'female' ? 'male' : 'female'; labelConf[hi] = labelConf[lo] * 0.8 }
      if (side[0] == null || side[1] == null) {
        // two clusters that are not clearly one female + one male (e.g. one singer whose vowels/notes vary): treat the song as ONE voice
        k = 1; centers = [wmean(pts)]; sep = 0; side.length = 0; labelConf.length = 0
        let vf = 0, vm = 0
        for (const q of pts) { const l = lab(q.line); if (l === 'female') vf++; else if (l === 'male') vm++ }
        if (vf + vm > 0) { side.push(vf >= vm ? 'female' : 'male'); labelConf.push(Math.min(0.95, 0.55 + 0.2 * (Math.max(vf, vm) / (vf + vm)) + 0.08 * Math.min(3, Math.max(vf, vm))) * (vf && vm ? 0.6 : 1)) } else { side.push(null); labelConf.push(0) }
      }
    }
    if (k === 1 && side[0] == null) {
      // one voice, nobody told us who: only trust it when most lines agree and the average clearly points one way
      const gs = pts.map((q) => ({ g: genderScore(q.p), w: q.w })), tw = gs.reduce((a, q) => a + q.w, 0), mg = gs.reduce((a, q) => a + q.g * q.w, 0) / tw
      const agree = gs.filter((q) => Math.sign(q.g) === Math.sign(mg)).reduce((a, q) => a + q.w, 0) / tw
      if (Math.abs(mg) >= 0.4 && agree >= 0.75 && pts.length >= 3) { side[0] = mg > 0 ? 'female' : 'male'; labelConf[0] = Math.min(0.82, 0.3 + Math.abs(mg) * 0.9) * (0.7 + 0.3 * agree) }
    }
    this.model = { k, centers: centers!, side, labelConf, sep }
  }

  private assign(p: number[]): { c: number; margin: number } {
    const m = this.model!
    if (m.k === 1) return { c: 0, margin: 1 }
    const d0 = dist(p, m.centers[0]), d1 = dist(p, m.centers[1])
    return d0 <= d1 ? { c: 0, margin: (d1 - d0) / (d1 + d0 + 1e-9) } : { c: 1, margin: (d0 - d1) / (d1 + d0 + 1e-9) }
  }

  /**
   * Verdict for one line from the current model. The decision uses the line's MEDIAN voice (individual frames jump with every vowel and note),
   * checked against how consistently the frames agree. Weak evidence returns 'unknown' (shown neutrally, never guessed).
   */
  verdictOf(r: LineRec): { side: Side; conf: number } {
    const m = this.model
    if (!m || r.obs.length < MIN_FRAMES) return { side: 'unknown', conf: 0 }
    const share = [0, 0]
    for (const o of r.obs) share[this.assign(o.p).c]++
    const n = r.obs.length, sA = share[0] / n, sB = share[1] / n
    const cover = Math.min(1, r.obs.length / 30)   // more voiced frames => more trust
    const lm = this.assign(this.med(r)), top = lm.c === 0 ? sA : sB
    const side = m.side[lm.c]
    if (!side || top < 0.55) return { side: 'unknown', conf: 0 }
    const margin = m.k === 1 ? 1 : Math.min(1, 0.35 + lm.margin * 2.2)
    return { side, conf: m.labelConf[lm.c] * cover * margin * Math.min(1, 0.55 + top * 0.6) }
  }

  private emitAll(final: boolean) {
    // the group rule: several different lyric lines with the same timestamp are sung at once; audio cannot say which voice sings which text
    const size = new Map<number, number>(); for (const r of this.lines) size.set(r.group, (size.get(r.group) || 0) + 1)
    for (const r of this.lines) {
      if (!r.finalized) continue
      let v = this.verdictOf(r)
      if ((size.get(r.group) || 1) > 1) v = { side: 'unknown', conf: 0 }
      const side: Side = v.conf >= MIN_CONF ? v.side : 'unknown'
      const conf = side === 'unknown' ? 0 : v.conf
      if (side !== r.lastSide || Math.abs(conf - r.lastConf) > 0.08 || !r.emitted || (final && !r.finalSent)) { r.lastSide = side; r.lastConf = conf; r.emitted = true; if (final) r.finalSent = true; this.onVerdict({ key: r.key, side, conf, final, frames: r.obs.length }) }
    }
  }

  /** For the dashboard: what the model currently believes. */
  summary(): { voices: number; separation: number; sides: (Side | null)[]; linesHeard: number; linesTotal: number } {
    const m = this.model
    return { voices: m ? m.k : 0, separation: m ? Math.round(m.sep * 10) / 10 : 0, sides: m ? m.side.slice() : [], linesHeard: this.lines.filter((r) => r.obs.length >= MIN_FRAMES).length, linesTotal: this.lines.length }
  }
}

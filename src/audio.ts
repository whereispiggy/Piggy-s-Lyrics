// System-audio capture for the desktop overlay (Windows WASAPI loopback via Electron's getDisplayMedia).
// The main process answers the capture request with { audio: 'loopback' } (see electron/main.cjs), so this hears
// whatever the PC is playing (Spotify, browser, games...). No microphone is used and nothing is recorded or stored.
//
// The analyser output is converted into the same layout Wallpaper Engine uses (128 floats: 64 left + 64 right,
// low -> high frequency, roughly 0..1) so the SAME beat/drop detector (createBeat in fx.ts) drives both.
import { useEffect, useState } from 'react'

export type AudioStatus = { state: 'off' | 'starting' | 'on' | 'error'; message: string; level: number }

const BANDS = 64
// The first 6 bands (the ones createBeat treats as "bass") cover 35-180 Hz (kick drum + bass); the rest cover 180 Hz - 16 kHz.
function edges(): number[] {
  const e: number[] = []
  for (let i = 0; i <= 6; i++) e.push(35 * Math.pow(180 / 35, i / 6))
  for (let i = 1; i <= BANDS - 6; i++) e.push(180 * Math.pow(16000 / 180, i / (BANDS - 6)))
  return e
}
const EDGES = edges()

export type BandState = { env: number }
export const newBandState = (): BandState => ({ env: 0.02 })

/**
 * Turns an FFT frame (dB values, as from AnalyserNode.getFloatFrequencyData) into 128 WE-style bins.
 * Uses a slow automatic gain so the result doesn't depend on the PC's volume.
 */
export function makeBins(db: ArrayLike<number>, sampleRate: number, st: BandState, out: Float32Array): Float32Array {
  const binHz = sampleRate / 2 / db.length
  let peak = 0
  const raw = new Float32Array(BANDS)
  for (let b = 0; b < BANDS; b++) {
    const lo = Math.max(1, Math.floor(EDGES[b] / binHz)), hi = Math.max(lo + 1, Math.min(db.length, Math.ceil(EDGES[b + 1] / binHz)))
    let sum = 0
    for (let k = lo; k < hi; k++) sum += Math.pow(10, (isFinite(db[k]) ? db[k] : -140) / 20)
    raw[b] = sum / (hi - lo)
    if (raw[b] > peak) peak = raw[b]
  }
  st.env = Math.max(0.003, peak > st.env ? peak : st.env * 0.998)  // fast attack, ~15 s release (at 30 calls/s)
  for (let b = 0; b < BANDS; b++) {
    const v = Math.min(1, Math.pow(raw[b] / st.env, 0.6))
    out[b] = v; out[BANDS + b] = v
  }
  return out
}

// ---- status: the hidden audio window reports it, the dashboard shows it ----
const OFF: AudioStatus = { state: 'off', message: 'Beats are off', level: 0 }
export function useAudioStatus(): AudioStatus {
  const [s, setS] = useState<AudioStatus>(OFF)
  useEffect(() => {
    window.pl.getAudioStatus?.().then((v: AudioStatus) => v && setS(v))
    return window.pl.onAudioStatus?.(setS)
  }, [])
  return s
}

export type Capture = { stop: () => void; restart: () => void }
/** Raw mono samples (newest last) + sample rate, for the singer analysis. Called at most every ~40 ms. */
export type SamplesCb = (samples: Float32Array, rate: number, now: number) => void

/** Keeps the most recent samples of a PCM stream (native route). */
export class SampleRing {
  private buf: Float32Array
  private w = 0
  filled = 0
  constructor(readonly size: number) { this.buf = new Float32Array(size) }
  push(f: ArrayLike<number>) { for (let i = 0; i < f.length; i++) { this.buf[this.w] = f[i]; this.w = (this.w + 1) % this.size } this.filled = Math.min(this.size, this.filled + f.length) }
  /** Copies the latest `out.length` samples (oldest first). */
  latest(out: Float32Array) { const n = out.length; for (let i = 0; i < n; i++) out[i] = this.buf[(this.w - n + i + this.size * 2) % this.size] }
}
const why = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e))

// 1) the normal route (main answers with Windows loopback); 2) the older "desktop" route as a fallback
async function acquire(): Promise<MediaStream> {
  let first: unknown
  try { return await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true }) } catch (e) { first = e }
  try {
    const d: any = { mandatory: { chromeMediaSource: 'desktop' } }
    return await navigator.mediaDevices.getUserMedia({ audio: d, video: d })
  } catch (e2) { throw new Error(`${why(first)} (fallback: ${why(e2)})`) }
}

/**
 * Starts listening. `onBins` is called ~30x/s (20x/s in low-resource mode) with 128 WE-style bins.
 * Capture is retried every few seconds if it fails or the stream ends.
 */
export function startAudio(onBins: (bins: Float32Array, now: number) => void, lowRes: boolean, report: (p: Partial<AudioStatus>) => void, onSamples?: SamplesCb): Capture {
  let dead = false, starting = false, stream: MediaStream | null = null, ctx: AudioContext | null = null, timer: number | undefined, retry: number | undefined, lastStatus = 0
  const bandState = newBandState(), bins = new Float32Array(BANDS * 2)
  const interval = lowRes ? 50 : 33

  const teardown = () => {
    window.clearInterval(timer); timer = undefined
    try { stream?.getTracks().forEach((t) => t.stop()) } catch { /* ignore */ }
    try { void ctx?.close() } catch { /* ignore */ }
    stream = null; ctx = null
  }
  const fail = (msg: string) => {
    teardown(); starting = false
    if (dead) return
    report({ state: 'error', message: msg, level: 0 })
    window.clearTimeout(retry); retry = window.setTimeout(go, 4000)
  }

  async function go() {
    if (dead || starting || stream) return
    starting = true
    report({ state: 'starting', message: 'Starting audio capture…' })
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('Audio capture is not supported here')
      const s = await acquire()
      for (const t of s.getVideoTracks()) { t.stop(); s.removeTrack(t) }  // we only want the sound
      if (dead) { s.getTracks().forEach((t) => t.stop()); return }
      if (!s.getAudioTracks().length) { s.getTracks().forEach((t) => t.stop()); throw new Error('No system audio available (loopback capture needs Windows and an active sound output device)') }
      stream = s
      s.getAudioTracks()[0].addEventListener('ended', () => fail('Audio capture stopped'))
      ctx = new AudioContext()
      await ctx.resume()
      const an = ctx.createAnalyser()
      an.fftSize = 2048; an.smoothingTimeConstant = 0.35; an.minDecibels = -110; an.maxDecibels = -10
      const src = ctx.createMediaStreamSource(s)
      src.connect(an)  // deliberately NOT connected to the speakers (no echo)
      let an2: AnalyserNode | null = null, td: Float32Array | null = null, lastVoice = 0
      if (onSamples) { an2 = ctx.createAnalyser(); an2.fftSize = 4096; src.connect(an2); td = new Float32Array(4096) }
      const db = new Float32Array(an.frequencyBinCount), rate = ctx.sampleRate
      starting = false
      report({ state: 'on', message: 'Listening to system audio' })
      timer = window.setInterval(() => {
        an.getFloatFrequencyData(db)
        makeBins(db, rate, bandState, bins)
        const now = performance.now()
        onBins(bins, now)
        if (an2 && td && onSamples && now - lastVoice >= 38) { lastVoice = now; an2.getFloatTimeDomainData(td as any); onSamples(td, rate, now) }
        if (now - lastStatus > 100) { lastStatus = now; let l = 0; for (let i = 0; i < 12; i++) l += bins[i]; report({ level: Math.min(1, l / 12) }) }
      }, interval)
    } catch (e) { fail(why(e)) }
  }

  void go()
  return {
    stop() { dead = true; window.clearTimeout(retry); teardown(); report({ ...OFF }) },
    restart() { if (!dead && !stream && !starting) { window.clearTimeout(retry); void go() } },
  }
}

// ---------------- native route (Windows WASAPI helper -> raw PCM from the main process) ----------------
const FN = 2048
/** Turns a stream of mono PCM into dB spectra, like AnalyserNode (Hann window, light smoothing). */
export class PcmAnalyzer {
  readonly rate: number
  private ring = new Float32Array(FN)
  private w = 0
  private win = new Float64Array(FN)
  private re = new Float64Array(FN)
  private im = new Float64Array(FN)
  private rev = new Uint16Array(FN)
  private prev = new Float32Array(FN / 2)
  lastData = 0
  constructor(rate: number) {
    this.rate = rate
    for (let i = 0; i < FN; i++) this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FN - 1))
    const bitsN = Math.log2(FN)
    for (let i = 0; i < FN; i++) { let r = 0; for (let b = 0; b < bitsN; b++) if (i & (1 << b)) r |= 1 << (bitsN - 1 - b); this.rev[i] = r }
  }
  push(f: ArrayLike<number>, now = performance.now()) { for (let i = 0; i < f.length; i++) { this.ring[this.w] = f[i]; this.w = (this.w + 1) % FN } this.lastData = now }
  pushSilence(n: number) { for (let i = 0; i < n; i++) { this.ring[this.w] = 0; this.w = (this.w + 1) % FN } }
  /** Fills `db` (FN/2 values) from the most recent FN samples. */
  spectrum(db: Float32Array) {
    const { re, im, rev, win, ring } = this
    for (let i = 0; i < FN; i++) { const j = rev[i]; re[j] = ring[(this.w + i) % FN] * win[i]; im[j] = 0 }
    for (let len = 2; len <= FN; len <<= 1) {
      const a = (-2 * Math.PI) / len, half = len >> 1
      for (let i = 0; i < FN; i += len) for (let k = 0; k < half; k++) {
        const wr = Math.cos(a * k), wi = Math.sin(a * k), x = i + k, y = x + half
        const tr = re[y] * wr - im[y] * wi, ti = re[y] * wi + im[y] * wr
        re[y] = re[x] - tr; im[y] = im[x] - ti; re[x] += tr; im[x] += ti
      }
    }
    for (let k = 0; k < FN / 2; k++) {
      const mag = 0.35 * this.prev[k] + 0.65 * (Math.hypot(re[k], im[k]) / FN)
      this.prev[k] = mag
      db[k] = 20 * Math.log10(Math.max(mag, 1e-9))
    }
  }
}

/**
 * Fallback for PCs where Chromium's loopback can't start (typically some USB/Bluetooth output drivers):
 * the main process runs a tiny Windows helper that reads the default output device and streams PCM here.
 */
export function startNative(onBins: (bins: Float32Array, now: number) => void, lowRes: boolean, report: (p: Partial<AudioStatus>) => void, onSamples?: SamplesCb): { stop: () => void } {
  let an: PcmAnalyzer | null = null, timer: number | undefined, lastStatus = 0, lastVoice = 0
  const ring = new SampleRing(8192), td = new Float32Array(4096)
  const interval = lowRes ? 50 : 33
  const st = newBandState(), bins = new Float32Array(BANDS * 2), db = new Float32Array(FN / 2)
  const offPcm = window.pl.onPcm((data: Uint8Array) => {
    if (!an) return
    const c = data.slice()  // copy: guarantees 4-byte alignment
    const f = new Float32Array(c.buffer, 0, Math.floor(c.byteLength / 4))
    an.push(f); if (onSamples) ring.push(f)
  })
  const offState = window.pl.onPcmState((m: { state: string; rate?: number; message?: string }) => {
    window.clearInterval(timer); timer = undefined; an = null
    if (m.state !== 'ready' || !m.rate) { report({ state: 'error', message: m.message || 'Native audio capture failed', level: 0 }); return }
    const a = (an = new PcmAnalyzer(m.rate))
    report({ state: 'on', message: 'Listening to system audio (native)' })
    timer = window.setInterval(() => {
      const now = performance.now()
      // loopback sends nothing while the PC is silent: treat "no data" as silence
      if (now - a.lastData > 120) { const n = Math.round((a.rate * interval) / 1000); a.pushSilence(n); if (onSamples) ring.push(new Float32Array(n)) }
      a.spectrum(db)
      makeBins(db, a.rate, st, bins)
      onBins(bins, now)
      if (onSamples && ring.filled >= 4096 && now - lastVoice >= 38) { lastVoice = now; ring.latest(td); onSamples(td, a.rate, now) }
      if (now - lastStatus > 100) { lastStatus = now; let l = 0; for (let i = 0; i < 12; i++) l += bins[i]; report({ level: Math.min(1, l / 12) }) }
    }, interval)
  })
  report({ state: 'starting', message: 'Starting native audio capture…' })
  window.pl.audioNative(true)
  return { stop() { window.clearInterval(timer); offPcm?.(); offState?.(); window.pl.audioNative(false) } }
}

// Source-filter singing-voice synthesizer + simple accompaniment for tests. Deterministic (seeded).
// The "tract" factor models vocal-tract length: male 1.0, female ~1.17 (typical formant ratio in the phonetics literature).
// NOTE: this proves the signal-processing and tracking logic; it cannot prove accuracy on real recordings of real singers.
const RATE = 48000
let seed = 12345
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
const reseed = (s) => { seed = s >>> 0 }
const VOWELS = [[730, 1090, 2440], [270, 2290, 3010], [660, 1720, 2410], [300, 870, 2240], [530, 1840, 2480], [570, 840, 2410]]
// one sung note: returns Float32Array
function note({ f0, dur, tract = 1, amp = 0.2, vowel = 0, vibDepth = 0.025, rate = RATE, breath = 0.02, tilt = 1.1 }) {
  const n = Math.round(dur * rate), out = new Float32Array(n), F = VOWELS[vowel % VOWELS.length].map((f) => f * tract), BW = [90, 110, 160]
  const H = Math.floor(Math.min(5000, rate / 2 - 500) / f0)
  const phase = new Float64Array(H + 1)
  const vibPh = rnd() * 6.28
  const env = (f) => { let e = 0; for (let i = 0; i < 3; i++) e += 1 / (1 + ((f - F[i]) / BW[i]) ** 2) * (i === 0 ? 1.0 : i === 1 ? 0.6 : 0.35); return e + 0.02 }
  const amps = []; for (let h = 1; h <= H; h++) amps.push(Math.pow(h, -tilt) * env(h * f0))
  const norm = amps.reduce((a, b) => a + b * b, 0) ** 0.5
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / rate, a = Math.min(1, t / 0.04, (n - i) / rate / 0.05)
    const f = f0 * Math.pow(2, (vibDepth * Math.sin(2 * Math.PI * 5.6 * t + vibPh) * (t > 0.15 ? 1 : t / 0.15)) / 1)
    ph += (2 * Math.PI * f) / rate
    let s = 0
    for (let h = 1; h <= H; h++) s += amps[h - 1] * Math.sin(h * ph)
    out[i] = (amp * a * s) / norm * 3 + (rnd() - 0.5) * breath * amp
  }
  return out
}
// a sung phrase: sequence of notes in [lo, hi] Hz (random walk), different vowels
function phrase({ lo, hi, dur, tract, amp = 0.2, rate = RATE }) {
  const parts = []; let t = 0, vi = Math.floor(rnd() * 6), f = lo * Math.pow(hi / lo, rnd())
  while (t < dur) {
    const d = Math.min(dur - t, 0.28 + rnd() * 0.35); f = Math.min(hi, Math.max(lo, f * Math.pow(2, (rnd() - 0.5) * 0.35)))
    parts.push(note({ f0: f, dur: d, tract, amp, vowel: vi++, rate })); t += d
  }
  const out = new Float32Array(Math.round(dur * rate)); let o = 0; for (const p of parts) { out.set(p.subarray(0, Math.min(p.length, out.length - o)), o); o += p.length }
  return out
}
const silence = (dur, rate = RATE) => new Float32Array(Math.round(dur * rate))
function mix(...tr) { const n = Math.max(...tr.map((t) => t.length)), o = new Float32Array(n); for (const t of tr) for (let i = 0; i < t.length; i++) o[i] += t[i]; return o }
function concat(...tr) { const n = tr.reduce((a, t) => a + t.length, 0), o = new Float32Array(n); let p = 0; for (const t of tr) { o.set(t, p); p += t.length } return o }
// accompaniment: bass line + chord stabs (saw) + kick/hat noise, `level` ~ RMS relative to a 0.2-amplitude voice
function band(dur, level = 0.5, rate = RATE) {
  const n = Math.round(dur * rate), o = new Float32Array(n), chords = [[110, 138.6, 164.8], [87.3, 110, 130.8], [98, 123.5, 146.8], [82.4, 103.8, 123.5]]
  for (let i = 0; i < n; i++) {
    const t = i / rate, c = chords[Math.floor(t / 1.9) % 4]
    let s = 0
    for (const f of c) { for (let h = 1; h <= 10; h++) s += Math.sin(2 * Math.PI * f * h * t) / (h * 1.3) }
    s *= 0.12
    s += 0.25 * Math.sin(2 * Math.PI * (c[0] / 2) * t)
    const bt = (t % 0.48); if (bt < 0.1) s += 0.5 * Math.sin(2 * Math.PI * (120 - bt * 600) * bt) * (1 - bt / 0.1)
    const ht = ((t + 0.24) % 0.48); if (ht < 0.05) s += (rnd() - 0.5) * 0.25 * (1 - ht / 0.05)
    o[i] = s * level
  }
  return o
}
module.exports = { RATE, note, phrase, silence, mix, concat, band, reseed, rnd }

// Feeds synthetic "music" (128 BPM kick + hats, a breakdown, then a loud drop) through the real src/audio.ts band builder
// and src/fx.ts beat detector, mimicking AnalyserNode (2048 FFT, 48 kHz, light smoothing) at 30 frames/s.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('fs'), path = require('path'), ts = require('typescript'), Module = require('module')

function load(file, stubs = {}) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8')
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const m = new Module(file); m.paths = module.paths
  const req = (r) => stubs[r] || require(r)
  new Function('exports', 'require', 'module', js)(m.exports, req, m)
  return m.exports
}
const { createBeat } = load('fx.ts')
const { makeBins, newBandState, PcmAnalyzer } = load('audio.ts', { react: { useState: () => [], useEffect() {} } })

const SR = 48000, N = 2048, FPS = 30
function fft(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const wr = Math.cos(a * k), wi = Math.sin(a * k), x = i + k, y = x + len / 2
      const tr = re[y] * wr - im[y] * wi, ti = re[y] * wi + im[y] * wr
      re[y] = re[x] - tr; im[y] = im[x] - ti; re[x] += tr; im[x] += ti
    }
  }
}
// deterministic noise
let seed = 1; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647

function synth(seconds, spec) {
  const out = new Float32Array(Math.ceil(seconds * SR)), beat = 60 / 128
  for (let i = 0; i < out.length; i++) {
    const t = i / SR, c = spec(t)
    let v = c.pad * Math.sin(2 * Math.PI * 220 * t) + c.noise * (rand() * 2 - 1)
    if (c.kick) { const ph = t % beat; v += c.kick * Math.sin(2 * Math.PI * (50 * ph + 70 * (1 - Math.exp(-ph * 30)) / 30 + 0)) * Math.exp(-ph * 14) }
    if (c.hat) { const ph = (t + beat / 2) % beat; v += c.hat * (rand() * 2 - 1) * Math.exp(-ph * 60) }
    out[i] = v
  }
  return out
}

function run(audio, sens = 1) {
  const detect = createBeat(sens), st = newBandState(), bins = new Float32Array(128), prev = new Float32Array(N / 2)
  const events = []
  for (let f = 0; (f * SR / FPS) + N <= audio.length; f++) {
    const start = Math.floor(f * SR / FPS), re = new Float64Array(N), im = new Float64Array(N)
    for (let i = 0; i < N; i++) re[i] = audio[start + i] * (0.42 - 0.5 * Math.cos(2 * Math.PI * i / N) + 0.08 * Math.cos(4 * Math.PI * i / N))
    fft(re, im)
    const db = new Float32Array(N / 2)
    for (let k = 0; k < N / 2; k++) { const mag = 0.35 * prev[k] + 0.65 * Math.hypot(re[k], im[k]) / N; prev[k] = mag; db[k] = 20 * Math.log10(Math.max(mag, 1e-9)) }
    makeBins(db, SR, st, bins)
    const ev = detect(bins, (f * 1000) / FPS)
    if (ev.beat || ev.drop) events.push({ t: f / FPS, drop: ev.drop })
  }
  return events
}

test('detects the kick on a steady 128 BPM track (about 2.13 beats/s), not hats or pads', () => {
  const ev = run(synth(20, () => ({ pad: 0.05, noise: 0.01, kick: 0.6, hat: 0.1 })))
  const n = ev.filter((e) => e.t >= 4).length  // after the detector has warmed up: 16 s = ~34 kicks
  assert.ok(n >= 24 && n <= 40, `expected ~34 beats in 16 s, got ${n}`)
})

test('silence and a steady pad with no kick produce no beats', () => {
  const ev = run(synth(15, () => ({ pad: 0.05, noise: 0.002, kick: 0, hat: 0 })))
  assert.equal(ev.length, 0)
})

test('breakdown then loud drop fires a drop at the end of the breakdown', () => {
  const ev = run(synth(34, (t) => t < 14 ? { pad: 0.05, noise: 0.01, kick: 0.35, hat: 0.05 } : t < 20 ? { pad: 0.01, noise: 0.001, kick: 0, hat: 0 } : { pad: 0.08, noise: 0.02, kick: 0.9, hat: 0.2 }))
  const drops = ev.filter((e) => e.drop)
  assert.ok(drops.length >= 1, 'no drop detected')
  assert.ok(drops[0].t >= 19.5 && drops[0].t <= 23, `first drop at ${drops[0].t}s`)
  assert.equal(ev.filter((e) => e.t > 15 && e.t < 19).length, 0, 'beats during the breakdown')
})

test('volume of the PC does not matter (AGC): quiet track still gets beats', () => {
  const ev = run(synth(20, () => ({ pad: 0.005, noise: 0.001, kick: 0.06, hat: 0.01 })))
  assert.ok(ev.filter((e) => e.t >= 4).length >= 24)
})

test('native PCM route (PcmAnalyzer fed in odd-sized chunks) detects beats and a drop', () => {
  const audio = synth(34, (t) => t < 14 ? { pad: 0.05, noise: 0.01, kick: 0.35, hat: 0.05 } : t < 20 ? { pad: 0.01, noise: 0.001, kick: 0, hat: 0 } : { pad: 0.08, noise: 0.02, kick: 0.9, hat: 0.2 })
  const an = new PcmAnalyzer(SR), detect = createBeat(1), st = newBandState(), bins = new Float32Array(128), db = new Float32Array(N / 2)
  const ev = []
  let pos = 0
  for (let f = 0; f < 34 * FPS - 3; f++) {
    const end = Math.min(audio.length, Math.floor((f + 1) * SR / FPS))
    while (pos < end) { const n = Math.min(end - pos, 441 + (pos % 7)); an.push(audio.subarray(pos, pos + n), f * 33); pos += n }
    an.spectrum(db); makeBins(db, SR, st, bins)
    const e = detect(bins, (f * 1000) / FPS)
    if (e.beat || e.drop) ev.push({ t: f / FPS, drop: e.drop })
  }
  assert.ok(ev.filter((e) => e.t > 2 && e.t < 14).length >= 18, 'too few beats in the steady part')
  assert.equal(ev.filter((e) => e.t > 15 && e.t < 19).length, 0, 'beats during breakdown')
  const d = ev.filter((e) => e.drop)
  assert.ok(d.length >= 1 && d[0].t >= 19.5 && d[0].t <= 23, 'drop missing/misplaced: ' + JSON.stringify(d))
})

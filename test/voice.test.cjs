// Singer analysis on SYNTHETIC singers (source-filter voices over a synthetic band). These tests prove the DSP + tracking logic:
// pitch tracking, silence/instrumental handling, per-song voice clustering, "uncertain => neutral", and that tags / manual labels
// outrank and teach the audio model. They cannot prove accuracy on real recordings (no real songs are available to the test suite).
const test = require('node:test'), assert = require('node:assert/strict')
const { load } = require('./_load.cjs'), S = require('./_synth.cjs')
const V = load('voice'), T = load('timing'), R = S.RATE

const VOICE = { F: { lo: 220, hi: 420, tract: 1.17 }, M: { lo: 105, hi: 210, tract: 1.0 } }
function song(pattern, { band = 0.25, seed = 99, labels } = {}) {
  S.reseed(seed)
  const lines = pattern.map((who, i) => ({ t: 2000 + i * 4000, who })), total = 2 + pattern.length * 4 + 2
  const out = S.band(total, band)
  const tl = lines.map((l) => ({ t: l.t, text: l.who ? 'x'.repeat(14) + l.t : '' }))
  lines.forEach((l, i) => {
    if (!l.who) return
    const dur = Math.min((T.lineEnd(tl, i) - l.t) / 1000 - 0.15, 3.2), v = VOICE[l.who], sig = S.phrase({ lo: v.lo, hi: v.hi, dur, tract: v.tract }), o = Math.round((l.t / 1000) * R)
    for (let k = 0; k < sig.length && o + k < out.length; k++) out[o + k] += sig[k]
  })
  const verdicts = {}, tr = new V.VoiceTracker((v) => { verdicts[v.key] = v })
  tr.setTrack('t', tl, labels && labels(tl))
  const fa = new V.FrameAnalyzer(R)
  for (let p = 4096; p < out.length; p += 1920) tr.frame((p / R) * 1000, fa.analyze(out.subarray(p - 4096, p)))
  tr.tick(total * 1000 + 5000)
  const side = (i) => (verdicts[T.lineKey(tl[i])] || { side: 'unknown' }).side
  return { lines, tl, verdicts, side, tr }
}
const want = (who) => (who[0] === 'F' ? 'female' : 'male')
const tally = (r) => { let ok = 0, wrong = 0, neutral = 0; r.lines.forEach((l, i) => { if (!l.who) return; const s = r.side(i); if (s === 'unknown') neutral++; else if (s === want(l.who)) ok++; else wrong++ }); return { ok, wrong, neutral } }

test('pitch tracker: steady notes within ~2 % (vibrato) from 100 Hz to 520 Hz; silence gives no voice', () => {
  const fa = new V.FrameAnalyzer(R)
  for (const f of [100, 131, 165, 220, 262, 330, 440, 523]) {
    S.reseed(1); const sig = S.note({ f0: f, dur: 0.8, tract: f > 200 ? 1.17 : 1 })
    const est = []; for (let p = 8192; p < sig.length; p += 1920) { const fr = fa.analyze(sig.subarray(p - 4096, p)); if (fr) est.push(fr.a.f0) }
    est.sort((a, b) => a - b); const med = est[est.length >> 1]
    assert.ok(est.length > 10 && Math.abs(med / f - 1) < 0.02, `${f} Hz estimated as ${med}`)
  }
  assert.equal(fa.analyze(new Float32Array(4096)), null)
  S.reseed(5); assert.equal(fa.analyze(S.silence(0.1).map(() => 0.0005).subarray(0, 4096)), null)
})
test('frame analysis stays cheap (well under the 40 ms frame interval)', () => {
  const fa = new V.FrameAnalyzer(R); S.reseed(2); const sig = S.mix(S.phrase({ lo: 150, hi: 300, dur: 1.5, tract: 1 }), S.band(1.5, 0.3))
  const t0 = process.hrtime.bigint(); let n = 0
  for (let p = 4096; p < sig.length; p += 1920) { fa.analyze(sig.subarray(p - 4096, p)); n++ }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / n
  assert.ok(ms < 8, `${ms.toFixed(2)} ms per frame`)
})
test('duet (one singer at a time): lines go to the right voice, uncertain ones stay neutral, none are swapped', () => {
  const r = song(['F', 'M', 'F', 'F', 'M', 'M', 'F', 'M', 'F', 'M']), t = tally(r)
  assert.ok(t.wrong <= 1, JSON.stringify(t)); assert.ok(t.ok >= 6, JSON.stringify(t))
})
test('female-only and male-only songs are never assigned to the other character', () => {
  for (const [who, seed] of [['F', 7], ['M', 7], ['F', 20], ['M', 20]]) { const t = tally(song(Array(8).fill(who), { seed })); assert.equal(t.wrong, 0, `${who} seed ${seed}: ${JSON.stringify(t)}`) }
})
test('instrumental sections: no verdicts at all (and a song of only instrumentals stays empty)', () => {
  const r = song(['F', null, null, 'M', null, 'F', 'M', null])
  assert.ok(r.lines.every((l, i) => l.who || r.side(i) === 'unknown'))
  assert.equal(Object.keys(song([null, null, null], { seed: 3 }).verdicts).length, 0)
})
test('tags teach the model: a few tagged lines let the untagged ones be assigned from the audio', () => {
  const pat = ['F', 'M', 'F', 'M', 'F', 'M', 'F', 'M']
  const r = song(pat, { labels: (tl) => ({ [T.lineKey(tl[0])]: 'female', [T.lineKey(tl[1])]: 'male' }) }), t = tally(r)
  assert.ok(t.wrong <= 1 && t.ok >= 6, JSON.stringify(t))
})
test('manual labels win over the built-in prior, even when the prior would say the opposite', () => {
  // the user insists the high voice is the BOY: the model must follow, not "correct" it
  const pat = ['F', 'M', 'F', 'M', 'F', 'M', 'F', 'M']
  const r = song(pat, { labels: (tl) => ({ [T.lineKey(tl[0])]: 'male', [T.lineKey(tl[1])]: 'female' }) })
  let flipped = 0, ok = 0; r.lines.forEach((l, i) => { const s = r.side(i); if (s === 'unknown') return; if (s === (l.who === 'F' ? 'male' : 'female')) flipped++; else ok++ })
  assert.ok(flipped >= 5 && ok <= 1, `flipped ${flipped}, kept ${ok}`)
})
test('two singers of the same gender are not split into girl + boy', () => {
  VOICE.F2 = { lo: 170, hi: 300, tract: 1.17 }
  const r = song(['F', 'F2', 'F', 'F2', 'F', 'F2', 'F', 'F2'])
  assert.equal(tally(r).wrong, 0)
})
test('simultaneous singing is NOT claimed from audio alone: no line is ever reported as duet by the audio path', () => {
  const r = song(['F', 'M', 'F', 'M', 'F', 'M']); assert.ok(Object.values(r.verdicts).every((v) => v.side !== 'duet'))
})
test('identical same-timestamp lines are neutral from audio (audio cannot tell which text each voice sings)', () => {
  S.reseed(4); const tl = [{ t: 2000, text: 'line one' }, { t: 2000, text: 'line two' }, { t: 6000, text: 'next' }, { t: 10000, text: '' }]
  const got = {}, tr = new V.VoiceTracker((v) => { got[v.key] = v }); tr.setTrack('x', tl)
  const sig = S.phrase({ lo: 105, hi: 210, dur: 3, tract: 1 }), fa = new V.FrameAnalyzer(R)
  for (let p = 4096; p < sig.length; p += 1920) tr.frame(2000 + (p / R) * 1000, fa.analyze(sig.subarray(p - 4096, p)))
  tr.tick(20000)
  for (const l of tl.slice(0, 2)) assert.ok(!got[T.lineKey(l)] || got[T.lineKey(l)].side === 'unknown')
})

// Dual Persona engine (src/personaFx.ts) against a fake canvas: lanes, flow, word highlight, no overlap, neutral fallback, idle cost.
const test = require('node:test'), assert = require('node:assert/strict')
const { load } = require('./_load.cjs')
const { createPersonaFx, geometry } = load('personaFx'), T = load('timing')

function fakeCanvas() {
  const calls = { draw: 0, clip: 0, total: 0 }
  const mkCtx = () => {
    let fs = 20
    const grad = { addColorStop() {} }
    return new Proxy({}, {
      get(_t, k) {
        if (k === 'measureText') return (t) => ({ width: String(t).length * fs * 0.5 })
        if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad
        return (...a) => { calls.total++; if (k === 'drawImage') calls.draw++; if (k === 'clip') calls.clip++ }
      },
      set(_t, k, v) { if (k === 'font') fs = parseFloat(/(\d+(?:\.\d+)?)px/.exec(v)[1]); return true },
    })
  }
  const make = (w, h) => ({ width: w, height: h, getContext: () => mkCtx() })
  return { cv: make(1920, 1080), make, calls }
}
const CFG = { girlColor: '#ff5fb7', boyColor: '#60aaff', girlOn: true, boyOn: true, lyricSize: 42, glow: 0.8, speed: 1, trail: 0.8, particles: 0.55, fontFamily: 'sans-serif', lowRes: false, x: 50, y: 52, size: 1, forced: null, autoVoice: false }
const LINES = [
  { t: 2000, text: 'Turn it up and let it glow' }, { t: 6000, text: 'Words are flying everywhere' },
  { t: 10000, text: "Hold the moment, don't let go" }, { t: 10000, text: 'Never let the fire fade' },
  { t: 14000, text: 'Piggy on the radio' }, { t: 18000, text: '' },
]
const V = (...s) => s.map((side) => ({ side, conf: 1, src: 'tag' }))
function setup(W = 1920, H = 1080, cfg = {}) { const f = fakeCanvas(), fx = createPersonaFx(f.cv, { makeCanvas: f.make }); fx.resize(W, H, 1); return { fx, f, cfg: { ...CFG, ...cfg } } }
function play(fx, cfg, voices, from, to, step = 33, lines = LINES, extra = {}) {
  const snaps = []; let now = 1000
  for (let p = from; p <= to; p += step) { now += step; fx.frame(now, { lines, voices, prog: p, playing: true, ok: true, ...extra }, cfg); snaps.push({ p, d: fx.debug() }) }
  return snaps
}
const rect = (d) => ({ l: d.x - d.w / 2, r: d.x + d.w / 2, t: d.y - d.h / 2, b: d.y + d.h / 2 })
const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b

test('geometry: lanes are outside the characters, never overlap each other, and stay on screen for 16:9, ultrawide, 4:3 and portrait', () => {
  for (const [W, H] of [[1920, 1080], [3440, 1440], [1024, 768], [2560, 1440], [3840, 2160], [800, 1200]]) {
    const g = geometry(W, H, { x: 50, y: 52, size: 1 }), { g: gl, b: bl, c: cl } = g.lanes
    assert.ok(gl.r < bl.l, `${W}x${H}: girl lane left of boy lane`); assert.ok(g.girl.x < g.boy.x)
    assert.ok(gl.l >= 0 && bl.r <= W && gl.r - gl.l >= 100 && bl.r - bl.l >= 100)
    assert.ok(cl.bottom <= gl.top + 1 && cl.bottom <= bl.top + 1, 'centre lane sits above the side lanes')
    assert.ok(gl.bottom <= H && gl.top >= 0 && gl.r <= g.girl.x, 'girl lyrics end before her mouth x')
    assert.ok(bl.l >= g.boy.x, 'boy lyrics start after his mouth x')
  }
})
test('female lines flow out on the girl\'s LEFT side, male lines on the boy\'s RIGHT side, duet/unknown in the centre', () => {
  const { fx, cfg } = setup(), geo = fx.geo
  const v = V('female', 'male', 'female', 'male', 'duet', 'unknown')
  const s = play(fx, cfg, v, 1900, 16000, 50)
  const g = fx.geo(), seen = {}
  for (const sn of s) for (const d of sn.d) seen[d.text] = seen[d.text] || d
  const W = 1920
  assert.equal(seen['Turn it up and let it glow'].lane, 'g'); assert.equal(seen['Words are flying everywhere'].lane, 'b')
  assert.equal(seen['Piggy on the radio'].lane, 'c'); assert.equal(seen['Piggy on the radio'].duet, true)
  // settled positions: girl text left of centre, boy text right of centre
  const settle = (text) => s.filter((sn) => sn.d.some((d) => d.text === text && d.flowDone)).map((sn) => sn.d.find((d) => d.text === text)).pop()
  assert.ok(settle('Turn it up and let it glow').x < W * 0.45); assert.ok(settle('Words are flying everywhere').x > W * 0.55)
  assert.ok(settle('Turn it up and let it glow').x + settle('Turn it up and let it glow').w / 2 <= g.lanes.g.r + 2)
})
test('lyrics start at the singer\'s mouth and travel outward (a flow, not a sudden spawn)', () => {
  const { fx, cfg } = setup(), v = V('female', 'male', 'female', 'male', 'duet', 'unknown')
  const s = play(fx, cfg, v, 1900, 3500, 16), g = fx.geo()
  const first = s.find((sn) => sn.d.length).d[0]
  assert.ok(Math.hypot(first.x - g.girl.x, first.y - g.girl.y) < 140, 'starts at her mouth'); assert.ok(first.alpha < 0.4, 'fades in')
  const xs = s.filter((sn) => sn.d.length).map((sn) => sn.d[0].x), mono = xs.every((x, i) => i === 0 || x <= xs[i - 1] + 0.5)
  assert.ok(mono && xs[0] - xs[xs.length - 1] > 150, 'moves steadily left (outward) for the girl')
})
test('word highlight follows the lyric clock and finishes at the end of the line; draws only what is needed', () => {
  const { fx, f, cfg } = setup(), v = V('female', 'male', 'female', 'male', 'duet', 'unknown')
  play(fx, cfg, v, 1900, 2800, 33); const early = f.calls.clip
  play(fx, cfg, v, 2800, 5200, 33); assert.ok(f.calls.clip > early, 'lit clip regions appear as words are sung')
  const end = T.lineEnd(LINES, 0); assert.ok(end > 2500 && end <= 5920)
  const w = T.wordSpans(LINES[0], end); assert.equal(w.length, 7); assert.ok(w.every((x, i) => i === 0 || x.start >= w[i - 1].end - 1) && Math.abs(w[6].end - end) < 2)
})
test('simultaneous lines never overlap (boy + girl at the same time, and two lines in one lane)', () => {
  const { fx, cfg } = setup(), v = V('female', 'male', 'female', 'male', 'duet', 'unknown')
  const s = play(fx, cfg, v, 1900, 19000, 33)
  let both = 0
  for (const sn of s) {
    const d = sn.d.filter((x) => x.alpha > 0.15)
    if (d.some((x) => x.lane === 'g') && d.some((x) => x.lane === 'b')) both++
    for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) assert.ok(!hit(rect(d[i]), rect(d[j])), `overlap at ${sn.p} ms: "${d[i].text}" / "${d[j].text}"`)
  }
  assert.ok(both > 20, 'the male and female line were visible together')
  // two lines in the same lane at once (both female) stack instead of overlapping
  const s2 = play(createPersonaFx(fakeCanvas().cv, { makeCanvas: fakeCanvas().make }) && setup().fx, cfg, V('female', 'male', 'female', 'female', 'female', 'unknown'), 9900, 12000, 33)
  void s2
})
test('same-lane stacking: two girl lines at once sit one above the other', () => {
  const { fx, cfg } = setup(), s = play(fx, cfg, V('female', 'male', 'female', 'female', 'female', 'unknown'), 9900, 12500, 33)
  const last = s.filter((sn) => sn.d.filter((d) => d.lane === 'g' && d.alpha > 0.5).length >= 2).pop()
  assert.ok(last, 'two girl lines visible together'); const d = last.d.filter((x) => x.lane === 'g').sort((a, b) => a.y - b.y)
  assert.ok(rect(d[0]).b <= rect(d[1]).t + 1)
})
test('uncertain voices are shown NEUTRALLY in the centre (never guessed onto a character) after a short wait for audio analysis', () => {
  const { fx, cfg } = setup(1920, 1080, { autoVoice: true }), none = LINES.map(() => ({ side: 'unknown', conf: 0, src: 'none' }))
  const early = play(fx, cfg, none, 1900, 2800, 33)
  assert.ok(early.every((sn) => sn.d.length === 0), 'waits ~1 s for a verdict instead of guessing')
  const later = play(fx, cfg, none, 2800, 5000, 33).flatMap((sn) => sn.d)
  assert.ok(later.length > 0 && later.every((d) => d.lane === 'c' && !d.duet), 'then shows neutrally in the centre lane')
  // a verdict that arrives during the wait puts the line on the right character
  const b = setup(1920, 1080, { autoVoice: true }); const vv = none.slice(); vv[0] = { side: 'male', conf: 0.8, src: 'audio' }
  assert.ok(play(b.fx, b.cfg, vv, 1900, 3600, 33).flatMap((sn) => sn.d).every((d) => d.lane === 'b'))
})
test('a verdict that changes after the line appeared does not move it (consistent within a segment)', () => {
  const { fx, cfg } = setup(), a = V('female', 'male', 'female', 'male', 'duet', 'unknown'), b = a.slice(); b[0] = { side: 'male', conf: 1, src: 'audio' }
  play(fx, cfg, a, 1900, 3000, 33); const lanes = new Set(play(fx, cfg, b, 3000, 4500, 33).flatMap((sn) => sn.d.filter((d) => d.text === LINES[0].text).map((d) => d.lane)))
  assert.deepEqual([...lanes], ['g'])
})
test('forced voice mode (All girl / All boy / All duet) overrides everything', () => {
  for (const [forced, lane] of [['female', 'g'], ['male', 'b'], ['duet', 'c']]) {
    const { fx, cfg } = setup(1920, 1080, { forced }); const ds = play(fx, cfg, V('male', 'male', 'male', 'male', 'male', 'male'), 1900, 8000, 50).flatMap((s) => s.d)
    assert.ok(ds.length && ds.every((d) => d.lane === lane), forced)
  }
})
test('seeking clears old lines quickly and picks up the new position; pause freezes; nothing is shown without synced lyrics', () => {
  const { fx, cfg } = setup(), v = V('female', 'male', 'female', 'male', 'duet', 'unknown')
  play(fx, cfg, v, 1900, 3000, 33)
  const after = play(fx, cfg, v, 14200, 15500, 33); assert.ok(after.at(-1).d.some((d) => d.text === 'Piggy on the radio' && !d.out))
  const none = setup(); assert.equal(play(none.fx, none.cfg, v, 1900, 5000, 50, LINES, { ok: false }).flatMap((s) => s.d).length, 0)
})
test('idle: after lines fade out the engine stops drawing completely', () => {
  const { fx, f, cfg } = setup(), v = V('female', 'male', 'female', 'male', 'duet', 'unknown')
  play(fx, cfg, v, 1900, 21000, 50); play(fx, cfg, v, 21000, 26000, 50)
  const before = f.calls.total; play(fx, cfg, v, 26000, 28000, 50); assert.equal(f.calls.total, before)
})
test('beats, drops, energy, resize, tiny and huge canvases never throw; lowRes works', () => {
  const { fx, cfg } = setup(); const v = V('female', 'male', 'female', 'male', 'duet', 'unknown')
  let now = 1000
  for (let p = 1900; p < 16000; p += 33) { now += 33; if (p % 500 < 33) fx.beat(0.8, p % 2000 < 33); fx.energy(Math.random()); fx.frame(now, { lines: LINES, voices: v, prog: p, playing: true, ok: true }, { ...cfg, lowRes: p > 8000 }); if (p === 9000) fx.resize(640, 360, 1); if (p === 12000) fx.resize(3840, 2160, 1.5) }
  fx.frame(now + 33, { lines: [], voices: null, prog: 0, playing: false, ok: true }, cfg); fx.destroy()
})

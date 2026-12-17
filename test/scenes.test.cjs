// Smoke-tests every reactive scene against a fake 2D canvas: no exceptions, real drawing, survives resizes / mode switches / events.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('fs'), path = require('path'), ts = require('typescript'), Module = require('module')
function load(file) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8')
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const m = new Module(file); m.paths = module.paths
  new Function('exports', 'require', 'module', js)(m.exports, require, m)
  return m.exports
}
const { createScene, createDemo, foldBins, hueOf, hslOf, backdropCss, SCENES } = load('scenes.ts')

function fakeCanvas(w = 640, h = 360) {
  const calls = { n: 0, byName: {}, styles: [] }
  const grad = { addColorStop(_o, c) { calls.styles.push(c) } }
  const ctx = new Proxy({}, {
    get(_t, k) { if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => { calls.n++; return grad }; return (...a) => { calls.n++; calls.byName[k] = (calls.byName[k] || 0) + 1 } },
    set(_t, k, v) { if ((k === 'fillStyle' || k === 'strokeStyle') && typeof v === 'string') calls.styles.push(v); return true },
  })
  return { width: w, height: h, getContext: () => ctx, calls }
}
const OPTS = { color: '#ff7a3d', intensity: 0.8, lowRes: false }

test('foldBins: Wallpaper Engine 128 -> 64, any length -> 64', () => {
  const a = new Array(128).fill(0); for (let i = 0; i < 64; i++) { a[i] = 1; a[64 + i] = 0.5 }
  const f = foldBins(a); assert.equal(f.length, 64); assert.ok(Math.abs(f[10] - 0.75) < 1e-6)
  assert.equal(foldBins([0, 1]).length, 64); assert.equal(foldBins([]).length, 64)
})
test('hueOf / backdropCss', () => {
  assert.ok(Math.abs(hueOf('#ff0000') - 0) < 1 || Math.abs(hueOf('#ff0000') - 360) < 1); assert.ok(Math.abs(hueOf('#00ff00') - 120) < 1); assert.ok(Math.abs(hueOf('#0000ff') - 240) < 1)
  assert.equal(typeof hueOf('nonsense'), 'number'); assert.match(backdropCss('#6ef0c4'), /radial-gradient/)
})
for (const [name] of SCENES) {
  test(`scene "${name}" draws frames for 6 s of demo music incl. events, resize and low-res`, () => {
    const cv = fakeCanvas(), sc = createScene(cv), demo = createDemo()
    sc.set(name, OPTS)
    let t = 1000
    for (let i = 0; i < 180; i++) {   // 6 s at 30 fps
      t += 33; const d = demo(t); sc.feed(d.bins)
      if (d.drop) sc.hit('drop', 1); else if (d.beat) sc.hit('beat', 0.8)
      sc.frame(t)
    }
    assert.ok(cv.calls.n > 500, 'drew something: ' + cv.calls.n)
    sc.resize(1920, 1080); for (let i = 0; i < 20; i++) { t += 33; sc.frame(t) }
    sc.set(name, { ...OPTS, lowRes: true }); for (let i = 0; i < 20; i++) { t += 33; sc.hit('drop', 1); sc.frame(t) }
    sc.clear()
  })
  test(`scene "${name}" idles without audio (breathing mode) and with extreme input`, () => {
    const cv = fakeCanvas(), sc = createScene(cv); sc.set(name, OPTS)
    let t = 0; for (let i = 0; i < 200; i++) { t += 33; sc.frame(t) }
    assert.ok(cv.calls.n > 100)
    sc.feed(new Array(128).fill(50)); sc.feed([NaN, Infinity, -4]); for (let i = 0; i < 30; i++) { t += 33; sc.frame(t) }
  })
}
test('backdropCss follows the colour, and black really is black', () => {
  assert.match(backdropCss('#000000'), /hsl\(\d+,0%,0\.0%\)/)
  assert.notEqual(backdropCss('#ff0000'), backdropCss('#0000ff')); assert.match(backdropCss('#ffffff'), /hsl\(\d+,0%,26\.0%\)/)
  const [h, s2, l] = hslOf('#ff0000'); assert.ok(h === 0 && s2 === 1 && Math.abs(l - 0.5) < 1e-9)
})
for (const [name] of SCENES) test(`scene "${name}" runs in rainbow mode`, () => {
  const cv = fakeCanvas(), sc = createScene(cv), demo = createDemo(); sc.set(name, { ...OPTS, rainbow: true })
  let t = 0; for (let i = 0; i < 150; i++) { t += 33; const d = demo(t); sc.feed(d.bins); sc.set(name, { ...OPTS, rainbow: true }); sc.frame(t) }
  assert.ok(cv.calls.n > 300)
})
// colours each scene really paints with: [{h,s,l}]
function palette(name, color) {
  const cv = fakeCanvas(), sc = createScene(cv), demo = createDemo(); sc.set(name, { ...OPTS, color })
  let t = 0; for (let i = 0; i < 120; i++) { t += 33; const d = demo(t + 15000); sc.feed(d.bins); if (d.beat) sc.hit('beat', 0.9); sc.frame(t) }
  return cv.calls.styles.map((x) => /^hsla\((\d+),([\d.]+)%,([\d.]+)%/.exec(x)).filter(Boolean).map((m) => ({ h: +m[1], s: +m[2], l: +m[3] }))
}
for (const [name] of SCENES) {
  test(`scene "${name}": grey/white/black stay colourless (not orange), real colours stay colourful`, () => {
    for (const grey of ['#ffffff', '#000000']) {
      const p = palette(name, grey); assert.ok(p.length > 20, `${name} ${grey} painted`)
      assert.ok(p.every((c) => c.s === 0), `${name} ${grey} should have 0% saturation but got ${[...new Set(p.map((c) => c.s))]}`)
    }
    for (const tinted of ['#b4b4c0', '#6b6b78']) {   // slightly tinted greys: only a hint of colour, never a vivid one
      const p = palette(name, tinted); assert.ok(p.length > 20 && p.every((c) => c.s <= 15), `${name} ${tinted} stays grey, max sat ${Math.max(...p.map((c) => c.s))}`)
    }
    const p = palette(name, '#3ddcff'); assert.ok(p.some((c) => c.s >= 60), 'a real colour keeps its saturation')
    const white = palette(name, '#ffffff'), black = palette(name, '#000000'), avg = (a) => a.reduce((x, c) => x + c.l, 0) / a.length
    assert.ok(avg(white) > avg(black) + 15, `white scene is brighter than black (${avg(white).toFixed(0)} vs ${avg(black).toFixed(0)})`)
  })
}
test('literal backdrop shows the picked colour: black is black, grey is grey', () => {
  assert.match(backdropCss('#000000', true), /rgb\(0,0,0\) 0%.*rgb\(0,0,0\) 55%.*rgb\(0,0,0\) 100%/)
  assert.match(backdropCss('#808080', true), /rgb\(128,128,128\) 0%/); assert.match(backdropCss('#808080', true), /rgb\(77,77,77\) 55%/)
  assert.notEqual(backdropCss('#808080', true), backdropCss('#808080'))
})
test('off draws nothing and unknown names are harmless', () => {
  const cv = fakeCanvas(), sc = createScene(cv); sc.set('off', OPTS); sc.frame(10); sc.frame(50)
  assert.equal(cv.calls.byName.fillRect || 0, 0); sc.set('nope', OPTS); sc.frame(90)
})
test('demo audio gives a groove, a breakdown and a drop within 24 s', () => {
  const demo = createDemo(); let beats = 0, drops = 0, maxBass = 0
  for (let t = 0; t < 24000; t += 20) { const d = demo(t); if (d.beat) beats++; if (d.drop) drops++; maxBass = Math.max(maxBass, d.bins[0]) }
  assert.ok(beats > 20, 'beats ' + beats); assert.equal(drops, 1); assert.ok(maxBass > 0.7)
})

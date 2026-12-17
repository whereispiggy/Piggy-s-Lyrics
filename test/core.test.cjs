// Pure logic shared by overlay, dashboard and wallpaper: timing, "intro words" visibility, demo song.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('fs'), path = require('path'), ts = require('typescript'), Module = require('module')
function load(file) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8')
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const m = new Module(file); m.paths = module.paths
  new Function('exports', 'require', 'module', js)(m.exports, require, m)
  return m.exports
}
const { lineAt, progressOf, lyricsOk, lyricsStarted, introVisible, demoState, fmt } = load('core.ts')

const LS = [{ t: 0, text: '' }, { t: 12000, text: 'first words' }, { t: 16000, text: 'second' }]
const base = { introOn: true, introText: 'Hello', introIdle: true, introFallbackSec: 10, lyricOffsetMs: 0 }
const playing = (extra = {}) => ({ status: 'playing', id: 't1', durationMs: 200000, progressMs: 0, ts: 0, lyrics: LS, lyr: { id: 't1', status: 'found', source: 'x', message: '' }, ...extra })

test('fmt / lineAt / progressOf', () => {
  assert.equal(fmt(65000), '1:05'); assert.equal(fmt(-5), '0:00')
  assert.equal(lineAt(LS, -1), -1); assert.equal(lineAt(LS, 0), 0); assert.equal(lineAt(LS, 12000), 1); assert.equal(lineAt(null, 5), -1)
  assert.equal(progressOf({ status: 'playing', progressMs: 1000, ts: 5000, durationMs: 9e9 }, 7500), 3500)
  assert.equal(progressOf({ status: 'paused', progressMs: 1000, ts: 5000, durationMs: 9e9 }, 99999), 1000)
  assert.equal(progressOf({ status: 'idle' }, 1), 0)
  assert.equal(progressOf({ status: 'playing', progressMs: 100, ts: 1, durationMs: 150 }, 1e6), 150)
})

test('lyricsOk only trusts lyrics resolved for the playing track', () => {
  assert.equal(lyricsOk(playing()), true)
  assert.equal(lyricsOk(playing({ lyr: { id: 'OTHER', status: 'found' } })), false)
  assert.equal(lyricsOk(playing({ lyr: { id: 't1', status: 'none' } })), false)
  assert.equal(lyricsOk({ status: 'idle', lyrics: LS, lyr: { id: 't1', status: 'found' }, id: 't1' }), false)
})

test('empty lines are gaps, not lyrics', () => {
  assert.equal(lyricsStarted(LS, 0), false); assert.equal(lyricsStarted(LS, 1), true); assert.equal(lyricsStarted(LS, -1), false)
})

test('intro words: shown before the first lyric, gone once lyrics start', () => {
  assert.equal(introVisible(base, playing(), 0), true)
  assert.equal(introVisible(base, playing(), 11999), true, 'still in the instrumental intro (the empty t=0 line does not count)')
  assert.equal(introVisible(base, playing(), 12000), false, 'first line with words reached')
  assert.equal(introVisible(base, playing(), 90000), false, 'never comes back mid-song')
  assert.equal(introVisible(base, playing(), 11500), true)
  assert.equal(introVisible({ ...base, lyricOffsetMs: 600 }, playing(), 11500), false, 'sync offset is respected')
})

test('intro words: switches, idle, loading and no-lyrics fallback', () => {
  assert.equal(introVisible({ ...base, introOn: false }, playing(), 0), false)
  assert.equal(introVisible({ ...base, introText: '   ' }, playing(), 0), false)
  assert.equal(introVisible(base, { status: 'idle' }, 0), true)
  assert.equal(introVisible(base, { status: 'disconnected' }, 0), true)
  assert.equal(introVisible({ ...base, introIdle: false }, { status: 'idle' }, 0), false)
  assert.equal(introVisible(base, playing({ lyrics: null, lyr: { id: 't1', status: 'loading' } }), 20000), true, 'while still searching')
  const none = playing({ lyrics: null, lyr: { id: 't1', status: 'none' } })
  assert.equal(introVisible(base, none, 9000), true); assert.equal(introVisible(base, none, 10000), false)
  assert.equal(introVisible({ ...base, introFallbackSec: 0 }, none, 0), false, '0 = hide right away when there are no lyrics')
  assert.equal(introVisible(base, playing({ lyr: { id: 'OTHER', status: 'found' } }), 3000), true, 'stale lyrics of another track are ignored (treated as none)')
  assert.equal(introVisible(base, { ...playing(), status: 'paused' }, 0), true)
})

test('demo song: intro first, then lyrics, loops, and the loop window works', () => {
  const d = demoState(3000)
  assert.equal(d.status, 'playing'); assert.equal(d.progressMs, 3000); assert.ok(d.artUrl.startsWith('data:image/svg+xml'))
  assert.equal(introVisible(base, d, 3000), true); assert.equal(introVisible(base, demoState(9000), 9000), false)
  assert.equal(demoState(40000 + 5000).progressMs, 5000)
  for (let n = 0; n < 40000; n += 997) { const w = demoState(n, [5000, 11500]); assert.ok(w.progressMs >= 5000 && w.progressMs < 11500) }
  assert.equal(lyricsOk(demoState(1)), true)
})

const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('fs'), os = require('os'), path = require('path')
const { parseLrc, createLyrics, createTracker } = require('../electron/lyrics.cjs')

const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-')); return { dir: path.join(d, 'l'), cacheDir: path.join(d, 'c') } }
const trk = (o = {}) => ({ id: 'T1', title: 'Summertime Sadness', artists: ['Lana Del Rey'], artist: 'Lana Del Rey', album: 'Born to Die', durationMs: 265000, ...o })
const cand = (o = {}) => ({ trackName: 'Summertime Sadness', artistName: 'Lana Del Rey', albumName: 'Born to Die', duration: 265, instrumental: false, plainLyrics: 'a\nb', syncedLyrics: '[00:10.00]Kiss me hard\n[00:15.50]Before you go\n[00:20.00]Summertime sadness', ...o })
const res = (j, status = 200) => ({ status, ok: status < 400, json: async () => j })
// router: map of url-substring -> response
const mockFetch = (routes, calls = []) => async (url) => { calls.push(url); for (const [k, v] of routes) if (url.includes(k)) return typeof v === 'function' ? v(url) : v; return res(null, 404) }

test('parseLrc: formats, multiple stamps, offset, word tags, metadata', () => {
  const l = parseLrc('[ar:X]\n[offset:+500]\n[00:10.5]a\n[01:02.345][01:30]b <00:31.00>c\n[00:05]\n[00:07:25]d')
  assert.deepEqual(l.map((x) => [x.t, x.text]), [[4500, ''], [6750, 'd'], [10000, 'a'], [61845, 'b c'], [89500, 'b c']])
})
test('exact hit -> found, cached on disk, 2nd resolve needs no network', async () => {
  const p = mk(), calls = []
  const L = createLyrics({ ...p, fetchFn: mockFetch([['/api/get?', res(cand())]], calls) })
  const r = await L.resolve(trk()); assert.equal(r.status, 'found'); assert.equal(r.source, 'LRCLIB'); assert.equal(r.lines.length, 3)
  const n = calls.length
  const r2 = await L.resolve(trk()); assert.equal(r2.source, 'LRCLIB (cached)'); assert.equal(calls.length, n)
})
test('get 404 -> search fallback picks the right candidate, rejects wrong artist/duration/title', async () => {
  const p = mk()
  const search = res([
    cand({ artistName: 'Some Cover Band' }),              // wrong artist
    cand({ duration: 330, syncedLyrics: '[00:01]x\n[00:02]y' }), // wrong duration (extended/live)
    cand({ trackName: 'Summertime', syncedLyrics: '[00:01]x\n[00:02]y' }), // different title
    cand({ duration: 264, syncedLyrics: '[00:09]right one\n[00:12]yes' }),
  ])
  const L = createLyrics({ ...p, fetchFn: mockFetch([['/api/search?track_name', search]]) })
  const r = await L.resolve(trk()); assert.equal(r.status, 'found'); assert.equal(r.lines[0].text, 'right one')
})
test('never shows lyrics from a different song', async () => {
  const p = mk()
  const L = createLyrics({ ...p, fetchFn: mockFetch([['/api/get?', res(cand({ trackName: 'Video Games' }))], ['/api/search', res([cand({ artistName: 'Someone Else' })])]]) })
  const r = await L.resolve(trk()); assert.equal(r.status, 'none'); assert.equal(r.lines, null)
})
test('title variants match (Remastered / feat.)', async () => {
  const p = mk(), L = createLyrics({ ...p, fetchFn: mockFetch([['/api/get?', res(cand({ trackName: 'Song' , artistName: 'Band', duration: 200}))]]) })
  const r = await L.resolve({ ...trk(), id: 'T9', title: 'Song - Remastered 2011', artists: ['Band', 'Guest'], artist: 'Band, Guest', durationMs: 200000 })
  assert.equal(r.status, 'found')
})
test('instrumental / unsynced-only / none / network error are reported honestly', async () => {
  const p = mk()
  let L = createLyrics({ ...p, fetchFn: mockFetch([['/api/get?', res(cand({ instrumental: true, syncedLyrics: null, plainLyrics: null }))]]) })
  assert.equal((await L.resolve(trk({ id: 'I' }))).status, 'instrumental')
  L = createLyrics({ ...p, fetchFn: mockFetch([['/api/get?', res(cand({ syncedLyrics: null }))]]) })
  const u = await L.resolve(trk({ id: 'U' })); assert.equal(u.status, 'unsynced'); assert.equal(u.lines, null)
  L = createLyrics({ ...p, fetchFn: mockFetch([]) }); assert.equal((await L.resolve(trk({ id: 'N' }))).status, 'none')
  L = createLyrics({ ...p, fetchFn: async () => { throw Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } }) } })
  const e = await L.resolve(trk({ id: 'E' })).catch((x) => x); assert.match(e.message, /Could not reach LRCLIB \(ENOTFOUND\)/)
  L = createLyrics({ ...p, fetchFn: mockFetch([['/api/get?', res({}, 503)]]) })
  assert.match((await L.resolve(trk({ id: 'E2' })).catch((x) => x)).message, /HTTP 503/)
})
test('auto-lookup off -> no network calls, status disabled', async () => {
  const p = mk(), calls = [], L = createLyrics({ ...p, fetchFn: mockFetch([], calls) })
  const r = await L.resolve(trk(), { auto: false }); assert.equal(r.status, 'disabled'); assert.equal(calls.length, 0)
})
test('manual import: validated, saved, reused with priority over network, removable', async () => {
  const p = mk(), calls = [], L = createLyrics({ ...p, fetchFn: mockFetch([['/api/get?', res(cand())]], calls) })
  assert.throws(() => L.saveManual(trk(), 'just plain words\nno stamps'), /No timestamps/)
  assert.throws(() => L.saveManual(trk(), 'x'.repeat(300000)), /too large/)
  L.saveManual(trk(), '[00:01.00]mine one\n[00:02.00]mine two')
  const r = await L.resolve(trk()); assert.equal(r.source, 'local file'); assert.equal(r.lines[0].text, 'mine one'); assert.equal(calls.length, 0)
  L.removeSaved(trk()); assert.equal((await L.resolve(trk())).source, 'LRCLIB')
})
test('file name sanitising: illegal characters are replaced', async () => {
  const p = mk(), L = createLyrics({ ...p, fetchFn: mockFetch([]) })
  L.saveManual(trk({ id: 'AC', title: 'Why/Not?', artist: 'AC/DC', artists: ['AC/DC'] }), '[00:01]a\n[00:02]b')
  assert.ok(fs.existsSync(path.join(p.dir, 'AC_DC - Why_Not_.lrc')))
})
test('race: slow lookup for song A finishing after switch to song B cannot leak into B', async () => {
  let release; const gate = new Promise((r) => (release = r)), changes = []
  const T = createTracker({ onChange: (id) => changes.push(id), resolve: async (t) => { if (t.id === 'A') { await gate; return { status: 'found', source: 'LRCLIB', lines: [{ t: 0, text: 'A lyric' }, { t: 1, text: 'A2' }], message: '' } } return { status: 'none', source: '', lines: null, message: 'none' } } })
  T.ensure({ id: 'A' }); T.ensure({ id: 'B' }); await new Promise((r) => setTimeout(r, 10))
  assert.equal(T.get('B').status, 'none'); assert.equal(T.get('A').status, 'loading')
  release(); await new Promise((r) => setTimeout(r, 10))
  assert.equal(T.get('A').lines[0].text, 'A lyric'); assert.equal(T.get('B').lines, null)   // B untouched
})
test('tracker: errors retry only after the retry window, loading is not duplicated', async () => {
  let n = 0; const T = createTracker({ retryMs: 20, onChange() {}, resolve: async () => { n++; throw new Error('offline') } })
  T.ensure({ id: 'X' }); T.ensure({ id: 'X' }); await new Promise((r) => setTimeout(r, 5)); assert.equal(n, 1); assert.equal(T.get('X').status, 'error')
  T.ensure({ id: 'X' }); await new Promise((r) => setTimeout(r, 5)); assert.equal(n, 1)
  await new Promise((r) => setTimeout(r, 30)); T.ensure({ id: 'X' }); await new Promise((r) => setTimeout(r, 5)); assert.equal(n, 2)
})

test('parseLrc keeps speaker tags and word timestamps (never invents them)', () => {
  const l = parseLrc('[00:10.00][F] hello there\n[00:12.00]M: yo\n[00:14.00]{D}both\n[00:16.00]<00:16.00>Hel<00:16.30>lo <00:16.80>world\n[00:18.00]Man: plain lyric\n[00:20.00][Chorus] x')
  assert.deepEqual(l.map((x) => [x.text, x.spk || null]), [['hello there', 'female'], ['yo', 'male'], ['both', 'duet'], ['Hello world', null], ['Man: plain lyric', null], ['x', null]])
  assert.deepEqual(l[3].words, [{ t: 16000, text: 'Hello' }, { t: 16800, text: 'world' }])
  assert.equal(l[0].words, undefined)
})

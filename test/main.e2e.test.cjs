// Runs electron/main.cjs with Electron, ws, Spotify and LRCLIB stubbed. Verifies the real poll -> lookup -> state pipeline.
const test = require('node:test'), assert = require('node:assert/strict')
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-e2e-'))
const sent = [], handlers = {}
let selectedPng = { canceled: true, filePaths: [] }
const stub = {
  electron: {
    app: { getPath: () => tmp, whenReady: () => Promise.resolve(), requestSingleInstanceLock: () => true, setLoginItemSettings() {}, on() {}, quit() {}, getAppMetrics: () => [] },
    BrowserWindow: class { constructor() { this.webContents = { send: (c, d) => sent.push([c, d]), on() {}, once() {}, isLoading: () => false, executeJavaScript: () => Promise.resolve() } } loadURL() {} loadFile() {} on() {} setMenuBarVisibility() {} isDestroyed() { return false } show() {} hide() {} close() {} setIgnoreMouseEvents() {} },
    Tray: class { setToolTip() {} setContextMenu() {} on() {} }, Menu: { buildFromTemplate: () => ({}) }, nativeImage: { createFromDataURL: () => ({}) },
    session: { defaultSession: { setDisplayMediaRequestHandler() {} } }, desktopCapturer: { getSources: async () => [] },
    ipcMain: { handle: (n, f) => (handlers[n] = f), on() {} }, shell: { openExternal() {}, openPath() {} }, screen: { getPrimaryDisplay: () => ({ bounds: {} }) }, dialog: { showOpenDialog: async () => selectedPng },
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() },
  },
  ws: { WebSocketServer: class { constructor() { this.clients = new Set() } on() {} } },
}
const orig = Module._load
Module._load = function (r, ...a) { return stub[r] || orig.call(this, r, ...a) }
fs.writeFileSync(path.join(tmp, 'tokens.bin'), JSON.stringify({ access: 'a', refresh: 'r', exp: Date.now() + 3.6e6 }))
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ clientId: 'abc123' }))

let playing = null, lrclibDelay = {}, lrclibCalls = []
const J = (j, status = 200) => ({ status, ok: status < 400, headers: { get: () => null }, json: async () => j })
const lyricsFor = { 'Summertime Sadness': '[00:05.00]Kiss me hard\n[00:10.00]Before you go\n[00:15.00]Summertime sadness', 'Slow Song': '[00:01.00]slow A\n[00:02.00]slow B' }
global.fetch = async (url) => {
  url = String(url)
  if (url.includes('currently-playing')) return playing ? J(playing) : { status: 204, ok: true, headers: { get: () => null } }
  if (url.includes('lrclib.net')) {
    lrclibCalls.push(url); const u = new URL(url), name = u.searchParams.get('track_name')
    if (lrclibDelay[name]) await new Promise((r) => setTimeout(r, lrclibDelay[name]))
    if (lyricsFor[name] && url.includes('/api/get?')) return J({ trackName: name, artistName: name === 'Slow Song' ? 'Slowpoke' : 'Lana Del Rey', duration: 200, instrumental: false, syncedLyrics: lyricsFor[name], plainLyrics: 'x' })
    return J(null, 404)
  }
  throw new Error('unexpected fetch ' + url)
}
const realST = global.setTimeout; global.setTimeout = (f, ms, ...r) => realST(f, Math.min(ms, ms > 1000 ? ms * 0.03 : ms), ...r)  // compress poll delays
const item = (id, name, artist, extra = {}) => ({ currently_playing_type: 'track', is_playing: true, progress_ms: 6000, item: { id, type: 'track', name, duration_ms: 200000, artists: [{ name: artist }], album: { name: 'Alb', images: [{ url: 'https://i.scdn.co/x' }] } }, ...extra })
const last = () => sent.filter((s) => s[0] === 'state').map((s) => s[1]).at(-1)
const until = async (pred, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { const s = last(); if (s && pred(s)) return s; await new Promise((r) => realST(r, 10)) } throw new Error('timeout; last state: ' + JSON.stringify(last())?.slice(0, 400)) }

test('end-to-end pipeline', async (t) => {
  require('../electron/main.cjs'); await new Promise((r) => realST(r, 100))
  await t.test('detects track and attaches synced lyrics', async () => {
    playing = item('A1', 'Summertime Sadness', 'Lana Del Rey')
    const s = await until((s) => s.id === 'A1' && s.lyr?.status === 'found')
    assert.equal(s.title, 'Summertime Sadness'); assert.equal(s.album, 'Alb'); assert.equal(s.progressMs, 6000); assert.equal(s.lyr.source, 'LRCLIB'); assert.equal(s.lyrics.length, 3)
  })
  await t.test('song with no lyrics -> not found, and NO lyrics from previous song', async () => {
    playing = item('B1', 'Obscure Song', 'Nobody')
    const s = await until((s) => s.id === 'B1' && s.lyr?.status === 'none')
    assert.equal(s.lyrics, null); assert.match(s.lyr.message, /No matching/)
    for (const st of sent.filter((x) => x[0] === 'state').map((x) => x[1]).filter((x) => x.id === 'B1')) assert.equal(st.lyrics, null)
  })
  await t.test('slow lookup for C finishes after switching to D: never shown on D', async () => {
    lrclibDelay['Slow Song'] = 200; playing = item('C1', 'Slow Song', 'Slowpoke')
    await until((s) => s.id === 'C1' && s.lyr?.status === 'loading')
    playing = item('D1', 'Other Song', 'Someone'); await until((s) => s.id === 'D1' && s.lyr?.status === 'none')
    await new Promise((r) => realST(r, 300))
    for (const st of sent.filter((x) => x[0] === 'state').map((x) => x[1]).filter((x) => x.id === 'D1')) assert.equal(st.lyrics, null)
    playing = item('C1', 'Slow Song', 'Slowpoke'); const c = await until((s) => s.id === 'C1' && s.lyr?.status === 'found'); assert.equal(c.lyrics[0].text, 'slow A')
  })
  await t.test('pause and seek are reflected', async () => {
    playing = item('A1', 'Summertime Sadness', 'Lana Del Rey', { is_playing: false, progress_ms: 90000 })
    const s = await until((s) => s.id === 'A1' && s.status === 'paused'); assert.equal(s.progressMs, 90000)
    playing = item('A1', 'Summertime Sadness', 'Lana Del Rey', { progress_ms: 12000 })
    const r = await until((s) => s.status === 'playing' && s.progressMs === 12000); assert.equal(r.lyr.status, 'found')
  })
  await t.test('manual paste saved for current song, survives; invalid text rejected', async () => {
    playing = item('E1', 'Obscure Song', 'Nobody'); await until((s) => s.id === 'E1' && s.lyr?.status === 'none')
    const bad = await handlers['lyrics:paste']({}, 'no stamps here'); assert.equal(bad.ok, false); assert.match(bad.error, /No timestamps/)
    const ok = await handlers['lyrics:paste']({}, '[00:01.00]manual one\n[00:03.00]manual two'); assert.equal(ok.ok, true)
    const s = await until((s) => s.id === 'E1' && s.lyr?.source === 'local file'); assert.equal(s.lyrics[0].text, 'manual one')
    assert.ok(fs.existsSync(path.join(tmp, 'lyrics', 'Nobody - Obscure Song.lrc')))
  })
  await t.test('auto lookup off: no network, clear status', async () => {
    await handlers['settings:set']({}, { autoLookup: false }); lrclibCalls.length = 0
    playing = item('F1', 'Fresh Song', 'Newbie'); const s = await until((s) => s.id === 'F1' && s.lyr?.status === 'disabled')
    assert.equal(lrclibCalls.length, 0); assert.equal(s.lyrics, null)
    await handlers['settings:set']({}, { autoLookup: true })
  })
  await t.test('ad and nothing-playing states', async () => {
    playing = { currently_playing_type: 'ad', is_playing: true, item: null }
    const s = await until((s) => s.status === 'idle'); assert.equal(s.error, 'Ad playing'); assert.equal(s.lyr.status, 'none')
    playing = null; await until((s) => s.status === 'idle' && !s.error)
  })
  await t.test('settings are validated', async () => {
    const r = await handlers['settings:set']({}, { fontSize: 99999, color: 'javascript:alert(1)', lyricOffsetMs: -99999, mode: 'evil', clientId: '<script>' })
    assert.equal(r.fontSize, 200); assert.equal(r.lyricOffsetMs, -5000); assert.notEqual(r.color, 'javascript:alert(1)'); assert.notEqual(r.mode, 'evil'); assert.equal(r.clientId, 'abc123')
    const r2 = await handlers['settings:set']({}, { cardMode: 'hax', cardPos: 'middle', scene: '<img onerror=1>', cardOpacity: -3, sceneIntensity: 99, sceneBg: 5, introFallbackSec: 1e9, introOn: 'yes', sceneOverlay: 1, introText: 'ok' })
    assert.equal(r2.cardMode, 'glass'); assert.equal(r2.cardPos, 'tl'); assert.equal(r2.scene, 'aurora'); assert.equal(r2.cardOpacity, 0.2); assert.equal(r2.sceneIntensity, 1.5); assert.equal(r2.sceneBg, 0.95); assert.equal(r2.introFallbackSec, 60)
    assert.equal(r2.introOn, false); assert.equal(r2.sceneOverlay, false); assert.equal(r2.introText, 'ok')
    const r3 = await handlers['settings:set']({}, { cardMode: 'vinyl', cardPos: 'br', scene: 'blocks', sceneOverlay: true, introOn: true, introText: 'a\r\nb\u0007\nc\nd\ne'.padEnd(400, 'x') })
    assert.equal(r3.cardMode, 'vinyl'); assert.equal(r3.cardPos, 'br'); assert.equal(r3.scene, 'blocks'); assert.equal(r3.sceneOverlay, true); assert.equal(r3.introOn, true)
    const r4 = await handlers['settings:set']({}, { sceneColorMode: 'neon', sceneColor: 'red', sceneBgColor: 'url(x)' })
    assert.equal(r4.sceneColorMode, 'lyrics'); assert.notEqual(r4.sceneColor, 'red'); assert.notEqual(r4.sceneBgColor, 'url(x)')
    const r5 = await handlers['settings:set']({}, { sceneColorMode: 'custom', sceneColor: '#12ab34', sceneBgColor: '#000000' })
    assert.equal(r5.sceneColorMode, 'custom'); assert.equal(r5.sceneColor, '#12ab34'); assert.equal(r5.sceneBgColor, '#000000')
    assert.equal((await handlers['settings:set']({}, { sceneBgColor: '' })).sceneBgColor, '', 'empty = same colour as the scene')
    assert.equal(r3.introText.split('\n').length, 3, 'max 3 lines'); assert.ok(r3.introText.length <= 160); assert.ok(!r3.introText.includes('\u0007'), 'control characters stripped')
    const persona = await handlers['settings:set']({}, { mode: 'dual-persona', dualVoiceMode: 'duet', dualFont: 'serif', dualOutline: 99, dualSize: 0, dualX: -1, dualY: 101, dualLyricSize: 999, dualParticles: -1, dualOpacity: 0, dualGirlColor: '#f055aa', dualBoyColor: 'url(x)' })
    assert.equal(persona.mode, 'dual-persona'); assert.equal(persona.dualVoiceMode, 'duet'); assert.equal(persona.dualFont, 'serif')
    assert.equal(persona.dualOutline, 1.5); assert.equal(persona.dualSize, 0.55); assert.equal(persona.dualX, 0); assert.equal(persona.dualY, 100)
    assert.equal(persona.dualLyricSize, 88); assert.equal(persona.dualParticles, 0); assert.equal(persona.dualOpacity, 0)
    assert.equal(persona.dualGirlColor, '#f055aa'); assert.notEqual(persona.dualBoyColor, 'url(x)')
    assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8')).mode, 'dual-persona', 'mode persists locally')
  })
  await t.test('singer assignment: tags are kept, manual choices win, state carries who sings each line, bad keys are rejected', async () => {
    playing = item('G1', 'Duet Song', 'Duo'); await until((s) => s.id === 'G1' && s.lyr?.status === 'none')
    const pasted = await handlers['lyrics:paste']({}, '[00:01.00][F] pink one\n[00:03.00][M] blue one\n[00:05.00]untagged\n[00:07.00][D] together'); assert.equal(pasted.ok, true)
    let s = await until((s) => s.id === 'G1' && s.voices && s.lyr?.status === 'found')
    assert.deepEqual(s.voices.map((v) => [v.side, v.src]), [['female', 'tag'], ['male', 'tag'], ['unknown', 'none'], ['duet', 'tag']])
    assert.equal(s.lyrics[0].spk, 'female'); assert.equal(s.lyrics[2].text, 'untagged')
    const { lineKey } = require('../electron/voices.cjs')
    assert.equal((await handlers['voice:set']({}, lineKey(s.lyrics[2]), 'male')).ok, true)
    s = await until((s) => s.voices?.[2]?.src === 'manual'); assert.equal(s.voices[2].side, 'male'); assert.equal(s.voiceInfo.manual, 1)
    assert.equal((await handlers['voice:set']({}, lineKey(s.lyrics[0]), 'male')).ok, true)
    s = await until((s) => s.voices?.[0]?.src === 'manual'); assert.equal(s.voices[0].side, 'male', 'manual outranks the tag')
    assert.equal((await handlers['voice:set']({}, lineKey(s.lyrics[0]), 'auto')).ok, true)
    s = await until((s) => s.voices?.[0]?.src === 'tag'); assert.equal(s.voices[0].side, 'female')
    assert.equal((await handlers['voice:set']({}, 'bogus', 'male')).ok, false); assert.equal((await handlers['voice:set']({}, lineKey(s.lyrics[2]), 'robot')).ok, false)
    assert.equal((await handlers['voice:swap']({})).ok, true); assert.equal((await handlers['voice:reset']({}, true)).ok, true)
    s = await until((s) => s.voices?.[2]?.src === 'none'); assert.equal(s.voiceInfo.manual, 0)
  })
  await t.test('singer settings are validated', async () => {
    const r = await handlers['settings:set']({}, { dualAutoVoice: 'yes', dualVoiceMode: 'robot' }); assert.equal(r.dualAutoVoice, true); assert.equal(r.dualVoiceMode, 'duet')
    assert.equal((await handlers['settings:set']({}, { dualAutoVoice: false })).dualAutoVoice, false); await handlers['settings:set']({}, { dualAutoVoice: true, dualVoiceMode: 'auto' })
  })
  await t.test('PNG chooser validates file type and supports clearing saved custom artwork', async () => {
    assert.equal((await handlers['persona:choose-image']({}, 'unknown')).ok, false)
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l6kAAAAASUVORK5CYII=', 'base64')
    const imagePath = path.join(tmp, 'silhouette.png'); fs.writeFileSync(imagePath, png)
    selectedPng = { canceled: false, filePaths: [imagePath] }
    const selected = await handlers['persona:choose-image']({}, 'girl')
    assert.equal(selected.ok, true); assert.equal(selected.dataUrl, 'data:image/png;base64,' + png.toString('base64'))
    const saved = await handlers['settings:set']({}, { dualGirlImage: selected.dataUrl })
    assert.equal(saved.dualGirlImage, selected.dataUrl)
    assert.equal((await handlers['settings:set']({}, { dualGirlImage: '' })).dualGirlImage, '')
    selectedPng = { canceled: true, filePaths: [] }
    assert.equal((await handlers['persona:choose-image']({}, 'boy')).cancelled, true)
  })
  setTimeout = realST; process.exit && realST(() => process.exit(0), 50).unref?.()
})

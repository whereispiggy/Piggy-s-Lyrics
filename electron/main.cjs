const { app, BrowserWindow, Tray, Menu, ipcMain, shell, safeStorage, nativeImage, screen, dialog, session, desktopCapturer } = require('electron')
const { spawn } = require('child_process')
const path = require('path'), fs = require('fs'), http = require('http'), crypto = require('crypto')
const { WebSocketServer } = require('ws')
const { createLyrics, createTracker } = require('./lyrics.cjs')
const { createVoices } = require('./voices.cjs')

const WS_PORT = 8765, CB_PORT = 8888, REDIRECT = `http://127.0.0.1:${CB_PORT}/callback`
const SCOPES = 'user-read-currently-playing user-read-playback-state'
const DEFAULTS = { mode: 'minecraft', fontSize: 56, color: '#ff7a3d', glow: true, x: 50, y: 42, align: 'center',
  speed: 1, cardScale: 1, effect: 'typewriter', overlayOn: false, lowRes: false, startup: false, clientId: '', autoLookup: true, lyricOffsetMs: 0,
  beatsOn: true, beatFlash: true, beatColors: 'rainbow', beatIntensity: 0.8, beatSens: 1, cardOn: true,
  cardMode: 'glass', cardPos: 'tl', cardOpacity: 1, scene: 'aurora', sceneOverlay: false, sceneWallpaper: true, sceneIntensity: 0.8, sceneBg: 0, sceneSmooth: false, sceneColorMode: 'lyrics', sceneColor: '#7aa7ff', sceneBgColor: '', artColors: false,
  introOn: false, introText: 'Get ready…', introIdle: true, introFallbackSec: 10,
  dualGirlOn: true, dualBoyOn: true, dualGirlColor: '#ff5fb7', dualBoyColor: '#60aaff', dualOutline: 0.8, dualSize: 1, dualX: 50, dualY: 52,
  dualFont: 'sans', dualLyricSize: 42, dualLyricGlow: 0.8, dualAnimationSpeed: 1, dualParticles: 0.55, dualAudioReactive: true, dualTrail: 0.8, dualOpacity: 1,
  dualGirlImage: '', dualBoyImage: '', dualVoiceMode: 'auto', dualAutoVoice: true }
const ENUMS = { cardMode: ['glass', 'vinyl', 'pill', 'backdrop', 'bar'], cardPos: ['tl', 'tr', 'bl', 'br'], scene: ['off', 'aurora', 'spectrum', 'scatter', 'rings', 'starfield', 'blocks'],
  beatColors: ['rainbow', 'accent'], sceneColorMode: ['lyrics', 'custom', 'rainbow'], mode: ['minecraft', 'space', 'minimal', 'custom', 'dual-persona'], align: ['left', 'center', 'right'],
  dualVoiceMode: ['auto', 'female', 'male', 'duet'], dualFont: ['sans', 'serif', 'mono'],
  effect: ['typewriter', 'scatter', 'letters', 'scatter-type', 'blur', 'wave', 'glitch', 'bounce', 'random'] }
let win, overlay, tray, wss, settings = { ...DEFAULTS }, tokens = null, state = { status: 'disconnected' }, wsToken
let timer = null, backoffUntil = 0, base = { status: 'disconnected' }, curTrack = null, lyr, tracker, vc
const logs = []

const U = () => app.getPath('userData')
const jf = (n) => path.join(U(), n)
function loadEnv() { try { for (const l of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split(/\r?\n/)) { const m = l.match(/^SPOTIFY_CLIENT_ID=(.*)$/); if (m && m[1].trim() && !settings.clientId) settings.clientId = m[1].trim() } } catch {} }
function loadSettings() { try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(jf('settings.json'), 'utf8')) } } catch {} loadEnv() }
function saveSettings() { fs.writeFileSync(jf('settings.json'), JSON.stringify(settings)) }
function loadWsToken() { try { wsToken = fs.readFileSync(jf('ws-token.txt'), 'utf8').trim() } catch {} if (!wsToken) { wsToken = crypto.randomBytes(24).toString('hex'); fs.writeFileSync(jf('ws-token.txt'), wsToken) } }
function saveTokens() { if (!safeStorage.isEncryptionAvailable()) return; fs.writeFileSync(jf('tokens.bin'), safeStorage.encryptString(JSON.stringify(tokens))) }
function loadTokens() { try { tokens = JSON.parse(safeStorage.decryptString(fs.readFileSync(jf('tokens.bin')))) } catch { tokens = null } }

function clean(p) {
  const o = {}, num = (k, a, b) => { if (typeof p[k] === 'number' && isFinite(p[k])) o[k] = Math.min(b, Math.max(a, p[k])) }
  num('fontSize', 16, 200); num('lyricOffsetMs', -5000, 5000); num('x', 0, 100); num('y', 0, 100); num('speed', 0.2, 3); num('cardScale', 0.5, 2.5); num('beatIntensity', 0.1, 1); num('beatSens', 0.4, 2.5)
  num('cardOpacity', 0.2, 1); num('sceneIntensity', 0.2, 1.5); num('sceneBg', 0, 0.95); num('introFallbackSec', 0, 60)
  num('dualOutline', 0, 1.5); num('dualSize', 0.55, 1.5); num('dualX', 0, 100); num('dualY', 0, 100); num('dualLyricSize', 18, 88)
  num('dualLyricGlow', 0, 1.5); num('dualAnimationSpeed', 0.25, 2.5); num('dualParticles', 0, 1); num('dualTrail', 0, 1); num('dualOpacity', 0, 1)
  for (const [k, list] of Object.entries(ENUMS)) if (list.includes(p[k])) o[k] = p[k]
  if (typeof p.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color)) o.color = p.color
  if (typeof p.sceneColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.sceneColor)) o.sceneColor = p.sceneColor
  if (typeof p.sceneBgColor === 'string' && (p.sceneBgColor === '' || /^#[0-9a-fA-F]{6}$/.test(p.sceneBgColor))) o.sceneBgColor = p.sceneBgColor
  for (const k of ['dualGirlColor', 'dualBoyColor']) if (typeof p[k] === 'string' && /^#[0-9a-fA-F]{6}$/.test(p[k])) o[k] = p[k]
  for (const k of ['dualGirlImage', 'dualBoyImage']) if (p[k] === '' || (typeof p[k] === 'string' && p[k].length <= 2800000 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(p[k]))) o[k] = p[k]
  for (const k of ['glow', 'overlayOn', 'lowRes', 'startup', 'autoLookup', 'beatsOn', 'beatFlash', 'cardOn', 'sceneOverlay', 'sceneWallpaper', 'sceneSmooth', 'artColors', 'introOn', 'introIdle',
    'dualGirlOn', 'dualBoyOn', 'dualAudioReactive', 'dualAutoVoice']) if (typeof p[k] === 'boolean') o[k] = p[k]
  if (typeof p.clientId === 'string' && /^[0-9a-zA-Z]{0,64}$/.test(p.clientId)) o.clientId = p.clientId
  // the words shown before the lyrics start: plain text, max 3 lines / 160 characters, no control characters
  if (typeof p.introText === 'string') o.introText = p.introText.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').split('\n').slice(0, 3).join('\n').slice(0, 160)
  return o
}

const b64 = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
function connect() {
  if (!settings.clientId) throw new Error('Enter your Spotify Client ID first.')
  const verifier = b64(crypto.randomBytes(48)), challenge = b64(crypto.createHash('sha256').update(verifier).digest()), st = b64(crypto.randomBytes(16))
  return new Promise((resolve, reject) => {
    const srv = http.createServer(async (req, res) => {
      const u = new URL(req.url, REDIRECT)
      if (u.pathname !== '/callback') { res.writeHead(404).end(); return }
      const code = u.searchParams.get('code')
      if (u.searchParams.get('state') !== st || !code) { res.writeHead(400).end('Authorization failed.'); srv.close(); return reject(new Error('Authorization failed')) }
      try {
        await tokenReq({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: settings.clientId, code_verifier: verifier })
        res.end('PiggyLyrics connected. You can close this tab.'); resolve(true)
      } catch (e) { res.writeHead(500).end('Token exchange failed.'); reject(e) }
      srv.close()
    })
    srv.on('error', reject)
    srv.listen(CB_PORT, '127.0.0.1', () => {
      shell.openExternal('https://accounts.spotify.com/authorize?' + new URLSearchParams({ client_id: settings.clientId, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES, state: st, code_challenge_method: 'S256', code_challenge: challenge }))
    })
    setTimeout(() => { srv.close(); reject(new Error('Sign-in timed out')) }, 180000)
  })
}
async function tokenReq(body) {
  const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) })
  if (!r.ok) throw new Error('Spotify token error ' + r.status)
  const j = await r.json()
  tokens = { access: j.access_token, refresh: j.refresh_token || tokens?.refresh, exp: Date.now() + j.expires_in * 1000 - 30000 }
  saveTokens()
}
async function api(retry = true) {
  if (!tokens) return undefined
  if (Date.now() > tokens.exp) await tokenReq({ grant_type: 'refresh_token', refresh_token: tokens.refresh, client_id: settings.clientId })
  const r = await fetch('https://api.spotify.com/v1/me/player/currently-playing', { headers: { Authorization: 'Bearer ' + tokens.access } })
  if (r.status === 204) return null
  if (r.status === 401 && retry) { tokens.exp = 0; return api(false) }
  if (r.status === 429) { backoffUntil = Date.now() + (parseInt(r.headers.get('retry-after') || '5') * 1000); throw new Error('rate-limited') }
  if (!r.ok) throw new Error('Spotify API ' + r.status)
  return r.json()
}

function log(...a) { logs.push(new Date().toLocaleTimeString() + '  ' + a.join(' ')); if (logs.length > 80) logs.shift(); console.log('[piggylyrics]', ...a) }

// state = Spotify playback (base) + lyrics for THAT track id only (looked up from the tracker by id)
function compose() {
  const b = base
  if (!b.id) return { ...b, lyrics: null, voices: null, voiceInfo: null, lyr: { id: null, status: 'none', source: '', message: b.status === 'disconnected' ? 'Spotify not connected' : 'No song detected' } }
  const r = tracker.get(b.id)
  if (!r) return { ...b, lyrics: null, voices: null, voiceInfo: null, lyr: { id: b.id, status: 'loading', source: '', message: 'Searching for lyrics…' } }
  const found = r.status === 'found' && r.lines
  const rv = found ? vc.resolve(b.id, r.lines) : null   // who sings each line: manual > tag in the .lrc > audio analysis > neutral
  return { ...b, lyrics: found ? r.lines : null, voices: rv ? rv.voices : null, voiceInfo: rv ? rv.info : null, lyr: { id: r.id, status: r.status, source: r.source, message: r.message, matched: r.matched || '', count: r.lines ? r.lines.length : 0 } }
}
function publish() {
  state = compose()
  for (const w of [win, overlay, audioWin]) if (w && !w.isDestroyed()) w.webContents.send('state', state)
  const msg = JSON.stringify({ type: 'state', state, settings })
  wss?.clients.forEach((c) => c.authed && c.readyState === 1 && c.send(msg))
}
function push(s) { base = s; if (!s.id) curTrack = null; publish() }

async function poll() {
  clearTimeout(timer)
  let delay = 1500
  if (tokens && Date.now() >= backoffUntil) {
    try {
      const t0 = Date.now(), d = await api(), ts = Math.round((t0 + Date.now()) / 2)  // ts = mid-request, compensates network latency
      if (!d || !d.item) push({ status: 'idle', error: d?.currently_playing_type === 'ad' ? 'Ad playing' : undefined })
      else {
        const t = d.item, isTrack = t.type === 'track'
        const artists = isTrack ? (t.artists || []).map((a) => a.name) : [t.show?.name || ''].filter(Boolean)
        const track = { id: t.id || `local:${artists.join(',')}-${t.name}`, title: t.name, artists, artist: artists.join(', '), album: t.album?.name || '', durationMs: t.duration_ms }
        if (!curTrack || curTrack.id !== track.id) log('Now playing:', track.artist, '-', track.title, `[${track.album}] ${Math.round(track.durationMs / 1000)}s`)
        curTrack = track
        if (isTrack) tracker.ensure(track)
        else tracker.set(track.id, { id: track.id, status: 'none', source: '', lines: null, message: 'Not a music track', at: Date.now() })
        push({ status: d.is_playing ? 'playing' : 'paused', id: track.id, title: track.title, artist: track.artist, album: track.album, artUrl: t.album?.images?.[0]?.url || t.images?.[0]?.url || '', durationMs: track.durationMs, progressMs: d.progress_ms || 0, ts })
      }
    } catch (e) { if (e.message !== 'rate-limited') { log('Spotify error:', e.message); push({ ...base, status: 'error', error: e.message }) } delay = 5000 }
  } else if (tokens) delay = 3000
  if (base.status !== 'playing') delay = Math.max(delay, 2500)
  if (settings.lowRes) delay *= 1.5
  timer = setTimeout(poll, delay)
}

function startWs() {
  wss = new WebSocketServer({ host: '127.0.0.1', port: WS_PORT, maxPayload: 1024 })
  wss.on('connection', (c) => {
    c.authed = false
    const kill = setTimeout(() => !c.authed && c.close(4401, 'auth'), 3000)
    c.on('message', (m) => {
      try {
        const j = JSON.parse(m.toString())
        const ok = j.type === 'auth' && typeof j.token === 'string' && j.token.length === wsToken.length && crypto.timingSafeEqual(Buffer.from(j.token), Buffer.from(wsToken))
        if (ok) { c.authed = true; clearTimeout(kill); c.send(JSON.stringify({ type: 'state', state, settings })) } else c.close(4401, 'auth')
      } catch { c.close(4400) }
    })
  })
  wss.on('error', (e) => console.error('WS error', e.message))
}

const load = (w, hash) => process.env.VITE_DEV_URL ? w.loadURL(process.env.VITE_DEV_URL + hash) : w.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { hash: hash.slice(1) })
const webPrefs = { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
function createWin() {
  win = new BrowserWindow({ width: 1180, height: 800, minWidth: 980, minHeight: 640, backgroundColor: '#0b0b10', title: 'PiggyLyrics', webPreferences: webPrefs })
  win.setMenuBarVisibility(false); load(win, '#dash')
  win.on('close', (e) => { if (!app.isQuiting) { e.preventDefault(); win.hide() } })
}
function toggleOverlay(on) {
  if (on && !overlay) {
    const b = screen.getPrimaryDisplay().bounds
    overlay = new BrowserWindow({ ...b, transparent: true, frame: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, webPreferences: webPrefs })
    overlay.setAlwaysOnTop(true, 'screen-saver'); overlay.setIgnoreMouseEvents(true); load(overlay, '#overlay'); overlay.on('closed', () => (overlay = null))
    overlay.webContents.on('did-fail-load', (_e, code, desc) => log('Overlay failed to load:', code, desc))
    log('Overlay ON', JSON.stringify(b))
    overlay.webContents.on('did-finish-load', () => overlay?.webContents.send('state', state))
  } else if (!on && overlay) { overlay.close(); overlay = null; log('Overlay OFF') }
}
// ONE hidden window captures system audio (a second simultaneous loopback capture is what made it fail). It sends beat events here,
// we relay them to the overlay + dashboard. Chromium wants a user gesture for getDisplayMedia, so we nudge it with the gesture flag set.
let audioWin = null, audioStatus = { state: 'off', message: 'Beats are off', level: 0 }
function kickAudio() {
  const w = audioWin
  if (!w || w.isDestroyed()) return
  const run = () => w.webContents.executeJavaScript("window.dispatchEvent(new Event('pl-audio'))", true).catch(() => {})
  if (w.webContents.isLoading()) w.webContents.once('did-finish-load', run); else run()
}
// Native fallback: a PowerShell-hosted C# helper (electron/Loopback.cs) reads the default output device via WASAPI and streams mono float32 PCM.
let helper = null, helperWanted = false, helperRetry = null
function toAudio(ch, payload) { if (audioWin && !audioWin.isDestroyed()) audioWin.webContents.send(ch, payload) }
function stopHelper() { helperWanted = false; clearTimeout(helperRetry); if (helper) { try { helper.kill() } catch {} helper = null } }
function startHelper() {
  if (!helperWanted || helper) return
  if (process.platform !== 'win32') return toAudio('pcm-state', { state: 'error', message: 'Native audio capture needs Windows' })
  const script = path.join(U(), 'wasapi-loopback.ps1')
  try { fs.writeFileSync(script, "$src = @'\r\n" + fs.readFileSync(path.join(__dirname, 'Loopback.cs'), 'utf8').replace(/\r?\n/g, '\r\n') + "\r\n'@\r\nAdd-Type -TypeDefinition $src -Language CSharp\r\n[Loopback]::Run()\r\n", 'ascii') }
  catch (e) { return toAudio('pcm-state', { state: 'error', message: 'Could not prepare native capture: ' + e.message }) }
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  helper = p
  let head = Buffer.alloc(0), ready = false, rest = Buffer.alloc(0), err = '', done = false
  const end = (why) => {
    if (done) return; done = true
    if (helper === p) helper = null
    if (!helperWanted) return
    log('Native audio helper stopped:', why)
    toAudio('pcm-state', { state: 'error', message: 'Native capture failed: ' + why })
    clearTimeout(helperRetry); helperRetry = setTimeout(startHelper, 5000)
  }
  p.stdout.on('data', (chunk) => {
    let b = chunk
    if (!ready) {
      head = Buffer.concat([head, b]); const i = head.indexOf(10)
      if (i < 0) return
      const m = /^RATE (\d+)/.exec(head.subarray(0, i).toString('latin1'))
      if (!m) { try { p.kill() } catch {} return end('unexpected helper output') }
      ready = true; log('Native audio helper running,', m[1], 'Hz'); toAudio('pcm-state', { state: 'ready', rate: +m[1] })
      b = head.subarray(i + 1)
    }
    rest = Buffer.concat([rest, b]); const n = rest.length - (rest.length % 4)
    if (n > 0) { toAudio('pcm', new Uint8Array(rest.subarray(0, n))); rest = rest.subarray(n) }
  })
  p.stderr.on('data', (d) => { if (err.length < 600) err += d.toString() })
  p.on('error', (e) => end(e.message))
  p.on('exit', (code) => end((err.trim().split(/\r?\n/).filter(Boolean).slice(-1)[0] || '') + ` (exit ${code})`))
}
function relay(ch, payload) { for (const w of [win, overlay]) if (w && !w.isDestroyed()) w.webContents.send(ch, payload) }
const voiceWanted = () => settings.mode === 'dual-persona' && settings.dualAutoVoice && settings.dualVoiceMode === 'auto'
function syncAudioWin() {
  const want = settings.beatsOn || voiceWanted()
  if (want && !audioWin) {
    audioWin = new BrowserWindow({ width: 200, height: 100, show: false, skipTaskbar: true, webPreferences: { ...webPrefs, backgroundThrottling: false } })
    load(audioWin, '#audio'); audioWin.on('closed', () => { audioWin = null; stopHelper() })
    audioWin.webContents.on('did-finish-load', kickAudio)
    log('Audio capture window started')
  } else if (!want && audioWin) {
    stopHelper(); audioWin.close(); audioWin = null; audioStatus = { state: 'off', message: 'Beats are off', level: 0 }; relay('audio-status', audioStatus); log('Audio capture stopped')
  }
}
function applySettings() {
  app.setLoginItemSettings({ openAtLogin: settings.startup })
  toggleOverlay(settings.overlayOn)
  for (const w of [win, overlay]) if (w && !w.isDestroyed()) w.webContents.send('settings', settings)
  syncAudioWin()
  wss?.clients.forEach((c) => c.authed && c.readyState === 1 && c.send(JSON.stringify({ type: 'state', state, settings })))
}

ipcMain.handle('info', () => ({ wsPort: WS_PORT, wsToken, redirect: REDIRECT, lyricsDir: path.join(U(), 'lyrics'), connected: !!tokens, wsClients: wss ? [...wss.clients].filter((c) => c.authed && c.readyState === 1).length : 0, state }))
ipcMain.handle('settings:get', () => settings)
ipcMain.handle('settings:set', (_e, p) => { if (!p || typeof p !== 'object') return settings; const prev = settings.autoLookup; settings = { ...settings, ...clean(p) }; saveSettings(); applySettings()
  if (prev !== settings.autoLookup && curTrack) { log('Auto lookup', settings.autoLookup ? 'ON' : 'OFF'); tracker.clear(curTrack.id); tracker.ensure(curTrack); publish() }
  return settings })
ipcMain.handle('persona:choose-image', async (_e, side) => {
  if (side !== 'girl' && side !== 'boy') return { ok: false, error: 'Choose a girl or boy silhouette.' }
  const result = await dialog.showOpenDialog(win, { title: `Choose ${side} silhouette`, properties: ['openFile'], filters: [{ name: 'Transparent PNG', extensions: ['png'] }] })
  if (result.canceled || !result.filePaths?.[0]) return { ok: false, cancelled: true }
  const file = result.filePaths[0], stat = fs.statSync(file)
  if (!stat.isFile()) return { ok: false, error: 'Choose a PNG file.' }
  if (stat.size > 2 * 1024 * 1024) return { ok: false, error: 'PNG must be 2 MB or smaller.' }
  const bytes = fs.readFileSync(file)
  if (bytes.length < 45 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return { ok: false, error: 'The selected file is not a valid PNG.' }
  let offset = 8, first = true, ended = false
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset), type = bytes.toString('ascii', offset + 4, offset + 8)
    if (length > bytes.length - offset - 12 || (first && (type !== 'IHDR' || length !== 13))) break
    if (first) {
      const width = bytes.readUInt32BE(offset + 8), height = bytes.readUInt32BE(offset + 12)
      if (!width || !height || width > 2048 || height > 2048) return { ok: false, error: 'PNG dimensions must be 2048 × 2048 pixels or smaller.' }
      first = false
    }
    offset += length + 12
    if (type === 'IEND' && length === 0) { ended = true; break }
  }
  if (!ended) return { ok: false, error: 'The selected file is not a complete PNG.' }
  return { ok: true, dataUrl: 'data:image/png;base64,' + bytes.toString('base64') }
})
ipcMain.handle('spotify:connect', async () => { try { await connect(); log('Spotify connected'); push({ status: 'idle' }); poll(); return { ok: true } } catch (e) { log('Spotify connect failed:', e.message); return { ok: false, error: e.message } } })
ipcMain.handle('spotify:disconnect', () => { tokens = null; try { fs.unlinkSync(jf('tokens.bin')) } catch {} push({ status: 'disconnected' }); return true })
ipcMain.handle('lyrics:open', () => { fs.mkdirSync(path.join(U(), 'lyrics'), { recursive: true }); shell.openPath(path.join(U(), 'lyrics')) })
const wrap = (fn) => async (...a) => { try { return { ok: true, ...(await fn(...a)) } } catch (e) { log('Error:', e.message); return { ok: false, error: e.message } } }
const needTrack = () => { if (!curTrack) throw new Error('No song detected. Start playing a song in Spotify first.'); return curTrack }
const applyManual = (t, r) => { tracker.set(t.id, { ...r, id: t.id, at: Date.now() }); log('Lyrics saved for', t.artist, '-', t.title); publish() }
ipcMain.handle('lyrics:import', wrap(async () => {
  const t = needTrack()
  const r = await dialog.showOpenDialog(win, { title: `Import .lrc for "${t.title}"`, properties: ['openFile'], filters: [{ name: 'Lyrics', extensions: ['lrc', 'txt'] }] })
  if (r.canceled || !r.filePaths[0]) return { canceled: true }
  if (fs.statSync(r.filePaths[0]).size > 200000) throw new Error('File too large (max 200 KB).')
  applyManual(t, lyr.saveManual(t, fs.readFileSync(r.filePaths[0], 'utf8'))); return {}
}))
ipcMain.handle('lyrics:paste', wrap(async (_e, text) => { if (typeof text !== 'string') throw new Error('Invalid text'); const t = needTrack(); applyManual(t, lyr.saveManual(t, text)); return {} }))
ipcMain.handle('lyrics:retry', wrap(async () => { const t = needTrack(); tracker.ensure(t, true); publish(); return {} }))
ipcMain.handle('lyrics:remove', wrap(async () => { const t = needTrack(); lyr.removeSaved(t); tracker.clear(t.id); tracker.ensure(t, true); publish(); return {} }))
ipcMain.handle('beat:test', (_e, kind) => { if (kind !== 'beat' && kind !== 'drop') return false; relay('audio-event', { beat: kind === 'beat', drop: kind === 'drop', bass: 1, level: 1 }); return true })
ipcMain.handle('audio:get', () => audioStatus)
const fromAudioWin = (e) => audioWin && !audioWin.isDestroyed() && e.sender === audioWin.webContents
ipcMain.on('audio:native', (e, on) => { if (!fromAudioWin(e)) return; if (on) { helperWanted = true; startHelper() } else stopHelper() })
ipcMain.on('audio:event', (e, ev) => { if (!fromAudioWin(e) || !ev || typeof ev !== 'object') return; relay('audio-event', { beat: !!ev.beat, drop: !!ev.drop, bass: Math.min(1, Math.max(0, +ev.bass || 0)), level: Math.min(1, Math.max(0, +ev.level || 0)) }) })
// Spectrum frames (64 bytes, ~30/s) for the reactive scenes. Only relayed while a scene is selected; the overlay only gets them if it shows a scene.
ipcMain.on('audio:bins', (e, b) => {
  const persona = settings.mode === 'dual-persona' && settings.dualAudioReactive
  if (!fromAudioWin(e) || (settings.scene === 'off' && !persona) || !b || !ArrayBuffer.isView(b) || b.length < 8 || b.length > 128) return
  const u8 = new Uint8Array(b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.length) : b)
  if (win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) win.webContents.send('audio-bins', u8)
  if (overlay && !overlay.isDestroyed() && (settings.sceneOverlay || persona)) overlay.webContents.send('audio-bins', u8)
})
ipcMain.on('audio:status', (e, st) => {
  if (!fromAudioWin(e) || !st || typeof st !== 'object') return
  const next = { state: ['off', 'starting', 'on', 'error'].includes(st.state) ? st.state : 'error', message: String(st.message || '').slice(0, 300), level: Math.min(1, Math.max(0, +st.level || 0)) }
  if (next.state !== audioStatus.state || next.message !== audioStatus.message) log('Audio:', next.state, '-', next.message)
  audioStatus = next; relay('audio-status', next)
})
// ---- singer assignment (Dual Persona) ----
let voicePublish = null
const publishSoon = () => { if (!voicePublish) voicePublish = setTimeout(() => { voicePublish = null; publish() }, 80) }
const curLines = () => { const r = curTrack && tracker.get(curTrack.id); return r && r.status === 'found' && r.lines ? r : null }
// verdicts from the audio analysis (hidden audio window only; ignored unless they belong to the song that is playing and to one of its lyric lines)
ipcMain.on('voice:verdict', (e, v) => {
  if (!fromAudioWin(e) || !v || typeof v !== 'object' || !curTrack || v.id !== curTrack.id) return
  const r = curLines(); if (!r) return
  if (vc.setAudio(curTrack.id, v.key, { side: v.side, conf: v.conf }, vc.keysOf(r.lines))) publishSoon()
})
const voiceOp = (fn) => wrap(async (...a) => { const t = needTrack(); const r = curLines(); if (!r) throw new Error('This song has no synced lyrics to assign.'); fn(t, r, ...a); publish(); return {} })
ipcMain.handle('voice:set', voiceOp((t, r, _e, key, side) => { vc.setManual(t.id, key, side, vc.keysOf(r.lines)); log('Singer set:', t.title, side) }))
ipcMain.handle('voice:swap', voiceOp((t) => { log('Swapped detected voices for', t.title, vc.swap(t.id) ? '(on)' : '(off)') }))
ipcMain.handle('voice:reset', voiceOp((t, _r, _e, all) => { vc.reset(t.id, !!all); log('Forgot detected voices for', t.title, all ? '(and manual choices)' : '') }))
ipcMain.handle('logs', () => logs)
ipcMain.handle('perf', () => app.getAppMetrics().map((m) => ({ type: m.type, cpu: m.cpu.percentCPUUsage, memMB: Math.round(m.memory.workingSetSize / 1024) })))

if (!app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(() => {
  fs.mkdirSync(path.join(U(), 'lyrics'), { recursive: true })
  loadSettings(); loadWsToken(); loadTokens()
  // Answer the renderer's audio-capture request with Windows system-audio loopback (what the PC is playing). Only our own windows exist.
  session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => {
    desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      .then((src) => (src[0] ? cb({ video: src[0], audio: 'loopback' }) : cb({}))).catch(() => cb({}))
  })
  lyr = createLyrics({ dir: path.join(U(), 'lyrics'), cacheDir: path.join(U(), 'lyrics-cache'), fetchFn: (...a) => fetch(...a), log })
  tracker = createTracker({
    resolve: (t, force) => lyr.resolve(t, { auto: settings.autoLookup, skipCache: !!force }),
    onChange: (id, r) => { log('Lyrics', r.status + (r.source ? ' via ' + r.source : '') + (r.status !== 'found' ? ' — ' + r.message : '')); if (base.id === id) publish() },
  })
  vc = createVoices({ dir: path.join(U(), 'voices'), log })
  startWs(); createWin(); applySettings()
  tray = new Tray(nativeImage.createFromDataURL('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='))
  tray.setToolTip('PiggyLyrics')
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open', click: () => win.show() }, { label: 'Toggle overlay', click: () => { settings.overlayOn = !settings.overlayOn; saveSettings(); applySettings() } }, { label: 'Toggle beat flashes', click: () => { settings.beatsOn = !settings.beatsOn; saveSettings(); applySettings() } }, { label: 'Toggle now-playing card', click: () => { settings.cardOn = !settings.cardOn; saveSettings(); applySettings() } }, { label: 'Toggle reactive scene on desktop', click: () => { settings.sceneOverlay = !settings.sceneOverlay; saveSettings(); applySettings() } }, { type: 'separator' }, { label: 'Quit', click: () => { app.isQuiting = true; app.quit() } }]))
  tray.on('click', () => win.show())
  poll()
})
app.on('second-instance', () => win?.show())
app.on('before-quit', () => { app.isQuiting = true; stopHelper() })

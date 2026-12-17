'use strict'
// Lyrics resolution for PiggyLyrics. Sources, in priority order:
//   1. a .lrc the user imported/pasted/placed in the lyrics folder   ("local file")
//   2. a previous successful LRCLIB lookup cached on disk            ("LRCLIB (cached)")
//   3. LRCLIB (https://lrclib.net) public API, only if auto-lookup is on
// Nothing is ever guessed: a candidate is used only if title, artist AND duration match the playing track.
const fs = require('fs'), path = require('path')
const API = 'https://lrclib.net', UA = 'PiggyLyrics/0.1.0 (desktop lyrics overlay)', MAX_BYTES = 200000

// Speaker tags some LRC authors put in front of a line: [F] {M} (D) [female] F: M: Both: ...
// They are kept as `spk` (never guessed): the Dual Persona visualizer uses them as the most trusted source of "who sings this".
const SPK = { f: 'female', female: 'female', girl: 'female', woman: 'female', m: 'male', male: 'male', boy: 'male', man: 'male', d: 'duet', duet: 'duet', both: 'duet', all: 'duet' }
function takeSpeaker(s) {
  let m = /^\s*[\[{]\s*(female|male|duet|both|girl|boy|woman|man|all|f|m|d)\s*[\]}]\s*:?\s*/i.exec(s)
  if (!m) m = /^\s*\(\s*(female|male|duet|both|f|m|d)\s*\)\s*:?\s*/i.exec(s)
  if (!m) m = /^\s*(F|M|D|Female|Male|Duet|Both|Girl|Boy)\s*:\s+/.exec(s)   // "F: text" (case matters here so ordinary words are not mistaken for tags)
  return m ? { spk: SPK[m[1].toLowerCase()], rest: s.slice(m[0].length) } : { spk: null, rest: s }
}
// Enhanced LRC: "<00:12.50>Hello <00:13.10>world" -> [{t, text}] per word (absolute ms). Needs 2+ tags, otherwise null.
function parseWords(rest, lineT) {
  const parts = rest.split(/(<\d+:\d+(?:[.:]\d+)?>)/), stamp = (tag) => { const m = /<(\d+):(\d+)(?:[.:](\d+))?>/.exec(tag); return +m[1] * 60000 + +m[2] * 1000 + (m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) : 0) }
  const segs = []; let t = lineT, glue = false
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) { t = stamp(parts[i]); continue }
    const raw = parts[i].replace(/\[[^\]]*\]/g, ''), toks = raw.trim().split(/\s+/).filter(Boolean)
    if (toks.length) {
      // "Hel<..>lo": a fragment with no space before it continues the previous word (keeps the word's first timestamp)
      if (glue && segs.length && !/^\s/.test(raw)) { segs[segs.length - 1].toks[segs[segs.length - 1].toks.length - 1] += toks[0]; toks.shift() }
      if (toks.length) segs.push({ t, toks })
    }
    glue = toks.length > 0 || glue ? !/\s$/.test(raw) && raw.length > 0 : false
  }
  if (parts.filter((_p, i) => i % 2 === 1).length < 2) return null
  const out = []
  segs.forEach((sg, i) => {
    const next = i + 1 < segs.length ? segs[i + 1].t : null
    sg.toks.forEach((w, j) => out.push({ t: next != null ? Math.round(sg.t + ((next - sg.t) * j) / sg.toks.length) : sg.t + j * 250, text: w }))
  })
  return out.length ? out : null
}

function parseLrc(txt) {
  const lines = []; let offset = 0
  for (const raw of String(txt).split(/\r?\n/)) {
    const om = raw.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/i)
    if (om) { offset = +om[1]; continue }
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)]
    if (!stamps.length) continue
    const lead = /^\s*(?:\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+/.exec(raw)
    const body = lead ? raw.slice(lead[0].length) : raw.replace(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g, '')
    const { spk, rest } = takeSpeaker(body)
    const text = rest.replace(/\[[^\]]*\]/g, '').replace(/<\d+:\d+(?:[.:]\d+)?>/g, '').replace(/\s+/g, ' ').trim()
    const t0s = stamps.map((m) => +m[1] * 60000 + +m[2] * 1000 + (m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) : 0))
    const words = text && stamps.length === 1 ? parseWords(rest, t0s[0]) : null
    for (const t of t0s) { const l = { t, text }; if (spk && text) l.spk = spk; if (words) l.words = words.map((w) => ({ ...w })); lines.push(l) }
  }
  lines.sort((a, b) => a.t - b.t)
  if (offset) for (const l of lines) { l.t = Math.max(0, l.t - offset); if (l.words) for (const w of l.words) w.t = Math.max(0, w.t - offset) }
  return lines
}
const usable = (lines) => lines.filter((l) => l.text).length >= 2

const norm = (s) => {
  const n = String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(feat|ft)\.?\s.*$/, ' ')
    .replace(/\s+-\s+(remaster(ed)?|\d{4}\b|live|mono|stereo|single version|radio edit|deluxe|bonus).*$/, ' ')
    .replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim()
  return n || String(s || '').toLowerCase().trim()
}
function validMatch(t, c) {
  const ct = norm(c.trackName), tt = norm(t.title), ca = norm(c.artistName)
  if (!ct || !tt || !ca) return false
  const ratio = Math.min(ct.length, tt.length) / Math.max(ct.length, tt.length)
  const titleOk = ct === tt || ((ct.includes(tt) || tt.includes(ct)) && ratio >= 0.6)
  const artistOk = t.artists.some((a) => { const n = norm(a); return n && (ca === n || ca.includes(n) || n.includes(ca)) })
  const durOk = !t.durationMs || c.duration == null || Math.abs(c.duration - t.durationMs / 1000) <= 4
  return titleOk && artistOk && durOk
}
const safeName = (artist, title) => `${artist} - ${title}`.replace(/[\\/:*?"<>|]/g, '_').slice(0, 150)
const safeId = (id) => String(id).replace(/[^A-Za-z0-9]/g, '_').slice(0, 80)

function createLyrics({ dir, cacheDir, fetchFn, log = () => {} }) {
  fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(cacheDir, { recursive: true })
  const R = (status, extra = {}) => ({ status, source: '', lines: null, message: '', ...extra })
  const localNames = (t) => [...new Set([safeName(t.artist, t.title), safeName(t.artists[0] || '', t.title)])]

  async function getJson(url) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000)
    try {
      const r = await fetchFn(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ctl.signal })
      if (r.status === 404) return null
      if (!r.ok) throw new Error('LRCLIB returned HTTP ' + r.status)
      return await r.json()
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('LRCLIB request timed out')
      if (String(e.message).startsWith('LRCLIB')) throw e
      throw new Error('Could not reach LRCLIB (' + (e.cause?.code || e.message) + ')')
    } finally { clearTimeout(to) }
  }

  async function online(t) {
    const dur = t.durationMs ? Math.round(t.durationMs / 1000) : 0, a0 = t.artists[0] || t.artist
    const flags = { instr: false, plain: false }
    const pick = (cands) => {
      let best = null, bd = Infinity
      for (const c of cands) {
        if (!c || typeof c !== 'object' || !validMatch(t, c)) continue
        if (c.instrumental) { flags.instr = true; continue }
        const lines = c.syncedLyrics ? parseLrc(c.syncedLyrics) : []
        if (usable(lines)) { const d = Math.abs((c.duration || 0) - dur); if (d < bd) { bd = d; best = { c, lines } } }
        else if (c.plainLyrics) flags.plain = true
      }
      return best
    }
    const q = (o) => new URLSearchParams(o).toString()
    const tries = [
      async () => [await getJson(`${API}/api/get?` + q({ track_name: t.title, artist_name: a0, ...(t.album ? { album_name: t.album } : {}), ...(dur ? { duration: dur } : {}) }))],
      async () => t.album ? [await getJson(`${API}/api/get?` + q({ track_name: t.title, artist_name: a0, ...(dur ? { duration: dur } : {}) }))] : [],
      async () => { const r = await getJson(`${API}/api/search?` + q({ track_name: t.title, artist_name: a0 })); return Array.isArray(r) ? r : [] },
      async () => { const r = await getJson(`${API}/api/search?` + q({ q: `${norm(t.title)} ${norm(a0)}` })); return Array.isArray(r) ? r : [] },
    ]
    let hit = null
    for (const tr of tries) { hit = pick(await tr()); if (hit || flags.instr) break }
    if (hit) return R('found', { source: 'LRCLIB', lines: hit.lines, matched: `${hit.c.artistName} – ${hit.c.trackName}`, message: 'Synced lyrics from LRCLIB' })
    if (flags.instr) return R('instrumental', { message: 'Marked instrumental in LRCLIB' })
    if (flags.plain) return R('unsynced', { message: 'LRCLIB only has unsynced lyrics for this song (cannot be timed)' })
    return R('none', { message: 'No matching synced lyrics found on LRCLIB' })
  }

  async function resolve(t, { auto = true, skipCache = false } = {}) {
    if (!t.artists.length) return R('none', { message: 'No artist information for this item' })
    for (const n of localNames(t)) {
      const f = path.join(dir, n + '.lrc')
      if (!fs.existsSync(f)) continue
      const lines = parseLrc(fs.readFileSync(f, 'utf8'))
      if (usable(lines)) return R('found', { source: 'local file', lines, matched: n + '.lrc', message: 'Using your saved/imported lyrics' })
      return R('error', { message: `"${n}.lrc" has no timestamped lines like [01:23.45] text` })
    }
    const cf = path.join(cacheDir, safeId(t.id) + '.json')
    if (!skipCache) { try { const c = JSON.parse(fs.readFileSync(cf, 'utf8')); if (usable(c.lines)) return R('found', { source: 'LRCLIB (cached)', lines: c.lines, matched: c.matched, message: 'Cached from an earlier LRCLIB lookup' }) } catch {} }
    if (!auto) return R('disabled', { message: 'Automatic lookup is off. Import or paste an .lrc, or turn lookup on.' })
    log('LRCLIB lookup:', t.artist, '-', t.title)
    const r = await online(t)
    if (r.status === 'found') { try { fs.writeFileSync(cf, JSON.stringify({ matched: r.matched, lines: r.lines })) } catch {} }
    return r
  }

  function saveManual(t, text) {
    if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_BYTES) throw new Error('Lyrics text is too large (max 200 KB).')
    const lines = parseLrc(text)
    if (!usable(lines)) throw new Error('No timestamps found. Each line must look like [01:23.45] lyric text.')
    const name = safeName(t.artist, t.title)
    fs.writeFileSync(path.join(dir, name + '.lrc'), text)
    return R('found', { source: 'local file', lines, matched: name + '.lrc', message: 'Saved. Will be reused next time this song plays.' })
  }
  function removeSaved(t) {
    for (const n of localNames(t)) try { fs.unlinkSync(path.join(dir, n + '.lrc')) } catch {}
    try { fs.unlinkSync(path.join(cacheDir, safeId(t.id) + '.json')) } catch {}
  }
  return { resolve, saveManual, removeSaved }
}

// Per-track lyric state with race protection: results are stored by track id, and the UI only ever reads
// the entry for the track that is currently playing, so a slow lookup for song A can never show during song B.
function createTracker({ resolve, onChange, retryMs = 30000, max = 60 }) {
  const m = new Map()
  const set = (id, r) => { m.delete(id); m.set(id, r); while (m.size > max) m.delete(m.keys().next().value) }
  function ensure(track, force = false) {
    const cur = m.get(track.id)
    if (cur) { if (cur.status === 'loading') return; if (!force && !(cur.status === 'error' && Date.now() - cur.at > retryMs)) return }
    set(track.id, { id: track.id, status: 'loading', source: '', lines: null, message: 'Searching for lyrics…', at: Date.now() })
    Promise.resolve().then(() => resolve(track, force))
      .then((r) => ({ ...r, id: track.id, at: Date.now() }))
      .catch((e) => ({ id: track.id, status: 'error', source: '', lines: null, message: e.message, at: Date.now() }))
      .then((r) => { set(track.id, r); onChange(track.id, r) })
  }
  return { ensure, get: (id) => m.get(id), set, clear: (id) => m.delete(id) }
}
module.exports = { parseLrc, norm, validMatch, safeName, createLyrics, createTracker }

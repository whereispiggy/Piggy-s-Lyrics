'use strict'
// Who sings which lyric line (Dual Persona). One record per Spotify track, kept in userData/voices/<track>.json.
// Priority for every line:   manual (dashboard)  >  speaker tag in the .lrc ([F] [M] [D])  >  audio analysis  >  nothing (neutral, centre)
// Nothing is ever inferred from lyric order or by alternating singers, and Spotify does not provide vocalist gender, so "nothing" is a valid answer.
const fs = require('fs'), path = require('path')

const SIDES = ['female', 'male', 'duet', 'unknown']
const safeId = (id) => String(id).replace(/[^A-Za-z0-9]/g, '_').slice(0, 80)

/** Same algorithm as lineKey() in src/timing.ts (a test keeps them identical). */
function lineKey(l) {
  let h = 0x811c9dc5
  const s = l.text || ''
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return Math.round(l.t) + ':' + h.toString(36)
}
const keysOf = new WeakMap()
const keys = (lines) => { let k = keysOf.get(lines); if (!k) { k = lines.map(lineKey); keysOf.set(lines, k) } return k }

function createVoices({ dir, log = () => {}, keep = 300 }) {
  fs.mkdirSync(dir, { recursive: true })
  const mem = new Map(), timers = new Map()
  const file = (id) => path.join(dir, safeId(id) + '.json')
  try {   // keep the folder small: drop the oldest records
    const all = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t)
    for (const x of all.slice(keep)) fs.unlinkSync(path.join(dir, x.f))
  } catch {}
  const blank = () => ({ audio: {}, manual: {}, swap: false })
  function rec(id) {
    let r = mem.get(id)
    if (r) return r
    r = blank()
    try {
      const j = JSON.parse(fs.readFileSync(file(id), 'utf8'))
      if (j && typeof j === 'object') {
        for (const [k, v] of Object.entries(j.audio || {})) if (v && SIDES.includes(v.side)) r.audio[k] = { side: v.side, conf: Math.min(1, Math.max(0, +v.conf || 0)) }
        for (const [k, v] of Object.entries(j.manual || {})) if (SIDES.includes(v)) r.manual[k] = v
        r.swap = j.swap === true
      }
    } catch {}
    mem.set(id, r)
    if (mem.size > 40) mem.delete(mem.keys().next().value)
    return r
  }
  function save(id) {   // debounced: audio verdicts arrive in bursts
    clearTimeout(timers.get(id))
    const t = setTimeout(() => { timers.delete(id); try { fs.writeFileSync(file(id), JSON.stringify(rec(id))) } catch (e) { log('Could not save voices:', e.message) } }, 400)
    if (t.unref) t.unref()
    timers.set(id, t)
  }
  const flip = (s) => (s === 'female' ? 'male' : s === 'male' ? 'female' : s)

  return {
    /** Returns [{ side, conf, src }] for every lyric line (+ counts for the dashboard). */
    resolve(id, lines) {
      const r = rec(id), ks = keys(lines), voices = [], info = { total: 0, tagged: 0, manual: 0, audio: 0, neutral: 0, swapped: r.swap }
      lines.forEach((l, i) => {
        if (!l.text) { voices.push({ side: 'unknown', conf: 0, src: 'none' }); return }
        info.total++
        const m = r.manual[ks[i]], a = r.audio[ks[i]]
        let v
        if (m) { v = { side: m, conf: 1, src: 'manual' }; info.manual++ }
        else if (l.spk === 'female' || l.spk === 'male' || l.spk === 'duet') { v = { side: l.spk, conf: 1, src: 'tag' }; info.tagged++ }
        else if (a && a.side !== 'unknown') { v = { side: r.swap ? flip(a.side) : a.side, conf: a.conf, src: 'audio' }; info.audio++ }
        else v = { side: 'unknown', conf: 0, src: 'none' }
        if (v.side === 'unknown') info.neutral++
        voices.push(v)
      })
      return { voices, info }
    },
    /** A verdict from the audio window. `valid` = keys of the song's current lyric lines (anything else is dropped). */
    setAudio(id, key, v, valid) {
      if (typeof key !== 'string' || !v || !SIDES.includes(v.side) || !valid.has(key)) return false
      const r = rec(id), cur = r.audio[key], conf = Math.min(1, Math.max(0, +v.conf || 0))
      if (cur && cur.side === v.side && Math.abs(cur.conf - conf) < 0.02) return false
      if (Object.keys(r.audio).length > 1500 && !cur) return false
      r.audio[key] = { side: v.side, conf: Math.round(conf * 100) / 100 }; save(id); return true
    },
    /** side: 'female' | 'male' | 'duet' | 'unknown' (= force neutral) | 'auto' (= clear the manual choice) */
    setManual(id, key, side, valid) {
      if (typeof key !== 'string' || !valid.has(key)) throw new Error('That lyric line is no longer part of this song.')
      const r = rec(id)
      if (side === 'auto') delete r.manual[key]
      else if (SIDES.includes(side)) r.manual[key] = side
      else throw new Error('Unknown singer choice.')
      save(id)
    },
    swap(id) { const r = rec(id); r.swap = !r.swap; save(id); return r.swap },
    /** Forget what the audio analysis learned (and optionally the manual choices) for this song. */
    reset(id, all) { const r = rec(id); r.audio = {}; r.swap = false; if (all) r.manual = {}; save(id) },
    keysOf: (lines) => new Set(keys(lines)),
    labels(id) { return { ...rec(id).manual } },
  }
}
module.exports = { createVoices, lineKey, SIDES }

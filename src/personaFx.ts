// Dual Persona lyric engine: lyrics physically flow out of each character, light up word by word, glow, leave trails and react to the beat.
// One 2D canvas. Every lyric line is rendered ONCE into two cached textures (dim + lit/glowing); a frame is only a few drawImage calls,
// so CPU/GPU cost stays low. When nothing is on screen the loop does no drawing at all.
// Import-free except ./timing (this file is not part of the Wallpaper Engine page).
import { lineEnd, lineKey, wordSpans } from './timing'
import type { TLine, WordSpan } from './timing'

export type VoiceSide = 'female' | 'male' | 'duet' | 'unknown'
export type LineVoice = { side: VoiceSide; conf: number; src: string }
export type FxInput = { lines: TLine[]; voices: (LineVoice | null)[] | null; prog: number; playing: boolean; ok: boolean }
export type FxCfg = {
  girlColor: string; boyColor: string; girlOn: boolean; boyOn: boolean
  lyricSize: number; glow: number; speed: number; trail: number; particles: number; fontFamily: string; lowRes: boolean
  x: number; y: number; size: number            // composition placement (percent) and character scale
  forced: VoiceSide | null                         // user forced every line to one voice
  autoVoice: boolean                               // audio analysis is running: wait briefly for a verdict before showing a line
}
export type Lane = 'g' | 'b' | 'c'
export type Geo = { W: number; H: number; girl: { x: number; y: number }; boy: { x: number; y: number }; lanes: Record<Lane, { l: number; r: number; top: number; bottom: number; anchor: number }> }

/** Where the characters' mouths are and where each lane of lyrics lives (screen px). */
export function geometry(W: number, H: number, c: Pick<FxCfg, 'x' | 'y' | 'size'>): Geo {
  const cw = Math.min(W * 0.96, H * 1.5), ch = cw * 0.56, cx = (W * c.x) / 100, cy = (H * c.y) / 100, S = c.size * 0.82
  const artW = Math.min(cw, ch * 0.9 * 1.5) * S, artH = artW / 1.5, left = cx - artW / 2, top = cy - artH / 2
  const girl = { x: left + 0.37 * artW, y: top + 0.33 * artH }, boy = { x: left + 0.64 * artW, y: top + 0.31 * artH }
  const gap = 0.04 * W, edge = 0.03 * W
  const gr = Math.max(edge + 0.2 * W, Math.min(girl.x - gap, 0.5 * W - 0.02 * W)), bl = Math.min(W - edge - 0.2 * W, Math.max(boy.x + gap, 0.5 * W + 0.02 * W))
  const sideTop = 0.19 * H, sideBottom = Math.min(0.8 * H, Math.max(girl.y + 0.22 * H, 0.45 * H))
  const sideAnchor = Math.min(sideBottom, Math.max(sideTop + 0.2 * H, girl.y + 0.035 * H))   // newest line's bottom sits just under the mouth: it flows out sideways, older lines rise above it
  return {
    W, H, girl, boy,
    lanes: {
      g: { l: edge, r: gr, top: sideTop, bottom: sideBottom, anchor: sideAnchor },
      b: { l: bl, r: W - edge, top: sideTop, bottom: sideBottom, anchor: sideAnchor },
      c: { l: 0.25 * W, r: 0.75 * W, top: 0.025 * H, bottom: 0.17 * H, anchor: 0.17 * H },
    },
  }
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ease = (t: number) => 1 - Math.pow(1 - clamp(t), 3)
const hex = (h: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); const n = m ? parseInt(m[1], 16) : 0xffffff; return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const mixC = (h: string, to: number, k: number) => { const [r, g, b] = hex(h); return `rgb(${Math.round(r + (to - r) * k)},${Math.round(g + (to - g) * k)},${Math.round(b + (to - b) * k)})` }
const rgba = (h: string, a: number) => { const [r, g, b] = hex(h); return `rgba(${r},${g},${b},${a})` }
const NEUTRAL = '#e8e4ff'

type Row = { words: { text: string; x: number; w: number; span: WordSpan }[]; x: number; w: number; y: number }
type Inst = {
  key: string; lane: Lane; duet: boolean; color: string; text: string
  rows: Row[]; bw: number; bh: number; pad: number; fs: number
  start: number; end: number; born: number; outAt: number
  x: number; y: number; tx: number; ty: number; alpha: number; sc: number
  dim: any; lit: any; flowDone: boolean
}

export function createPersonaFx(canvas: any, opts: { makeCanvas?: (w: number, h: number) => any } = {}) {
  const ctx = canvas.getContext('2d')
  const mk = opts.makeCanvas || ((w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c })
  let W = 0, H = 0, dpr = 1, geo: Geo | null = null, cfgSig = ''
  const inst: Inst[] = []
  const done = new Set<string>()             // lines already shown (or skipped) in the current play-through
  let lastProg = -1, lastNow = 0, linesSig = '', ends: number[] = [], keys: string[] = []
  let energy = 0, beat = 0, level = { g: 0, b: 0 }
  let idle = false
  const measureCtx = mk(4, 4).getContext('2d')
  // ---- particles
  const MAXP = 220
  const px = new Float32Array(MAXP), py = new Float32Array(MAXP), pvx = new Float32Array(MAXP), pvy = new Float32Array(MAXP), pl = new Float32Array(MAXP), pm = new Float32Array(MAXP), ps = new Float32Array(MAXP), pc = new Uint8Array(MAXP)
  let pn = 0, emitAcc = 0
  const sprites: Record<string, any> = {}
  const sprite = (col: string) => {
    let s = sprites[col]
    if (s) return s
    s = mk(32, 32); const g = s.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16)
    gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(0.35, rgba(col, 0.45)); gr.addColorStop(1, rgba(col, 0))
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32); sprites[col] = s
    return s
  }
  function spawnP(x: number, y: number, dir: number, c: number, speed = 1) {
    if (pn >= MAXP) return
    const i = pn++, a = (Math.random() - 0.5) * 1.1
    px[i] = x; py[i] = y; pvx[i] = Math.cos(a) * dir * (30 + Math.random() * 70) * speed; pvy[i] = Math.sin(a) * 40 - 12 - Math.random() * 25
    pm[i] = pl[i] = 0.9 + Math.random() * 1.4; ps[i] = 0.5 + Math.random() * 1.1; pc[i] = c
  }

  function layout(line: TLine, i: number, lane: Lane, duet: boolean, color: string, cfg: FxCfg): Inst | null {
    if (!geo) return null
    const L = geo.lanes[lane], laneW = Math.max(120, L.r - L.l), k = H / 1080
    let fs = Math.max(12, cfg.lyricSize * k) * (lane === 'c' ? 0.9 : 1)
    const text = (line.text || '').trim()
    if (!text) return null
    const span = wordSpans(line, ends[i]), g = measureCtx
    const build = (size: number) => {
      g.font = `700 ${size}px ${cfg.fontFamily}`
      const sp = size * 0.28, ws = span.map((s) => ({ text: s.text, w: g.measureText(s.text).width, span: s }))
      const rows: Row[] = []
      let cur: Row | null = null
      for (const w of ws) {
        if (!cur || cur.w + sp + w.w > laneW - size * 0.4) { cur = { words: [], x: 0, w: 0, y: 0 }; rows.push(cur) }
        cur.words.push({ text: w.text, x: cur.w ? cur.w + sp : 0, w: w.w, span: w.span }); cur.w = cur.w ? cur.w + sp + w.w : w.w
      }
      return rows
    }
    let rows = build(fs)
    while (rows.length > 3 && fs > cfg.lyricSize * k * 0.55) { fs *= 0.9; rows = build(fs) }
    if (rows.length > 1) {   // balance: narrowest width that keeps the same number of rows
      let lo = Math.max(...rows.map((r) => Math.max(...r.words.map((w) => w.w)))), hi = Math.max(...rows.map((r) => r.w)), n = rows.length
      const old = laneW
      for (let it = 0; it < 6 && hi - lo > 4; it++) {
        const mid = (lo + hi) / 2; const test = ((laneW2) => { let c = 0, w = 0; const sp = fs * 0.28; for (const r of rows) for (const x of r.words) { if (w && w + sp + x.w > laneW2) { c++; w = x.w } else w = w ? w + sp + x.w : x.w } return c + 1 })(mid)
        if (test <= n) hi = mid; else lo = mid
      }
      void old
      const maxW = hi + fs * 0.1, sp = fs * 0.28, flat = rows.flatMap((r) => r.words)
      rows = []; let cur: Row | null = null
      for (const w of flat) { if (!cur || cur.w + sp + w.w > maxW) { cur = { words: [], x: 0, w: 0, y: 0 }; rows.push(cur) } w.x = cur.w ? cur.w + sp : 0; cur.words.push(w); cur.w = cur.w ? cur.w + sp + w.w : w.w }
    }
    const lh = fs * 1.2, bw = Math.max(...rows.map((r) => r.w)), bh = rows.length * lh, pad = Math.ceil(fs * 0.9)
    rows.forEach((r, ri) => { r.y = lh * (ri + 0.5); r.x = lane === 'g' ? bw - r.w : lane === 'b' ? 0 : (bw - r.w) / 2 })
    const tex = (lit: boolean) => {
      const c = mk(Math.ceil((bw + pad * 2) * dpr), Math.ceil((bh + pad * 2) * dpr)), t = c.getContext('2d')
      t.scale(dpr, dpr); t.font = `700 ${fs}px ${cfg.fontFamily}`; t.textBaseline = 'middle'; t.textAlign = 'left'
      if ('letterSpacing' in t) t.letterSpacing = `${(fs * 0.012).toFixed(2)}px`
      const grad = duet ? (() => { const gr = t.createLinearGradient(pad, 0, pad + bw, 0); gr.addColorStop(0, cfg.girlColor); gr.addColorStop(1, cfg.boyColor); return gr })() : null
      const paint = (fill: any, shadow: string, blur: number) => { t.fillStyle = fill; t.shadowColor = shadow; t.shadowBlur = blur; for (const r of rows) for (const w of r.words) t.fillText(w.text, pad + r.x + w.x, pad + r.y) }
      const gl = cfg.glow
      if (!lit) { t.globalAlpha = 0.5; paint(duet ? (grad as any) : mixC(color, 255, 0.3), 'rgba(0,0,0,.7)', fs * 0.2); t.globalAlpha = 1 }
      else {
        if (gl > 0.02) { t.globalAlpha = clamp(0.75 * gl, 0, 1); paint(duet ? (grad as any) : color, duet ? mixC(cfg.girlColor, 128, 0.2) : color, fs * 1.0 * gl); paint(duet ? (grad as any) : color, duet ? mixC(cfg.girlColor, 128, 0.2) : color, fs * 0.6 * gl); t.globalAlpha = clamp(0.9 * gl, 0, 1); paint(duet ? (grad as any) : color, duet ? mixC(cfg.boyColor, 128, 0.2) : color, fs * 0.32 * gl); t.globalAlpha = 1 }
        paint(duet ? (grad as any) : mixC(color, 255, 0.5), 'rgba(0,0,0,0)', 0)
      }
      return c
    }
    return { key: keys[i], lane, duet, color, text, rows, bw, bh, pad, fs, start: line.t, end: ends[i], born: 0, outAt: -1, x: 0, y: 0, tx: 0, ty: 0, alpha: 0, sc: 1, dim: tex(false), lit: tex(true), flowDone: false }
  }
  const free = (it: Inst) => { for (const c of [it.dim, it.lit]) { try { c.width = 0; c.height = 0 } catch { /* ignore */ } } }

  function resize(w: number, h: number, ratio: number) {
    if (w === W && h === H && ratio === dpr) return
    W = w; H = h; dpr = ratio; canvas.width = Math.max(1, Math.round(w * ratio)); canvas.height = Math.max(1, Math.round(h * ratio))
    clear(); geo = null
  }
  function clear() { for (const it of inst) free(it); inst.length = 0; done.clear(); pn = 0 }

  function effective(i: number, inp: FxInput, cfg: FxCfg, prog: number, lineT: number): { side: VoiceSide } | null {
    if (cfg.forced) return { side: cfg.forced }
    const v = inp.voices && inp.voices[i]
    if (v && v.src !== 'none') return { side: v.side }
    if (cfg.autoVoice && inp.playing && prog < lineT + 1100) return null   // the audio analysis may still deliver a verdict: wait, then fall back to neutral
    return { side: 'unknown' }
  }

  function frame(now: number, inp: FxInput, cfg: FxCfg) {
    if (!W || !H) return
    const dt = clamp((now - (lastNow || now)) / 1000, 0, 0.1); lastNow = now
    const sig = `${cfg.x}|${cfg.y}|${cfg.size}|${cfg.lyricSize}|${cfg.fontFamily}|${cfg.glow}|${cfg.girlColor}|${cfg.boyColor}`
    if (!geo || sig !== cfgSig) { if (cfgSig && sig !== cfgSig) { for (const it of inst) free(it); inst.length = 0; done.clear() } cfgSig = sig; geo = geometry(W, H, cfg) }
    const lsig = inp.lines.length + ':' + (inp.lines[0] ? inp.lines[0].t : 0) + ':' + (inp.lines.length ? inp.lines[inp.lines.length - 1].t : 0)
    if (lsig !== linesSig) { linesSig = lsig; clear(); ends = inp.lines.map((_l, i) => lineEnd(inp.lines, i)); keys = inp.lines.map(lineKey) }
    const prog = inp.prog, jump = lastProg >= 0 && Math.abs(prog - lastProg) > 1800 + (inp.playing ? dt * 1000 : 0)
    if (jump) { for (const it of inst) if (it.outAt < 0) it.outAt = now - 600; done.clear() }   // seek: old lines leave quickly, the new position is picked up below
    lastProg = prog
    const sp = Math.max(0.25, cfg.speed), flowMs = 950 / sp
    // ---- spawn
    if (inp.ok && !jump) {
      for (let i = 0; i < inp.lines.length; i++) {
        const l = inp.lines[i]
        if (l.t - 140 > prog) break
        if (!l.text || !l.text.trim() || prog > ends[i] || done.has(keys[i])) continue
        const e = effective(i, inp, cfg, prog, l.t)
        if (!e) continue
        done.add(keys[i])
        let lane: Lane = e.side === 'female' ? 'g' : e.side === 'male' ? 'b' : 'c'
        const duet = e.side === 'duet'
        if (lane === 'g' && !cfg.girlOn) lane = 'c'
        if (lane === 'b' && !cfg.boyOn) lane = 'c'
        const color = duet ? cfg.girlColor : lane === 'g' ? cfg.girlColor : lane === 'b' ? cfg.boyColor : NEUTRAL
        const it = layout(l, i, lane, duet, color, cfg)
        if (!it) continue
        const em = lane === 'b' ? geo.boy : lane === 'g' ? geo.girl : { x: (geo.girl.x + geo.boy.x) / 2, y: (geo.girl.y + geo.boy.y) / 2 }
        it.born = now; it.x = em.x; it.y = em.y; it.sc = 0.55; inst.push(it)
      }
    }
    // ---- lifecycle + stacking per lane
    for (const it of inst) if (it.outAt < 0 && inp.ok && prog > it.end + 260) it.outAt = now
    const lanes: Lane[] = ['g', 'b', 'c']
    for (const ln of lanes) {
      const L = geo.lanes[ln], list = inst.filter((it) => it.lane === ln).sort((a, b) => a.born - b.born)
      const live = list.filter((it) => it.outAt < 0)
      while (live.length > 3) { const o = live.shift() as Inst; o.outAt = now }
      // a line that has finished being sung makes room as soon as a newer line arrives in the same lane
      for (let k = 0; k < live.length - 1; k++) if (prog > live[k].end - 220) live[k].outAt = now
      let top = L.anchor
      for (let k = list.length - 1; k >= 0; k--) {
        const it = list[k], h = it.bh
        it.ty = top - h / 2; top -= h + it.fs * 0.35
        it.tx = ln === 'g' ? L.r - it.bw / 2 : ln === 'b' ? L.l + it.bw / 2 : (L.l + L.r) / 2
        if (it.ty - h / 2 < L.top - h * 0.1 && it.outAt < 0 && k < list.length - 1) it.outAt = now
      }
    }
    // ---- animate
    const energyK = clamp(energy)
    const wantAny = inst.length > 0 || pn > 0 || energy > 0.02 || beat > 0.02 || level.g > 0.02 || level.b > 0.02
    energy *= Math.pow(0.9, dt * 30); beat *= Math.pow(0.88, dt * 30)
    const tgt = { g: 0, b: 0 }
    for (const it of inst) {
      const age = now - it.born, f = ease(age / flowMs), outT = it.outAt >= 0 ? clamp((now - it.outAt) / (620 / sp)) : 0
      const em = it.lane === 'b' ? geo.boy : it.lane === 'g' ? geo.girl : { x: (geo.girl.x + geo.boy.x) / 2, y: (geo.girl.y + geo.boy.y) / 2 }
      const dir = it.lane === 'g' ? -1 : it.lane === 'b' ? 1 : 0
      if (!it.flowDone) {
        // curved path: out of the character's mouth, arcing up and outward, then settling into its slot
        const u = f, ox = it.tx - em.x, oy = it.ty - em.y
        it.x = em.x + ox * u + dir * Math.sin(u * Math.PI) * W * 0.012; it.y = em.y + oy * u - Math.sin(u * Math.PI) * H * 0.012
        if (age >= flowMs) it.flowDone = true
      } else { const kx = 1 - Math.exp(-dt * 9); it.x += (it.tx - it.x) * kx; it.y += (it.ty - it.y) * (1 - Math.exp(-dt * (it.outAt >= 0 ? 18 : 8))) }
      it.sc = 0.62 + 0.38 * f + beat * 0.012
      const fadeIn = ease((age - 200) / (480 / sp)), top = geo.lanes[it.lane].top
      it.alpha = fadeIn * (1 - outT) * (it.ty - it.bh / 2 < top ? clamp(1 - (top - (it.ty - it.bh / 2)) / (it.bh * 0.8)) : 1)
      if (it.outAt >= 0) { it.y -= outT * H * 0.012; it.x += dir * outT * W * 0.006 }
      if (it.outAt < 0 && inp.playing) { if (it.lane === 'g') tgt.g = 1; else if (it.lane === 'b') tgt.b = 1; else { tgt.g = Math.max(tgt.g, it.duet ? 1 : 0.35); tgt.b = Math.max(tgt.b, it.duet ? 1 : 0.35) } }
    }
    for (let i = inst.length - 1; i >= 0; i--) if (inst[i].outAt >= 0 && now - inst[i].outAt > 620 / sp) { free(inst[i]); inst.splice(i, 1) }
    level.g += (tgt.g - level.g) * (1 - Math.exp(-dt * 5)); level.b += (tgt.b - level.b) * (1 - Math.exp(-dt * 5))
    // ---- particles: ambient stream from whoever is singing + short bursts on beats
    const pf = cfg.particles * (cfg.lowRes ? 0.5 : 1)
    if (pf > 0.01) {
      emitAcc += dt * (4 + 34 * pf) * (0.6 + energyK * 1.6)
      while (emitAcc >= 1) { emitAcc -= 1; if (level.g > 0.1 && Math.random() < level.g) spawnP(geo.girl.x, geo.girl.y, -1, 0, 1 + energyK); if (level.b > 0.1 && Math.random() < level.b) spawnP(geo.boy.x, geo.boy.y, 1, 1, 1 + energyK) }
      for (const it of inst) if (!it.flowDone && it.outAt < 0 && Math.random() < pf * 0.9) spawnP(it.x, it.y, it.lane === 'g' ? -1 : it.lane === 'b' ? 1 : (Math.random() < 0.5 ? -1 : 1), it.lane === 'b' ? 1 : 0, 0.7)
    }
    for (let i = pn - 1; i >= 0; i--) {
      pl[i] -= dt
      if (pl[i] <= 0) { pn--; px[i] = px[pn]; py[i] = py[pn]; pvx[i] = pvx[pn]; pvy[i] = pvy[pn]; pl[i] = pl[pn]; pm[i] = pm[pn]; ps[i] = ps[pn]; pc[i] = pc[pn]; continue }
      px[i] += pvx[i] * dt; py[i] += pvy[i] * dt; pvx[i] *= 1 - dt * 0.6; pvy[i] -= dt * 6
    }
    if (!wantAny && !idle) { ctx.clearRect(0, 0, W, H); idle = true; return }
    if (!wantAny) return
    idle = false

    // ---- draw
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)
    ctx.globalCompositeOperation = 'lighter'
    const aura = (e: { x: number; y: number }, col: string, lv: number) => {
      const a = lv * 0.34 + energyK * 0.1 * (lv + 0.3) + beat * 0.12 * lv
      if (a < 0.01) return
      const r = W * (0.075 + lv * 0.03 + beat * 0.012); ctx.globalAlpha = clamp(a); ctx.drawImage(sprite(col), e.x - r, e.y - r, r * 2, r * 2)
    }
    if (cfg.girlOn) aura(geo.girl, cfg.girlColor, level.g)
    if (cfg.boyOn) aura(geo.boy, cfg.boyColor, level.b)
    // flowing light ribbons from each singing character to the lyrics lane
    if (cfg.trail > 0.02) {
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.2, H / 560)
      const rib = (e: { x: number; y: number }, L: Geo['lanes'][Lane], dir: number, col: string, lv: number) => {
        if (lv < 0.05) return
        const ex = dir < 0 ? L.r : L.l, ey = L.anchor - H * 0.03
        ctx.strokeStyle = rgba(col, 1); ctx.globalAlpha = clamp(cfg.trail * lv * (0.22 + energyK * 0.3 + beat * 0.2))
        ctx.setLineDash([3, 13]); ctx.lineDashOffset = (-now * 0.03 * sp * (dir < 0 ? -1 : 1)) % 16
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.quadraticCurveTo((e.x + ex) / 2, Math.min(e.y, ey) - H * 0.05, ex, ey); ctx.stroke()
      }
      if (cfg.girlOn) rib(geo.girl, geo.lanes.g, -1, cfg.girlColor, level.g)
      if (cfg.boyOn) rib(geo.boy, geo.lanes.b, 1, cfg.boyColor, level.b)
      ctx.setLineDash([])
    }
    // particles
    for (let i = 0; i < pn; i++) {
      const a = clamp(pl[i] / pm[i]) * (0.35 + energyK * 0.4), r = (3.5 + ps[i] * 5) * (H / 1080) * (1 + beat * 0.5)
      ctx.globalAlpha = a * clamp(cfg.particles * 1.4 + 0.2); ctx.drawImage(sprite(pc[i] ? cfg.boyColor : cfg.girlColor), px[i] - r, py[i] - r, r * 2, r * 2)
    }
    ctx.globalCompositeOperation = 'source-over'
    // lyrics
    for (const it of inst) {
      if (it.alpha < 0.01) continue
      const dw = it.bw + it.pad * 2, dh = it.bh + it.pad * 2, s = it.sc
      const draw = (img: any, a: number, ox = 0, oy = 0, sc = s) => { ctx.globalAlpha = clamp(a); ctx.drawImage(img, it.x + ox - (dw * sc) / 2, it.y + oy - (dh * sc) / 2, dw * sc, dh * sc) }
      if (!it.flowDone && cfg.trail > 0.02) {   // motion ghosts: the line leaves a fading glow behind it while it flows out of the character
        const dir = it.lane === 'g' ? 1 : it.lane === 'b' ? -1 : 0, em = it.lane === 'b' ? geo.boy : it.lane === 'g' ? geo.girl : { x: it.x, y: it.y }
        for (let g = 4; g >= 1; g--) { const k = g * 0.045; draw(it.lit, it.alpha * cfg.trail * 0.2 * (1 - g / 5), dir * W * 0.02 * g * (1 - ease((now - it.born) / flowMs)) + (em.x - it.x) * 0 , g * 2, s * (1 - k * 0.3)) }
      }
      draw(it.dim, it.alpha * 0.9)
      // progressive highlight: each word fills left->right between its own start and end times
      const x0 = it.x - (dw * s) / 2, y0 = it.y - (dh * s) / 2
      for (let r = 0; r < it.rows.length; r++) {
        const row = it.rows[r]
        let lit = 0, edge = -1
        for (const w of row.words) {
          const p = clamp((prog - w.span.start) / Math.max(60, w.span.end - w.span.start))
          if (p >= 1) lit = w.x + w.w; else if (p > 0) { lit = w.x + w.w * p; edge = lit; break } else break
        }
        if (lit <= 0) continue
        const rx = (it.pad + row.x) * s, ry = (it.pad + r * (it.bh / it.rows.length)) * s, rh = (it.bh / it.rows.length) * s
        ctx.save(); ctx.beginPath(); ctx.rect(x0 + rx - it.pad * s * 0.6, y0 + ry - it.pad * s * 0.45, (lit + it.pad * 0.6) * s + (it.pad * 0.0), rh + it.pad * s * 0.9); ctx.clip()
        ctx.globalAlpha = clamp(it.alpha); ctx.drawImage(it.lit, x0, y0, dw * s, dh * s); ctx.restore()
        if (edge >= 0) { ctx.globalCompositeOperation = 'lighter'; const R = it.fs * 0.9 * s; ctx.globalAlpha = clamp(it.alpha * (0.5 + beat * 0.4)); ctx.drawImage(sprite(it.duet ? cfg.boyColor : it.color), x0 + rx + edge * s - R, y0 + ry + rh / 2 - R, R * 2, R * 2); ctx.globalCompositeOperation = 'source-over' }
      }
    }
    ctx.globalAlpha = 1
  }

  return {
    resize, frame, clear,
    /** beat/drop from the audio window */
    beat(bass: number, drop: boolean) { beat = Math.max(beat, drop ? 1 : clamp(bass || 0.6)); if (geo && pn < MAXP - 10) for (let i = 0; i < (drop ? 14 : 5); i++) { if (level.g > 0.1) spawnP(geo.girl.x, geo.girl.y, -1, 0, 1.6); if (level.b > 0.1) spawnP(geo.boy.x, geo.boy.y, 1, 1, 1.6) } },
    energy(e: number) { energy = Math.max(energy * 0.5, clamp(e)) },
    destroy() { clear(); for (const k of Object.keys(sprites)) delete sprites[k] },
    /** for tests and the dashboard: what is on screen */
    debug: () => inst.map((it) => ({ key: it.key, lane: it.lane, duet: it.duet, text: it.text, x: it.x, y: it.y, w: it.bw * it.sc, h: it.bh * it.sc, alpha: it.alpha, out: it.outAt >= 0, flowDone: it.flowDone })),
    geo: () => geo,
  }
}

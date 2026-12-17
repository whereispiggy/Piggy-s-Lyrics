// Audio-reactive background scenes (canvas 2D, no dependencies).
// Used by the desktop overlay, the dashboard preview AND the Wallpaper Engine page (inlined by scripts/sync-wallpaper.cjs),
// so keep this file free of imports and anything that isn't valid once `export ` is stripped.
//
// Usage: const sc = createScene(canvas); sc.set('aurora', { color, intensity, lowRes }); sc.feed(bins); sc.hit('beat', 0.8); sc.frame(now)
// `bins` = any-length spectrum, low -> high frequency, roughly 0..1 (Wallpaper Engine's 128 = 64 left + 64 right is folded automatically).
// With no audio for a moment the scenes fall back to a calm "breathing" motion so they never look dead.

export type SceneName = 'off' | 'aurora' | 'spectrum' | 'scatter' | 'rings' | 'starfield' | 'blocks'
export const SCENES: [SceneName, string, string][] = [
  ['aurora', 'Aurora', 'Soft ribbons of light that swell with the bass'],
  ['spectrum', 'Spectrum', 'Glowing equalizer bars with falling peaks'],
  ['scatter', 'Scatter', 'A field of sparks that burst apart on every beat'],
  ['rings', 'Pulse rings', 'Shockwave rings around a radial spectrum orb'],
  ['starfield', 'Warp', 'Fly through the stars; the bass hits the throttle'],
  ['blocks', 'Blocks', 'Minecraft-style block columns and falling pixels'],
]
export type SceneOpts = { color: string; intensity: number; lowRes: boolean; rainbow?: boolean }  // rainbow: the hue slowly cycles through every colour
export type SceneHandle = {
  set(name: SceneName, o: SceneOpts): void
  feed(bins: ArrayLike<number>, scale?: number): void
  hit(kind: 'beat' | 'drop', strength?: number): void
  frame(now: number): void
  resize(w: number, h: number): void
  clear(): void
}

const TAU = Math.PI * 2
const NB = 64
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const rnd = (a: number, b: number) => a + Math.random() * (b - a)

/**
 * Background layer CSS. Default: a dark gradient derived from the scene colour. `literal`: the user picked this backdrop colour,
 * so show that colour (black = pure black, grey = grey), only fading towards darker edges.
 */
export function backdropCss(color: string, literal?: boolean): string {
  if (literal) {
    const m = /^#?([0-9a-f]{6})$/i.exec(color || ''), n = m ? parseInt(m[1], 16) : 0x0b1020
    const sh = (k: number) => 'rgb(' + Math.round((n >> 16) * k) + ',' + Math.round(((n >> 8) & 255) * k) + ',' + Math.round((n & 255) * k) + ')'
    return `radial-gradient(ellipse at 50% 110%, ${sh(1)} 0%, ${sh(0.6)} 55%, ${sh(0.3)} 100%)`
  }
  const [h, sat, l] = hslOf(color)
  const S = (v: number) => Math.round(clamp(sat * v, 0, 1) * 100)
  return `radial-gradient(ellipse at 50% 110%, hsl(${h.toFixed(0)},${S(0.55)}%,${(l * 26).toFixed(1)}%) 0%, hsl(${((h + 30) % 360).toFixed(0)},${S(0.45)}%,${(l * 13).toFixed(1)}%) 45%, #05060c 100%)`
}
/** [hue 0-360, saturation 0-1, lightness 0-1] of a #rrggbb colour (falls back to the default orange). */
export function hslOf(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return [20, 1, 0.62]
  const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn, l = (mx + mn) / 2
  if (!c) return [20, 0, l]
  const h = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4
  return [(h * 60 + 360) % 360, c / (1 - Math.abs(2 * l - 1)), l]
}
export function hueOf(hex: string): number { return hslOf(hex)[0] }
const hsla = (h: number, s: number, l: number, a: number) => `hsla(${(((h % 360) + 360) % 360).toFixed(0)},${s}%,${l}%,${clamp(a, 0, 1).toFixed(3)})`

/** Folds Wallpaper Engine's 128-value array (left 64 then right 64) into 64 values. */
export function foldBins(a: ArrayLike<number>): Float32Array {
  const out = new Float32Array(NB)
  if (a.length === 128) for (let i = 0; i < NB; i++) out[i] = ((a[i] || 0) + (a[NB + i] || 0)) / 2
  else if (a.length > 1) for (let i = 0; i < NB; i++) {
    const p = (i * (a.length - 1)) / (NB - 1), lo = Math.floor(p), hi = Math.min(a.length - 1, lo + 1), f = p - lo
    out[i] = (a[lo] || 0) * (1 - f) + (a[hi] || 0) * f
  }
  return out
}

// Engine state shared with the scenes
type Eng = {
  ctx: CanvasRenderingContext2D; W: number; H: number; u: number; m: number
  ts: number; dt: number; k: number; hue: number; sat: number; lum: number; color: string; lowRes: boolean
  c: (h: number, s: number, l: number, a: number) => string   // colour in the scene's palette: hue + the colour's own saturation/brightness
  spec: Float32Array; bass: number; mid: number; hi: number; level: number; pulse: number; drop: number
  at: (u: number) => number
}
type Scene = { trail?: number; draw: (E: Eng) => void; hit?: (E: Eng, kind: 'beat' | 'drop', s: number) => void }

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2)
  c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r); c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r)
  c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r); c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath()
}

// ------------------------------------------------------------------ Aurora
function aurora(E0: Eng): Scene {
  const stars = Array.from({ length: E0.lowRes ? 40 : 90 }, () => ({ x: Math.random(), y: Math.random() * 0.75, p: rnd(0, TAU), s: rnd(0.6, 1.8) }))
  return {
    draw(E) {
      const { ctx, W, H, ts, k, u } = E
      ctx.globalCompositeOperation = 'lighter'
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i], a = (0.2 + 0.8 * Math.abs(Math.sin(ts * 0.9 + s.p))) * (0.22 + E.hi * 1.3) * k
        ctx.fillStyle = `rgba(255,255,255,${clamp(a, 0, 0.9).toFixed(3)})`; ctx.fillRect(s.x * W, s.y * H, s.s * u * 1.6, s.s * u * 1.6)
      }
      const step = Math.max(6, Math.round(W / (E.lowRes ? 48 : 120)))
      for (let r = 0; r < 4; r++) {
        const baseY = H * (0.3 + r * 0.085), amp = H * (0.045 + r * 0.012) * (0.8 + E.bass * 1.7 * k + E.pulse * 0.6)
        const h = E.hue + [-26, 0, 26, 52][r], bottom = baseY + H * 0.34
        ctx.beginPath()
        let first = true, minY = baseY
        for (let x = 0; x <= W + step; x += step) {
          const uu = x / W
          const y = baseY + Math.sin(uu * 5.2 + ts * 0.55 * (1 + r * 0.18) + r * 1.7) * amp + Math.sin(uu * 11.3 - ts * 0.8 + r) * amp * 0.35 - E.at(uu) * H * 0.11 * k
          if (y < minY) minY = y
          if (first) { ctx.moveTo(x, y); first = false } else ctx.lineTo(x, y)
        }
        ctx.lineTo(W + step, bottom); ctx.lineTo(0, bottom); ctx.closePath()
        const g = ctx.createLinearGradient(0, minY, 0, bottom)
        const a = (0.26 + 0.3 * E.level + 0.4 * E.pulse) * k * (1 - r * 0.12)
        g.addColorStop(0, E.c(h, 92, 64, a)); g.addColorStop(0.28, E.c(h + 14, 86, 56, a * 0.34)); g.addColorStop(1, E.c(h + 30, 80, 46, 0))
        ctx.fillStyle = g; ctx.fill()
      }
    },
  }
}

// ------------------------------------------------------------------ Spectrum
function spectrum(E0: Eng): Scene {
  const N = E0.lowRes ? 32 : 56, peaks = new Float32Array(N)
  return {
    draw(E) {
      const { ctx, W, H, k, u } = E
      ctx.globalCompositeOperation = 'lighter'
      const x0 = W * 0.07, bw = (W * 0.86) / N, base = H * 0.8, gw = bw * 0.72
      for (let i = 0; i < N; i++) {
        const v = Math.pow(clamp(E.at((i + 0.5) / N), 0, 1), 1.15)
        const h = Math.max(5 * u, v * H * 0.46 * k * (1 + E.pulse * 0.12))
        const x = x0 + i * bw + (bw - gw) / 2, hh = E.hue + (i / N) * 55 - 15
        const g = ctx.createLinearGradient(0, base - h, 0, base)
        g.addColorStop(0, E.c(hh, 95, 70, 0.95)); g.addColorStop(1, E.c(hh + 25, 90, 50, 0.5))
        ctx.fillStyle = g; rr(ctx, x, base - h, gw, h, gw / 2); ctx.fill()
        const rh = h * 0.42, g2 = ctx.createLinearGradient(0, base + 4 * u, 0, base + 4 * u + rh)
        g2.addColorStop(0, E.c(hh, 90, 60, 0.26)); g2.addColorStop(1, E.c(hh, 90, 60, 0))
        ctx.fillStyle = g2; ctx.fillRect(x, base + 4 * u, gw, rh)
        peaks[i] = Math.max(peaks[i] - E.dt * 0.00035 * H, h)
        ctx.fillStyle = E.c(hh, 90, 82, 0.9); ctx.fillRect(x, base - peaks[i] - 7 * u, gw, 3 * u)
      }
      const g3 = ctx.createLinearGradient(x0, 0, W - x0, 0)
      g3.addColorStop(0, E.c(E.hue - 20, 90, 60, 0)); g3.addColorStop(0.5, E.c(E.hue + 10, 90, 65, 0.5 * k)); g3.addColorStop(1, E.c(E.hue + 50, 90, 60, 0))
      ctx.fillStyle = g3; ctx.fillRect(x0, base + 1 * u, W - 2 * x0, 2 * u)
    },
  }
}

// ------------------------------------------------------------------ Scatter
function scatter(E0: Eng): Scene {
  const n = E0.lowRes ? 90 : 190
  type P = { hx: number; hy: number; x: number; y: number; vx: number; vy: number; z: number; s: number; h: number; shape: number; ph: number; rot: number }
  const ps: P[] = []
  for (let i = 0; i < n; i++) { const hx = Math.random(), hy = Math.random(); ps.push({ hx, hy, x: hx * E0.W, y: hy * E0.H, vx: 0, vy: 0, z: rnd(0.3, 1), s: rnd(2, 7), h: rnd(-45, 45), shape: i % 3, ph: rnd(0, TAU), rot: rnd(0, TAU) }) }
  return {
    trail: 0.22,
    hit(E, kind, str) {
      const drop = kind === 'drop', ox = drop ? 0.5 : rnd(0.25, 0.75), oy = drop ? 0.5 : rnd(0.25, 0.75), power = (drop ? 1700 : 560) * clamp(str, 0.3, 1.3) * E.u
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i], dx = p.x - ox * E.W, dy = p.y - oy * E.H, d = Math.hypot(dx, dy) + 1, f = power * (0.35 + p.z) * rnd(0.6, 1.2)
        p.vx += (dx / d) * f; p.vy += (dy / d) * f
      }
    },
    draw(E) {
      const { ctx, W, H, ts, k, u } = E, dt = E.dt / 1000
      ctx.globalCompositeOperation = 'lighter'
      const damp = Math.exp(-2.4 * dt)
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i]
        const tx = p.hx * W + Math.sin(ts * 0.4 + p.ph) * 16 * u * p.z, ty = p.hy * H + Math.cos(ts * 0.33 + p.ph * 1.3) * 12 * u * p.z
        p.vx += (tx - p.x) * 3.2 * dt; p.vy += (ty - p.y) * 3.2 * dt
        p.vx *= damp; p.vy *= damp; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += dt * (0.6 + p.z)
        const sp = Math.hypot(p.vx, p.vy), size = p.s * u * (1 + E.bass * 1.5 * k + Math.min(1, sp / (900 * u)))
        const a = clamp((0.35 + E.level * 0.8 + sp / (1500 * u)) * k * p.z, 0, 1), col = E.c(E.hue + p.h, 95, 62, a)
        ctx.fillStyle = col
        if (p.shape === 0) { ctx.beginPath(); ctx.arc(p.x, p.y, size, 0, TAU); ctx.fill() }
        else if (p.shape === 1) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-size, -size, size * 2, size * 2); ctx.restore() }
        else { ctx.beginPath(); ctx.moveTo(p.x, p.y - size * 1.5); ctx.lineTo(p.x + size, p.y); ctx.lineTo(p.x, p.y + size * 1.5); ctx.lineTo(p.x - size, p.y); ctx.closePath(); ctx.fill() }
        if (p.z > 0.7) { ctx.fillStyle = E.c(E.hue + p.h, 95, 62, a * 0.18); ctx.beginPath(); ctx.arc(p.x, p.y, size * 3.2, 0, TAU); ctx.fill() }
      }
      if (!E.lowRes) {
        const lim = 110 * u, lim2 = lim * lim
        ctx.lineWidth = Math.max(1, u)
        for (let i = 0; i < 64; i++) for (let j = i + 1; j < 64; j++) {
          const dx = ps[i].x - ps[j].x, dy = ps[i].y - ps[j].y, d2 = dx * dx + dy * dy
          if (d2 < lim2) { ctx.strokeStyle = E.c(E.hue, 90, 70, (1 - d2 / lim2) * 0.35 * k * (0.4 + E.level)); ctx.beginPath(); ctx.moveTo(ps[i].x, ps[i].y); ctx.lineTo(ps[j].x, ps[j].y); ctx.stroke() }
        }
      }
    },
  }
}

// ------------------------------------------------------------------ Pulse rings + radial orb
function rings(_E0: Eng): Scene {
  type R = { r: number; v: number; a: number; w: number; rot: number; sides: number; h: number; d: number }
  const rs: R[] = []
  let ambient = 0
  const spawn = (E: Eng, str: number, delay: number, speed: number) => {
    if (rs.length > 36) rs.shift()
    rs.push({ r: E.m * 0.1, v: E.m * speed * (0.8 + str * 0.5), a: 0.95, w: (2 + 8 * clamp(str, 0.2, 1.2)) * E.u, rot: rnd(0, TAU), sides: [0, 0, 6, 4, 3, 0][Math.floor(Math.random() * 6)], h: E.hue + rnd(-35, 35), d: delay })
  }
  return {
    trail: 0.3,
    hit(E, kind, str) {
      if (kind === 'drop') for (let i = 0; i < 5; i++) spawn(E, 1.1, i * 0.09, 0.42 + i * 0.05)
      else spawn(E, str, 0, 0.36)
    },
    draw(E) {
      const { ctx, W, H, ts, k, u, m } = E, cx = W / 2, cy = H / 2, dt = E.dt / 1000
      ctx.globalCompositeOperation = 'lighter'
      ambient -= dt; if (ambient <= 0) { ambient = 1.8 + Math.random(); if (E.level < 0.15) spawn(E, 0.25, 0, 0.18) }
      for (let i = rs.length - 1; i >= 0; i--) {
        const q = rs[i]
        if (q.d > 0) { q.d -= dt; continue }
        q.r += q.v * dt; q.a -= dt * 0.42
        if (q.a <= 0 || q.r > Math.max(W, H)) { rs.splice(i, 1); continue }
        ctx.lineWidth = q.w * q.a; ctx.strokeStyle = E.c(q.h, 95, 66, q.a * k)
        ctx.beginPath()
        if (q.sides) for (let s = 0; s <= q.sides; s++) { const an = q.rot + ts * 0.3 + (s / q.sides) * TAU, x = cx + Math.cos(an) * q.r, y = cy + Math.sin(an) * q.r; if (s) ctx.lineTo(x, y); else ctx.moveTo(x, y) }
        else ctx.arc(cx, cy, q.r, 0, TAU)
        ctx.stroke()
      }
      const R0 = m * 0.11 * (1 + 0.35 * E.bass * k + 0.25 * E.pulse)
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R0 * 2.2)
      g.addColorStop(0, E.c(E.hue, 95, 70, (0.6 + E.pulse * 0.3) * k)); g.addColorStop(0.45, E.c(E.hue + 20, 90, 55, 0.22 * k)); g.addColorStop(1, E.c(E.hue, 90, 50, 0))
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R0 * 2.2, 0, TAU); ctx.fill()
      const N = E.lowRes ? 48 : 96
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, (E.lowRes ? 5 : 3.2) * u)
      for (let i = 0; i < N; i++) {
        const f = i / N, uu = f < 0.5 ? f * 2 : (1 - f) * 2, v = Math.pow(clamp(E.at(uu), 0, 1), 1.1), an = f * TAU - Math.PI / 2 + ts * 0.08
        const a0 = R0 * 1.12, a1 = a0 + (4 * u + v * m * 0.2 * k)
        ctx.strokeStyle = E.c(E.hue + f * 80 - 20, 95, 66, 0.4 + v * 0.55)
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * a0, cy + Math.sin(an) * a0); ctx.lineTo(cx + Math.cos(an) * a1, cy + Math.sin(an) * a1); ctx.stroke()
      }
      ctx.lineCap = 'butt'
    },
  }
}

// ------------------------------------------------------------------ Warp (starfield)
function starfield(E0: Eng): Scene {
  const n = E0.lowRes ? 150 : 300
  type S = { x: number; y: number; z: number; h: number }
  const mk = (z?: number): S => ({ x: rnd(-1, 1), y: rnd(-1, 1), z: z == null ? 1 : z, h: rnd(-30, 30) })
  const stars: S[] = Array.from({ length: n }, () => mk(rnd(0.05, 1)))
  let speed = 0.1
  return {
    trail: 0.34,
    draw(E) {
      const { ctx, W, H, ts, k, u, m } = E, cx = W / 2, cy = H / 2, dt = E.dt / 1000
      ctx.globalCompositeOperation = 'lighter'
      const target = 0.1 + E.bass * 0.55 * k + E.pulse * 0.9 + E.drop * 2.8
      speed += (target - speed) * (1 - Math.exp(-E.dt / 120))
      for (let b = 0; b < 3; b++) {
        const x = cx + Math.cos(ts * 0.07 + b * 2.1) * W * 0.28, y = cy + Math.sin(ts * 0.05 + b * 1.7) * H * 0.22, r = m * (0.5 + 0.1 * b)
        const g = ctx.createRadialGradient(x, y, 0, x, y, r)
        g.addColorStop(0, E.c(E.hue + b * 40 - 40, 80, 50, (0.012 + E.level * 0.03) * k)); g.addColorStop(1, E.c(E.hue, 80, 40, 0))
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2)
      }
      const sc = m * 0.55
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i], pz = s.z
        s.z -= speed * dt
        if (s.z <= 0.02) { Object.assign(s, mk(1)); continue }
        const px = cx + (s.x / pz) * sc, py = cy + (s.y / pz) * sc, x = cx + (s.x / s.z) * sc, y = cy + (s.y / s.z) * sc
        if (x < -50 || x > W + 50 || y < -50 || y > H + 50) { Object.assign(s, mk(1)); continue }
        const near = 1 - s.z
        ctx.lineWidth = (near * 3.2 + 0.4) * u
        ctx.strokeStyle = E.c(E.hue + s.h, 80, 84 - s.z * 22, near * (0.55 + E.level * 0.6) * k + 0.05)
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke()
      }
    },
  }
}

// ------------------------------------------------------------------ Blocks (Minecraft-ish)
function blocks(E0: Eng): Scene {
  const COLS = E0.lowRes ? 24 : 40
  const hgt = new Float32Array(COLS)
  type C = { x: number; y: number; vx: number; vy: number; s: number; life: number; h: number }
  const bits: C[] = []
  const floaters = Array.from({ length: E0.lowRes ? 6 : 12 }, () => ({ x: Math.random(), y: Math.random() * 0.7, s: rnd(0.04, 0.12), r: rnd(0, TAU), vr: rnd(-0.25, 0.25), a: rnd(0.04, 0.1) }))
  let size = 40, rowsMax = 10
  return {
    hit(E, kind, str) {
      const n = kind === 'drop' ? 60 : Math.round(10 + 10 * clamp(str, 0.2, 1.2))
      for (let i = 0; i < n && bits.length < 160; i++) bits.push({ x: rnd(0, E.W), y: -rnd(0, E.H * 0.2), vx: rnd(-40, 40) * E.u, vy: rnd(0, 200) * E.u, s: rnd(5, 12) * E.u, life: rnd(1.6, 3), h: E.hue + rnd(-50, 50) })
    },
    draw(E) {
      const { ctx, W, H, ts, k, u } = E, dt = E.dt / 1000
      ctx.globalCompositeOperation = 'source-over'
      size = W / COLS; rowsMax = Math.max(3, Math.floor((H * 0.62) / size))
      for (let i = 0; i < floaters.length; i++) {
        const f = floaters[i]; f.r += f.vr * dt
        ctx.save(); ctx.translate(f.x * W, f.y * H + Math.sin(ts * 0.3 + i) * 12 * u); ctx.rotate(f.r)
        ctx.fillStyle = E.c(E.hue + i * 9, 70, 55, f.a * k * (0.6 + E.level)); const s = f.s * E.m; ctx.fillRect(-s / 2, -s / 2, s, s)
        ctx.strokeStyle = E.c(E.hue + i * 9, 80, 70, f.a * 1.6 * k); ctx.lineWidth = 2 * u; ctx.strokeRect(-s / 2, -s / 2, s, s)
        ctx.restore()
      }
      const alpha = clamp(0.55 + E.level * 0.45, 0.4, 1) * Math.min(1, k + 0.15)
      const tops = new Float32Array(COLS)
      for (let c = 0; c < COLS; c++) {
        const target = Math.pow(clamp(E.at((c + 0.5) / COLS), 0, 1), 0.9) * rowsMax * k
        hgt[c] += (target - hgt[c]) * (target > hgt[c] ? 0.5 : 0.12)
        const rows = Math.max(1, Math.round(hgt[c])), x = c * size
        for (let r = 0; r < rows; r++) {
          const y = H - (r + 1) * size, tier = r === rows - 1 ? 0 : r >= rows - 3 ? 1 : 2
          const n = (((c * 73856093) ^ (r * 19349663)) & 15) - 8
          const l = (tier === 0 ? 58 : tier === 1 ? 40 : 26) + n * 0.5, s = tier === 0 ? 85 : tier === 1 ? 65 : 50
          ctx.fillStyle = E.c(E.hue + (tier === 2 ? 8 : 0), s, l, alpha); ctx.fillRect(x + 0.5, y + 0.5, size - 1, size - 1)
          const b = Math.max(1, Math.round(size * 0.07))
          ctx.fillStyle = `rgba(255,255,255,${(0.16 * alpha).toFixed(3)})`; ctx.fillRect(x + 0.5, y + 0.5, size - 1, b); ctx.fillRect(x + 0.5, y + 0.5, b, size - 1)
          ctx.fillStyle = `rgba(0,0,0,${(0.22 * alpha).toFixed(3)})`; ctx.fillRect(x + 0.5, y + size - 0.5 - b, size - 1, b); ctx.fillRect(x + size - 0.5 - b, y + 0.5, b, size - 1)
        }
        tops[c] = H - rows * size
      }
      for (let i = bits.length - 1; i >= 0; i--) {
        const q = bits[i]
        q.vy += 1500 * u * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt
        const col = Math.min(COLS - 1, Math.max(0, Math.floor(q.x / size)))
        if (q.y + q.s > tops[col] && q.vy > 0) { q.y = tops[col] - q.s; q.vy *= -0.35; q.vx *= 0.6; q.life -= 0.5 }
        if (q.life <= 0 || q.y > H + 40) { bits.splice(i, 1); continue }
        ctx.fillStyle = E.c(q.h, 90, 66, clamp(q.life, 0, 1) * k); ctx.fillRect(q.x, q.y, q.s, q.s)
        ctx.fillStyle = `rgba(255,255,255,${(0.3 * clamp(q.life, 0, 1)).toFixed(3)})`; ctx.fillRect(q.x, q.y, q.s, Math.max(1, q.s * 0.2))
      }
    },
  }
}

const FACTORY: Record<string, (E: Eng) => Scene> = { aurora, spectrum, scatter, rings, starfield, blocks }

export function createScene(canvas: HTMLCanvasElement): SceneHandle {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  const raw = new Float32Array(NB), spec = new Float32Array(NB)
  let name: SceneName = 'off', scene: Scene | null = null, rainbow = false
  let lastFeed = -1e9, lastT = 0, ts = 0, nextAmb = 0
  const E: Eng = {
    ctx, W: canvas.width || 1, H: canvas.height || 1, u: 1, m: 1, ts: 0, dt: 16, k: 0.8, hue: 20, sat: 1, lum: 1, color: '#ff7a3d', lowRes: false,
    c: (h: number, s: number, l: number, a: number) => hsla(h, s * E.sat, clamp(l * E.lum, 0, 100), a),
    spec, bass: 0, mid: 0, hi: 0, level: 0, pulse: 0, drop: 0,
    at: (u: number) => { const p = clamp(u, 0, 1) * (NB - 1), lo = Math.floor(p), hi = Math.min(NB - 1, lo + 1), f = p - lo; return spec[lo] * (1 - f) + spec[hi] * f },
  }
  const dims = () => { E.W = canvas.width || 1; E.H = canvas.height || 1; E.m = Math.min(E.W, E.H); E.u = E.m / 1080 }
  const build = () => { dims(); scene = FACTORY[name] ? FACTORY[name](E) : null }
  const wipe = () => { try { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, canvas.width, canvas.height) } catch (e) { /* ignore */ } }
  dims()
  return {
    set(n, o) {
      const rebuild = n !== name || o.lowRes !== E.lowRes
      name = n; E.k = clamp(o.intensity, 0.1, 1.6); E.color = o.color; E.hue = hueOf(o.color); E.lowRes = !!o.lowRes; rainbow = !!o.rainbow
      const hs = hslOf(o.color), dull = !rainbow && hs[1] < 0.35
      E.sat = rainbow || !dull ? 1 : Math.pow(hs[1] / 0.35, 1.5)           // greys/white/black stay grey (a tinted grey keeps just a hint of its tint) instead of turning orange
      E.lum = dull ? clamp(0.25 + hs[2] * 1.15, 0.25, 1.4) : 1              // ...and their brightness sets how bright the scene is (black = very dim)
      if (rebuild) { build(); wipe() }
    },
    feed(bins, scale) {
      const f = foldBins(bins), sc = scale || 1
      for (let i = 0; i < NB; i++) raw[i] = clamp(f[i] * sc, 0, 1.2)
      lastFeed = performance.now()
    },
    hit(kind, str) {
      const s = str == null ? 0.8 : str
      E.pulse = Math.max(E.pulse, kind === 'drop' ? 1 : clamp(0.45 + s * 0.5, 0.3, 1))
      if (kind === 'drop') E.drop = 1
      if (scene && scene.hit) scene.hit(E, kind, s)
    },
    resize(w, h) { canvas.width = Math.max(2, Math.round(w)); canvas.height = Math.max(2, Math.round(h)); dims(); if (name !== 'off') build() },
    clear: wipe,
    frame(now) {
      if (!scene || name === 'off') return
      const dt = lastT ? clamp(now - lastT, 1, 100) : 16
      lastT = now; ts += dt / 1000; E.ts = ts; E.dt = dt
      if (rainbow) E.hue = (ts * 26) % 360
      const live = now - lastFeed < 1200
      if (!live) {
        const idle = 0.16 + 0.05 * Math.sin(ts * 0.8)
        for (let i = 0; i < NB; i++) raw[i] = Math.max(0, idle * (0.95 - (i / NB) * 0.75) * (0.55 + 0.45 * Math.sin(ts * (0.9 + i * 0.05) + i * 0.7)))
        if (ts > nextAmb) { nextAmb = ts + 2.2 + Math.random() * 1.5; E.pulse = Math.max(E.pulse, 0.35); if (scene.hit) scene.hit(E, 'beat', 0.25) }
      }
      const aA = 1 - Math.exp(-dt / 45), aR = 1 - Math.exp(-dt / 150)
      let b = 0, m = 0, h = 0
      for (let i = 0; i < NB; i++) { spec[i] += (raw[i] - spec[i]) * (raw[i] > spec[i] ? aA : aR); if (i < 6) b += spec[i]; else if (i < 24) m += spec[i]; else h += spec[i] }
      E.bass = b / 6; E.mid = m / 18; E.hi = h / 40; E.level = clamp(E.bass * 0.5 + E.mid * 0.3 + E.hi * 0.6, 0, 1)
      E.pulse *= Math.exp(-dt / 230); E.drop *= Math.exp(-dt / 800)
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        if (scene.trail) { ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = `rgba(0,0,0,${scene.trail})`; ctx.fillRect(0, 0, E.W, E.H) }
        else { ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, E.W, E.H) }
        scene.draw(E)
        ctx.globalCompositeOperation = 'source-over'
      } catch (e) { /* a drawing glitch must never take the page down */ }
    },
  }
}

/** Fake music for previews / demos: ~124 BPM groove, breakdown, drop, 24 s loop. Returns spectrum + beat/drop flags. */
export function createDemo(): (now: number) => { bins: Float32Array; beat: boolean; drop: boolean } {
  const bins = new Float32Array(NB), period = 60000 / 124
  let lastBeat = -1, lastDrop = -1
  return (now) => {
    const cyc = now % 24000, brk = cyc >= 10000 && cyc < 14000, amp = cyc < 10000 ? 0.7 : brk ? 0.18 : 1
    const ph = (now % period) / period, kick = brk ? 0 : Math.exp(-ph * 7), hat = Math.exp(-(((now % (period / 2)) / (period / 2))) * 9)
    for (let i = 0; i < NB; i++) {
      let v: number
      if (i < 6) v = kick * amp
      else if (i < 18) v = kick * amp * 0.35 + 0.2 * amp * (0.5 + 0.5 * Math.sin(now * 0.0021 + i))
      else if (i < 40) v = 0.13 * amp * (0.5 + 0.5 * Math.sin(now * 0.003 + i * 0.8)) + hat * 0.22
      else v = hat * (cyc >= 14000 ? 0.55 : 0.35)
      bins[i] = clamp(v + Math.random() * 0.03, 0, 1)
    }
    const bi = Math.floor(now / period), beat = bi !== lastBeat && ph < 0.3 && !brk
    if (beat) lastBeat = bi
    const dc = Math.floor(now / 24000), drop = cyc >= 14000 && dc !== lastDrop
    if (drop) lastDrop = dc
    return { bins, beat: beat || drop, drop }
  }
}

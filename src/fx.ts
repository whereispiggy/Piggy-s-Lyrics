// Lyric line effects. Plain DOM + Web Animations, no dependencies.
// This file is ALSO inlined into wallpaper/PiggyLyrics/index.html by scripts/sync-wallpaper.cjs,
// so keep it free of imports and anything that isn't valid once `export ` is stripped.

export type Effect = 'typewriter' | 'scatter' | 'letters' | 'scatter-type' | 'blur' | 'wave' | 'glitch' | 'bounce' | 'random'
export type FxOpts = { speed?: number; budgetMs?: number; lowRes?: boolean; avoid?: string }  // avoid: 'tl' | 'tr' | 'bl' | 'br' = keep scattered words out of that corner (where the card is)

export const EFFECTS: [Effect, string][] = [
  ['typewriter', 'Typewriter (with cursor)'],
  ['scatter', 'Scatter (words fly all over the screen)'],
  ['letters', 'Letter storm (letters fly into the line)'],
  ['scatter-type', 'Letter storm + typing'],
  ['blur', 'Blur focus'],
  ['wave', 'Wave'],
  ['glitch', 'Glitch'],
  ['bounce', 'Bounce drop'],
  ['random', 'Random every line'],
]

const POOL = ['typewriter', 'scatter', 'letters', 'scatter-type', 'blur', 'wave', 'glitch', 'bounce']
let lastPick = ''
function pick(e: string): string {
  if (e !== 'random') return POOL.indexOf(e) >= 0 ? e : 'typewriter'
  let p = lastPick
  while (p === lastPick) p = POOL[Math.floor(Math.random() * POOL.length)]
  lastPick = p
  return p
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

// Splits the text into per-letter inline-blocks (grouped by word so wrapping still happens between words).
function build(el: HTMLElement, text: string): HTMLElement[] {
  el.textContent = ''
  const letters: HTMLElement[] = []
  const parts = text.split(/(\s+)/)
  for (let p = 0; p < parts.length; p++) {
    const part = parts[p]
    if (!part) continue
    if (/^\s+$/.test(part)) { el.appendChild(document.createTextNode(' ')); continue }
    const w = document.createElement('span')
    w.style.display = 'inline-block'; w.style.whiteSpace = 'nowrap'
    const chars = Array.from(part)
    for (let c = 0; c < chars.length; c++) {
      const s = document.createElement('span')
      s.textContent = chars[c]
      s.style.display = 'inline-block'; s.style.position = 'relative'
      w.appendChild(s); letters.push(s)
    }
    el.appendChild(w)
  }
  return letters
}

function caret(host: HTMLElement): HTMLElement {
  const c = document.createElement('span')
  const st = c.style
  st.position = 'absolute'; st.right = '-.06em'; st.top = '.1em'; st.bottom = '.06em'; st.width = '.075em'
  st.background = 'currentColor'; st.opacity = '0'; st.pointerEvents = 'none'; st.boxShadow = '0 0 .35em currentColor'
  host.appendChild(c)
  return c
}

// "Scatter": every word of the line pops up at its own spot all over the screen (tilted, bobbing), until the next line.
function cloud(el: HTMLElement, words: string[], sp: number, budget: number, avoid?: string): () => void {
  const host = el.closest('.stage') as HTMLElement | null
  const parent = el.parentElement
  const layer = document.createElement('div')
  layer.className = 'fx-cloud'
  const ls = layer.style
  ls.position = host ? 'absolute' : 'fixed'; ls.left = '0'; ls.top = '0'; ls.width = '100%'; ls.height = '100%'
  ls.overflow = 'hidden'; ls.pointerEvents = 'none'; ls.zIndex = '4'
  ;(host || document.body).appendChild(layer)
  if (parent) parent.setAttribute('data-cloud', '1') // hides the dim previous/next lines while words are scattered

  const box = host ? host.getBoundingClientRect() : null
  const W = box ? box.width : window.innerWidth, H = box ? box.height : window.innerHeight
  const cs = getComputedStyle(el)
  const base = Math.min(parseFloat(cs.fontSize) || 56, H * 0.14)
  const col = cs.color
  const n = words.length

  // jittered grid over the whole screen, skipping the corner the now-playing card sits in
  const cols = Math.max(2, Math.ceil(Math.sqrt((n * W) / H)))
  const rows = Math.max(2, Math.ceil(n / cols) + 1)
  const cw = W / cols, ch = H / rows
  let cells: number[][] = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push([c, r])
  const free = cells.filter((k) => {
    if (!avoid) return true
    const cx = (k[0] + 0.5) * cw, cy = (k[1] + 0.5) * ch
    const left = avoid.charAt(1) === 'l', top = avoid.charAt(0) === 't'
    return !((left ? cx < W * 0.3 : cx > W * 0.7) && (top ? cy < H * 0.26 : cy > H * 0.74))
  })
  if (free.length >= n) cells = free
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = cells[i]; cells[i] = cells[j]; cells[j] = t }

  const step = clamp((budget * 0.6) / n, 40, 260) / sp
  const ext: string[] = []
  for (let k = 1; k <= 4; k++) ext.push(`${k * 0.025}em ${k * 0.032}em 0 ${col}`)
  const shadow = ext.join(',') + `,0 0 .45em ${col},0 .08em .3em rgba(0,0,0,.45)`

  for (let i = 0; i < n; i++) {
    const size = base * rnd(0.8, 1.4)
    const cell = cells[i % cells.length]
    let x = (cell[0] + 0.5 + rnd(-0.3, 0.3)) * cw, y = (cell[1] + 0.5 + rnd(-0.3, 0.3)) * ch
    const half = (words[i].length * size * 0.34) + 10
    x = clamp(x, half, Math.max(half, W - half)); y = clamp(y, size * 0.7, Math.max(size * 0.7, H - size * 0.7))
    const rot = rnd(-16, 16)

    const outer = document.createElement('span')
    outer.style.position = 'absolute'; outer.style.left = x + 'px'; outer.style.top = y + 'px'; outer.style.transform = 'translate(-50%,-50%)'
    const mid = document.createElement('span')
    mid.style.display = 'inline-block'; mid.style.opacity = '0'
    const inner = document.createElement('span')
    inner.textContent = words[i]
    const st = inner.style
    st.display = 'inline-block'; st.whiteSpace = 'nowrap'; st.fontSize = size + 'px'; st.fontWeight = '800'; st.fontFamily = cs.fontFamily
    st.textTransform = cs.textTransform; st.color = '#fff'; st.textShadow = shadow; st.letterSpacing = '.01em'
    mid.appendChild(inner); outer.appendChild(mid); layer.appendChild(outer)

    mid.animate([
      { opacity: 0, transform: `scale(.15) rotate(${rot + rnd(-120, 120)}deg)` },
      { opacity: 1, transform: `scale(1.2) rotate(${rot}deg)`, offset: 0.6 },
      { opacity: 1, transform: `scale(1) rotate(${rot}deg)` },
    ], { duration: 560 / sp, delay: i * step, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'both' })
    inner.animate([
      { transform: 'translate(0,0) rotate(-2.5deg)' },
      { transform: `translate(${rnd(-7, 7)}px,${rnd(-12, -4)}px) rotate(2.5deg)` },
    ], { duration: rnd(2200, 3800), delay: rnd(0, 1200), direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' })
  }

  return () => {
    if (parent) parent.removeAttribute('data-cloud')
    try { layer.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.06)' }], { duration: 280, fill: 'forwards', easing: 'ease-in' }) } catch (e) {}
    setTimeout(() => { if (layer.parentNode) layer.parentNode.removeChild(layer) }, 300)
  }
}

/** Renders `text` into `el` with the chosen effect. Returns a function that cancels the animation. */
export function playLine(el: HTMLElement, text: string, effect: string, o?: FxOpts): () => void {
  const opt = o || {}
  const none = () => {}
  if (opt.lowRes || typeof el.animate !== 'function') { el.textContent = text; return none }
  const eff = pick(effect)
  if (eff === 'scatter') {
    const words = text.split(/\s+/).filter(Boolean)
    if (!words.length) { el.textContent = ''; return none }
    el.textContent = ''
    return cloud(el, words, clamp(opt.speed || 1, 0.2, 3), clamp(opt.budgetMs == null ? 2600 : opt.budgetMs, 700, 7000), opt.avoid)
  }
  const L = build(el, text)
  const n = L.length
  if (!n) return none

  const sp = clamp(opt.speed || 1, 0.2, 3)
  const budget = clamp(opt.budgetMs == null ? 2600 : opt.budgetMs, 700, 7000)
  const anims: Animation[] = []
  const A = (node: HTMLElement, kf: Keyframe[], ko: KeyframeAnimationOptions) => { anims.push(node.animate(kf, ko)) }
  const W = Math.max(600, window.innerWidth), H = Math.max(400, window.innerHeight)
  // per-letter stagger that always finishes well inside the time the line is on screen
  const stagger = (share: number, lo: number, hi: number) => clamp((budget * share) / n, lo, hi) / sp

  if (eff === 'typewriter') {
    const step = stagger(0.6, 18, 70)
    for (let i = 0; i < n; i++) {
      A(L[i], [{ opacity: 0, transform: 'translateY(.1em)' }, { opacity: 1, transform: 'none' }], { duration: 110 / sp, delay: i * step, easing: 'ease-out', fill: 'both' })
      const c = caret(L[i])
      if (i < n - 1) A(c, [{ opacity: 1 }, { opacity: 1 }], { duration: step, delay: i * step })
      else A(c, [{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.55 }, { opacity: 0, offset: 0.56 }, { opacity: 0, offset: 1 }], { duration: 900, delay: i * step, iterations: 3 })
    }
  } else if (eff === 'letters') {
    for (let i = 0; i < n; i++) {
      const tf = `translate(${rnd(-0.48, 0.48) * W}px,${rnd(-0.48, 0.48) * H}px) rotate(${rnd(-540, 540)}deg) scale(${rnd(0.2, 2.2)})`
      A(L[i], [{ opacity: 0, transform: tf, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(1px)', offset: 0.45 }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
        { duration: rnd(700, 1200) / sp, delay: rnd(0, budget * 0.16) / sp, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' })
    }
  } else if (eff === 'scatter-type') {
    const step = stagger(0.55, 16, 60)
    for (let i = 0; i < n; i++) {
      const tf = `translate(${rnd(-0.4, 0.4) * W}px,${rnd(-0.4, 0.4) * H}px) rotate(${rnd(-360, 360)}deg) scale(${rnd(0.3, 1.8)})`
      A(L[i], [{ opacity: 0, transform: tf, filter: 'blur(6px) brightness(2.4)' }, { opacity: 1, filter: 'blur(0) brightness(1.6)', offset: 0.7 }, { opacity: 1, transform: 'none', filter: 'blur(0) brightness(1)' }],
        { duration: 650 / sp, delay: i * step, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'both' })
    }
  } else if (eff === 'blur') {
    const step = stagger(0.45, 10, 50)
    for (let i = 0; i < n; i++)
      A(L[i], [{ opacity: 0, filter: 'blur(14px)', transform: 'scale(1.5)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 750 / sp, delay: i * step, easing: 'ease-out', fill: 'both' })
  } else if (eff === 'wave') {
    const step = stagger(0.5, 12, 55)
    for (let i = 0; i < n; i++)
      A(L[i], [{ opacity: 0, transform: 'translateY(.9em)' }, { opacity: 1, transform: 'translateY(-.2em)', offset: 0.6 }, { opacity: 1, transform: 'none' }], { duration: 700 / sp, delay: i * step, easing: 'ease-out', fill: 'both' })
  } else if (eff === 'glitch') {
    const sh = '2px 0 #ff2bd6, -2px 0 #19e6ff'
    for (let i = 0; i < n; i++) {
      const j = () => `translate(${rnd(-0.25, 0.25)}em,${rnd(-0.12, 0.12)}em) skewX(${rnd(-25, 25)}deg)`
      A(L[i], [{ opacity: 0, transform: j() }, { opacity: 1, transform: j(), textShadow: sh }, { opacity: 0.15, transform: j() }, { opacity: 1, transform: j(), textShadow: sh }, { opacity: 1, transform: 'none' }],
        { duration: 480 / sp, delay: rnd(0, budget * 0.18) / sp, easing: 'steps(1,end)', fill: 'both' })
    }
  } else {
    const step = stagger(0.5, 12, 55)
    for (let i = 0; i < n; i++)
      A(L[i], [{ opacity: 0, transform: 'translateY(-2.6em) scaleY(1.3)' }, { opacity: 1, transform: 'translateY(0) scaleY(.8)', offset: 0.5 }, { transform: 'translateY(-.35em) scaleY(1.05)', offset: 0.72 }, { transform: 'translateY(0) scaleY(.94)', offset: 0.88 }, { opacity: 1, transform: 'none' }],
        { duration: 850 / sp, delay: i * step, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'both' })
  }
  return () => { for (let i = 0; i < anims.length; i++) { try { anims[i].cancel() } catch (e) {} } }
}

export type BeatEvent = { beat: boolean; drop: boolean; level: number; bass: number }

/**
 * Beat / drop detector for Wallpaper Engine's audio array (128 floats, left channel then right, low to high frequency).
 * Beat = a bass hit clearly above the recent average. Drop = a big hit right after a quiet breakdown, or a clear sustained surge in loudness.
 * `sens` > 1 makes it more eager, < 1 more picky.
 */
export function createBeat(sens?: number): (bins: ArrayLike<number>, now: number) => BeatEvent {
  const s = clamp(sens || 1, 0.3, 3)
  const hist: number[] = []
  let fast = 0, slow = 0, prev = 0, lastT = 0, firstT = 0, lastBeat = -1e9, lastDrop = -1e9, quietSince = 0, wasQuiet = false
  return (bins, now) => {
    const len = bins.length, half = len >> 1
    let bass = 0, all = 0
    for (let i = 0; i < 6; i++) bass += (bins[i] || 0) + (bins[half + i] || 0)
    bass /= 12
    for (let i = 0; i < len; i++) all += bins[i] || 0
    all /= Math.max(1, len)
    const e = bass * 0.7 + all * 0.3
    const dt = lastT ? clamp(now - lastT, 1, 500) : 33
    lastT = now
    if (!firstT) firstT = now
    fast += (e - fast) * (1 - Math.exp(-dt / 500))
    slow += (e - slow) * (1 - Math.exp(-dt / 7000))
    hist.push(bass); if (hist.length > 45) hist.shift()
    let avg = 0
    for (let i = 0; i < hist.length; i++) avg += hist[i]
    avg /= hist.length
    const thr = 1 + 0.32 / s
    const beat = hist.length > 10 && bass > 0.08 && bass > avg * thr && bass > prev * 1.02 && now - lastBeat > 230
    prev = bass
    if (beat) lastBeat = now
    if (slow > 0.03 && fast < slow * 0.65) { if (!quietSince) quietSince = now; if (now - quietSince > 900) wasQuiet = true } else quietSince = 0
    let drop = false
    // needs ~8 s of audio first so the slow average has settled; then: a hit right after a breakdown, or a clear sustained surge
    if (beat && now - firstT > 8000 && now - lastDrop > 5000 && ((wasQuiet && fast > slow * 1.15) || (slow > 0.05 && fast > slow * 1.8))) { drop = true; lastDrop = now; wasQuiet = false }
    return { beat, drop, level: Math.min(1, e * 1.6), bass }
  }
}

// Small UI kit for the dashboard: icons, switches, sliders, segmented controls, sections.
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

const ICONS: Record<string, string> = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  look: 'M12 3a9 9 0 100 18c1.1 0 1.5-.8 1.2-1.6-.4-1 .2-2.4 1.6-2.4H17a4 4 0 004-4c0-5-4-10-9-10zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
  scene: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  card: 'M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zM7 15h6M7 11h3',
  intro: 'M4 7h16M4 12h10M4 17h14',
  lyrics: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z',
  beats: 'M13 2L4 14h7l-1 8 9-12h-7z',
  connect: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  reset: 'M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8M3 3v5h5',
}
export const Icon = ({ n, size = 18 }: { n: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[n] || ''} /></svg>)

export function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={'tg' + (on ? ' on' : '')} onClick={() => onChange(!on)}>
      <span className="tg-txt"><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <span className="tg-sw"><i /></span>
    </button>)
}

export function Slider({ label, value, min, max, step = 1, onChange, show, def, unit }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; show?: (v: number) => string; def?: number; unit?: string }) {
  return (
    <div className="sl">
      <div className="sl-h">
        <span title={def != null ? 'Double-click to reset' : undefined} onDoubleClick={() => def != null && onChange(def)}>{label}</span>
        <output>{show ? show(value) : `${value}${unit || ''}`}</output>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} style={{ ['--p' as any]: `${((value - min) / (max - min)) * 100}%` }} onChange={(e) => onChange(+e.target.value)} />
    </div>)
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="fld">
      {label && <div className="fld-l">{label}</div>}
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}
      </div>
    </div>)
}

export function Section({ title, sub, children, right }: { title: string; sub?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="sec">
      <header><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>{right}</header>
      <div className="sec-b">{children}</div>
    </section>)
}

export const Hint = ({ children }: { children: ReactNode }) => <p className="hint-t">{children}</p>
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <div className="fld"><div className="fld-l">{label}</div>{children}</div>

export function Pill({ c, children }: { c: 'g' | 'r' | 'y' | 'x'; children: ReactNode }) { return <span className={'pill ' + c}><i />{children}</span> }

export function Swatches({ value, colors, onChange }: { value: string; colors: string[]; onChange: (c: string) => void }) {
  return (
    <div className="sw">
      {colors.map((c) => <button key={c} type="button" aria-label={c} className={c.toLowerCase() === value.toLowerCase() ? 'on' : ''} style={{ background: c }} onClick={() => onChange(c)} />)}
      <label className="sw-custom" title="Pick any colour"><input type="color" value={value} onChange={(e) => onChange(e.target.value)} /><span style={{ background: value }} /></label>
    </div>)
}

export function CopyBtn({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return <button type="button" className="mini" onClick={() => { navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1200) }).catch(() => {}) }}><Icon n={done ? 'check' : 'copy'} size={14} />{done ? 'Copied' : label}</button>
}

/** Text box that only sends changes to the app after a short pause (so typing doesn't re-run every animation per keystroke). */
export function DebouncedText({ value, onCommit, multiline, placeholder, max }: { value: string; onCommit: (v: string) => void; multiline?: boolean; placeholder?: string; max?: number }) {
  const [v, setV] = useState(value), timer = useRef<number | undefined>(undefined), focus = useRef(false)
  useEffect(() => { if (!focus.current) setV(value) }, [value])
  const push = (x: string) => { setV(x); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => onCommit(x), 350) }
  const common = { value: v, placeholder, maxLength: max, onFocus: () => { focus.current = true }, onBlur: () => { focus.current = false; window.clearTimeout(timer.current); onCommit(v) } }
  return multiline
    ? <textarea className="txt" rows={3} {...common} onChange={(e) => push(e.target.value)} />
    : <input className="txt" {...common} onChange={(e) => push(e.target.value)} />
}

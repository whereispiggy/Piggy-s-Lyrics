import { useEffect, useRef } from 'react'
import { createBeat } from './fx'
import { startAudio, startNative } from './audio'
import type { AudioStatus } from './audio'
import { FrameAnalyzer, VoiceTracker } from './voice'
import type { Labels } from './voice'
import { lyricsOk, progressOf } from './core'
import type { PState, Settings } from './types'

// Runs in a hidden window (#audio). It is the ONLY place that captures system audio; it sends beat/drop events and its status to the
// main process, which relays them to the overlay and the dashboard. It also runs the singer analysis for Dual Persona (src/voice.ts):
// frames of the audio that falls inside a lyric line's time window are turned into voice features, and the verdict per line goes back to the
// main process (electron/voices.cjs), which combines it with tags and manual choices. Nothing is recorded or stored: only features/verdicts.
// Route 1: Chromium loopback. If that can't start (some USB/Bluetooth output drivers), route 2: a native Windows helper.
export function AudioHost({ s, st }: { s: Settings; st: PState }) {
  const personaAudioOn = s.mode === 'dual-persona' && s.dualAudioReactive
  const voiceOn = s.mode === 'dual-persona' && s.dualAutoVoice && s.dualVoiceMode === 'auto'
  const sceneOn = useRef(s.scene !== 'off' || personaAudioOn)  // read inside the capture loop without restarting it when settings change
  sceneOn.current = s.scene !== 'off' || personaAudioOn
  const stRef = useRef(st), offRef = useRef(s.lyricOffsetMs)
  stRef.current = st; offRef.current = s.lyricOffsetMs
  const tracker = useRef<VoiceTracker | null>(null), sig = useRef(''), labelSig = useRef('')

  useEffect(() => {
    if (!s.beatsOn && !personaAudioOn && !voiceOn) return
    const detect = createBeat(s.beatSens)
    const emitBeats = s.beatsOn || personaAudioOn
    let st0: AudioStatus = { state: 'starting', message: 'Starting audio capture…', level: 0 }
    let lastSent = 0, switching = false, native: { stop: () => void } | null = null
    const send = () => { lastSent = performance.now(); window.pl.audioStatus(st0) }
    const report = (p: Partial<AudioStatus>) => {
      if (switching) return
      const changed = (p.state !== undefined && p.state !== st0.state) || (p.message !== undefined && p.message !== st0.message)
      st0 = { ...st0, ...p }
      if (changed || performance.now() - lastSent > 120) send()
    }
    const out = new Uint8Array(64)
    let frame = 0
    const onBins = (bins: Float32Array, now: number) => {
      // spectrum for the reactive scenes (64 bytes); half the frames in low-resource mode
      if (sceneOn.current && (!s.lowRes || (frame++ & 1) === 0)) { for (let i = 0; i < 64; i++) out[i] = Math.round(Math.min(1, Math.max(0, bins[i])) * 255); window.pl.audioBins(out) }
      if (!emitBeats) return
      const ev = detect(bins, now)
      if (ev.beat || ev.drop) window.pl.audioEvent({ beat: ev.beat, drop: ev.drop, bass: ev.bass, level: ev.level })
    }

    // ---- singer analysis ----
    let analyzer: FrameAnalyzer | null = null
    if (voiceOn && !tracker.current) tracker.current = new VoiceTracker((v) => window.pl.voiceVerdict({ id: tracker.current?.trackId, key: v.key, side: v.side, conf: v.conf }))
    const onSamples = voiceOn ? (samples: Float32Array, rate: number) => {
      const t = tracker.current, cur = stRef.current
      if (!t || cur.status !== 'playing' || !lyricsOk(cur as any) || !cur.lyrics || !cur.id) return
      const ls = cur.lyrics, signature = `${cur.id}|${ls.length}|${ls[0]?.t}|${ls[ls.length - 1]?.t}|${cur.lyr?.source}|${cur.lyr?.matched}`
      if (signature !== sig.current) { sig.current = signature; labelSig.current = ''; t.setTrack(cur.id, ls) }
      // lines that carry a tag or a manual choice are labelled examples: they teach the model which voice is which
      const labels: Labels = {}
      ;(cur.voices || []).forEach((v: { src: string; side: string }, i: number) => { if ((v.src === 'tag' || v.src === 'manual') && (v.side === 'female' || v.side === 'male' || v.side === 'duet')) labels[keyOf(ls[i])] = v.side })
      const ls2 = JSON.stringify(labels)
      if (ls2 !== labelSig.current) { labelSig.current = ls2; t.setLabels(labels); t.refit() }
      if (!analyzer || analyzer.rate !== rate) analyzer = new FrameAnalyzer(rate)
      t.frame(progressOf(cur as any) + offRef.current, analyzer.analyze(samples))
    } : undefined

    const windows = /Windows/i.test(navigator.userAgent)
    const cap = startAudio(onBins, s.lowRes, (p) => {
      if (p.state === 'error' && !native && windows) {
        switching = true; cap.stop(); switching = false
        console.warn('Chromium loopback failed, switching to native capture:', p.message)
        native = startNative(onBins, s.lowRes, report, onSamples)
        return
      }
      report(p)
    }, onSamples)
    const again = () => cap.restart()
    window.addEventListener('pl-audio', again)
    return () => { window.removeEventListener('pl-audio', again); cap.stop(); native?.stop() }
  }, [s.beatsOn, s.beatSens, s.lowRes, s.mode, s.dualAudioReactive, s.dualVoiceMode, s.dualAutoVoice])
  return null
}

import { lineKey as keyOf } from './timing'

import type { Effect } from './fx'
import type { CardMode, CardPos } from './card'
import type { SceneName } from './scenes'
export type Line = { t: number; text: string; spk?: 'female' | 'male' | 'duet'; words?: { t: number; text: string }[] }
export type VoiceSide = 'female' | 'male' | 'duet' | 'unknown'
export type LineVoice = { side: VoiceSide; conf: number; src: 'manual' | 'tag' | 'audio' | 'none' }
export type VoiceInfo = { total: number; tagged: number; manual: number; audio: number; neutral: number; swapped: boolean }
export type LyrInfo = { id: string | null; status: 'loading' | 'found' | 'none' | 'instrumental' | 'unsynced' | 'error' | 'disabled'; source: string; message: string; matched?: string; count?: number }
export type PState = { status: 'disconnected' | 'idle' | 'playing' | 'paused' | 'error'; id?: string; title?: string; artist?: string; artUrl?: string; album?: string; durationMs?: number; progressMs?: number; ts?: number; lyrics?: Line[] | null; voices?: LineVoice[] | null; voiceInfo?: VoiceInfo | null; error?: string; lyr?: LyrInfo }
export type Settings = {
  // lyrics look
  mode: 'minecraft' | 'space' | 'minimal' | 'custom' | 'dual-persona'; fontSize: number; color: string; glow: boolean; x: number; y: number; align: 'left' | 'center' | 'right'; speed: number; effect: Effect; artColors: boolean
  // dual persona
  dualGirlOn: boolean; dualBoyOn: boolean; dualGirlColor: string; dualBoyColor: string
  dualOutline: number; dualSize: number; dualX: number; dualY: number
  dualFont: 'sans' | 'serif' | 'mono'; dualLyricSize: number; dualLyricGlow: number
  dualAnimationSpeed: number; dualParticles: number; dualAudioReactive: boolean; dualTrail: number; dualOpacity: number
  dualGirlImage: string; dualBoyImage: string; dualVoiceMode: 'auto' | 'female' | 'male' | 'duet'; dualAutoVoice: boolean
  // app
  overlayOn: boolean; lowRes: boolean; startup: boolean; clientId: string; autoLookup: boolean; lyricOffsetMs: number
  // beats & flashes
  beatsOn: boolean; beatFlash: boolean; beatColors: 'rainbow' | 'accent'; beatIntensity: number; beatSens: number
  // now-playing card
  cardOn: boolean; cardScale: number; cardMode: CardMode; cardPos: CardPos; cardOpacity: number
  // reactive scene
  scene: SceneName; sceneOverlay: boolean; sceneWallpaper: boolean; sceneIntensity: number; sceneBg: number; sceneSmooth: boolean
  sceneColorMode: 'lyrics' | 'custom' | 'rainbow'; sceneColor: string; sceneBgColor: string   // sceneBgColor '' = same colour as the scene
  // intro words
  introOn: boolean; introText: string; introIdle: boolean; introFallbackSec: number
}
export type Info = { wsPort: number; wsToken: string; redirect: string; lyricsDir: string; connected: boolean; wsClients: number; state: PState }
declare global { interface Window { pl: any } }

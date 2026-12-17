# PiggyLyrics

Synced lyrics overlay (Minecraft-style glow text + now-playing card) for Windows, driven by your Spotify playback, plus a Wallpaper Engine web wallpaper that mirrors it.

**Status: partly tested (see Tests); the Electron app, Spotify and LRCLIB have not been run end-to-end from the authoring sandbox. `dist/` is stale: run `npm run build` after pulling these changes.** It was authored in a sandbox without network access, so `npm install`, the build, the installer and every integration still need to be verified on your machine. Expect to fix a few errors on first run.

## What is and isn't implemented
- Spotify sign-in (OAuth PKCE, no client secret), now-playing, pause/resume/seek/track change (polled every ~2 s, progress interpolated between polls).
- Lyrics (see below): automatic synced-lyrics lookup via LRCLIB, plus .lrc import / paste, all saved locally. Spotify has no documented lyrics API and none is used.
- Overlay: transparent, click-through, always-on-top window on the **primary** monitor. Lyric modes: Minecraft, Space, Minimal, Custom and Dual Persona. Can also draw a reactive scene and the now-playing card (see below).
- Wallpaper Engine wallpaper in `wallpaper/PiggyLyrics`, connecting to `ws://127.0.0.1:8765` with a token; auto-reconnects, scales with viewport (1080p–4K), FPS cap.
- Tray, start with Windows, low-resource mode, settings persisted, simple CPU/memory readout.
- **Lyric effects:** typewriter, scatter (words fly all over the screen), letter storm, blur, wave, glitch, bounce, random. Pick in the dashboard.
- **Beat & drop effects (wallpaper only):** the wallpaper listens to Wallpaper Engine's audio feed and pulses on every beat; on a drop (a big hit after a breakdown) it adds a flash, shockwave ring, screen shake and particle burst. Wallpaper properties: *Beat & drop effects* on/off and *Beat sensitivity*. To try it without Wallpaper Engine, open `index.html?token=…&demo=1` in a browser.
- **Beat light show in the desktop overlay:** one hidden window listens to the sound your PC is playing (Windows system-audio loopback, no microphone, nothing recorded) and runs the same beat/drop detector as the wallpaper. Every beat flashes the whole screen like a stage light (new colour each beat); drops go white-hot with a second punch. In the dashboard: switch the light show on/off, flash on/off, rainbow vs. your colour, brightness, beat sensitivity, **Test beat / Test drop** buttons, and a live audio meter. Also in the tray menu. Visual pulses are limited to about 3 per second; turn **Flash** off if flashing bothers you.
- **Now-playing card on/off:** dashboard switch or tray menu (also applies to the wallpaper).
- **Not implemented:** Tailwind, per-monitor overlays, bundled pixel font, user-supplied background images.

## What's new in this version
**Reactive scenes** (`src/scenes.ts`): six audio-reactive canvas backgrounds: *Aurora, Spectrum, Scatter* (sparks that burst apart on beats), *Pulse rings, Warp, Blocks* (Minecraft-style columns + falling pixels). Pick one in the dashboard (**Reactive scene**), and choose where it shows: the Wallpaper Engine wallpaper (always on a dark base) and/or the desktop overlay (see-through glow; the *Background darkness* slider dims the desktop behind it). The wallpaper feeds the scene from Wallpaper Engine's audio listener; the overlay gets the spectrum from the hidden audio window (64 bytes ≈30×/s, only relayed while a scene is selected). Scene colour is independent of the lyrics: *Match lyrics*, *Custom* (swatches + picker) or *Rainbow* (slow hue cycle), plus a separate backdrop colour (pick black for pure black). With no audio the scenes fall back to a calm "breathing" motion. The overlay scene is off by default (it covers your whole screen); the wallpaper scene is on. The overlay audio spectrum is also relayed when Dual Persona is selected and its audio-reactive option is enabled.

**Now-playing card modes** (`src/card.ts`): *Glass*, *Vinyl* (spinning record), *Pill*, *Background* (giant outlined ghost lettering and a soft cover glow that dissolves into the scene, so it looks like part of the wallpaper), and *Bar* (strip along the top/bottom edge). Any corner, size 50–250 %, opacity. Scattered lyric words steer clear of the card's corner.

**Intro words**: type your own text (up to 3 lines) and it appears with the current lyric effect *before the song's lyrics start*, then fades away the moment the first lyric line with words begins. Rules: shown while nothing is playing (optional), while lyrics are loading, and until the first line when synced lyrics exist; if a song has no synced lyrics it is shown for the first N seconds (default 10, 0 = never). Applies to both overlay and wallpaper; the Intro page's preview loops *your words → first lyric*.

**Colours from album art** (optional): lyrics, scene, card and flashes take a vivid colour from each cover; falls back to your colour if the image can't be read.

**Dual Persona**: an optional transparent artwork mode with the supplied pink-and-blue back-to-back silhouette artwork, outward lyric streams, connecting light trails and a lightweight audio-reactive particle field. Select it from **Lyrics look**; its dedicated dashboard page controls visibility, colors, artwork PNGs, placement, scale, motion, glow and transparency. Custom PNGs are kept in the local settings file (up to 2 MB and 2048 × 2048 pixels per image). Settings persist across restarts and can be reset independently.

**Dual Persona lyrics (rewritten).** `src/personaFx.ts` is a single 2D-canvas engine: every lyric line is rendered once into cached glow textures, so a frame is only a few `drawImage` calls (nothing is drawn while no lyric is on screen). Lines flow out of the girl's mouth to the LEFT (pink) or the boy's to the RIGHT (blue), fade in/out, leave glowing light trails and particles, and light up word by word. Several lines at once never overlap: each side has its own lane and lines in the same lane stack. Beats pulse the glow and burst particles. Unclear or duet lines go to a centre lane (neutral white, or a pink→blue gradient for duets). Word timing uses real word timestamps when the `.lrc` has them (enhanced LRC `<mm:ss.xx>`); LRCLIB only has line timestamps, so otherwise each line's words are spread over the line by syllable count, which is an estimate.

**Who sings which line** (`electron/voices.cjs`, `src/voice.ts`). Spotify does not provide vocalist gender and LRCLIB lines do not say who sings them, so this is decided per line from, in order of trust:
1. **Your manual choice** (Dual Persona page → *Singers in this song*: G / B / 2 / ↺ per line, quick buttons for the current line, *Swap detected girl / boy*, *Forget detected voices*). Saved per song.
2. **Speaker tags in the `.lrc`**: `[F]`, `[M]`, `[D]`, `{F}`, `(M)`, `F:`, `Female:`, `Both:`… (the old parser silently stripped these tags, so tag routing never worked).
3. **Audio analysis** of the system-audio loopback (no microphone, nothing recorded or uploaded): fundamental frequency plus the harmonic spectral envelope (formant-like brightness and tilt) of the audio inside each lyric line's time window. Per song the lines are clustered into one or two voices, and a voice is named girl/boy only if tagged/manual lines vote for it, or if pitch AND timbre both agree strongly. Pitch alone is never used, and singers are never alternated by lyric order. Verdicts are cached per song, so a replay is instant.
4. **Otherwise neutral, in the centre.** Lines wait about one second for a verdict, then show neutrally.
A side is fixed when a line appears and does not jump while it is on screen. Tagged and manual lines also teach the audio model which voice is which for the rest of the song.

**Limits you should know about** (measured with synthetic singers, see tests; not yet verified on real recordings): the audio path only decides one singer at a time. It cannot reliably hear a male and a female singing *simultaneously* in a full mix, so simultaneous singing is supported through tags (`[D]`, or two same-timestamp lines tagged `[F]`/`[M]`), the *Duet* button, or *All duet*. Two singers of the same gender are not split. The first lines of a song stay neutral until enough has been heard. In synthetic tests about 1 % of lines went to the wrong side and 20–60 % stayed neutral depending on the scenario, so expect more neutral lines than wrong ones; use *Swap* or per-line buttons when a real song is off. Spotify's own audio-analysis endpoints are not used (restricted for new apps and they have no gender data anyway).

**New dashboard**: sidebar pages (Home, Lyrics look, Dual Persona, Reactive scene, Now-playing card, Intro words, Beats & flashes, Lyrics & timing, Connect, Advanced), a live preview that renders a true 1920×1080 stage (or a demo song when nothing is playing), one-click **Looks** (Minecraft Classic, Neon Club, Deep Space, Aurora Chill, Scatter Party, Pulse, Clean & Quiet), real switches/segmented controls, double-click a slider label to reset it, a getting-started checklist, and a Wallpaper Engine connected indicator.

**Architecture note:** `src/fx.ts`, `core.ts`, `scenes.ts` and `card.ts` are import-free and are inlined into `wallpaper/PiggyLyrics/index.html` by `npm run sync` (runs as part of `npm run build`), so the overlay, the dashboard preview and the wallpaper share one implementation. Preview the wallpaper without anything running: open `wallpaper/PiggyLyrics/index.html?demo=1` in a browser; extra query parameters override settings, e.g. `&scene=rings&cardMode=vinyl&cardPos=br&introOn=1&introText=Hello&color=%236ef0c4`. Wallpaper Engine gets one extra property, *Reactive scene*, as a local kill-switch.

## Lyrics system
Resolution order for the playing song: (1) your saved/imported `.lrc` → (2) earlier LRCLIB result cached on disk → (3) LRCLIB lookup (https://lrclib.net, free public API; only if "Look up synced lyrics automatically" is on). When on, title, artist, album and duration are sent to lrclib.net. A result is accepted only if title, artist and duration (±4 s) all match the playing track; otherwise it is "not found". Lyrics are stored per Spotify track id, so lyrics from one song cannot show during another.
The dashboard Status panel shows Spotify / Song / Lyrics / Source / Sync state and a live Activity log. Use **Import .lrc…** or **Paste lyrics…** when lookup fails (saved to `%APPDATA%/piggylyrics/lyrics/Artist - Title.lrc`), **Search again** to bypass the cache, and the **Sync offset** slider if lines run early/late.

## Tests
`npm test` runs 98 tests, including: singer analysis on synthetic voices (pitch tracking, solo, duet, instrumental, tags/manual teaching the model), the singer store and IPC, and the Dual Persona engine against a fake canvas (lanes, flow, no overlap, neutral fallback, idle cost). Earlier tests, 52 of them: a beat-detector test on synthetic music (kicks, breakdown, drop); lyrics matching/parsing/cache/race protection; the real `main.cjs` poll→lookup→state pipeline with Electron, Spotify and LRCLIB mocked (including validation of every new setting); the intro-words rules and timing helpers; every reactive scene drawn against a fake canvas (events, resize, low-res, silence, extreme input); and checks that the generated wallpaper page is up to date, parses, and uses no syntax newer than ES2018. Live Spotify/LRCLIB were not reachable from the authoring sandbox, so those two live connections are untested.

## Setup
1. Install Node 20+.
2. Create an app at https://developer.spotify.com/dashboard. Add redirect URI `http://127.0.0.1:8888/callback`. Add yourself under User Management (Development Mode requires the app owner to have Premium).
3. `npm install`, then `npm run dev` (or `npm start`).
4. Paste the Client ID in the app → Connect. (Optional: copy `.env.example` to `.env`.)
5. `npm run dist` builds an NSIS installer in `release/` (per-user, no admin rights).

## Wallpaper Engine
Copy `wallpaper/PiggyLyrics` into `.../wallpaper_engine/projects/myprojects/`, select it, paste the auth token from the dashboard into its properties. The desktop app must be running (it can live in the tray) since it holds the Spotify connection.

## Fonts
For the Minecraft look, install a Minecraft-style font you are licensed to use (family name "Minecraft", "Press Start 2P" or "Silkscreen"); otherwise a monospace fallback is used.

## Troubleshooting
- *Sign-in fails / INVALID_CLIENT*: redirect URI must match exactly; port 8888 must be free.
- *Status "error: Spotify API 403"*: your account isn't added to the app's users.
- *Wallpaper says reconnecting*: app not running, wrong token, or port 8765 in use.
- *No lyrics*: file name must match `Artist - Title.lrc` exactly (illegal filename characters become `_`).
- *Audio: error "Could not start audio source"*: Chromium cannot open some USB/Bluetooth output drivers. The app then automatically switches to a native Windows helper (PowerShell + WASAPI, see electron/Loopback.cs); the Audio line should change to "Listening to system audio (native)". If that also fails, the line shows why. Check the default output device in Windows Sound settings.
- *Nothing shows in overlay*: toggle "Show lyrics overlay", or use the tray menu.

## Security
Tokens encrypted with Electron safeStorage (DPAPI); WebSocket and OAuth listeners bind to 127.0.0.1 only; WS needs a random token and has a 1 KB message cap; renderer is sandboxed with context isolation; settings are validated in the main process.
#   P i g g y - s - L y r i c s  
 
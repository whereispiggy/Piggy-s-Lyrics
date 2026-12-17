# PiggyLyrics

A Windows desktop lyrics overlay that syncs with your Spotify playback,
with animated lyric effects, audio-reactive visuals, a now-playing card,
and an optional Wallpaper Engine wallpaper.

> **Project status:** Some features have automated tests, but the full
> Electron + Spotify + LRCLIB + Wallpaper Engine workflow has not yet
> been verified end-to-end on a clean machine. After cloning, install
> dependencies and build locally. If something fails on first launch,
> check the troubleshooting section and report the exact error.

------------------------------------------------------------------------

## Contents

-   [Features](#features)
-   [Requirements](#requirements)
-   [Installation](#installation)
-   [Connect Spotify](#connect-spotify)
-   [Using PiggyLyrics](#using-piggylLyrics)
-   [Lyrics and timing](#lyrics-and-timing)
-   [Wallpaper Engine setup](#wallpaper-engine-setup)
-   [Development commands](#development-commands)
-   [Project structure](#project-structure)
-   [Troubleshooting](#troubleshooting)
-   [Privacy and security](#privacy-and-security)
-   [Current limitations](#current-limitations)

## Features

### Spotify and lyrics

-   Sign in to Spotify using OAuth PKCE. No Spotify client secret is
    required.
-   Display the current track and control playback (pause, resume, seek,
    and track changes).
-   Automatically look up synced lyrics through
    [LRCLIB](https://lrclib.net), or import/paste your own `.lrc`
    lyrics.
-   Save lyrics locally by Spotify track ID so lyrics do not carry over
    to another song.
-   Adjust lyric timing with the sync-offset setting.

### Desktop overlay

-   Transparent, click-through, always-on-top lyrics overlay on the
    primary monitor.
-   Lyric looks include Minecraft, Space, Minimal, Custom, and Dual
    Persona.
-   Effects include typewriter, scatter, letter storm, blur, wave,
    glitch, bounce, and random.
-   Optional now-playing card with Glass, Vinyl, Pill, Background, and
    Bar styles.
-   Optional intro words that appear before the song's lyrics begin.

### Audio-reactive visuals

-   Reactive scenes include Aurora, Spectrum, Scatter, Pulse Rings,
    Warp, and Blocks.
-   Beat and drop effects can trigger flashes, rings, shake, and
    particles.
-   Desktop light show uses Windows system-audio loopback. It does not
    use a microphone or record audio.
-   Configure colours, brightness, sensitivity, and visual effects in
    the dashboard.

### Dual Persona

-   Lyrics can flow to a pink or blue side, with a neutral centre lane
    for unclear vocals.
-   Manually assign lines to a singer, use supported speaker tags in
    `.lrc` files, or let the app estimate the singer from system audio.
-   Singer detection is an estimate. It can be wrong, and simultaneous
    vocals are not reliably separated automatically.

### Wallpaper Engine

-   Includes a web wallpaper in `wallpaper/PiggyLyrics`.
-   The wallpaper connects to the running desktop app over a local
    WebSocket connection.
-   The desktop app must remain running (it can be minimized to the
    system tray).

------------------------------------------------------------------------

## Requirements

Before installing, make sure you have:

-   Windows 10 or Windows 11.
-   [Node.js 20 or newer](https://nodejs.org/) (npm is included with
    Node.js).
-   A Spotify account.
-   A Spotify Developer application and its Client ID.
-   [Wallpaper Engine](https://www.wallpaperengine.io/) only if you want
    to use the included wallpaper.

You may also want a Minecraft-style font installed for the Minecraft
lyric look. The app falls back to a monospace font if one is not
available.

## Installation

### 1. Download the project

Clone the repository:

``` powershell
git clone YOUR_REPOSITORY_URL
cd PiggyLyrics
```

Or download the repository as a ZIP from GitHub, extract it, and open
the project folder in PowerShell or a terminal.

Replace `YOUR_REPOSITORY_URL` with the actual GitHub repository URL.

### 2. Install Node.js

Install Node.js 20 or newer from [nodejs.org](https://nodejs.org/).
Close and reopen your terminal after installing.

Check that Node.js and npm are available:

``` powershell
node --version
npm --version
```

### 3. Install project dependencies

From the folder containing `package.json`, run:

``` powershell
npm install
```

Wait for the installation to finish. If npm reports an error, keep the
full error output for troubleshooting.

### 4. Create a Spotify Developer app

1.  Open the [Spotify Developer
    Dashboard](https://developer.spotify.com/dashboard).

2.  Create an application.

3.  Open the app's settings.

4.  Add this exact Redirect URI:

    `http://127.0.0.1:8888/callback`

5.  Save your changes.

6.  Copy the app's **Client ID**.

7.  If your Spotify app is in Development Mode, add the Spotify account
    you will use under the app's User Management settings. Spotify may
    require the app owner to have Premium for Development Mode access.

Do not put a Spotify client secret in the app. PiggyLyrics uses OAuth
PKCE and does not need one.

### 5. Start PiggyLyrics

For development mode:

``` powershell
npm run dev
```

You can also try:

``` powershell
npm start
```

When the app opens, go to **Connect**, enter your Spotify Client ID, and
complete the Spotify sign-in flow.

If the project does not start, see [Troubleshooting](#troubleshooting).

### 6. Optional environment file

The repository may include `.env.example`. If you need the optional
environment configuration:

``` powershell
Copy-Item .env.example .env
```

Only add values that the project actually documents as environment
variables. The Spotify Client ID can be entered in the app's Connect
page.

------------------------------------------------------------------------

## Connect Spotify

1.  Launch PiggyLyrics.
2.  Open the **Connect** page in the dashboard.
3.  Paste your Spotify **Client ID**.
4.  Select the Spotify sign-in/connect option.
5.  Sign in to the Spotify account you added to your Developer app.
6.  Return to PiggyLyrics and start playing music on Spotify.

The dashboard should show connection and playback information. Spotify
playback controls and the lyrics overlay depend on the app being
connected successfully.

## Using PiggyLyrics

The dashboard is divided into pages. Names may vary slightly as the
project changes.

  -----------------------------------------------------------------------
  Dashboard page                      What it does
  ----------------------------------- -----------------------------------
  **Home**                            Getting-started checklist, status,
                                      activity log, and live preview.

  **Lyrics look**                     Choose the lyric style and visual
                                      effect.

  **Dual Persona**                    Configure the two-sided lyric
                                      artwork and singer assignments.

  **Reactive scene**                  Choose an audio-reactive
                                      background, colours, and where it
                                      appears.

  **Now-playing card**                Enable and customize the
                                      current-song card.

  **Intro words**                     Set up text that appears before the
                                      first lyric line.

  **Beats & flashes**                 Configure beat detection, light
                                      flashes, sensitivity, and test
                                      effects.

  **Lyrics & timing**                 Import lyrics, search again, and
                                      adjust synchronization.

  **Connect**                         Configure and connect your Spotify
                                      account.

  **Advanced**                        Additional settings and performance
                                      options.
  -----------------------------------------------------------------------

### Choose a lyric style

1.  Open **Lyrics look**.
2.  Select a look, such as Minecraft, Space, Minimal, Custom, or Dual
    Persona.
3.  Choose an effect and adjust its settings.
4.  Use the live preview to check the result.
5.  Enable the desktop overlay when you are ready.

The overlay is click-through and appears on the primary monitor.
Reactive scenes on the desktop overlay are off by default because they
cover the screen.

### Use a preset look

The dashboard includes one-click looks such as Minecraft Classic, Neon
Club, Deep Space, Aurora Chill, Scatter Party, Pulse, and Clean & Quiet.
Selecting a preset is a quick way to apply a coordinated visual setup.

### Configure the now-playing card

1.  Open **Now-playing card**.
2.  Turn the card on.
3.  Pick a style: Glass, Vinyl, Pill, Background, or Bar.
4.  Adjust its corner/position, size, and opacity.

The card setting also applies to the Wallpaper Engine wallpaper.

### Add intro words

1.  Open **Intro words**.
2.  Enter up to three lines of text.
3.  Choose when the intro should appear.
4.  Preview the transition from your intro text to the first lyric.

If a track has no synced lyrics, the intro can be shown for a configured
number of seconds. Set the duration to `0` to disable that fallback.

### Enable the desktop beat light show

1.  Open **Beats & flashes**.
2.  Enable the light show.
3.  Choose whether flashes are enabled.
4.  Select rainbow colours or a custom colour.
5.  Adjust brightness and beat sensitivity.
6.  Use **Test beat** or **Test drop** to preview the effects.

The app listens to Windows system audio through loopback, not through
your microphone. Visual pulses are limited to about three per second.
Turn Flash off if flashing effects bother you.

------------------------------------------------------------------------

## Lyrics and timing

PiggyLyrics checks for lyrics in this order:

1.  Lyrics you previously imported or saved for the track.
2.  A previously cached LRCLIB result.
3.  A new LRCLIB lookup, if automatic lookup is enabled.

Spotify does not provide the lyrics API used by this project. Automatic
synced-lyrics lookup uses LRCLIB instead.

When automatic lookup is enabled, the track title, artist, album, and
duration are sent to LRCLIB. The result is checked against the playing
track before it is accepted.

### Import an `.lrc` file

1.  Open **Lyrics & timing**.
2.  Choose **Import .lrc...**.
3.  Select the `.lrc` file for the current song.

The file is saved locally. The expected filename format is:

``` text
Artist - Title.lrc
```

### Paste lyrics

1.  Open **Lyrics & timing**.
2.  Choose **Paste lyrics...**.
3.  Paste timestamped LRC content.
4.  Save it for the current track.

A basic LRC line looks like this:

``` text
[00:12.50]Example lyric line
[00:16.20]Another lyric line
```

Enhanced LRC files can include word-level timestamps. Those timestamps
improve word-by-word timing in Dual Persona. If only line timestamps are
available, word timing is estimated.

### Fix lyrics that are early or late

Open **Lyrics & timing** and adjust **Sync offset**. If the lyrics
appear too early, move the offset later; if they appear too late, move
it earlier.

Use **Search again** to bypass the cached lookup and request lyrics
again.

------------------------------------------------------------------------

## Wallpaper Engine setup

The included wallpaper is located here:

``` text
wallpaper/PiggyLyrics
```

### Install the wallpaper

1.  Make sure PiggyLyrics is installed and connected to Spotify.

2.  Open your Wallpaper Engine projects folder. It is commonly located
    at:

    ``` text
    ...\Steam\steamapps\common\wallpaper_engine\projects\myprojects\
    ```

3.  Copy the complete `PiggyLyrics` folder into `myprojects`.

4.  Open Wallpaper Engine.

5.  Find and select the PiggyLyrics wallpaper.

6.  Open the wallpaper's properties.

7.  Copy the authentication token from the PiggyLyrics dashboard into
    the wallpaper's token property.

8.  Keep the PiggyLyrics desktop app running. It can remain minimized in
    the system tray.

The wallpaper connects to:

``` text
ws://127.0.0.1:8765
```

If it keeps reconnecting, check that PiggyLyrics is running, the token
matches, and port `8765` is not being used by another application.

### Preview without Wallpaper Engine

You can preview the wallpaper in a browser:

``` text
wallpaper/PiggyLyrics/index.html?demo=1
```

The app's build process also synchronizes shared visual code into the
wallpaper page.

------------------------------------------------------------------------

## Development commands

Run these commands from the project root:

  Command           Purpose
  ----------------- --------------------------------------------------
  `npm install`     Install dependencies.
  `npm run dev`     Launch the development app.
  `npm start`       Start the app using the start script.
  `npm test`        Run the automated test suite.
  `npm run sync`    Synchronize shared code into the wallpaper page.
  `npm run build`   Build the app and synchronize the wallpaper.
  `npm run dist`    Build a Windows installer.

The project currently documents 98 automated tests. They cover areas
such as lyrics parsing and matching, beat detection, reactive scenes,
singer-analysis logic, and the Dual Persona rendering engine. Passing
tests do not replace testing the real Spotify, LRCLIB, Electron, and
Wallpaper Engine integrations.

### Build a Windows installer

After installing dependencies, run:

``` powershell
npm run dist
```

The project is configured to create an NSIS installer in the `release/`
folder. The installer is intended for per-user installation and should
not require administrator rights.

If you have changed the source code, rebuild before distributing the
installer. Do not rely on an old `dist/` folder.

------------------------------------------------------------------------

## Project structure

A few important locations:

``` text
PiggyLyrics/
├── electron/                 # Electron main-process code and helpers
├── src/                      # Dashboard and shared application source
├── wallpaper/
│   └── PiggyLyrics/           # Wallpaper Engine web wallpaper
├── .env.example               # Optional environment-variable template
├── package.json               # Scripts and dependencies
└── README.md
```

Some key source files mentioned by the project:

-   `src/fx.ts` --- lyric visual effects.
-   `src/core.ts` --- shared lyric/rendering logic.
-   `src/scenes.ts` --- reactive canvas scenes.
-   `src/card.ts` --- now-playing card styles.
-   `src/personaFx.ts` --- Dual Persona lyric rendering.
-   `src/voice.ts` and `electron/voices.cjs` --- singer-analysis logic.

------------------------------------------------------------------------

## Troubleshooting

  -----------------------------------------------------------------------
  Problem                             Things to check
  ----------------------------------- -----------------------------------
  Spotify sign-in fails or shows      Make sure the Redirect URI is
  `INVALID_CLIENT`                    exactly
                                      `http://127.0.0.1:8888/callback`,
                                      the Client ID is correct, and port
                                      `8888` is available.

  Spotify API returns `403`           Check that the Spotify account is
                                      listed in your Developer app's User
                                      Management settings and that your
                                      app is allowed to use Development
                                      Mode.

  Wallpaper Engine keeps reconnecting Make sure PiggyLyrics is running,
                                      the wallpaper token matches the
                                      dashboard token, and port `8765` is
                                      available.

  No lyrics appear                    Confirm the correct Spotify track
                                      is playing, check the dashboard's
                                      Lyrics and Source status, enable
                                      automatic lookup, or import/paste
                                      an `.lrc` file.

  Imported lyrics are not found       Check the expected
                                      `Artist - Title.lrc` filename.
                                      Characters Windows does not allow
                                      in filenames are replaced with
                                      underscores.

  Lyrics are out of sync              Adjust **Sync offset** on the
                                      Lyrics & timing page.

  Overlay is not visible              Check that **Show lyrics overlay**
                                      is enabled in the dashboard or
                                      system-tray menu.

  Audio source fails to start         Check the default Windows output
                                      device in Sound settings. Some
                                      USB/Bluetooth drivers may not work
                                      with Chromium's audio source. The
                                      app may fall back to its native
                                      Windows audio helper; check the
                                      dashboard's Audio status for the
                                      result.

  App does not start after installing Confirm you are using Node.js 20+,
  dependencies                        run `npm install` again, and
                                      capture the complete terminal
                                      error.
  -----------------------------------------------------------------------

If you report a bug, include your Windows version, Node.js version, the
command you ran, and the full error message. Never include access tokens
or private credentials in a bug report.

------------------------------------------------------------------------

## Privacy and security

The project is designed to keep its local services on your computer:

-   Spotify authentication uses OAuth PKCE; a Spotify client secret is
    not required.
-   Tokens are stored using Electron `safeStorage` (Windows DPAPI).
-   The OAuth callback listener and wallpaper WebSocket bind to
    `127.0.0.1`.
-   The wallpaper WebSocket requires a random authentication token.
-   The renderer uses sandboxing and context isolation.
-   System-audio analysis uses loopback audio, not a microphone. The
    project describes this audio as locally analyzed, not recorded or
    uploaded.
-   When automatic lyric lookup is enabled, track metadata is sent to
    LRCLIB to find matching lyrics.

Do not share your Spotify tokens, wallpaper authentication token, or
local settings files publicly.

------------------------------------------------------------------------

## Current limitations

-   The desktop overlay currently targets the primary monitor;
    per-monitor overlays are not implemented.
-   The project does not include a bundled pixel font or user-supplied
    background-image feature.
-   Spotify does not provide the lyric or vocalist-gender data used by
    this project.
-   Automatic singer detection is an estimate. It cannot reliably
    separate two singers singing at the same time in a full mix. Use
    manual singer assignments or LRC speaker tags for duet sections.
-   Some real-world integrations have not yet been verified end-to-end.
    The first local install/build may expose issues that need fixing.

------------------------------------------------------------------------

## Credits and links

-   [Spotify Developer
    Dashboard](https://developer.spotify.com/dashboard)
-   [LRCLIB](https://lrclib.net)
-   [Node.js](https://nodejs.org/)
-   [Wallpaper Engine](https://www.wallpaperengine.io/)

**PiggyLyrics** --- made by Piggy.

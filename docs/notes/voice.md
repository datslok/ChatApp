# Voice, calls and screen sharing

Covers: `chatapp/voice.py`, `static/js/rooms.js`, `static/js/voice.js`, `static/js/video.js`, `static/app-audio.js`, `scripts/livekit.yaml`, `scripts/voice.ps1`, `tools/get_rnnoise.py`, `tools/make_call_sounds.py`

How voice works: the self-hosted LiveKit server, calls in DMs and groups, the floating call window, speaking
rings, and screen shares with their sound. What the web page does to the microphone (noise suppression, the gate,
push to talk) is in [voice-mic.md](voice-mic.md). The phone app's side of calls is in
[phone-calls.md](phone-calls.md); the Windows app's Rust code is in [desktop-app.md](desktop-app.md).

## The LiveKit server

Voice runs on a self-hosted LiveKit server.

- The program is `external/livekit/livekit-server.exe`, downloaded from github.com/livekit/livekit/releases (the
  windows_amd64 zip) and checked against `checksums.txt`. It is git-ignored.
- The server PC gets it from scripts\server\install.ps1, whose `$LiveKitVersion` should match this PC's (see
  [operations.md](operations.md)).
- Its settings are in `scripts/livekit.yaml`; it is started by `scripts/voice.ps1`.
- Its key and secret are `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` in `data\.env`.

| Port | Protocol | Use | How it gets in |
|------|----------|-----|----------------|
| 7880 | TCP | signalling | through the tunnel |
| 7881 | TCP | audio | forwarded on the router |
| 7882 | UDP | audio | forwarded on the router |

The page uses LiveKit's browser library, `static/livekit-client-<version>.umd.js`: the UMD build from npm,
checked against npm's integrity hash, served at `/livekit-client-<version>.umd.js`.

## Calls in DMs and groups

Server side: voice.py, "Calls in DMs and group DMs".

- The room is the DM's or group's key.
- `is_call_member` (never bots) gates /voice-token and "voice".
- `calls[channel]["ringing"]` is the set of people still being rung (in a DM: the other one).
- "dm_call" (who's in the call) goes to `call_people`.

### Where a call rings

Until 2026-11-27 the ring ("call") went to every connection someone had open, while the phone push already followed
`why_no_push`. So with the Windows app idle (nobody at the PC), my girlfriend's phone and PC both rang (the push log
showed "sent to the phone app" for that call). voice.py `ring` now picks the connections, with push.py `is_here`
(looking at the chat, or the Windows app with someone at the PC: the same test `why_no_push` uses):

- Somewhere they are: only there. (No push then either.) On both a phone and a PC in use, both ring.
- Nowhere: every connection but an idle PC's Windows app, plus the push. A background browser tab still rings,
  since the server can't tell whether anyone is at that PC.
- Only an idle PC and no device with push on (`has_push_on`): the idle PC rings after all, so it reaches someone.
- A connection that becomes `is_here` while a call still rings for them (back at the PC, or switched to that
  page) gets the ring then: server.py's "looking", like a page that opens mid-ring ("join"). A second "call" is
  harmless: rooms.js `startRinging` and the phone app ignore a call that already rings.

Test: tests/test_voice.py `test_a_call_rings_only_where_you_are`.

In a group:

- Everyone else rings.
- A decline only stops your own ringing (`call_answered` is sent to you).
- The first accept starts the call; the rest stop ringing after 30 s.
- The call ends when the room empties.

On the page (rooms.js `renderCallPanel`): a group's banner draws everyone in the call like the Lounge
(`renderGroupCallTiles`), while a DM's stays two tiles. 📞 Call joins without ringing when a call is already
going.

Testing: FastAPI's TestClient loses messages between connections (one event loop per connection), so test
ringing against real uvicorn + websockets clients.

## The floating call window

Since 2026-10-15, the user's wish, everywhere. Code: rooms.js, "The floating call window".

When you're in a call but looking at something else, `#call-float` shows makeTile's tile of whoever talked last
(`lastSpeakerId`; in a DM, the other one).

- It is drawn from renderLoungeView, which every call or page change reaches, and from showSpeaking when someone
  else talks.
- It sits over #messages (or whatever page is showing) in a corner.
- It is dragged with pointer events and snapped to the nearest corner (localStorage "callFloatCorner").
- A click opens the call. The click is caught in the capture phase, before makeTile's toggleFocus.

Phone: `mobile/src/CallFloat.js`, with PanResponder + Animated (the capture variant, so a tap stays the tile's).
It is 160px 16:9, like the web's phone size, keeps its corner in voice settings' floatCorner, and sits above the
text box.

## Speaking rings

Code: voice.js, "Who's talking".

Speaking is measured in the page, not with LiveKit's ActiveSpeakersChanged, which only reports loud voices and
only every 500 ms.

- rooms.js plugs an AnalyserNode into each remote microphone track (`setWebAudioPlugins`, before their volume).
- `checkSpeaking` runs every 50 ms: RMS over `SPEAKING_LINE` (-50 dB) counts as speaking, held for
  `SPEAKING_HOLD_MS`.
- Our own ring is the gate's `open` report (`gateOpen`), so it matches what we actually send.

## Screen shares

Code: video.js. H.264, no simulcast, `maintain-framerate` at 60 fps.

### Open: the stall of 2026-10-21

Not solved. In a DM call, a PC sharing from the Windows app (720p30 H.264, a video playing) to a phone elsewhere:
after about 6.5 minutes the share dropped to about 2 fps and the sound failed both ways. The server's
`logs\voice.log` showed only the PC's side going bad: screen audio loss, then ICE moving to the PC's other IPv6
address (temporary vs. permanent, same wired card), then mic packets lost with RttMax 16.8 s and video sender
reports about 5 s late. Nothing bad for the phone.

- **Ruled out:** the phone and its bandwidth, our phone code (no per-frame allocation), the LAN (the PC wired at
  1 Gbps), window throttling (the app was visible), GPU driver resets (no Windows events then). A 15-minute repeat
  stayed clean (the app about 50% of one core, the server 11-27% CPU). The server blocks ICMP ping.
- **When it's seen again:** ask for the exact time and a screenshot of the PC's connection popup ("held back by",
  the encoder), then read voice.log for the PC's participant around then (PacketsLost, RttMax, "ice reconnected")
  and the PC's System and Application event logs (`server-logs` skill).
- **A fix to try if it's Chromium throttling after all:** WebView2's `additionalBrowserArgs` (Tauri's
  `backgroundThrottling` doesn't work on Windows).

### The H.264 profile

Chromium on Windows only uses the graphics card (Media Foundation, e.g. NVENC) for H.264 profile `42001f`. For
LiveKit's default `42e01f` it uses OpenH264 on the CPU.

- So `scripts/livekit.yaml`'s `enabled_codecs` adds the `42001f` fmtp line.
- It must keep plain `video/h264` too: LiveKit checks the name alone first, and without it falls back to VP8.
- Changing it needs `deploy.ps1 -Voice`, which ends ongoing calls.
- To check, the connection popup (voice.js) shows each share's encoder, profile and "held back by".

### A shared window's sound

Since app 0.1.24, the user's wish: browsers send no sound for a shared window.

0.1.23 crashed with heap corruption: windows-rs's PROPVARIANT has a Drop that runs PropVariantClear, which
"freed" our stack blob, so it's ManuallyDrop now. Test such code in a small debug program first.

How it works:

- The track's label is "window:<HWND>:0" (checked in Edge, 2026-10-25).
- video.js `startAppAudio` passes the HWND to main.rs's `start_app_audio`.
- app_audio.rs: GetWindowThreadProcessId, then Windows' process loopback (ActivateAudioInterfaceAsync on
  VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK, INCLUDE_TARGET_PROCESS_TREE; Windows 10 2004+), 48 kHz stereo float,
  event-driven. It is refused for the app's own window (WebView2 plays the call), and stops by itself after 5 s
  unread.
- `static/app-audio.js` (an AudioWorklet, served at /app-audio.js, part of PAGE_VERSION) asks for more every 8
  blocks (~21 ms; the audio engine's clock isn't throttled in a minimised window).
- The page calls `invoke("read_app_audio")` (raw bytes = an ArrayBuffer), keeps 60 ms in hand, and skips back
  when it has more than 250 ms.
- It is published as ScreenShareAudio, musicHighQualityStereo + forceStereo (DTX/RED off).
- `stopAppAudio` is called by stopScreenShare, rooms.js's LocalTrackUnpublished and leaveVoice.

A whole screen keeps getDisplayMedia's systemAudio, asked for without echo cancellation, noise suppression or AGC,
and published like the window's. The user's wish: shared sound as it is; only the mic is processed.

This was only tested in a real call by the user (never play test sounds on this PC unasked).

### The "ChatApp is sharing your screen" bar

The user's wish: gone. WebView2/Chromium have no switch for it.

App 0.1.25's share_bar.rs `hide_share_bar` ShowWindow(SW_HIDE)s the first visible top-level window of a process
descended from ours (a Toolhelp snapshot: WebView2's msedgewebview2.exe) within 5 s.

**Not called since 2026-10-26.** It could hide the still-closing share picker instead of the bar, which left the
app unclickable (hand cursor everywhere) until a restart, and once the picker's Share button didn't respond. A
safer version would have to tell the bar from the picker (e.g. wait until the picker is gone, or match the bar's
size/position) and be tested on this PC first.

**The bar is honest: if it stays after a share, the capture is still running.** Fixed 2026-12-15. After a stop with
the 🖥️ button the share left the call, but the browser went on capturing the window, so the bar stayed.

- **Why:** the room is made with `stopLocalTrackOnUnpublish: false` (rooms.js, so the microphone survives leaving a
  call), and LiveKit then doesn't stop a screen share's tracks either. `stopScreenShare` (video.js) now stops them
  itself, like leaveVoice does. Not in LocalTrackUnpublished: LiveKit also unpublishes when it republishes after a
  reconnect.
- **The phone app** doesn't set that option.
- **Tested** in a test copy of the Windows app (WebView2 158.0.4370.61), sharing a window: before, the track was
  still "live" and the bar up in 3 of 3 stops; after, "ended" and the bar gone in 10 of 10.
- **To test it again** (opens windows, so ask first): a dev build with its own `identifier` (desktop-app.md), with
  `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` set to `--remote-debugging-port=... --mute-audio
  --auto-select-desktop-capture-source="<window title>"` (no picker), driven over the DevTools protocol.

## Planned (ROADMAP.md)

- **A soundboard:** short clips anyone in a call can play for everyone. Uploaded like custom emoji, a few built-in
  ones, its own volume.

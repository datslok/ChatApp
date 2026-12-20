# The microphone on the web page

Covers: `static/voice-gate.js`, `static/voice-denoiser.js`, `static/js/voice-settings.js`

What the web page does to the microphone before LiveKit sends it: choosing it, the low cut, noise suppression
(RNNoise and DeepFilterNet 3), the safety net and push to talk. Most of the code is in `voice.js`, whose other half
(and LiveKit, calls, screen shares) is in [voice.md](voice.md). Split from voice.md on 2026-12-05, at its budget.

## The chain

The microphone goes through Web Audio before LiveKit sends it, in this order:

- the low cut (below),
- noise suppression,
- mic volume,
- then the noise gate `static/voice-gate.js`, an AudioWorklet.

The AudioContext runs at 48 kHz for RNNoise and DeepFilterNet. Voice settings are kept in the browser (localStorage
"voiceSettings").

## Choosing the microphone

`openMic` asks for the chosen one with `deviceId: { exact }`. If it's gone (`OverconstrainedError` or `NotFoundError`:
unplugged, or new device ids after the permission was given again), it asks again with no device (the default) and
warns in the console. It also warns if the track's `getSettings().deviceId` isn't the chosen one.

- Why: until 2026-11-30 it was `{ ideal }`. Chromium weighs an ideal device against the other wishes (echo
  cancellation, gain, noise suppression), and on Windows (the Windows app's WebView2 too) it often took the Windows
  default instead, so the list did nothing.

**The old microphone is stopped before the new one is asked for** (since 2026-12-15). While one is open, Chromium
gives a new one on the same device the old one's clean-up, whatever is asked for (`getSettings()` tells).

- If the new one doesn't open, the old one is gone too: in a call `openMic` shows "Connected, no microphone".

**The filter is picked after the microphone has opened, and automatic gain is always on** (since 2026-12-20).

- The bug: someone very quiet after leaving a call and rejoining without a reload, normal again after one
  (2026-12-15 and 2026-12-20).
- Why: `openMic` picked the filter before asking for the microphone, and `loadStrongFilter` only switches over when
  one is open. With Extra strong's files cached, it was ready first, so nobody switched: the whole first call went
  through RNNoise, with the browser's automatic gain. Only a rejoin really had Extra strong, then without that gain.
- The fix of 2026-12-15 (stopping the old microphone first) missed this: its test had a stand-in for the filter that
  always came after the microphone.
- So sound judged in calls between 2026-11-23 and 2026-12-20 was probably often RNNoise's.
- Measured in headless Edge 159 with the real filter, Windows' text-to-speech as a fake mic, the voice as sent:

  | Voice at the mic | On | Extra strong without the gain | Extra strong now |
  |---|---|---|---|
  | Quiet (-48 dB) | -19.5 dB | -76.8 dB (taken for noise) | -20.1 dB |
  | Normal (-30 dB) | -19.7 dB | -23.2 dB | -20.1 dB |

  A rejoin measures the same as the first call, whether the microphone opens at once or after 1.5 s.

## The low cut

Code: voice.js, "The low cut". Since 2026-11-24, always on (not a setting), on PCs.

- Why: someone walking past a desk made very loud low rumbles for the others. The table's shaking reaches a mic
  standing on it (10–80 Hz, below voices), and in a quiet room the levellers (DeepFilterNet's `postGain`, up to
  +15 dB, or the browser's automatic gain) raised it like a voice; it also opened the gate.
- What: two `BiquadFilterNode` high-passes at `LOW_CUT_HZ` 90, Q 0.5412 and 1.3066: a 4th-order Butterworth.
  Computed with the cookbook formulas at 48 kHz: -52 dB at 20 Hz, -28 at 40, -14 at 60, -3 at 90, -0.4 at 120,
  nothing from 165 Hz up.
- It's first, before noise suppression, so neither the levellers nor the gate see the rumble. `openMic` connects
  the new mic to it and re-points its output (`disconnect()` first) when the noise suppression changes.
- One biquad (12 dB per octave) is too gentle: Chrome's own audio processing already has a mild high-pass, and the
  steps came through it. Other apps' internals aren't published; 80–100 Hz low cuts are the standard for speech
  (mics' "low cut" switches, broadcast). A shock mount or mic arm stops it at the source.

## Noise suppression

| Setting | What it is |
|---------|------------|
| "Extra strong" (PCs, the default since 2026-11-23) | DeepFilterNet 3, WorkAdventure's worklet (see below) |
| "On" (the default before) | RNNoise 0.2, in our own worklet |
| "Light" | the browser's own noise suppression |
| "Off" | neither |

"On" has been RNNoise 0.2 since 2026-11-07, the same model as the phone's. Before that it was sapphi-red's
2022 build of the old RNNoise.

- Our worklet is `static/voice-denoiser.js` (no-cache, part of PAGE_VERSION).
- It imports `static/jitsi-rnnoise-0.2.1/rnnoise-sync.js`: npm's `@jitsi/rnnoise-wasm` 0.2.1, with the wasm
  inline as base64, loaded synchronously once per module. It was checked against npm's integrity hash and is
  served at `/jitsi-rnnoise-0.2.1/rnnoise-sync.js` with a week's caching. Its LICENSE and RNNoise's COPYING lie
  beside it.

**The cap.** Bug reports #8/#9 heard keyboard clicks as "marbles", and voices cut out and then jumped in loud.
So `ORIGINAL` 0.1 of the original sound is mixed back in (a -20 dB floor). It is held back `LATE_BY` 2 frames,
because 0.2 outputs 960 samples late (measured); out of step it would sound hollow. With the 10 ms of collecting,
that makes 30 ms of delay in all.

**Tried and reverted: a gate that only opens for voices** (2026-10-29, commit 8b11423, reverted in 17a5376). For
keyboard noise in desktop calls, our own RNNoise worklet passed `rnnoise_process_frame`'s voice score to
voice-gate.js. In a Node simulation, typing alone no longer opened the gate, but in real calls "it didn't really
help": the noise heard likely comes while the gate is open anyway (typing while talking), or RNNoise leaks the
clicks itself, and a gate can't fix either. So don't build voice-score gating again; if keyboard noise comes up,
ask first when it's heard (while talking or in silence), and look at stronger suppression instead (which led to
the cap above and then Extra strong).

Any wasm worklet: an Emscripten import like `emscripten_memcpy_big` must return nothing. Returning the Uint8Array
made V8 convert 16 MB to a number, about 1 s per frame.

### Extra strong: DeepFilterNet 3

Since 2026-11-23, because clicks still came through as marbles after the cap. First an extra choice; the same
day, after the user tried it in a call ("it sounds good"), the default. Saved settings say "on" even when nobody
chose it (voiceSettings is saved whole on any change), so voice.js switches a saved "on" to "strong" once per
browser (the `noiseUpgraded` marker; going back to On afterwards sticks). Light and Off stay. It runs in each PC's
page, never on the server, and nothing is fetched from anyone's CDN.

PCs only for now. The phone version is on ROADMAP's parity list: libDF (Rust) built for Android in the
call-service module, next to RNNoise in `MicProcessor.kt`, after checking that phones keep up.

What other apps do (researched 2026-11-23): Discord and Jitsi's hosted service use Krisp (closed). OBS, Mumble and
werman's plugin offer RNNoise, whose known weakness is sharp sounds like keys. Chrome's WebRTC once had a keyboard
"transient suppressor", since removed. DeepFilterNet 3 is the open model newer projects move to.

The files:

- They come from npm's `@workadventure/noise-suppression` 0.2.0 (MIT). Only its DFN3 files are used, checked
  against npm's integrity hash: `deepfilternet.js` (the loader, an ES module), `deepfilternet-worklet-processor.js`,
  `df_bg.wasm` (libDF compiled to wasm, 15 MB) and `DeepFilterNet3_onnx.tar.gz` (the model, 8 MB).
- They're kept in `static/workadventure-ns-0.2.0/` with the package's LICENSE and DeepFilterNet's own MIT/Apache
  licences (fetched from its GitHub; the package left them out). The package's other 130 MB (DTLN, onnxruntime,
  silero) isn't used.
- They're served with a week's caching (a mount in server.py). Cloudflare brotli-compresses the wasm to 3.7 MB,
  so the download is ~12 MB. The model must not get `Content-Encoding: gzip`:
  the loader checks for gzip's first bytes itself (tests/test_misc.py).

voice.js, "Extra strong":

- `import()` loads it on first use, so only pages that choose it download it. Until it's ready RNNoise works,
  then `loadStrongFilter` calls `openMic` again to switch.
- `createDeepFilterNetAudioWorklet` gets two limits: the most attenuation while talking (`speechAttenuationDb`;
  unlimited sounds like dropouts) and in pauses, through its pause gate (`pauseAttenuationDb`, +30 ms of delay).
- `minSpeechFrames` 2: a sound must last 20 ms to open that gate, which key clicks don't.
- **Strength** (since 2026-11-24, `strongLevel`, the `#voice-strength` row, shown with Extra strong only).
  The user heard short words vanish completely: the pause gate only opens for a frame 10 dB above the floor
  that the denoiser kept (lost at most 15 dB), so a short "ja", "mm" or laugh the AI judges as noise stays at
  -45 dB. `STRONG_LEVELS`, talking/pauses in dB:

  | Strength | Talking | Pauses |
  |---|---|---|
  | Strong | 25 | 45 (the package's defaults) |
  | Medium (the default) | 20 | 30 |
  | Gentle | 15 | 15: the loader adds no pause gate when the two are equal, so nothing drops below -15 dB |

  The limits are fixed when the filter is made (`df_create`), so a change makes a new one
  (`loadStrongFilter` compares `strongFilter.level`). The old one keeps the mic until `openMic` has
  re-pointed the low cut, then it's disposed. A change made while one is being made is caught up in `finally`.
- Medium became the default the same day, after the user tried it in a call ("works great"). Strong was
  the default for a few hours, and voiceSettings is saved whole, so a saved "strong" switches to Medium once
  per browser (the `strengthUpgraded` marker, like `noiseUpgraded`).
- `postGain`: its leveller after the filter, on top of the browser's `autoGainControl` (off with Extra strong until
  2026-12-20, so that it wouldn't turn the background up in pauses, "pumping"; but see "Choosing the microphone").
  - It aims for -21 dB (`POST_GAIN_TARGET_DB`; the package's default is -23), which makes it as loud as On.
  - Its most boost is 6 dB (`POST_GAIN_MAX_DB`, since 2026-11-26; the package's default is 15). It only moves
    0.05 dB per 10 ms frame (5 dB/s) and only on frames above -45 dB, so quiet sounds in pauses (breaths, "mm")
    raised it, and the first words after a pause came through booming until it caught up (heard by the user's
    girlfriend). The other options stay the package's (an object for `postGain` is merged over its defaults).
    The gate's safety net (below) catches what still gets through.
- A load failure or the package's `onOverload` (this PC can't keep up) sets `strongProblem`: back to RNNoise until
  the page reloads, with a note under the setting (`#voice-noise-note`; "Downloading" shows only for the first
  filter, not for a change of strength). Any other choice disposes the filter.

Measured offline in headless Edge (2026-11-23), Windows' text-to-speech voice with synthetic key clicks:

| | Clicks with nobody talking | Speech | Clicks during speech |
|---|---|---|---|
| Input | -42.5 dB | -23.7 dB | -42.7 dB |
| RNNoise ("On", with the cap) | -58.3 dB | -23.9 dB | -53 dB |
| DeepFilterNet 3 | -87.5 dB | -24.0 dB | -50 dB |

Neither removes much of a click under speech (the voice hides it there anyway). The difference is in pauses:
RNNoise leaves clicks 16 dB down, still audible; DeepFilterNet removes them. It rendered 6 s in 0.6 s.

## The safety net

Code: voice-gate.js, since 2026-11-26, for every setting (also push to talk). A compressor that only turns down:
a 2.7 ms block louder than `LIMIT_DB` -14 (RMS; talking averages ~-23, loud syllables ~-15) loses 3 of every
4 dB above it (`LIMIT_RATIO` 4), with a 1 ms attack and a 0.3 s release, multiplied with the gate's own volume.
Added with the lower `postGain` boost, against the booming first words. Not the browser's `DynamicsCompressorNode`:
Chromium adds automatic "makeup gain" after it, which would turn everything up, background included. The level
meter and the gate still see the level before it.

## Push to talk

Code: voice.js, "Push to talk"; voice-settings.js, "Input mode". Not on phones.

- `inputMode` "ptt" sends the gate `{ptt, talking}`, and the key opens the gate instead of the line (with the
  same 0.3 s hold).
- The key is kept as `pttKey` (event.code, or "Mouse1/3/4"), `pttWindowsKey` (event.keyCode = Windows'
  virtual-key code for the layout) and `pttName`.
- While the page has focus, the page's own key events count (not letters typed in a text box; blur counts as
  released).
- Without focus, the Windows app's count: `set_push_to_talk` (main.rs, since 0.1.19) and a thread polling
  `GetAsyncKeyState` (user32, declared by hand) every 15 ms, calling `pushToTalkFromApp(down)` on changes.
  Never RegisterHotKey, which would steal the key.


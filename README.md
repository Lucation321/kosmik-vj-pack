# Kosmik VJ Pack

Audio-reactive generative visuals for **Resolume Arena**, played live with a **Hercules DJControl Mix Ultra**.
Everything runs inside Arena: the visuals are FFGL plugins (Windows and macOS), so there is no other software to run
next to it.

**Status: test release v0.1.** Download it from
[Releases](https://github.com/Lucation321/kosmik-vj-pack/releases/latest): the **Windows** zip or the **macOS** zip
(Apple Silicon and Intel). Each has a double-click installer and a step-by-step guide, `START HERE.txt`. The
composition and the controller mapping are the same on both. Tested on a Mac with the real Hercules; not yet on a
Windows PC, so Windows feedback is very welcome.

## What you will need
- Resolume Arena 7.29 or newer (Arena, not Avenue: the pack uses Advanced Output for projection mapping)
- Windows 10/11 64-bit with an up-to-date GPU driver, or macOS 13.4 or newer
- A Hercules DJControl Mix Ultra (the controller mapping is made for it)
- A microphone or line input for the audio reaction

## What's in it now (Phase 2: Classic)
- **Kosmik** (source, ID `KZMK`): every visual in one plugin, picked with the **Visual** option, so every clip has the
  same OSC/MIDI addresses (`.../video/source/kosmik/<param>`). Knobs Intensity, Speed, Organic, Hue, Glitch, Audio;
  Scene + Next scene, Look 1-4 + Next look / Store look (stored with the clip), Reset, Freeze, Scrub, Resolution
  (Global / Full / 75 / 50 / 33 %), Debug meters, Input and FPS read-outs. Set the clip's **FFT** to **External** and Arena's
  Preferences > Audio > External Audio FFT Input to your microphone for the audio reaction.
- **Kosmik Look** (effect, `KZLK`): the theme post stages (Glitch, Acid, Pixel, CRT, Prism, Tape, Neon, Haze, Liquid,
  Haunt) on any clip, layer or group.
- **Kosmik Router** (effect, `KZRT`, on the composition): gives each Hercules deck its own output group (left = layer
  A, right = layer B) with soft takeover; needs Arena's OSC input on port 7000.
- **Autopilot** (in the Kosmik Router, off by default): tick **Autopilot** and it plays when nobody does. After **AutoIdle**
  minutes (0-10) without a controller move or a clip launch it changes the scene of both decks' layers every
  **AutoEvery** bars (4 / 8 / 16 / 32, from Arena's tempo); **AutoDo** adds a slow hue drift, or also the next clip (the
  decks take turns, empty slots are skipped, a layer that plays nothing stays off). **AutoTouch**
  says what a touch does: *Wait* (it pauses, and comes back after AutoIdle minutes), *Stop* (it switches itself off until you
  switch it on again) or *Keep going* (the default: you play along while it runs). With Stop and Keep going it starts as soon as you
  switch it on. On the Hercules: page 2 pad 6 = Autopilot on / off.
  Status shows "AUTO waits" / "AUTO". Clip changes and noticing clip launches need Arena's web server on port 8080
  (Preferences > Webserver); scenes and hue work without it. Not noticed: knobs turned on a clip with the mouse.
- **Beat-exact** (off by default): beats from Arena's clock (Ableton Link), scenes on the next beat or bar, and drop
  detection with a flash or the next scene. Set per clip, or for all clips in the Kosmik Router. See `docs/beat-exact.md`.
- **Live lyrics** (macOS helper): the line being sung as moving type, recognised on this computer from your own
  songs, lyrics from LRCLIB. The Lyrics visual also shows any text you type. See `docs/lyrics.md`.
- **Kosmik FX** (effect, `KZFX`): people on screen. On a camera clip after Arena's Background Removal it turns the dancers'
  shapes into an outline, trails, stars, liquid, light rays or a cut-out in front of the logo. See `docs/crowd.md`.
- **Per-computer quality:** `Kosmik settings.txt` next to the plugins (created on first run, read live):
  `quality = full | high | medium | low` (100 / 75 / 50 / 33 % render size, or a percentage). Every clip whose
  Resolution is "Global" (the default) follows it, so one composition runs on a fast and a slow computer.
  For layers that cover only part of the projector, 720p clips also help:
  `python3 tools/make_test_composition.py --clip-size 1280x720`.
- Visuals: `visuals/<theme>/manifest.json` lists them (passes, feedback, textures, post stage, calm defaults). Only the
  selected visual is compiled; a shader that fails shows a test pattern and writes the error to Arena's log.

Build: `plugin/build_mac.sh [--dev] [--install]` on macOS (`--dev` reloads shaders from `visuals/` while Arena runs),
CMake on Windows (see `CMakeLists.txt`); CI builds both and a Windows self-test kit on every push.
New visual from the TouchDesigner rig: `python3 tools/td2ffgl.py <td.frag> visuals/<theme>/<name>.frag`, add it to the
theme's manifest (next free `id`, never reuse one), `python3 tools/check_shaders.py`.

## Layout (planned)
| Folder | Holds |
|---|---|
| `plugin/` | the FFGL plugin source (C++, built with the official Resolume FFGL SDK) |
| `visuals/` | one GLSL shader per visual, grouped by theme, plus a manifest with parameters and scenes |
| `assets/` | textures the visuals use (logo, font atlases) and their licences |
| `composition/` | the Arena composition: 10 theme decks, 4 output groups x 2 layers, 8 clips per layer |
| `midi/` | the Hercules MIDI mapping for Arena |
| `output-presets/` | Advanced Output templates (1 projector, 4 slices, ...) |
| `install/` | installers for Windows and macOS |
| `docs/` | the guide, the controller cheat sheet, troubleshooting |
| `tools/` | build and test scripts |

## Licence
- Code and shaders: MIT (see `LICENSE`): use, change and share them, keep the copyright notice.
- The Kosmik constellation logo and other Kosmik brand art in `assets/` are **not** covered by the MIT licence: all
  rights reserved. They are included only so the pack works as made; don't reuse them elsewhere.
- Third-party parts keep their own licences (Resolume FFGL SDK: BSD-3-Clause; fonts: SIL Open Font License),
  stored next to them.

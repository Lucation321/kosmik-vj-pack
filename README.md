# Kosmik VJ Pack

Audio-reactive generative visuals for **Resolume Arena**, played live with a **Hercules DJControl Mix Ultra**.
Everything runs inside Arena: the visuals are FFGL plugins (Windows and macOS), so there is no other software to run
next to it.

**Status: work in progress.** Nothing here is ready to install yet.

**Two versions, one pack:** every release will have a **Windows** zip and a **macOS** zip (Apple Silicon and Intel),
built from the same code, each with a double-click installer and a step-by-step guide. The composition and the
controller mapping are the same on both.

## What you will need
- Resolume Arena 7.29 or newer (Arena, not Avenue: the pack uses Advanced Output for projection mapping)
- Windows 10/11 64-bit with an up-to-date GPU driver, or macOS 13.4 or newer
- A Hercules DJControl Mix Ultra (the controller mapping is made for it)
- A microphone or line input for the audio reaction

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

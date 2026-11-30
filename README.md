# Kosmik VJ Pack

Audio-reactive generative visuals for **Resolume Arena**, played live with a **Hercules DJControl Mix Ultra**.
Everything runs inside Arena: the visuals are FFGL plugins (Windows and macOS), so there is no other software to run
next to it.

**Status: work in progress.** Nothing here is ready to install yet. When it is, every version will be on the
Releases page as one zip per system, with a double-click installer and a step-by-step guide.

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
Not decided yet. Until a licence file is added, all rights are reserved.

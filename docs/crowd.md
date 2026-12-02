# Crowd on screen (Kosmik FX)

**Kosmik FX** is an effect for a camera clip. It finds the people in the picture and turns their shape into a visual.

## Set it up
1. Put a camera on a clip: Arena's **Sources > Capture Devices**. Point the camera at the dancers, not at the screen.
2. On that clip add Arena's effect **Background Removal** (Arena 7.29 or newer).
3. Below it add **Kosmik FX**. The order matters: Background Removal first.
4. Set the clip's **FFT** in Kosmik FX to **External** for the audio reaction (as on every Kosmik clip).
5. To lay people over another visual, set the layer's blend mode to **Alpha**. With Add, dark parts are see-through.

## Styles
| Style | What you see |
|---|---|
| Outline | a neon tube around everybody |
| Trails | outlines that float away |
| Logo behind | the logo turns behind the people |
| Stars | a night sky inside the people |
| Liquid | flowing metal inside the people |
| Rays | light streams out from behind the people |

**NextStyle** goes to the next one (map it to a button).

## Knobs
Intensity, Speed, Organic, Hue, Glitch and Audio work as on the Kosmik clips. The Hercules knobs do not reach this effect yet.
- **Picture**: how much of the real camera picture stays. About 0.5 keeps the people recognisable inside the effect.
- Tested 2 December 2026 (Arena 7.29, M1 Max, built-in camera): all six styles follow one person well; 48-53 fps at 1080p
  with seven other Kosmik layers (57-60 without the camera). The room needs light.
- **Backdrop**: 1 = black behind it instead of see-through.
- **Threshold / Softness**: clean up the mask when bits are missing or flicker.

## Mask: how it finds people
- **Transparency** (default): what Background Removal leaves over. Without it the whole frame counts as "person".
- **Bright**: the bright parts. Good for a dark room with lit dancers.
- **Motion**: what differs from the empty room. It learns the room over about 10 seconds, so start it with
  nobody in view if you can. People who stand still slowly disappear, and early on you may see ghosts. The camera must not move.

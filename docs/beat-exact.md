# Beat-exact: Arena on the DJ's beat

1. Put the DJ computer and the Arena computer on the same network (or run both on one computer).
2. DJ app: turn on **Ableton Link** (djay: the Link setting; most DJ apps have one).
   In djay Pro (Mac): speaker icon top left > Ableton Link, and Sync on at the deck that plays.
3. Arena: menu View > **Show Ableton Link**, then click the Link button in the toolbar. Arena's BPM now follows the DJ app.
4. In the **Kosmik Router** (on the composition) set the three switches for every clip at once:

| Switch | Choices | What it does |
|---|---|---|
| AllBeat | Audio / Tempo | Tempo = beats come exactly from Arena's clock. Audio = from the bass the mic hears. |
| AllSceneOn | Now / Beat / Bar | When a Next scene press (or the Autopilot's) takes effect. |
| AllDrops | Off / Flash / Next scene / Flash + scene | What happens when the music drops. |

"Clip" (the default) leaves every clip's own setting alone. The clips have the same settings: **Beat**, **Scene on**,
**Drops**. Switching back to "Clip" keeps what the clips have now.

**Drops** are heard, not read from the tempo: the bass was there, went quiet for 3 seconds or more while other sound
played on, and comes back. At most one every 15 seconds. It needs the clip's FFT on External and a working mic. Each
clip starts listening when it starts playing and needs about 8 seconds of bass first.

The **DROP** button changes the scene at once, whatever "Scene on" says. It flashes too if Drops includes Flash.

Without Link, Beat = Tempo follows Arena's own BPM (tap it in).


## Drops and buildups from djay Pro 6 (it knows them before they come)
1. djay Pro 6 (Mac or Windows): Settings > Advanced > **Enable OSC**, port **7010**. IP address: 127.0.0.1 when djay runs on
   the Arena computer, otherwise the Arena computer's address on the shared Wi-Fi or hotspot.
2. Kosmik Router: **Djay** = Strobe builds / Flash + scene / Dark, then bang / Mix. **DjayAmount** = how strong.
   **Strobe builds** and **Mix** flash fast: they can be dangerous for people with photosensitive epilepsy.
3. The Router's Status shows what it hears, e.g. `djay: Buildup > Drop` (`djay?` = nothing arrives).

Songs djay has no sections for change nothing. With Autopilot on, scenes follow djay's sections instead of counted bars.
Set AllDrops to Off or Clip, otherwise drops heard by the microphone flash too. The port is only open while Djay is on.
If djay also reacts to the Hercules: djay Settings > MIDI Devices > Configure > untick "Enable DJControl ...".
Test without sound: `python3 tools/djay_sim.py` (stop OSC in djay first).

# Kosmik VJ Pack: Windows self-test (about 20 minutes)

Thank you for testing! You need a Windows 10/11 PC (not an ARM laptop), and the Hercules DJControl Mix Ultra if you
have it. You don't need a Resolume licence: the free demo works and only adds a watermark.
Write your answers into a text file (or just a message) as you go. The numbers in brackets are what to send back.

## 1. Install

1. Install Resolume Arena 7.29 or newer from resolume.com (Download > Arena). Start it once, then quit it.
2. Unzip this kit anywhere (e.g. Downloads), then double-click **Install Kosmik VJ.bat**.
   - If Windows says "Windows protected your PC": click **More info > Run anyway** (the script only copies files).
   - It copies the plugins into `Documents\Resolume Arena\Extra Effects` and the test composition into
     `Documents\Resolume Arena\Compositions`, then lists what it installed.
   - [1] Copy or photograph the list it shows, or any error.

## 2. Plugins found

1. Start Arena. Menu **Composition > Open...** and pick **Kosmik Selftest.avc**.
2. In the browser on the right: **Sources** tab, search "Kosmik"; **Effects** tab, search "Kosmik".
   - [2] Do you see the source **Kosmik** and the effects **Kosmik Look** and **Kosmik Router**? (yes / no)
3. If a clip shows a purple/black striped picture, a shader failed: that's useful, keep going.

## 3. Picture, frame rate, GPU

1. Click the clips in columns **Tunnel**, **Fluid**, **Grid**, **Logo** one after another (top row of clips =
   layer 1). Take a screenshot (Win + Shift + S) of Arena with each one playing.
   - [3] 4 screenshots.
2. Click the column header **Load Test** (8 layers play at once). Click any playing clip; in its parameters
   (bottom panel) find **FPS** under Kosmik.
   - [4] The FPS value with 1 clip playing and with Load Test playing.
   - With Load Test still playing, open the file `Documents\Resolume Arena\Extra Effects\Kosmik settings.txt`
     (the plugin creates it the first time it runs) in Notepad, change `quality = full` to `quality = medium`,
     save. Within 2 seconds the visuals render at half resolution (no restart needed).
   - [4b] The FPS value with `quality = medium`. Then set it back to `full` (or keep `medium` if full was below 50).
3. [5] Your graphics card and Windows version: press Win + R, type `dxdiag`, Enter; write down the
   **Display** tab's "Name" and the **System** tab's "Operating System".
4. Click **Look Test**: the tunnel with an old-TV (CRT) look. Click the clip, scroll to **Kosmik Look**, change
   **Style** through the list and move **Amount**.
   - [6] Does each style change the picture? Any that look broken (black, frozen, stripes)?

## 4. Controls

With the Tunnel clip playing, click it and move these parameters under Kosmik: **Speed**, **Organic**, **Hue**,
**Glitch**; click **Next scene** a few times, then **Reset**.
- [7] Did the picture react to each? Did Reset bring the knobs back?

## 5. Audio

1. Arena menu **Arena > Preferences > Audio**: set **External Audio FFT Input** to your microphone or line input
   (on most laptops "Input 1"). Play music near the microphone.
2. Watch the Kosmik clip's **Input** value, and switch **Debug** on: white bars appear at the bottom.
   - [8] Does Input move with the music? Do the bars move? Does the picture pulse with the beat?

## 6. Hercules (if you have it)

Test both: the USB cable **straight into the PC**, then **through a USB hub** if you have one.
1. Plug it in. Arena menu **Arena > Preferences > MIDI**: is it listed? Tick it as input (and output).
   - [9] The exact device name Arena shows, for each connection (direct / hub). Did Windows ask for a driver?
2. Arena menu **Shortcuts**: turn on the composition MIDI edit mode (the screen turns tinted and every control can
   be mapped), click Kosmik's **Speed** in the clip panel, then turn the Hercules' FILTER knob: Arena assigns it and
   shows the message (note / controller and channel) in the shortcut panel on the left. Do the same for a pad,
   PLAY, a mode button and the volume fader (any parameter is fine), then turn the edit mode off.
   - [10] Did all 5 get assigned? A screenshot of the shortcut panel listing them. (Undo: Composition > Open the
     test composition again without saving.)
3. Pad lights are tested later with the real preset.

## 7. OSC (Kosmik Router)

1. **Arena > Preferences > OSC**: tick **OSC Input**, port **7000**.
2. Click the composition name at the top (the composition's own settings) and find **Kosmik Router** in its
   effects. With the Tunnel clip playing, move **LHue**: the Tunnel's Hue should follow (the router sends it over
   OSC to Arena itself). Its **Status** text shows which output each deck drives.
   - [11] Did the Tunnel's colour follow LHue?

## 8. Send back

- Answers [1] to [11] and the screenshots.
- Arena's log: in Windows Explorer paste `%APPDATA%\Resolume Arena` into the address bar (or search for
  "Resolume Arena log.txt"), and send **Resolume Arena log.txt**. Lines starting with `Kosmik:` are ours.

## Undo

Delete the `Kosmik*.dll` files from `Documents\Resolume Arena\Extra Effects` and `Kosmik Selftest.avc` from
`Documents\Resolume Arena\Compositions`. Nothing else was changed.

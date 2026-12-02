#!/usr/bin/env python3
"""Write Arena's MIDI shortcut preset "Kosmik Hercules" for the Hercules DJControl Mix Ultra from one table.

Usage: python3 tools/make_midi_preset.py [out.xml] [--table] [--input-device NAME]
(--table prints the control table as Markdown; --input-device ties every shortcut to one device, e.g. if Arena only
lights pads for a named input)

Every message is stored with device hash 0 and no input device name, so Arena takes it from any MIDI device: the
same preset works over USB ("DJControl Mix Ultra") and Bluetooth, on macOS and Windows. Clip pads also send their
light back (on while the clip plays) to the output device named in OUT_DEVICE.

Most deck controls go to the Kosmik Router (composition effect), which knows each deck's group and forwards to that
group's layer (left deck = layer A, right deck = layer B). Clip pads, crossfader, master, blackout and tempo go
straight to Arena. Hercules channels: 1 = global, 2 / 3 = left / right deck, 4 / 5 / 6 = the same with SHIFT held
(4 is measured; 5 / 6 are the controller's usual pattern and harmless if never sent), 7 / 8 = left / right pads.
Numbers are raw MIDI (0-based, measured on the real controller 2026-12-02; TouchDesigner shows them one higher).
Faders and knobs are 14 bit: CC n carries the coarse value, CC n + 32 the fine one (not used).
"""
import argparse, pathlib
from xml.sax.saxutils import quoteattr

root = pathlib.Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument("out", nargs="?", default=str(root / "midi" / "Kosmik Hercules.xml"))
ap.add_argument("--table", action="store_true")
ap.add_argument("--name", default="Kosmik Hercules", help="preset name in Arena (a new name = a second preset beside the installed one)")
ap.add_argument("--input-device", help="name the input device on every shortcut (default: none = any device)")
args = ap.parse_args()

NAME = args.name
PRESET_ID = -1400501 if NAME == "Kosmik Hercules" else -(1400502 + sum(map(ord, NAME)))
OUT_DEVICE = "DJControl Mix Ultra"  # USB name (recommended connection); pad lights go here
ROUTER = "/composition/video/effects/kosmikrouter/effect/"

# (control, MIDI type "cc"/"note", channel 1-16, number, target, kind)
# kind: range = value follows the CC / note velocity (note off = 0, so a note gives "on while held"),
#       relative = endless encoder (1 = a step up, 127 = a step down; Arena's "Relative"), event = press, toggle = on / off per press, clip = clip launch with pad light.
rows = []


def r(control, typ, ch, num, target, kind):
    rows.append((control, typ, ch, num, target if target.startswith("/") else ROUTER + target, kind))


# Global section
r("Crossfader", "cc", 1, 0, "/composition/crossfader/phase", "range")
r("MASTER", "cc", 1, 3, "/composition/master", "range")
r("BROWSE turn: hue of every layer", "cc", 1, 1, "huenudge", "relative")
r("SHIFT + BROWSE turn: next / previous deck", "cc", 4, 1, "deckstep", "relative")
r("BROWSE press: tap tempo", "note", 1, 0, "/composition/tempocontroller/tempotap", "event")
r("SHIFT + BROWSE press: beat resync", "note", 4, 0, "/composition/tempocontroller/resync", "event")
r("NEURAL MIX centre: blackout", "note", 1, 1, "/composition/bypassed", "toggle")

for d, (D, ch, sch, pch) in enumerate([("L", 2, 5, 7), ("R", 3, 6, 8)]):
    side = "Left" if d == 0 else "Right"
    lo = D.lower()
    for cc, what, p in [(0, "volume fader: layer opacity", "volume"), (1, "FILTER: hue", "hue"), (2, "LOW: speed", "speed"),
                        (3, "MID: organic", "organic"), (4, "HIGH: glitch", "glitch"), (8, "tempo fader: layer zoom", "tempo"),
                        (9, "jog ring (flick): hue step", "spin"), (10, "jog top turn: scrub", "scrub")]:
        r(f"{side} {what}", "cc", ch, cc, lo + p, "relative" if cc in (9, 10) else "range")
    for cc, what, p in [(4, "HIGH: Strobe amount", "fxamt1"), (3, "MID: Shift RGB amount", "fxamt2"),
                        (2, "LOW: Fragment amount", "fxamt3"), (1, "FILTER: Mirror Quad amount", "fxamt4"),
                        (8, "tempo fader: audio sensitivity", "audio"), (0, "volume fader", "volume"),
                        (9, "jog ring", "spin"), (10, "jog top turn", "scrub")]:
        r(f"{side} SHIFT + {what}", "cc", sch, cc, lo + p, "relative" if cc in (9, 10) else "range")
    for n, what, p, kind in [(4, "SHIFT (held)", "shift", "range"), (5, "SYNC (hold): glitch burst", "burst", "range"),
                             (6, "CUE: reset visual + zoom (SHIFT: store look)", "cue", "event"),
                             (7, "PLAY (SHIFT: next look)", "play", "event"), (8, "jog top touch: freeze", "freeze", "range"),
                             (12, "HEADPHONE: hide / show layer", "hide", "event"), (13, "LOAD: hide / show group", "hidegroup", "event")]:
        r(f"{side} {what}", "note", ch, n, lo + p, kind)
    for g in range(1, 5):
        mode = ["HOT CUE", "LOOP", "FX", "NEURAL MIX"][g - 1]
        r(f"{side} {mode}: group Out {g}", "note", ch, 14 + g, f"{lo}group{g}", "event")
        # SHIFT + mode button (notes 19-22) stays unmapped: Arena answers mapped buttons with a light message, and that puts
        # the Hercules back on page 1. The page 2 pads pick the group themselves (below).
    for n, what, p, kind in [(5, "SYNC (hold)", "burst", "range"), (6, "CUE: store look", "storelook", "event"),
                             (7, "PLAY: next look", "nextlook", "event"), (8, "jog touch", "freeze", "range"),
                             (12, "HEADPHONE", "hide", "event"), (13, "LOAD", "hidegroup", "event")]:
        r(f"{side} SHIFT + {what}", "note", sch, n, lo + p, kind)
    # Page 1 pads: each mode button has its own note bank (0 / 16 / 32 / 48), SHIFT adds 8.
    for g in range(1, 5):
        base = (g - 1) * 16
        layer = 2 * g - 1 + d
        for p in range(1, 5):
            r(f"{side} pad {p} (Out {g}): clip {p}", "note", pch, base + p - 1, f"/composition/layers/{layer}/clips/{p}/connect", "clip")
            r(f"{side} SHIFT + pad {p} (Out {g}): clip {p + 4}", "note", pch, base + 8 + p - 1,
              f"/composition/layers/{layer}/clips/{p + 4}/connect", "clip")
        for p in range(5, 9):
            fx = ["Strobe", "Shift RGB", "Fragment", "Mirror Quad"][p - 5]
            r(f"{side} pad {p} (Out {g}, hold): {fx}", "note", pch, base + p - 1, f"{lo}fx{p - 4}", "range")
            r(f"{side} SHIFT + pad {p} (Out {g}): latch {fx}", "note", pch, base + 8 + p - 1, f"{lo}fxlatch{p - 4}", "event")
    # Page 2 pads (secondary banks from note 64): pad = position in the bank of 8, odd banks = SHIFT. The group is the
    # deck's current group in the Router, so every secondary bank works the same.
    for n in range(64, 128):
        k = n - 64
        p, shifted = k % 8 + 1, (k // 8) % 2 == 1
        s = "SHIFT + " if shifted else ""
        if p not in (5, 6):
            r(f"{side} page 2 {s}pad {p} (n{n}): group Out {k // 16 + 1}", "note", pch, n, f"{lo}group{k // 16 + 1}", "event")
        if p <= 4:
            fx = ["Strobe", "Shift RGB", "Fragment", "Mirror Quad"][p - 1]
            if shifted:
                r(f"{side} page 2 {s}pad {p} (n{n}): latch group {fx}", "note", pch, n, f"{lo}gfxlatch{p}", "event")
            else:
                r(f"{side} page 2 pad {p} (n{n}, hold): group {fx}", "note", pch, n, f"{lo}gfx{p}", "range")
        elif p == 6 and not shifted:
            r(f"{side} page 2 pad 6 (n{n}): Autopilot on / off", "note", pch, n, "autopilot", "toggle")
        elif p == 7:
            r(f"{side} page 2 {s}pad 7 (n{n}): next scene", "note", pch, n, f"{lo}nextscene", "event")
        elif p == 8:
            r(f"{side} page 2 {s}pad 8 (n{n}): DROP", "note", pch, n, f"{lo}drop", "event")

seen = {}
for row in rows:
    key = (row[1], row[2], row[3], "group" in row[4] and "page 2" in row[0])  # a page 2 pad also picks its group
    assert key not in seen, f"duplicate MIDI message {key}: {row[0]} / {seen[key]}"
    seen[key] = row[0]

if args.table:
    print("| Control | MIDI | Target | Kind |\n|---|---|---|---|")
    for c, t, ch, n, target, kind in rows:
        if "(n" in c and "page 2" in c and not 64 <= n < 80:
            continue  # one bank of page 2 is enough for the table
        print(f"| {c} | ch {ch} {'CC' if t == 'cc' else 'note'} {n} | `{target.replace(ROUTER, 'router/')}` | {kind} |")
    raise SystemExit


def key(t, ch, n):
    status = (0xB0 if t == "cc" else 0x90) | (ch - 1)
    return ((2 if t == "cc" else 1) << 56) | (n << 8) | status  # device hash 0 = any device


def shortcut(i, c, t, ch, n, target, kind):
    uid = 1812000000000 + i
    out_dev = f' inputDeviceName={quoteattr(args.input_device)}' if args.input_device else ""
    out_dev += f' outputDeviceName={quoteattr(OUT_DEVICE)}' if kind == "clip" else ""
    node, beh, allowed = {"range": ("ParamRange", 8, 11), "relative": ("ParamRange", 16392, 11), "event": ("ParamEvent", 1028, 11),
                          "toggle": ("RangedParam[bool]", 4, 11), "clip": ("ParamEvent", 1028, 11)}[kind]
    x = [f'\t\t<Shortcut name="Shortcut" uniqueId="{uid}" paramNodeName="{node}" behaviour="{beh}"{out_dev}>',
         f'\t\t\t<ShortcutPath name="InputPath" path="{target}" translationType="1" allowedTranslationTypes="{allowed}"/>',
         f'\t\t\t<ShortcutPath name="OutputPath" path="{target}" translationType="1" allowedTranslationTypes="{allowed}"/>']
    if kind == "clip":
        sib = target[: -len("connect")] + "connected"
        x += [f'\t\t\t<ShortcutPath name="InputSiblingPath" path="{sib}" translationType="1" allowedTranslationTypes="-1"/>',
              f'\t\t\t<ShortcutPath name="OutputSiblingPath" path="{sib}" translationType="1" allowedTranslationTypes="-1"/>']
    if kind in ("range", "relative"):
        x.append('\t\t\t<Subtarget type="5" optionIndex="-1"/>')
    x.append(f'\t\t\t<RawInputMessage key="{key(t, ch, n)}" value="0" numSteps="128"/>')
    if kind == "clip":  # pad light: on while the clip plays (the Hercules pads are on / off only)
        x += ['\t\t\t<NamedValues>', '\t\t\t\t<Value first="Connected" second="1"/>',
              '\t\t\t\t<Value first="Connected &amp; previewing" second="1"/>', '\t\t\t\t<Value first="Disconnected" second="0"/>',
              '\t\t\t\t<Value first="Empty" second="0"/>', '\t\t\t\t<Value first="Previewing" second="0"/>', '\t\t\t</NamedValues>']
    elif kind == "toggle":
        x += ['\t\t\t<NamedValues>', '\t\t\t\t<Value first="Off" second="0"/>', '\t\t\t\t<Value first="On" second="1"/>', '\t\t\t</NamedValues>']
    x.append('\t\t</Shortcut>')
    return "\n".join(x)


xml = ['<?xml version="1.0" encoding="utf-8"?>',
       f'<MidiShortcutPreset presetId="{PRESET_ID}" name="{NAME}">',
       '\t<versionInfo name="Resolume Arena" majorVersion="7" minorVersion="29" microVersion="0" revision="33052"/>',
       '\t<ShortcutManager name="MIDIShortcutManagerShortcuts">']
xml += [shortcut(i, *row) for i, row in enumerate(rows)]
xml += ['\t</ShortcutManager>', '</MidiShortcutPreset>']
out = pathlib.Path(args.out)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text("\n".join(xml) + "\n", encoding="utf-8")
print(f"wrote {out.name}: {len(rows)} shortcuts")

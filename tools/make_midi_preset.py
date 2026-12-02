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
"""
import argparse, pathlib
from xml.sax.saxutils import quoteattr

root = pathlib.Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument("out", nargs="?", default=str(root / "midi" / "Kosmik Hercules.xml"))
ap.add_argument("--table", action="store_true")
ap.add_argument("--input-device", help="name the input device on every shortcut (default: none = any device)")
args = ap.parse_args()

NAME = "Kosmik Hercules"
OUT_DEVICE = "DJControl Mix Ultra"  # USB name (recommended connection); pad lights go here
ROUTER = "/composition/video/effects/kosmikrouter/effect/"

# (control, MIDI type "cc"/"note", channel 1-16, number, target, kind)
# kind: range = value follows the CC / note velocity (note off = 0, so a note gives "on while held"),
#       event = press, toggle = on / off per press, clip = clip launch with pad light.
rows = []


def r(control, typ, ch, num, target, kind):
    rows.append((control, typ, ch, num, target if target.startswith("/") else ROUTER + target, kind))


# Global section
r("Crossfader", "cc", 1, 1, "/composition/crossfader/phase", "range")
r("MASTER", "cc", 1, 4, "/composition/master", "range")
r("BROWSE turn: hue of every layer", "cc", 1, 2, "huenudge", "range")
r("SHIFT + BROWSE turn: next / previous deck", "cc", 4, 2, "deckstep", "range")
r("BROWSE press: tap tempo", "note", 1, 1, "/composition/tempocontroller/tempotap", "event")
r("SHIFT + BROWSE press: beat resync", "note", 4, 1, "/composition/tempocontroller/resync", "event")
r("NEURAL MIX centre: blackout", "note", 1, 2, "/composition/bypassed", "toggle")

for d, (D, ch, sch, pch) in enumerate([("L", 2, 5, 7), ("R", 3, 6, 8)]):
    side = "Left" if d == 0 else "Right"
    lo = D.lower()
    for cc, what, p in [(1, "volume fader: layer opacity", "volume"), (2, "FILTER: hue", "hue"), (3, "LOW: speed", "speed"),
                        (4, "MID: organic", "organic"), (5, "HIGH: glitch", "glitch"), (9, "tempo fader: layer zoom", "tempo"),
                        (10, "jog ring: hue spin", "spin"), (11, "jog top turn: scrub", "scrub")]:
        r(f"{side} {what}", "cc", ch, cc, lo + p, "range")
    for cc, what, p in [(5, "HIGH: Strobe amount", "fxamt1"), (4, "MID: Shift RGB amount", "fxamt2"),
                        (3, "LOW: Fragment amount", "fxamt3"), (2, "FILTER: Mirror Quad amount", "fxamt4"),
                        (9, "tempo fader: audio sensitivity", "audio"), (1, "volume fader", "volume"),
                        (10, "jog ring", "spin"), (11, "jog top turn", "scrub")]:
        r(f"{side} SHIFT + {what}", "cc", sch, cc, lo + p, "range")
    for n, what, p, kind in [(5, "SHIFT (held)", "shift", "range"), (6, "SYNC (hold): glitch burst", "burst", "range"),
                             (7, "CUE: reset visual + zoom (SHIFT: store look)", "cue", "event"),
                             (8, "PLAY (SHIFT: next look)", "play", "event"), (9, "jog top touch: freeze", "freeze", "range"),
                             (13, "HEADPHONE: hide / show layer", "hide", "event"), (14, "LOAD: hide / show group", "hidegroup", "event")]:
        r(f"{side} {what}", "note", ch, n, lo + p, kind)
    for g in range(1, 5):
        mode = ["HOT CUE", "LOOP", "FX", "NEURAL MIX"][g - 1]
        r(f"{side} {mode}: group Out {g}", "note", ch, 15 + g, f"{lo}group{g}", "event")
        r(f"{side} SHIFT + {mode}: group Out {g} (page 2)", "note", sch, 15 + g, f"{lo}group{g}", "event")
    for n, what, p, kind in [(6, "SYNC (hold)", "burst", "range"), (7, "CUE: store look", "storelook", "event"),
                             (8, "PLAY: next look", "nextlook", "event"), (9, "jog touch", "freeze", "range"),
                             (13, "HEADPHONE", "hide", "event"), (14, "LOAD", "hidegroup", "event")]:
        r(f"{side} SHIFT + {what}", "note", sch, n, lo + p, kind)
    # Page 1 pads: each mode button has its own note bank (1 / 17 / 33 / 49), SHIFT adds 8.
    for g in range(1, 5):
        base = (g - 1) * 16 + 1
        layer = 2 * g - 1 + d
        for p in range(1, 5):
            r(f"{side} pad {p} (Out {g}): clip {p}", "note", pch, base + p - 1, f"/composition/layers/{layer}/clips/{p}/connect", "clip")
            r(f"{side} SHIFT + pad {p} (Out {g}): clip {p + 4}", "note", pch, base + 8 + p - 1,
              f"/composition/layers/{layer}/clips/{p + 4}/connect", "clip")
        for p in range(5, 9):
            fx = ["Strobe", "Shift RGB", "Fragment", "Mirror Quad"][p - 5]
            r(f"{side} pad {p} (Out {g}, hold): {fx}", "note", pch, base + p - 1, f"{lo}fx{p - 4}", "range")
            r(f"{side} SHIFT + pad {p} (Out {g}): latch {fx}", "note", pch, base + 8 + p - 1, f"{lo}fxlatch{p - 4}", "event")
    # Page 2 pads (secondary banks from note 65): pad = position in the bank of 8, odd banks = SHIFT. The group is the
    # deck's current group in the Router, so every secondary bank works the same.
    for n in range(65, 128):
        k = n - 65
        p, shifted = k % 8 + 1, (k // 8) % 2 == 1
        s = "SHIFT + " if shifted else ""
        if p <= 4:
            fx = ["Strobe", "Shift RGB", "Fragment", "Mirror Quad"][p - 1]
            if shifted:
                r(f"{side} page 2 {s}pad {p} (n{n}): latch group {fx}", "note", pch, n, f"{lo}gfxlatch{p}", "event")
            else:
                r(f"{side} page 2 pad {p} (n{n}, hold): group {fx}", "note", pch, n, f"{lo}gfx{p}", "range")
        elif p == 7:
            r(f"{side} page 2 {s}pad 7 (n{n}): next scene", "note", pch, n, f"{lo}nextscene", "event")
        elif p == 8:
            r(f"{side} page 2 {s}pad 8 (n{n}): DROP", "note", pch, n, f"{lo}drop", "event")

seen = {}
for row in rows:
    key = (row[1], row[2], row[3])
    assert key not in seen, f"duplicate MIDI message {key}: {row[0]} / {seen[key]}"
    seen[key] = row[0]

if args.table:
    print("| Control | MIDI | Target | Kind |\n|---|---|---|---|")
    for c, t, ch, n, target, kind in rows:
        if "(n" in c and "page 2" in c and not c.split("(n")[1].startswith(("65", "73")):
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
    node, beh, allowed = {"range": ("ParamRange", 8, 11), "event": ("ParamEvent", 1028, 11),
                          "toggle": ("RangedParam[bool]", 4, 11), "clip": ("ParamEvent", 1028, 11)}[kind]
    x = [f'\t\t<Shortcut name="Shortcut" uniqueId="{uid}" paramNodeName="{node}" behaviour="{beh}"{out_dev}>',
         f'\t\t\t<ShortcutPath name="InputPath" path="{target}" translationType="1" allowedTranslationTypes="{allowed}"/>',
         f'\t\t\t<ShortcutPath name="OutputPath" path="{target}" translationType="1" allowedTranslationTypes="{allowed}"/>']
    if kind == "clip":
        sib = target[: -len("connect")] + "connected"
        x += [f'\t\t\t<ShortcutPath name="InputSiblingPath" path="{sib}" translationType="1" allowedTranslationTypes="-1"/>',
              f'\t\t\t<ShortcutPath name="OutputSiblingPath" path="{sib}" translationType="1" allowedTranslationTypes="-1"/>']
    if kind == "range":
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
       f'<MidiShortcutPreset presetId="-1400501" name="{NAME}">',
       '\t<versionInfo name="Resolume Arena" majorVersion="7" minorVersion="29" microVersion="0" revision="33052"/>',
       '\t<ShortcutManager name="MIDIShortcutManagerShortcuts">']
xml += [shortcut(i, *row) for i, row in enumerate(rows)]
xml += ['\t</ShortcutManager>', '</MidiShortcutPreset>']
out = pathlib.Path(args.out)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text("\n".join(xml) + "\n", encoding="utf-8")
print(f"wrote {out.name}: {len(rows)} shortcuts")

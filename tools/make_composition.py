#!/usr/bin/env python3
"""Write the Arena composition "Kosmik Themes" from the visual manifests (Resolume Arena 7.29 format, Mac + Windows).

Usage: python3 tools/make_composition.py [out.avc] [--clip-size 1280x720] [--loops DIR]

One deck per theme (in id order), 4 groups "Out 1-4" x layers A / B (layer A = the left Hercules deck, B = the right),
8 columns, MIDI preset "Kosmik Hercules" (tools/make_midi_preset.py), Strobe / Shift RGB / Fragment / Mirror Quad
(bypassed) on every layer and group for the pads; every layer holds the theme's visuals in columns 1.., so any output can play any visual. Kosmik Router on
the composition. Each clip: Visual = its id, FFT = External, and the visual's calm defaults written out (a composition
load never pushes defaults, so they must be in the file). Only non-default values are written; Arena fills in the rest.
--loops DIR: decks whose manifest has "loop_columns" (Underground) get that layout instead, with pre-rendered video
loops from DIR/<theme>/ as plain video clips (absolute paths: a local build, never commit its output). Missing files
are left out with a warning.
"""
# FFT source as Arena stores it: 0 = Composition, 1 = External (the audio input, e.g. the mic), 2 = Local.
import argparse, json, pathlib
from xml.sax.saxutils import quoteattr

root = pathlib.Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument("out", nargs="?", default=str(root / "composition" / "Kosmik Themes.avc"))
ap.add_argument("--clip-size", default="1920x1080")
ap.add_argument("--loops", help="folder with <theme>/<file> video loops (local builds only)")
args = ap.parse_args()
CW, CH = (int(x) for x in args.clip_size.lower().split("x"))
KNOBS = ["intensity", "speed", "organic", "hue", "glitch", "audio"]
PLUGIN_DEFAULTS = None  # the plugin's own defaults = visual 0's (see Kosmik.cpp)
_next = [1810000000000]


def uid():
    _next[0] += 1
    return str(_next[0])


def name_param(default, value):
    return f'<Params name="Params"><Param name="Name" T="STRING" default={quoteattr(default)} value={quoteattr(value)}/></Params>'


def rng(name, default, value):
    return f'<ParamRange name="{name}" T="DOUBLE" default="{default}" value="{value}"><PhaseSourceStatic name="PhaseSourceStatic"/></ParamRange>'


def transform():
    return (f'<RenderPass storage="0" name="Transform" type="TransformEffect" uniqueTypeId="17122039101699797593" '
            f'uniqueId="{uid()}" baseType="Effect"><View name="View" bCanBeDisabled="0" bCanBeRemoved="0"/></RenderPass>')


FX = [("Strobe", "MSTX"), ("ShiftRGB", "A153"), ("Fragment", "sy08"), ("MirrorQuad", "A180")]  # the pads' effects


def shift_rgb():
    """Shift RGB as in the TouchDesigner rig: Zoom mode, R / G / B bouncing on their own (the "acid trip" pad)."""
    out = '<Params name="Params"><ParamChoice name="Mode" T="INT32" default="0" value="5" storeChoices="0"/>'
    for name, lo, hi, direction in [("R", -0.182741, 0.223350, 0), ("G", -0.177665, 0.213198, 2), ("B", -0.131980, 0.238579, 0)]:
        scale = (hi - lo) / 2  # of the parameter's range; 5 s * scale = about 1 s per sweep
        out += (f'<ParamRange name="{name}" T="DOUBLE" default="0" value="0"><DurationSource scale="{scale:.6f}"/>'
                '<PhaseSourceTimeline name="PhaseSourceTimeline" phase="0"><Params name="Params">'
                '<ParamRange name="Speed" T="DOUBLE" default="1" value="1"><PhaseSourceStatic name="PhaseSourceStatic"/></ParamRange>'
                f'<ParamChoice name="PlayDirection" T="INT32" default="1" value="{direction}" storeChoices="0"/>'
                '<ParamChoice name="PlayMode" T="INT32" default="0" value="1" storeChoices="0"/></Params>'
                '<Beats_d name="Beats_d" numManualBeats="4" detectedTempo="-1"/></PhaseSourceTimeline>'
                f'<ValueRange name="startStop" min="{lo}" max="{hi}"/></ParamRange>')
    out += f'</Params><AnimationSettings name="AnimationSettings" uniqueId="{uid()}">'
    out += "".join(f'<Setting name="{n}" flags="9223372036854775811"/>' for n in "RGB")
    return out + '</AnimationSettings>'


def fx_chain():
    """Strobe, Shift RGB, Fragment, Mirror Quad, all bypassed: the Hercules pads switch them (via the Kosmik Router)."""
    out = ""
    for name, tid in FX:
        out += (f'<RenderPass storage="0" name="{name}" type="DryWetEffect" uniqueTypeId="{tid}" uniqueId="{uid()}" '
                'baseType="DryWetEffect"><Params name="Params"><Param name="Bypassed" altName="Bypass" T="BOOL" default="0" '
                f'value="1"/></Params><RenderPass name="{name}" type="{name}" uniqueTypeId="{tid}" uniqueId="{uid()}" '
                f'baseType="Effect" dwType="Effect">{shift_rgb() if name == "ShiftRGB" else ""}</RenderPass><ChoosableMixer name="Mixer"><VideoMixerStateID uniqueId="{uid()}"/>'
                f'<RenderPass name="Alpha" type="Alpha" uniqueTypeId="A006" uniqueId="{uid()}" baseType="Mixer"/>'
                '</ChoosableMixer></RenderPass>')
    return out


def router():
    return ('<RenderPass storage="0" name="Kosmik Router" type="DryWetEffect" uniqueTypeId="KZRT" uniqueId="' + uid() +
            '" baseType="DryWetEffect"><RenderPass name="Kosmik Router" type="FFGLEffect" uniqueTypeId="KZRT" uniqueId="' + uid() +
            '" baseType="Effect" dwType="Effect"><Params name="Params"></Params><FFGLPlugin name="FFGLPlugin" uniqueId="KZRT"/>'
            '</RenderPass><ChoosableMixer name="Mixer"><VideoMixerStateID uniqueId="' + uid() + '"/><RenderPass name="Alpha" '
            'type="Alpha" uniqueTypeId="A006" uniqueId="' + uid() + '" baseType="Mixer"/></ChoosableMixer></RenderPass>')


THUMBS = root / "assets" / "thumbs" / "thumbs.json"  # preview pictures, written by tools/make_thumbs.py
THUMBS = json.loads(THUMBS.read_text(encoding="utf-8")) if THUMBS.exists() else {}


def preload(theme, name, inner=""):
    """The clip's preview picture (Arena makes none by itself for generated clips)."""
    d = THUMBS.get(f"{theme}/{name}")
    if d:
        inner += f'<EmbeddedThumbnail encoding="LZF" width="160" height="120" bitdepth="32" data="{d}"/>'
    return f"<PreloadData>{inner}</PreloadData>" if inner else ""


def clip(layer, column, v, defaults):
    params = (f'<ParamChoice name="Visual" T="FLOAT" default="0" value="{v["id"]}" storeChoices="0"/>'
              '<ParamChoice name="FFT" T="INT32" default="0" value="1" storeChoices="0"/>')
    for k, d0 in zip(KNOBS, PLUGIN_DEFAULTS):
        if abs(defaults[k] - d0) > 1e-6:
            params += rng(k.title(), d0, defaults[k])
    return (f'<Clip name="Clip" uniqueId="{uid()}" layerIndex="{layer}" columnIndex="{column}">' + preload(v["theme"], v["name"]) + name_param("Kosmik", v["name"]) +
            '<VideoTrack name="VideoTrack"><Params name="Params">' + rng("Width", "1920", CW) + rng("Height", "1080", CH) +
            f'</Params><RenderPass name="RenderPassChain">{transform()}</RenderPass>'
            f'<PrimarySource><VideoSource storage="0" name="VideoSource" width="{CW}" height="{CH}" type="GeneratorVideoSource">'
            f'<RenderPass name="Kosmik" type="FFGLGenerator" uniqueTypeId="KZMK" uniqueId="{uid()}" baseType="Generator">'
            f'<Params name="Params">{params}</Params><FFGLPlugin name="FFGLPlugin" uniqueId="KZMK"/></RenderPass>'
            '</VideoSource></PrimarySource></VideoTrack></Clip>')


def video_clip(layer, column, name, path, theme, w=1280, h=720):
    """A plain video file clip; its size = the composition clip size, so a 720p loop fills the 1080p frame."""
    f = quoteattr(str(path))
    return (f'<Clip name="Clip" uniqueId="{uid()}" layerIndex="{layer}" columnIndex="{column}">'
            + preload(theme, name, f'<VideoFile value={f}/>') + name_param(name, name) +
            '<VideoTrack name="VideoTrack"><Params name="Params">' + rng("Width", w, CW) + rng("Height", h, CH) +
            f'</Params><RenderPass name="RenderPassChain">{transform()}</RenderPass>'
            f'<PrimarySource><VideoSource name="VideoSource" width="{w}" height="{h}" type="VideoFormatReaderSource">'
            f'<VideoFormatReaderSource fileName={f}/></VideoSource></PrimarySource></VideoTrack></Clip>')


def columns(t):
    """[(column name, clip maker(layer, column) or None)] for one deck."""
    vis = sorted((dict(v, theme=t["theme"]) for v in t["visuals"]), key=lambda v: v["id"])
    if args.loops and "loop_columns" in t:
        by_name = {v["name"]: v for v in vis}
        out = []
        for e in t["loop_columns"]:
            if "visual" in e:
                v = by_name[e["visual"]]
                out.append((v["name"], lambda l, c, v=v: clip(l, c, v, dict(t["defaults"], **v.get("defaults", {})))))
            elif "loop" in e:
                f = pathlib.Path(args.loops).expanduser() / t["theme"] / e["loop"]
                if not f.exists():
                    print(f"warning: missing loop {f.name}, left out")
                    out.append((e["name"], None))
                else:
                    out.append((e["name"], lambda l, c, e=e, f=f: video_clip(l, c, e["name"], f, t["theme"])))
            else:
                out.append(("Column #", None))
        return out
    return [(v["name"], lambda l, c, v=v: clip(l, c, v, dict(t["defaults"], **v.get("defaults", {})))) for v in vis[:COLS]]


themes = []
for m in (root / "visuals").glob("*/manifest.json"):
    t = json.loads(m.read_text(encoding="utf-8"))
    if "visuals" in t:
        themes.append(t)
themes.sort(key=lambda t: min(v["id"] for v in t["visuals"]))
first = themes[0]
PLUGIN_DEFAULTS = [dict(first["defaults"], **min(first["visuals"], key=lambda v: v["id"]).get("defaults", {}))[k] for k in KNOBS]

COLS = 8
decks = [(uid(), t) for t in themes]
deck_cols = {did: columns(t)[:COLS] for did, t in decks}  # Arena keeps 8 columns per deck
MAXCOLS = COLS
parts = ['<?xml version="1.0" encoding="utf-8"?>',
         f'<Composition name="Composition" uniqueId="{uid()}" numDecks="{len(decks)}" currentDeckIndex="0" numLayers="8" '
         f'numColumns="{MAXCOLS}" compositionIsRelative="0">',
         '<versionInfo name="Resolume Arena" majorVersion="7" minorVersion="29" microVersion="0" revision="33052"/>',
         '<CompositionInfo name="Kosmik Themes" description="Kosmik VJ Pack: one deck per theme" width="1920" height="1080">' +
         "".join(f'<DeckInfo name={quoteattr(t["theme"])} id="{d}" closed="0"/>' for d, t in decks) + '</CompositionInfo>',
         '<Params name="Params"><Param name="Name" T="STRING" default="" value="Kosmik Themes"/>'
         '<Param name="MidiShortcutPreset" T="STRING" default="" value="Kosmik Hercules"/></Params>',
         '<AudioTrack name="AudioTrack"><AudioEffectChain name="AudioEffectChain"/></AudioTrack>',
         '<VideoTrack name="VideoTrack"><Params name="Params">' + rng("Width", "1920", "1920") + rng("Height", "1080", "1080") +
         f'</Params><RenderPass name="RenderPassChain">{transform()}{router()}</RenderPass></VideoTrack>']
for g in range(4):
    parts.append(f'<Group name="Group" uniqueId="{uid()}">{name_param("Layer Group #", "Out #")}'
                 f'<VideoTrack name="VideoTrack"><RenderPass name="RenderPassChain">{transform()}{fx_chain()}</RenderPass>'
                 f'<ChoosableMixer name="Blend"><VideoMixerStateID uniqueId="{uid()}"/><RenderPass name="Alpha" type="Alpha" '
                 f'uniqueTypeId="A006" uniqueId="{uid()}" baseType="Mixer"/></ChoosableMixer></VideoTrack></Group>')
for i in range(8):
    # Crossfader side: layer A -> side A (1), layer B -> side B (2), so the Hercules crossfader mixes the two decks.
    # Layers need their Blend and Transition mixers in the file, or Arena drops the effect chain.
    parts.append(f'<Layer name="Layer" uniqueId="{uid()}" layerIndex="{i}" layerGroup="{i // 2}"><Params name="Params">'
                 f'<Param name="Name" T="STRING" default="Layer #" value="{"AB"[i % 2]}"/>'
                 f'<ParamChoice name="CrossfaderGroup" T="INT32" default="0" value="{1 + i % 2}" storeChoices="0"/></Params>'
                 '<VideoTrack name="VideoTrack"><Params name="Params">' + rng("Opacity", "0.5", "1") + '</Params>'
                 f'<RenderPass name="RenderPassChain">{transform()}{fx_chain()}</RenderPass>'
                 f'<ChoosableMixer name="Blend"><VideoMixerStateID uniqueId="{uid()}"/><RenderPass name="Add" type="Add" '
                 f'uniqueTypeId="A005" uniqueId="{uid()}" baseType="Mixer"/></ChoosableMixer>'
                 f'<ChoosableMixer name="Transition"><VideoMixerStateID uniqueId="{uid()}"/><RenderPass name="Alpha" type="Alpha" '
                 f'uniqueTypeId="A006" uniqueId="{uid()}" baseType="Mixer"/></ChoosableMixer></VideoTrack></Layer>')
parts.append('<TempoController name="TempoController"/>')
nclips = 0
for di, (did, t) in enumerate(decks):
    cols = deck_cols[did]
    ncol = max(COLS, len(cols))
    parts.append(f'<Deck name="Deck" uniqueId="{did}" numLayers="8" numColumns="{ncol}" closed="0" deckIndex="{di}">' +
                 name_param("empty", t["theme"]))
    for c in range(ncol):
        parts.append(f'<Column uniqueId="{uid()}" columnIndex="{c}">{name_param("Column #", cols[c][0] if c < len(cols) else "Column #")}</Column>')
    for layer in range(8):
        for c, (_, make) in enumerate(cols):
            if make:
                parts.append(make(layer, c))
                nclips += 1
    parts.append('</Deck>')
parts.append('</Composition>')
out = pathlib.Path(args.out)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text("\n".join(parts) + "\n", encoding="utf-8")
print(f"wrote {out.name}: {len(decks)} decks ({', '.join(t['theme'] for _, t in decks)}), "
      f"{nclips} clips")

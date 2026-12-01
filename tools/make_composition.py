#!/usr/bin/env python3
"""Write the Arena composition "Kosmik Themes" from the visual manifests (Resolume Arena 7.29 format, Mac + Windows).

Usage: python3 tools/make_composition.py [out.avc] [--clip-size 1280x720]

One deck per theme (in id order), 4 groups "Out 1-4" x layers A / B (layer A = the left Hercules deck, B = the right),
8 columns; every layer holds the theme's visuals in columns 1.., so any output can play any visual. Kosmik Router on
the composition. Each clip: Visual = its id, FFT = External, and the visual's calm defaults written out (a composition
load never pushes defaults, so they must be in the file). Only non-default values are written; Arena fills in the rest.
"""
# FFT source as Arena stores it: 0 = Composition, 1 = External (the audio input, e.g. the mic), 2 = Local.
import argparse, json, pathlib
from xml.sax.saxutils import quoteattr

root = pathlib.Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument("out", nargs="?", default=str(root / "composition" / "Kosmik Themes.avc"))
ap.add_argument("--clip-size", default="1920x1080")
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


def router():
    return ('<RenderPass storage="0" name="Kosmik Router" type="DryWetEffect" uniqueTypeId="KZRT" uniqueId="' + uid() +
            '" baseType="DryWetEffect"><RenderPass name="Kosmik Router" type="FFGLEffect" uniqueTypeId="KZRT" uniqueId="' + uid() +
            '" baseType="Effect" dwType="Effect"><Params name="Params"></Params><FFGLPlugin name="FFGLPlugin" uniqueId="KZRT"/>'
            '</RenderPass><ChoosableMixer name="Mixer"><VideoMixerStateID uniqueId="' + uid() + '"/><RenderPass name="Alpha" '
            'type="Alpha" uniqueTypeId="A006" uniqueId="' + uid() + '" baseType="Mixer"/></ChoosableMixer></RenderPass>')


def clip(layer, column, v, defaults):
    params = (f'<ParamChoice name="Visual" T="FLOAT" default="0" value="{v["id"]}" storeChoices="0"/>'
              '<ParamChoice name="FFT" T="INT32" default="0" value="1" storeChoices="0"/>')
    for k, d0 in zip(KNOBS, PLUGIN_DEFAULTS):
        if abs(defaults[k] - d0) > 1e-6:
            params += rng(k.title(), d0, defaults[k])
    return (f'<Clip name="Clip" uniqueId="{uid()}" layerIndex="{layer}" columnIndex="{column}">' + name_param("Kosmik", v["name"]) +
            '<VideoTrack name="VideoTrack"><Params name="Params">' + rng("Width", "1920", CW) + rng("Height", "1080", CH) +
            f'</Params><RenderPass name="RenderPassChain">{transform()}</RenderPass>'
            f'<PrimarySource><VideoSource storage="0" name="VideoSource" width="{CW}" height="{CH}" type="GeneratorVideoSource">'
            f'<RenderPass name="Kosmik" type="FFGLGenerator" uniqueTypeId="KZMK" uniqueId="{uid()}" baseType="Generator">'
            f'<Params name="Params">{params}</Params><FFGLPlugin name="FFGLPlugin" uniqueId="KZMK"/></RenderPass>'
            '</VideoSource></PrimarySource></VideoTrack></Clip>')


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
parts = ['<?xml version="1.0" encoding="utf-8"?>',
         f'<Composition name="Composition" uniqueId="{uid()}" numDecks="{len(decks)}" currentDeckIndex="0" numLayers="8" '
         f'numColumns="{COLS}" compositionIsRelative="0">',
         '<versionInfo name="Resolume Arena" majorVersion="7" minorVersion="29" microVersion="0" revision="33052"/>',
         '<CompositionInfo name="Kosmik Themes" description="Kosmik VJ Pack: one deck per theme" width="1920" height="1080">' +
         "".join(f'<DeckInfo name={quoteattr(t["theme"])} id="{d}" closed="0"/>' for d, t in decks) + '</CompositionInfo>',
         name_param("", "Kosmik Themes"),
         '<AudioTrack name="AudioTrack"><AudioEffectChain name="AudioEffectChain"/></AudioTrack>',
         '<VideoTrack name="VideoTrack"><Params name="Params">' + rng("Width", "1920", "1920") + rng("Height", "1080", "1080") +
         f'</Params><RenderPass name="RenderPassChain">{transform()}{router()}</RenderPass></VideoTrack>']
for g in range(4):
    parts.append(f'<Group name="Group" uniqueId="{uid()}">{name_param("Layer Group #", "Out #")}</Group>')
for i in range(8):
    parts.append(f'<Layer name="Layer" uniqueId="{uid()}" layerIndex="{i}" layerGroup="{i // 2}">{name_param("Layer #", "AB"[i % 2])}'
                 '<VideoTrack name="VideoTrack"><Params name="Params">' + rng("Opacity", "0.5", "1") + '</Params></VideoTrack></Layer>')
parts.append('<TempoController name="TempoController"/>')
for di, (did, t) in enumerate(decks):
    vis = sorted(t["visuals"], key=lambda v: v["id"])[:COLS]
    parts.append(f'<Deck name="Deck" uniqueId="{did}" numLayers="8" numColumns="{COLS}" closed="0" deckIndex="{di}">' +
                 name_param("empty", t["theme"]))
    for c in range(COLS):
        parts.append(f'<Column uniqueId="{uid()}" columnIndex="{c}">{name_param("Column #", vis[c]["name"] if c < len(vis) else "Column #")}</Column>')
    for layer in range(8):
        for c, v in enumerate(vis):
            parts.append(clip(layer, c, v, dict(t["defaults"], **v.get("defaults", {}))))
    parts.append('</Deck>')
parts.append('</Composition>')
out = pathlib.Path(args.out)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text("\n".join(parts) + "\n", encoding="utf-8")
print(f"wrote {out.name}: {len(decks)} decks ({', '.join(t['theme'] for _, t in decks)}), "
      f"{sum(min(len(t['visuals']), COLS) for _, t in decks) * 8} clips")

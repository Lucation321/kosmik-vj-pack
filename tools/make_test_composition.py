#!/usr/bin/env python3
"""Write the self-test composition composition/Kosmik Selftest.avc (Resolume Arena 7.29 format, Mac and Windows).

Usage: python3 tools/make_test_composition.py [out.avc] [--clip-size 1280x720]

One deck, 4 groups "Out 1-4" x layers A / B (the real rig's layout), 1920x1080, Kosmik Router on the composition:
  column 1-4  Tunnel / Fluid / Grid / Logo on layer 1 only (Out 1 A): one clean picture each
  column 5    "Load test": 8 layers at once (Tunnel, Fluid, Grid, Logo x 2): the frame-rate test
  column 6    "Look test": Tunnel with the Kosmik Look effect (style CRT, amount 0.5) on layer 1
--clip-size renders every clip at that size (Arena scales it into the 1920x1080 composition): less work for Arena and
the GPU when layers only cover part of the projector. Default 1920x1080.
Clips are stored by plugin ID (KZMK / KZLK / KZRT), never by file path, and every Kosmik clip listens to Arena's
external audio input (FFT = External). Only the values that differ from the defaults are written; Arena fills in
the rest when it loads the file.
"""
# FFT source as Arena stores it: 0 = Composition, 1 = External (the audio input, e.g. the mic), 2 = Local.
import argparse, pathlib
from xml.sax.saxutils import quoteattr

root = pathlib.Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument("out", nargs="?", default=str(root / "composition" / "Kosmik Selftest.avc"))
ap.add_argument("--clip-size", default="1920x1080")
args = ap.parse_args()
out = pathlib.Path(args.out)
CW, CH = (int(x) for x in args.clip_size.lower().split("x"))

VISUALS = {"Tunnel": 0, "Fluid": 1, "Grid": 2, "Logo": 3}
STYLES = {"Glitch": 0, "Acid": 1, "Pixel": 2, "CRT": 3}
_next = [1800000000000]


def uid():
    _next[0] += 1
    return str(_next[0])


def name_param(default, value):
    return f'<Params name="Params"><Param name="Name" T="STRING" default={quoteattr(default)} value={quoteattr(value)}/></Params>'


def transform():
    return (f'<RenderPass storage="0" name="Transform" type="TransformEffect" uniqueTypeId="17122039101699797593" '
            f'uniqueId="{uid()}" baseType="Effect"><View name="View" bCanBeDisabled="0" bCanBeRemoved="0"/></RenderPass>')


def ffgl_effect(name, pid, params=""):
    return (f'<RenderPass storage="0" name="{name}" type="DryWetEffect" uniqueTypeId="{pid}" uniqueId="{uid()}" baseType="DryWetEffect">'
            f'<RenderPass name="{name}" type="FFGLEffect" uniqueTypeId="{pid}" uniqueId="{uid()}" baseType="Effect" dwType="Effect">'
            f'<Params name="Params">{params}</Params><FFGLPlugin name="FFGLPlugin" uniqueId="{pid}"/></RenderPass>'
            f'<ChoosableMixer name="Mixer"><VideoMixerStateID uniqueId="{uid()}"/>'
            f'<RenderPass name="Alpha" type="Alpha" uniqueTypeId="A006" uniqueId="{uid()}" baseType="Mixer"/></ChoosableMixer></RenderPass>')


def rng(name, default, value):
    return (f'<ParamRange name="{name}" T="DOUBLE" default="{default}" value="{value}">'
            f'<PhaseSourceStatic name="PhaseSourceStatic"/></ParamRange>')


def choice(name, t, value):
    return f'<ParamChoice name="{name}" T="{t}" default="0" value="{value}" storeChoices="0"/>'


def clip(layer, column, visual, look_style=None):
    effects = transform()
    if look_style is not None:
        effects += ffgl_effect("Kosmik Look", "KZLK", choice("Style", "FLOAT", STYLES[look_style]) + rng("Amount", "0.3", "0.5"))
    params = choice("Visual", "FLOAT", VISUALS[visual]) + choice("FFT", "INT32", 1)
    return (f'<Clip name="Clip" uniqueId="{uid()}" layerIndex="{layer}" columnIndex="{column}">'
            + name_param("Kosmik", visual if look_style is None else f"{visual} + Look") +
            '<VideoTrack name="VideoTrack"><Params name="Params">' + rng("Width", "1920", CW) + rng("Height", "1080", CH) +
            f'</Params><RenderPass name="RenderPassChain">{effects}</RenderPass>'
            f'<PrimarySource><VideoSource storage="0" name="VideoSource" width="{CW}" height="{CH}" type="GeneratorVideoSource">'
            f'<RenderPass name="Kosmik" type="FFGLGenerator" uniqueTypeId="KZMK" uniqueId="{uid()}" baseType="Generator">'
            f'<Params name="Params">{params}</Params><FFGLPlugin name="FFGLPlugin" uniqueId="KZMK"/></RenderPass>'
            '</VideoSource></PrimarySource></VideoTrack></Clip>')


columns = ["Tunnel", "Fluid", "Grid", "Logo", "Load Test", "Look Test"]
deck_id = uid()
parts = ['<?xml version="1.0" encoding="utf-8"?>',
         f'<Composition name="Composition" uniqueId="{uid()}" numDecks="1" currentDeckIndex="0" numLayers="8" '
         f'numColumns="{len(columns)}" compositionIsRelative="0">',
         '<versionInfo name="Resolume Arena" majorVersion="7" minorVersion="29" microVersion="0" revision="33052"/>',
         '<CompositionInfo name="Kosmik Selftest" description="Kosmik VJ Pack self-test" width="1920" height="1080">'
         f'<DeckInfo name="Kosmik Selftest" id="{deck_id}" closed="0"/></CompositionInfo>',
         name_param("", "Kosmik Selftest"),
         '<AudioTrack name="AudioTrack"><AudioEffectChain name="AudioEffectChain"/></AudioTrack>',
         '<VideoTrack name="VideoTrack"><Params name="Params">' + rng("Width", "1920", "1920") + rng("Height", "1080", "1080") +
         f'</Params><RenderPass name="RenderPassChain">{transform()}{ffgl_effect("Kosmik Router", "KZRT")}</RenderPass></VideoTrack>']
for g in range(4):
    parts.append(f'<Group name="Group" uniqueId="{uid()}">{name_param("Layer Group #", "Out #")}</Group>')
for i in range(8):
    parts.append(f'<Layer name="Layer" uniqueId="{uid()}" layerIndex="{i}" layerGroup="{i // 2}">{name_param("Layer #", "AB"[i % 2])}'
                 '<VideoTrack name="VideoTrack"><Params name="Params">' + rng("Opacity", "0.5", "1") + '</Params></VideoTrack></Layer>')
parts.append('<TempoController name="TempoController"/>')
parts.append(f'<Deck name="Deck" uniqueId="{deck_id}" numLayers="8" numColumns="{len(columns)}" closed="0" deckIndex="0">'
             + name_param("empty", "Kosmik Selftest"))
for c, n in enumerate(columns):
    parts.append(f'<Column uniqueId="{uid()}" columnIndex="{c}">{name_param("Column #", n)}</Column>')
for c, v in enumerate(["Tunnel", "Fluid", "Grid", "Logo"]):
    parts.append(clip(0, c, v))
for layer, v in enumerate(["Tunnel", "Fluid", "Grid", "Logo"] * 2):
    parts.append(clip(layer, 4, v))
parts.append(clip(0, 5, "Tunnel", look_style="CRT"))
parts.append('</Deck>')
parts.append('</Composition>')
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text("\n".join(parts) + "\n", encoding="utf-8")
print(f"wrote {out.relative_to(root) if out.is_relative_to(root) else out}")

#!/usr/bin/env python3
"""Translate a TouchDesigner GLSL TOP pixel shader into a Kosmik shader for the FFGL plugins.

Usage:
  python3 tools/td2ffgl.py <td shader.frag> <out.frag> [--common <td common.glsl>] [--name "Tunnel"]

What it does (the plugin's header plugin/glsl/kz_header.glsl provides the rest):
  - drops `#version`, `out vec4 fragColor;` and the standard uniforms (uAudio uCtl uTime uExtra uLook uPost uGlitch),
    which the header declares and the plugin sets every frame
  - `TDOutputSwizzle(x)` -> `(x)`, `vUV.st` / `vUV.xy` -> `i_uv` (other vUV uses work through the header's macro)
  - puts the theme's common file in front (the TD build scripts concatenated it the same way)
  - keeps `sTD2DInputs[i]`, `uTD2DInfos[i].res` and `uTDOutputInfo.res` (the header declares them)
  - warns about anything the plugin does not set: other uniforms (they stay 0 until the manifest binds them)
    and TouchDesigner-only functions (TDPos, TDDeform, TDWorldToProj, ...)
Exit code 1 if a TouchDesigner-only function is left.
"""
import argparse, pathlib, re, sys

STANDARD = {"uAudio", "uCtl", "uTime", "uExtra", "uLook", "uPost", "uGlitch"}
TD_ONLY = re.compile(r"\bTD(?!OutputSwizzle\b)[A-Z]\w*\s*\(")


def translate(text: str):
    out, extra = [], []
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("#version"):
            continue
        if re.fullmatch(r"out\s+vec4\s+fragColor\s*;", s):
            continue
        m = re.fullmatch(r"uniform\s+\w+\s+(\w+)\s*(\[\s*\d+\s*\])?\s*;.*", s)
        if m and m.group(1) in STANDARD:
            continue
        if m:
            extra.append(m.group(1))
        out.append(line)
    body = "\n".join(out) + "\n"
    body = re.sub(r"TDOutputSwizzle\s*\(", "(", body)
    body = re.sub(r"\bvUV\.(st|xy)\b", "i_uv", body)
    return body, extra


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--common")
    ap.add_argument("--name")
    a = ap.parse_args()
    src = pathlib.Path(a.src)
    text = src.read_text(encoding="utf-8")
    if a.common:
        common = pathlib.Path(a.common)
        marker = "//#include " + common.stem          # retro: the shader says where (after its #defines)
        if marker in text:
            text = text.replace(marker, common.read_text(encoding="utf-8"))
        else:
            text = common.read_text(encoding="utf-8") + "\n" + text
    body, extra = translate(text)
    head = f"// {a.name or src.stem}: translated from the TouchDesigner rig ({src.name}) by tools/td2ffgl.py.\n" \
           "// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.\n"
    dst = pathlib.Path(a.dst)
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(head + body, encoding="utf-8")
    td = sorted(set(m.group(0).rstrip("( ") for m in TD_ONLY.finditer(body)))
    print(f"{dst}: ok" + (f"; extra uniforms (bind in manifest): {', '.join(extra)}" if extra else "")
          + (f"; TouchDesigner-only functions left: {', '.join(td)}" if td else ""))
    sys.exit(1 if td else 0)


if __name__ == "__main__":
    main()

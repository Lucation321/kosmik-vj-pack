#!/usr/bin/env python3
"""Embed every shader, the visual manifests and their textures into the plugins (Python standard library only).

Usage: python3 tools/embed_shaders.py   (run from anywhere; CMake and plugin/build_mac.sh run it)

Writes plugin/src/generated/shaders.h:
  kGlsl_<name>      plugin/glsl/*.glsl (header, test pattern, meters, copy)
  kzShaderFiles[]   every visuals/<folder>/*.frag, looked up by path ("classic/tunnel.frag")
  kzVisuals         one entry per visual from visuals/<theme>/manifest.json, ordered by "id" (= the Visual option index;
                    ids are global and append-only, so saved compositions keep pointing at the same visual)
  kzPosts           the post stages from visuals/post/manifest.json (the Kosmik Look styles)
and plugin/src/generated/textures.h: every texture a manifest declares, decoded from PNG, rows bottom-up, each RGBA
plane PackBits-compressed (kz::UploadTexture decodes it). Long strings are split for MSVC's literal limit.
"""
import json, pathlib, struct, zlib

root = pathlib.Path(__file__).resolve().parent.parent
gen = root / "plugin" / "src" / "generated"
gen.mkdir(parents=True, exist_ok=True)


def cstr(text: str) -> str:
    if ")KZ\"" in text:
        raise SystemExit("a shader contains the raw-string terminator )KZ\"")
    chunks = [text[i:i + 8000] for i in range(0, len(text), 8000)] or [""]
    return " ".join(f'R"KZ({c})KZ"' for c in chunks)


def fl(v) -> str:
    s = f"{float(v):.6g}"
    return s + ("" if "." in s or "e" in s else ".0") + "f"


# ---------- PNG (8- or 16-bit gray / RGB / RGBA / gray+alpha, not interlaced; 16-bit keeps the high byte) ----------
def read_png(path: pathlib.Path):
    d = path.read_bytes()
    assert d[:8] == b"\x89PNG\r\n\x1a\n", f"{path}: not a PNG"
    pos, idat, w = 8, b"", 0
    while pos < len(d):
        n, kind = struct.unpack(">I4s", d[pos:pos + 8])
        chunk = d[pos + 8:pos + 8 + n]
        if kind == b"IHDR":
            w, h, depth, ctype, _, _, inter = struct.unpack(">IIBBBBB", chunk)
            assert depth in (8, 16) and inter == 0 and ctype in (0, 2, 4, 6), f"{path}: unsupported PNG format"
        elif kind == b"IDAT":
            idat += chunk
        pos += 12 + n
    ch = {0: 1, 2: 3, 4: 2, 6: 4}[ctype]
    bpp = ch * depth // 8  # bytes per pixel, the PNG filters work on bytes
    raw = zlib.decompress(idat)
    stride = w * bpp
    rows, prev = [], bytearray(stride)
    for y in range(h):
        f = raw[y * (stride + 1)]
        line = bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        if f == 1:
            for i in range(bpp, stride): line[i] = (line[i] + line[i - bpp]) & 255
        elif f == 2:
            line = bytearray((a + b) & 255 for a, b in zip(line, prev))
        elif f == 3:
            for i in range(stride): line[i] = (line[i] + ((line[i - bpp] if i >= bpp else 0) + prev[i]) // 2) & 255
        elif f == 4:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0; b = prev[i]; c = prev[i - bpp] if i >= bpp else 0
                p = a + b - c; pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        prev = line
        rows.append(line if depth == 8 else line[0::2])
    planes = []
    for k in range(4):  # expand to RGBA planes, rows bottom-up (OpenGL's texture origin)
        src = {1: [0, 0, 0, None], 2: [0, 0, 0, 1], 3: [0, 1, 2, None], 4: [0, 1, 2, 3]}[ch][k]
        plane = bytearray()
        for line in reversed(rows):
            plane += line[src::ch] if src is not None else bytes([255]) * w
        planes.append(plane)
    return w, h, planes


def packbits(data: bytes) -> bytearray:
    out, i, n = bytearray(), 0, len(data)
    while i < n:
        j = i
        while j + 1 < n and data[j + 1] == data[i] and j - i < 127: j += 1
        if j > i:  # run of j-i+1 equal bytes
            out += bytes([(257 - (j - i + 1)) & 255, data[i]]); i = j + 1; continue
        j = i
        while j + 1 < n and j - i < 127 and not (j + 2 < n and data[j + 1] == data[j + 2]): j += 1
        out.append(j - i); out += data[i:j + 1]; i = j + 1
    return out


# ---------- collect ----------
glsl = sorted((root / "plugin" / "glsl").glob("*.glsl"))
frags = sorted((root / "visuals").glob("*/*.frag"))
manifests = sorted(p for p in (root / "visuals").glob("*/manifest.json") if p.parent.name != "post")
post_manifest = root / "visuals" / "post" / "manifest.json"

visuals, textures = [], {}
for m in manifests:
    t = json.loads(m.read_text(encoding="utf-8"))
    for name, tex in t.get("textures", {}).items():
        if name in textures: raise SystemExit(f"{m}: texture name {name} used twice")
        textures[name] = root / tex["file"]
    for v in t["visuals"]:
        visuals.append((v["id"], t, v))
visuals.sort(key=lambda e: e[0])
if [e[0] for e in visuals] != list(range(len(visuals))):
    raise SystemExit("visual ids must be 0..N-1 without gaps (they are the Visual option index)")
posts = json.loads(post_manifest.read_text(encoding="utf-8"))["post"] if post_manifest.exists() else []
known = {f"{f.parent.name}/{f.name}" for f in frags}

parts = ["// Generated by tools/embed_shaders.py. Do not edit.", "#pragma once", "#include <cstddef>", "#include <string>",
         "#include <vector>", "",
         "struct KzFile { const char* path; const char* text; };",
         "struct KzTexture { const char* name; int w, h; const unsigned char* data; size_t size; };",
         "struct KzPass { const char* shader; bool feedback; int hdr; float scale; std::vector< std::string > inputs; };",
         "struct KzVisual { int id; const char* theme; const char* name; int scenes; float rate[ 3 ]; float defaults[ 6 ];",
         "                  const char* post; float look[ 4 ]; std::vector< KzPass > passes; bool cleanPost;",
         "                  std::vector< std::vector< float > > sceneLooks; };  // per scene (index = scene % size): overrides look",
         "struct KzPost { int id; const char* name; const char* shader; float look[ 4 ]; int opaque; };", ""]
for f in glsl:
    parts.append(f"static const char* kGlsl_{f.stem} = {cstr(f.read_text(encoding='utf-8'))};")
parts.append("static const KzFile kzShaderFiles[] = {")
for f in frags:
    parts.append(f'\t{{ "{f.parent.name}/{f.name}", {cstr(f.read_text(encoding="utf-8"))} }},')
parts += ["};", "", "static const std::vector< KzVisual > kzVisuals = {"]
for vid, t, v in visuals:
    d = dict(t["defaults"], **v.get("defaults", {}))  # per-visual defaults override the theme's
    look = v.get("look", t.get("look", [1, 1, 0, 0]))
    # phase per second = rate[0] + rate[1] * speed^2 + rate[2] * speed^5 (rate[2], optional: more at the fast end only)
    rate = (list(v.get("rate", t["rate"])) + [0.0])[:3]
    passes = []
    for p in v["passes"]:
        if p["shader"] not in known: raise SystemExit(f"visual {v['name']}: missing shader {p['shader']}")
        ins = ", ".join(f'"{i}"' for i in p.get("inputs", []))
        passes.append(f'{{ "{p["shader"]}", {str(p.get("feedback", False)).lower()}, { {"rgba8": 0, "rgba16f": 1, "rgba32f": 2}[p.get("format", "rgba8")] }, '
                      f'{fl(p.get("scale", 1.0))}, {{ {ins} }} }}')
    post = v.get("post", t.get("post", ""))
    if post and post not in known: raise SystemExit(f"visual {v['name']}: missing post shader {post}")
    defaults = ", ".join(fl(d[k]) for k in ("intensity", "speed", "organic", "hue", "glitch", "audio"))
    parts.append(f'\t{{ {vid}, "{t["theme"]}", "{v["name"]}", {v.get("scenes", 1)}, {{ {", ".join(fl(x) for x in rate)} }}, '
                 f'{{ {defaults} }}, "{post}", {{ {", ".join(fl(x) for x in look)} }}, {{ {", ".join(passes)} }}, {str(bool(v.get("clean_post", t.get("clean_post", False)))).lower()}, '
                 f'{{ {", ".join("{ " + ", ".join(fl(x) for x in sl) + " }" for sl in v.get("scene_looks", []))} }} }},')
parts += ["};", "", "static const std::vector< KzPost > kzPosts = {"]
for p in posts:
    parts.append(f'\t{{ {p["id"]}, "{p["name"]}", "{p["shader"]}", {{ {", ".join(fl(x) for x in p["look"])} }}, {p.get("opaque", -1)} }},')
parts += ["};", ""]
out = gen / "shaders.h"
new = "\n".join(parts)
if not out.exists() or out.read_text(encoding="utf-8") != new:
    out.write_text(new, encoding="utf-8")

# Textures: only rebuilt when a PNG or manifest is newer than the header (decoding in pure Python takes a few seconds).
tout = gen / "textures.h"
newest = max([p.stat().st_mtime for p in textures.values()] + [m.stat().st_mtime for m in manifests] + [pathlib.Path(__file__).stat().st_mtime])
if not tout.exists() or tout.stat().st_mtime < newest:
    tparts = ["// Generated by tools/embed_shaders.py from the textures in visuals/*/manifest.json. Do not edit.", "#pragma once",
              '#include "shaders.h"', ""]
    entries = []
    for name, path in sorted(textures.items()):
        w, h, planes = read_png(path)
        data = bytearray()
        for p in planes: data += packbits(p)
        body = ",".join(str(b) for b in data)
        tparts.append(f"static const unsigned char kzTex_{name}[] = {{{body}}};")
        entries.append(f'\t{{ "{name}", {w}, {h}, kzTex_{name}, sizeof( kzTex_{name} ) }},')
        print(f"texture {name}: {w}x{h}, {len(data) // 1024} KB packed")
    tparts += ["static const KzTexture kzTextures[] = {"] + (entries or ['\t{ "", 0, 0, nullptr, 0 },']) + ["};", ""]
    tout.write_text("\n".join(tparts), encoding="utf-8")
# Kosmik FX only needs the logo, so it gets its own small header (the full set would add 5 MB to that plugin).
lout = gen / "texture_logo.h"
if not lout.exists() or lout.stat().st_mtime < newest:
    w, h, planes = read_png(textures["logo"])
    data = bytearray()
    for p in planes: data += packbits(p)
    lout.write_text("// Generated by tools/embed_shaders.py. Do not edit.\n#pragma once\n#include \"shaders.h\"\n"
                    f"static const unsigned char kzLogoData[] = {{{','.join(str(b) for b in data)}}};\n"
                    f"static const KzTexture kzLogo = {{ \"logo\", {w}, {h}, kzLogoData, sizeof( kzLogoData ) }};\n", encoding="utf-8")
print(f"{out.relative_to(root)}: {len(frags)} shaders, {len(visuals)} visuals, {len(posts)} post stages, {len(textures)} textures")

#!/usr/bin/env python3
"""Write assets/thumbs/thumbs.json: the clip preview pictures that tools/make_composition.py puts into the composition.

Usage: python3 tools/make_thumbs.py DIR     (needs ffmpeg; DIR holds one 16:9 PNG per visual: <Theme>_<Visual>.png)

Arena's format: 160x120 pixels, BGRA, LZF-compressed, base64; a 16:9 picture sits in the middle with transparent bars.
"""
import base64, json, pathlib, subprocess, sys

root = pathlib.Path(__file__).resolve().parent.parent
W, H, CONTENT_H = 160, 120, 90


def lzf(data):
    out, lit, table, i, n = bytearray(), bytearray(), {}, 0, len(data)

    def flush():
        for j in range(0, len(lit), 32):
            chunk = lit[j:j + 32]
            out.append(len(chunk) - 1)
            out.extend(chunk)
        lit.clear()

    while i < n:
        if i + 2 < n:
            key = data[i:i + 3]
            ref = table.get(key)
            table[key] = i
            if ref is not None and i - ref <= 8192:
                m, mx = 3, min(264, n - i)
                while m < mx and data[ref + m] == data[i + m]:
                    m += 1
                flush()
                off, l = i - ref - 1, m - 2
                if l < 7:
                    out.append((l << 5) | (off >> 8))
                else:
                    out += bytes([(7 << 5) | (off >> 8), l - 7])
                out.append(off & 0xFF)
                for k in range(i + 1, min(i + m, n - 2)):
                    table[data[k:k + 3]] = k
                i += m
                continue
        lit.append(data[i])
        i += 1
    flush()
    return bytes(out)


src = pathlib.Path(sys.argv[1]).expanduser()
thumbs = {}
for f in sorted(src.glob("*_*.png")):
    raw = bytearray(subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-vf", f"scale={W}:{CONTENT_H}", "-f", "rawvideo",
                                    "-pix_fmt", "bgra", "-"], check=True, capture_output=True).stdout)
    raw[3::4] = b"\xff" * (W * CONTENT_H)
    bar = bytes(W * ((H - CONTENT_H) // 2) * 4)
    thumbs[f.stem.replace("_", "/", 1)] = base64.b64encode(lzf(bar + bytes(raw) + bar)).decode("ascii")
out = root / "assets" / "thumbs" / "thumbs.json"
out.write_text(json.dumps(thumbs, indent=0), encoding="utf-8")
print(f"wrote {out.name}: {len(thumbs)} pictures, {out.stat().st_size // 1024} KB")

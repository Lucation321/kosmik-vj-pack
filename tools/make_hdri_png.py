#!/usr/bin/env python3
"""Convert a Radiance .hdr (RGBE, e.g. a CC0 Poly Haven HDRI) into an 8-bit PNG the plugin can embed.

Usage: python3 tools/make_hdri_png.py <in.hdr> <out.png> [--width 512]

Values above 1 matter for chrome reflections, so each channel x is stored as x / (1 + x) (sRGB-free, linear).
Shaders decode with e / (1 - e) (see visuals/liquid/*.frag, env()). Needs numpy (run by hand, not on CI).
"""
import argparse, struct, zlib, pathlib
import numpy as np

def read_hdr(path):
    d = pathlib.Path(path).read_bytes()
    pos = 0
    while True:
        end = d.index(b"\n", pos); line = d[pos:end]; pos = end + 1
        if line.startswith(b"-Y"):
            _, h, _, w = line.split(); h, w = int(h), int(w); break
    img = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        if d[pos] == 2 and d[pos + 1] == 2:  # new RLE: 4 planes
            pos += 4
            for c in range(4):
                x = 0
                while x < w:
                    n = d[pos]; pos += 1
                    if n > 128:
                        n -= 128; img[y, x:x + n, c] = d[pos]; pos += 1
                    else:
                        img[y, x:x + n, c] = np.frombuffer(d[pos:pos + n], np.uint8); pos += n
                    x += n
        else:
            img[y] = np.frombuffer(d[pos:pos + 4 * w], np.uint8).reshape(w, 4); pos += 4 * w
    e = img[..., 3].astype(np.int32)
    f = np.where(e > 0, np.ldexp(1.0, e - 136), 0.0)
    return img[..., :3].astype(np.float64) * f[..., None]

def write_png(path, rgb):
    h, w, _ = rgb.shape
    raw = b"".join(b"\x00" + rgb[y].tobytes() for y in range(h))
    def chunk(k, b): return struct.pack(">I", len(b)) + k + b + struct.pack(">I", zlib.crc32(k + b) & 0xffffffff)
    pathlib.Path(path).write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                                   + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))

ap = argparse.ArgumentParser(); ap.add_argument("src"); ap.add_argument("dst"); ap.add_argument("--width", type=int, default=512)
a = ap.parse_args()
x = read_hdr(a.src)
k = x.shape[1] // a.width
if k > 1:  # box downsample
    h, w = x.shape[0] // k, x.shape[1] // k
    x = x[:h * k, :w * k].reshape(h, k, w, k, 3).mean(axis=(1, 3))
e = np.clip(x / (1.0 + x), 0.0, 0.996)
write_png(a.dst, np.round(e * 255).astype(np.uint8))
print(f"{a.dst}: {x.shape[1]}x{x.shape[0]}, max {x.max():.1f}, mean {x.mean():.3f}")

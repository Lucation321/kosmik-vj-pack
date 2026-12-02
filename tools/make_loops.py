#!/usr/bin/env python3
"""Turn TouchDesigner recordings into seamless DXV video loops for Arena (needs ffmpeg 7.1+ with the dxv encoder).

Usage: python3 tools/make_loops.py RAW_DIR OUT_DIR

RAW_DIR holds woven_<n>.mov and ug_structures_<scene>.mov (22 s each at Speed 0.4, recorded from TouchDesigner by a
temporary Movie File Out). Woven has no scenes in TD (its camera turns away from the finite grid over time), so its
three takes are Organic 0.3 / 0.6 / 0.9 with the clock centred on the start view (camera yaw -13 to +13 degrees). For every recording the last FADE seconds are crossfaded into its start, so the loop is
LEN seconds and has no cut. Woven.mov / Structures.mov chain all scenes of a visual (crossfades between scenes, the
last scene fades back into the first). Output names follow visuals/underground/manifest.json "loop_columns".
The loops are local media: never commit them.
"""
import pathlib, subprocess, sys, tempfile

LEN, FADE = 20.0, 2.0
SETS = {
    "Woven": ("woven", ["Woven 1", "Woven 2", "Woven 3"]),
    "Structures": ("ug_structures", [f"Structures {i} {n}" for i, n in enumerate(
        ["Pylons", "Fire Escape", "Crane", "Factory", "Apartments", "Fence", "Poles"], 1)]),
}
ENC = ["-an", "-c:v", "dxv", "-pix_fmt", "rgba", "-r", "60"]


def ff(*a):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *a], check=True)


def seamless(src, dst, length):
    """dst = src[0:length] with src[length:length+FADE] crossfaded over its first FADE seconds."""
    f = (f"[0:v]split[x][y];[x]trim={length}:{length + FADE},setpts=PTS-STARTPTS[a];"
         f"[y]split[y1][y2];[y1]trim=0:{FADE},setpts=PTS-STARTPTS[b];"
         f"[a][b]blend=all_expr='A*(1-T/{FADE})+B*(T/{FADE})'[head];"
         f"[y2]trim={FADE}:{length},setpts=PTS-STARTPTS[body];[head][body]concat=n=2:v=1[out]")
    ff("-i", str(src), "-filter_complex", f, "-map", "[out]", *ENC, str(dst))


def chain(srcs, dst, tmp):
    """All scenes in one loop: each scene LEN s, FADE s crossfades between them and from the last back to the first."""
    ins = []
    for s in srcs:
        ins += ["-i", str(s)]
    n = len(srcs)
    f = "".join(f"[{i}:v]trim=0:{LEN + FADE},setpts=PTS-STARTPTS,fps=60[s{i}];" for i in range(n))
    prev, off = "s0", LEN
    for i in range(1, n):
        f += f"[{prev}][s{i}]xfade=transition=fade:duration={FADE}:offset={off}[c{i}];"
        prev, off = f"c{i}", off + LEN
    long = pathlib.Path(tmp) / "chain.mov"
    ff(*ins, "-filter_complex", f.rstrip(";"), "-map", f"[{prev}]", "-an", "-c:v", "prores", "-profile:v", "2", "-pix_fmt", "yuv422p10le", str(long))
    # prev runs n*LEN + FADE seconds: its last FADE s (end of the last scene) fades into the start of the first
    seamless(long, dst, n * LEN)


def main():
    raw, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for name, (prefix, scenes) in SETS.items():
            srcs = [raw / f"{prefix}_{i}.mov" for i in range(len(scenes))]
            for s, scene in zip(srcs, scenes):
                seamless(s, out / f"{scene}.mov", LEN)
                print("wrote", f"{scene}.mov")
            chain(srcs, out / f"{name}.mov", tmp)
            print("wrote", f"{name}.mov")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Compile every visual the way the plugin assembles it, with glslangValidator (strict, not Apple's driver).

Usage: python3 tools/check_shaders.py [glslangValidator path]
Exit code 1 if any shader fails. Runs in CI on every push; locally needs `brew install glslang`.
"""
import pathlib, subprocess, sys, tempfile

root = pathlib.Path(__file__).resolve().parent.parent
tool = sys.argv[1] if len(sys.argv) > 1 else "glslangValidator"
# What the FFGL quickstart Source puts in front of our code (see third_party/ffgl/source/lib/ffglquickstart).
header = """#version 410 core
out vec4 fragColor;
uniform vec2 resolution;
uniform float time;
uniform float deltaTime;
uniform int frame;
uniform float bpm;
uniform float phase;
in vec2 i_uv;
"""
prelude = (root / "plugin/glsl/prelude.glsl").read_text()
main = (root / "plugin/glsl/main.glsl").read_text()
failed = 0
for f in sorted((root / "visuals").glob("*/*.frag")):
    src = header + prelude + f.read_text() + main
    with tempfile.NamedTemporaryFile("w", suffix=".frag", delete=False) as t:
        t.write(src)
    r = subprocess.run([tool, "-S", "frag", t.name], capture_output=True, text=True)
    ok = r.returncode == 0
    failed += not ok
    print(("ok    " if ok else "FAIL  ") + str(f.relative_to(root)))
    if not ok:
        print(r.stdout + r.stderr)
sys.exit(1 if failed else 0)

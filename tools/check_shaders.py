#!/usr/bin/env python3
"""Compile every Kosmik shader the way the plugins assemble it, with glslangValidator (strict, not Apple's driver).

Usage: python3 tools/check_shaders.py [glslangValidator path]
Each file = "#version 410 core" + plugin/glsl/kz_header.glsl + the file (visuals/*/*.frag and the built-in
plugin/glsl/kz_*.glsl except the header). Exit code 1 if any fails. Runs in CI on every push; locally
`brew install glslang`.
"""
import pathlib, subprocess, sys, tempfile

root = pathlib.Path(__file__).resolve().parent.parent
tool = sys.argv[1] if len(sys.argv) > 1 else "glslangValidator"
header = "#version 410 core\n" + (root / "plugin/glsl/kz_header.glsl").read_text() + "\n#line 1\n"
files = sorted((root / "visuals").glob("*/*.frag"))
files += sorted(f for f in (root / "plugin/glsl").glob("kz_*.glsl") if f.name != "kz_header.glsl")
failed = 0
for f in files:
    with tempfile.NamedTemporaryFile("w", suffix=".frag", delete=False) as t:
        t.write(header + f.read_text())
    r = subprocess.run([tool, "-S", "frag", t.name], capture_output=True, text=True)
    ok = r.returncode == 0
    failed += not ok
    print(("ok    " if ok else "FAIL  ") + str(f.relative_to(root)))
    if not ok:
        print((r.stdout + r.stderr).replace(t.name, f.name))
sys.exit(1 if failed else 0)

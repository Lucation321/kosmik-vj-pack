#!/usr/bin/env python3
"""Pretends to be djay Pro 6's OSC output, to test the Kosmik Router's Djay option without sound.
   python3 tools/djay_sim.py [--bpm 128] [--host 127.0.0.1] [--port 7010] [--sections Groove:4,Buildup:8,Drop:4]"""
import argparse, socket, struct, time

ap = argparse.ArgumentParser()
ap.add_argument("--bpm", type=float, default=128)
ap.add_argument("--host", default="127.0.0.1")
ap.add_argument("--port", type=int, default=7010)
ap.add_argument("--sections", default="Groove:2,Buildup:8,Drop:4,Groove:2,Buildup:8,Drop:4,Groove:2,Buildup:8,Drop:4")
a = ap.parse_args()
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
pad = lambda b: b + b"\0" * (4 - len(b) % 4)


def send(addr, v):
    arg = pad(b",s") + pad(v.encode()) if isinstance(v, str) else pad(b",f") + struct.pack(">f", v)
    s.sendto(pad(("/djay" + addr).encode()) + arg, (a.host, a.port))


parts = [(n, int(b)) for n, b in (x.split(":") for x in a.sections.split(","))]
for k, v in {"/mixer/crossfader": 0.2, "/mixer/turntable1/lineFader": 1.0, "/turntable1/playback/playing": 1.0,
             "/turntable1/playback/bpm": a.bpm, "/turntable1/song/title": "Simulated song"}.items():
    send(k, v)
t0, last, beat_s = time.time(), None, 60 / a.bpm
while True:
    beats = (time.time() - t0) / beat_s
    bar, pos = int(beats // 4), 0
    for i, (name, bars) in enumerate(parts):
        if bar < pos + bars:
            break
        pos += bars
    else:
        break
    if i != last:
        last = i
        send("/turntable1/playback/segment/upcomingType", parts[i + 1][0] if i + 1 < len(parts) else "Outro")
        send("/turntable1/playback/segment/type", name)
        print("%.2f %s" % (time.time(), name), flush=True)
    send("/turntable1/playback/bar", float(bar + 1))
    send("/turntable1/playback/barPhase", beats % 4)
    send("/turntable1/playback/time", time.time() - t0)
    time.sleep(1 / 60)
send("/turntable1/playback/playing", 0.0)

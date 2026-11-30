#!/usr/bin/env python3
"""Small OSC helper for Arena (OSC input on 7000, OSC output to 127.0.0.1:7001).

  python3 tools/osc_probe.py listen <seconds> [filter]        print what Arena sends (e.g. while you move things)
  python3 tools/osc_probe.py query <address> [...]            ask Arena for current values ('?' query)
  python3 tools/osc_probe.py send <address> <value> [...]     send float/int/string values
"""
import socket, struct, sys, time

def pad(b): return b + b"\0" * (4 - len(b) % 4)
def msg(addr, *vals):
    tags, data = ",", b""
    for v in vals:
        if isinstance(v, float): tags += "f"; data += struct.pack(">f", v)
        elif isinstance(v, int): tags += "i"; data += struct.pack(">i", v)
        else: tags += "s"; data += pad(str(v).encode())
    return pad(addr.encode()) + pad(tags.encode()) + data
def parse(d):
    def s(o):
        e = d.index(b"\0", o); return d[o:e].decode(errors="replace"), (e + 4) & ~3
    if d.startswith(b"#bundle"):
        out, o = [], 16
        while o < len(d):
            n = struct.unpack(">i", d[o:o + 4])[0]; out += parse(d[o + 4:o + 4 + n]); o += 4 + n
        return out
    a, o = s(0); t, o = s(o); vals = []
    for c in t[1:]:
        if c == "f": vals.append(round(struct.unpack(">f", d[o:o + 4])[0], 4)); o += 4
        elif c == "i": vals.append(struct.unpack(">i", d[o:o + 4])[0]); o += 4
        elif c == "s": v, o = s(o); vals.append(v)
        elif c in "TF": vals.append(c == "T")
    return [(a, vals)]
def listener(seconds, flt=""):
    r = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); r.bind(("127.0.0.1", 7001)); r.settimeout(0.2)
    end, seen = time.time() + seconds, {}
    while time.time() < end:
        try: d, _ = r.recvfrom(65536)
        except socket.timeout: continue
        for a, v in parse(d):
            if flt in a: seen[a] = v
    r.close(); return seen
if __name__ == "__main__":
    cmd = sys.argv[1]; tx = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    if cmd == "listen":
        for a, v in sorted(listener(float(sys.argv[2]), sys.argv[3] if len(sys.argv) > 3 else "").items()): print(a, v)
    elif cmd == "query":
        r = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); r.bind(("127.0.0.1", 7001)); r.settimeout(0.3)
        for a in sys.argv[2:]: tx.sendto(msg(a, "?"), ("127.0.0.1", 7000))
        end, got = time.time() + 1.5, {}
        while time.time() < end:
            try: d, _ = r.recvfrom(65536)
            except socket.timeout: continue
            for a, v in parse(d):
                if a in sys.argv[2:]: got[a] = v
        for a in sys.argv[2:]: print(a, got.get(a, "NO ANSWER"))
    elif cmd == "send":
        args = sys.argv[2:]
        for i in range(0, len(args), 2):
            v = args[i + 1]
            try: v = int(v) if v.lstrip("-").isdigit() else float(v)
            except ValueError: pass
            tx.sendto(msg(args[i], v), ("127.0.0.1", 7000))

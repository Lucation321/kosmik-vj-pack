#!/usr/bin/env python3
"""Call Resolume Arena's official MCP server from a script (Arena 7.26+ must be running).

Usage:
  python3 tools/arena_mcp.py list                      # tool names + descriptions
  python3 tools/arena_mcp.py describe <tool>           # full description + input schema
  python3 tools/arena_mcp.py <tool> '<json arguments>' # call a tool, print the text result
Images in results are saved next to the script's working directory as mcp_image_N.png.
"""
import base64, json, subprocess, sys

SERVER = "/Applications/Resolume Arena/mcp/resolume_arena_mcp_server"

def session():
    p = subprocess.Popen([SERVER], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    def rpc(method, params=None, id_=None):
        msg = {"jsonrpc": "2.0", "method": method}
        if params is not None: msg["params"] = params
        if id_ is not None: msg["id"] = id_
        p.stdin.write(json.dumps(msg) + "\n"); p.stdin.flush()
        if id_ is None: return None
        while True:
            r = json.loads(p.stdout.readline())
            if r.get("id") == id_: return r
    rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "kosmik", "version": "0"}}, 1)
    rpc("notifications/initialized")
    # The server wants its instructions acknowledged once per session (we read them in tools/arena_mcp.py docs).
    rpc("tools/call", {"name": "status", "arguments": {"action": "instructions", "injected": True}}, 99)
    return p, rpc

def main():
    p, rpc = session()
    try:
        if sys.argv[1] in ("list", "describe"):
            tools = rpc("tools/list", {}, 2)["result"]["tools"]
            for t in tools:
                if sys.argv[1] == "list": print(f"- {t['name']}: {t.get('description','').splitlines()[0][:110]}")
                elif t["name"] == sys.argv[2]: print(t.get("description", "")); print(json.dumps(t.get("inputSchema", {}), indent=1))
            return
        args = json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}
        r = rpc("tools/call", {"name": sys.argv[1], "arguments": args}, 3)
        res = r.get("result", r.get("error"))
        n = 0
        for c in res.get("content", []) if isinstance(res, dict) else []:
            if c.get("type") == "text": print(c["text"])
            elif c.get("type") == "image":
                n += 1; fn = f"mcp_image_{n}.png"
                open(fn, "wb").write(base64.b64decode(c["data"])); print(f"[image saved: {fn}]")
        if isinstance(res, dict) and res.get("isError"): sys.exit(1)
    finally:
        p.terminate()

if __name__ == "__main__":
    main()

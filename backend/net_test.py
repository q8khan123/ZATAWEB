"""Real network-level integration test: boot uvicorn on a TCP socket in a
background thread, then hit it with httpx over HTTP and a real WebSocket."""
import threading
import time

import httpx
import uvicorn
from websockets.sync.client import connect

from app.main import app

config = uvicorn.Config(app, host="127.0.0.1", port=8071, log_level="warning")
server = uvicorn.Server(config)


def run():
    server.run()


t = threading.Thread(target=run, daemon=True)
t.start()

# wait for startup
for _ in range(50):
    if server.started:
        break
    time.sleep(0.1)
time.sleep(3.5)  # let pipeline produce snapshots

try:
    base = "http://127.0.0.1:8071"
    r = httpx.get(f"{base}/health", timeout=5)
    print("HTTP /health:", r.status_code, r.json())
    assert r.status_code == 200

    r = httpx.get(f"{base}/api/analytics/NIFTY/snapshot", timeout=5)
    j = r.json()
    print("HTTP snapshot: spot=", j["spot"], "writers=", len(j["writers"]),
          "cascade=", j["cascade"]["probability"], j["cascade"]["direction"])
    assert r.status_code == 200

    with connect("ws://127.0.0.1:8071/ws/stream") as ws:
        msg = ws.recv()
        import json
        d = json.loads(msg)
        print("WS first frame:", d["type"], "symbol=", d["payload"].get("symbol"))
        assert d["type"] == "snapshot"
        # wait for a live broadcast frame
        msg2 = ws.recv()
        d2 = json.loads(msg2)
        print("WS live frame:", d2["type"])

    print("\nNETWORK INTEGRATION TEST PASSED ✅")
finally:
    server.should_exit = True
    time.sleep(0.5)

"""Validate HTTP + WebSocket endpoints via Starlette TestClient (runs lifespan)."""
import time

from fastapi.testclient import TestClient

from app.main import app


def main():
    with TestClient(app) as client:
        # allow a few pipeline cycles
        time.sleep(4)

        r = client.get("/health")
        print("/health:", r.status_code, r.json())
        assert r.status_code == 200

        r = client.get("/api/market/symbols")
        print("/symbols:", r.json())
        assert "NIFTY" in r.json()

        r = client.get("/api/market/NIFTY/candles?limit=5")
        assert r.status_code == 200, r.text
        print("/candles count:", len(r.json()), "| last:", r.json()[-1])

        r = client.get("/api/analytics/snapshots")
        assert r.status_code == 200
        print("/snapshots symbols:", [s["symbol"] for s in r.json()])

        r = client.get("/api/analytics/NIFTY/cascade")
        print("/cascade:", r.json()["direction"], r.json()["probability"])
        assert r.status_code == 200

        r = client.get("/api/analytics/NIFTY/heatmap")
        assert r.status_code == 200
        print("/heatmap cells:", len(r.json()["cells"]))

        r = client.get("/api/analytics/alerts")
        print("/alerts:", len(r.json()), "recent")

        # WebSocket
        with client.websocket_connect("/ws/stream") as ws:
            msg = ws.receive_json()
            print("/ws first msg type:", msg["type"], "symbol:", msg["payload"].get("symbol"))
            assert msg["type"] == "snapshot"

    print("\nAPI TEST PASSED ✅")


if __name__ == "__main__":
    main()

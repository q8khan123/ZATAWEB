# Writer Hunt Pro — Backend

FastAPI service that ingests live (or simulated) option data, runs the analytics
engines, and streams results to the dashboard over REST + WebSocket.

## Layout

```
app/
├── main.py              FastAPI app + lifespan (boots pipeline, redis, db)
├── config.py            env-driven settings
├── logging_config.py
├── models/schemas.py    pydantic domain models (the API contract)
├── core/
│   ├── instruments.py   index specs, strike ladder, expiry helpers
│   ├── pricing.py       Black-Scholes price/greeks/IV
│   └── state.py         in-memory live state (candles, chains, history)
├── data/
│   ├── base.py          DataSource interface + Tick
│   ├── simulation.py    realistic market sim (default, no broker needed)
│   └── kite_source.py   Zerodha Kite WebSocket (KiteTicker) integration
├── engines/
│   ├── oi_engine.py        OI change, PCR, Max Pain, heatmap
│   ├── writer_engine.py    writer-wall detection + stop-loss zones
│   ├── cascade_engine.py   cascade probability + direction
│   └── premium_velocity.py ATM straddle velocity / decay regime
├── services/
│   ├── pipeline.py      orchestration heartbeat (poll → engines → broadcast)
│   ├── broadcaster.py   websocket fan-out
│   ├── alerts.py        alert generation + cooldowns
│   ├── redis_client.py  optional live-snapshot cache
│   └── db.py            optional PostgreSQL metric history
└── api/
    ├── routes_market.py     /api/market/*
    ├── routes_analytics.py  /api/analytics/*
    └── routes_ws.py         /ws/stream
```

## Run

```bash
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
# docs at http://localhost:8000/docs
```

## Data sources

| `DATA_SOURCE` | Behaviour |
|---------------|-----------|
| `simulation` (default) | Self-contained market simulation. No broker needed. |
| `kite` | Live Zerodha Kite WebSocket. Requires `KITE_API_KEY` + `KITE_ACCESS_TOKEN`. Falls back to simulation on any failure. |

Redis and PostgreSQL are **optional** — the service logs a warning and continues
without them.

## Engine notes

- **Writer detection**: a strike is a writer "wall" when its OI is ≥ 35% of the
  heaviest strike in the chain. Side is set by position vs spot (calls above =
  resistance, puts below = support). Recent OI buildup and benign premium action
  raise the aggression score; active unwinding lowers it.
- **Stop-loss zones**: the spot level (nearest wall) that would squeeze a cohort
  of writers, with `squeeze_pressure` from proximity + OI size.
- **Cascade**: probability of a self-reinforcing unwind from proximity to the
  nearest trigger, OI fuel, spot momentum alignment and PCR skew.
- **Premium velocity**: ₹/min change of the ATM straddle → `EXPANSION`,
  `ACCELERATING_DECAY`, or `STABLE`.

## Tests / smoke checks

```bash
python smoke_test.py   # drives the pipeline a few cycles, asserts engine output
python api_test.py     # exercises REST + WebSocket via TestClient
```

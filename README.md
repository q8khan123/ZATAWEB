# Writer Hunt Pro

A real-time options analytics platform for tracking **option writers** in Nifty & BankNifty.
It detects where writers are building positions, where their stop-loss zones sit, and the
probability of a "cascade" (forced unwinding) move — with live OI heatmaps, PCR, Max Pain,
premium velocity, and audio/desktop alerts.

> ⚠️ **Disclaimer**: This software is an analytics/educational tool. It does not place orders
> and is **not** financial advice. Markets are risky; use at your own discretion.

---

## ✨ Features

| Module | Description |
|--------|-------------|
| 📈 Live Charts | Nifty & BankNifty candles via TradingView Lightweight Charts |
| 🔥 OI Heatmap | Strike-by-strike Call/Put OI with intensity coloring |
| 🎯 Writer Detection | Detects aggressive Call/Put writing by OI + price + IV behavior |
| 🚨 Writer Stop-Loss Zones | Computes price levels where writers are likely to be squeezed |
| ⚡ Cascade Engine | Probability of a self-reinforcing unwind move |
| 📊 PCR & Max Pain | Put-Call Ratio and Max Pain strike, updated live |
| 📉 Premium Velocity | Rate-of-change of option premiums (acceleration of decay/expansion) |
| 🔔 Alerts | Browser audio + desktop notifications on key triggers |
| 📱 Responsive | Works on desktop & tablet |

---

## 🏗️ Architecture

```
┌──────────────┐     WebSocket/REST     ┌──────────────────┐
│   React UI   │ <───────────────────>  │   FastAPI API    │
│ (Vite + TS)  │                        │                  │
└──────────────┘                        │  ┌────────────┐  │
                                        │  │ OI Engine  │  │
┌──────────────┐     Kite WebSocket     │  │ Writer Eng │  │
│ Zerodha Kite │ ─────────────────────> │  │ Cascade En │  │
│  (or Sim)    │                        │  └────────────┘  │
└──────────────┘                        └────────┬─────────┘
                                                  │
                                   ┌──────────────┴───────────────┐
                                   │ PostgreSQL (history)          │
                                   │ Redis (live snapshots/pubsub) │
                                   └──────────────────────────────┘
```

## 🚀 Quick Start (Docker)

```bash
cp .env.example .env          # fill in Kite creds (optional — sim mode works without)
docker compose up --build
```

- Frontend: http://localhost:5173
- Backend API docs: http://localhost:8000/docs

### Without Kite credentials
Leave `KITE_API_KEY` empty (or set `DATA_SOURCE=simulation`). The backend runs a realistic
market **simulation** so the entire platform is usable end-to-end without a broker account.

## 🧑‍💻 Local Dev (without Docker)

**Backend**
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

**Frontend**
```bash
cd frontend
npm install
npm run dev
```

## 📂 Project Layout

```
writer-hunt-pro/
├── backend/          FastAPI app, engines, kite integration
├── frontend/         React + Vite + TS + Tailwind dashboard
├── docker/           Dockerfiles
├── docker-compose.yml
└── .env.example
```

See `backend/README.md` and `frontend/README.md` for module-level detail.

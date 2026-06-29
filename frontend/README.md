# Writer Hunt Pro — Frontend

React + TypeScript + Vite + Tailwind dashboard. Connects to the backend over
REST (initial hydration) and a WebSocket (`/ws/stream`) for live snapshots and
alerts.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build to dist/
npm run preview    # serve the production build on :4173
```

Configure the backend location via env (Vite reads `VITE_*` at build time):

```
VITE_API_BASE=http://localhost:8000
VITE_WS_BASE=ws://localhost:8000
```

## Structure

```
src/
├── App.tsx                 responsive dashboard layout
├── main.tsx                entrypoint
├── types.ts                TS mirror of backend schemas
├── api/client.ts           REST client + WS base URL
├── store/useStore.ts       zustand global store
├── hooks/useLiveData.ts    WebSocket connection + hydration + reconnect
├── utils/
│   ├── notify.ts           Web Audio beeps + desktop notifications
│   └── format.ts           number/time formatting
└── components/
    ├── Header.tsx          status, sound/desktop toggles, alert bell
    ├── SymbolTabs.tsx      NIFTY / BANKNIFTY switcher
    ├── PriceChart.tsx      TradingView Lightweight candles + zone overlays
    ├── Heatmap.tsx         Call/Put OI heatmap
    ├── MetricsPanel.tsx    PCR, Max Pain, total OI
    ├── CascadePanel.tsx    cascade probability gauge + drivers
    ├── WriterPanel.tsx     detected writer walls
    ├── StopLossZones.tsx   squeeze zones
    ├── PremiumVelocity.tsx ATM straddle velocity
    ├── AlertsFeed.tsx      scrolling alert history
    └── Toasts.tsx          live toast notifications
```

## Alerts

- **Audio**: synthesized via the Web Audio API (no asset files) — distinct tones
  per severity. Toggle with the 🔔 button.
- **Desktop**: browser `Notification` API; click 🖥️ to grant permission.

Browser autoplay policies require a user gesture before audio can play — the
first click anywhere (e.g. toggling sound) unlocks the audio context.

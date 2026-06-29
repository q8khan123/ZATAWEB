import { useEffect, useRef } from "react";
import { WS_BASE, api } from "../api/client";
import { useStore } from "../store/useStore";
import type { Alert, SymbolSnapshot, WSMessage } from "../types";
import {
  playAlertSound,
  showDesktopNotification,
} from "../utils/notify";

/**
 * Establishes the live WebSocket connection, hydrates initial state from REST,
 * and routes snapshots/alerts into the store. Auto-reconnects with backoff.
 */
export function useLiveData(): void {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<number>(0);
  const pingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let closed = false;

    const fetchSource = async () => {
      try {
        const src = await api.dataSource();
        useStore.getState().setDataSource(src.source, src.valid, src.time_left);
      } catch {
        // ignore
      }
    };

    // ── initial hydration over REST ──
    (async () => {
      try {
        const [symbols, snaps, alerts] = await Promise.all([
          api.symbols(),
          api.snapshots().catch(() => [] as SymbolSnapshot[]),
          api.alerts().catch(() => [] as Alert[]),
        ]);
        const st = useStore.getState();
        st.setSymbols(symbols);
        await fetchSource();
        if (snaps.length) st.setSnapshots(snaps);
        if (alerts.length) st.setAlerts(alerts);
      } catch {
        /* backend may still be warming up; WS will fill in */
      }
    })();

    const sourceInterval = setInterval(fetchSource, 30000);

    const connect = () => {
      if (closed) return;
      useStore.getState().setConnection("connecting");
      const ws = new WebSocket(`${WS_BASE}/ws/stream`);
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectRef.current = 0;
        useStore.getState().setConnection("live");
        pingRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send("ping");
        }, 20000);
      };

      ws.onmessage = (ev) => {
        let msg: WSMessage;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        const st = useStore.getState();
        if (msg.type === "snapshot") {
          st.setSnapshot(msg.payload as unknown as SymbolSnapshot);
        } else if (msg.type === "alert") {
          const alert = msg.payload as unknown as Alert;
          st.addAlert(alert);
          if (alert.sound && st.soundEnabled) playAlertSound(alert.level);
          if (st.desktopEnabled) showDesktopNotification(alert);
        }
      };

      ws.onclose = () => {
        if (pingRef.current) clearInterval(pingRef.current);
        useStore.getState().setConnection("disconnected");
        if (!closed) {
          reconnectRef.current = Math.min(reconnectRef.current + 1, 6);
          const delay = 500 * 2 ** (reconnectRef.current - 1);
          setTimeout(connect, delay);
        }
      };

      ws.onerror = () => ws.close();
    };

    connect();

    return () => {
      closed = true;
      clearInterval(sourceInterval);
      if (pingRef.current) clearInterval(pingRef.current);
      wsRef.current?.close();
    };
  }, []);
}

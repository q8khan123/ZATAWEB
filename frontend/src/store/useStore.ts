import { create } from "zustand";
import type { Alert, SymbolSnapshot } from "../types";

export type ConnState = "connecting" | "live" | "disconnected";

interface AppState {
  symbols: string[];
  activeSymbol: string;
  snapshots: Record<string, SymbolSnapshot>;
  alerts: Alert[];
  unseenAlerts: number;
  connection: ConnState;
  dataSource: string;
  tokenValid: boolean;
  tokenTimeLeft: string;
  soundEnabled: boolean;
  desktopEnabled: boolean;

  setSymbols: (s: string[]) => void;
  setActiveSymbol: (s: string) => void;
  setSnapshot: (snap: SymbolSnapshot) => void;
  setSnapshots: (snaps: SymbolSnapshot[]) => void;
  addAlert: (a: Alert) => void;
  setAlerts: (a: Alert[]) => void;
  clearUnseen: () => void;
  setConnection: (c: ConnState) => void;
  setDataSource: (s: string, valid?: boolean, timeLeft?: string) => void;
  toggleSound: () => void;
  setDesktopEnabled: (v: boolean) => void;
}

export const useStore = create<AppState>((set) => ({
  symbols: [],
  activeSymbol: "",
  snapshots: {},
  alerts: [],
  unseenAlerts: 0,
  connection: "connecting",
  dataSource: "—",
  tokenValid: false,
  tokenTimeLeft: "",
  soundEnabled: true,
  desktopEnabled: false,

  setSymbols: (s) =>
    set((st) => ({
      symbols: s,
      activeSymbol: st.activeSymbol || s[0] || "",
    })),
  setActiveSymbol: (s) => set({ activeSymbol: s }),
  setSnapshot: (snap) =>
    set((st) => ({ snapshots: { ...st.snapshots, [snap.symbol]: snap } })),
  setSnapshots: (snaps) =>
    set((st) => {
      const map = { ...st.snapshots };
      for (const s of snaps) map[s.symbol] = s;
      return {
        snapshots: map,
        activeSymbol: st.activeSymbol || snaps[0]?.symbol || "",
      };
    }),
  addAlert: (a) =>
    set((st) => ({
      alerts: [a, ...st.alerts].slice(0, 100),
      unseenAlerts: st.unseenAlerts + 1,
    })),
  setAlerts: (a) => set({ alerts: a }),
  clearUnseen: () => set({ unseenAlerts: 0 }),
  setConnection: (c) => set({ connection: c }),
  setDataSource: (s, valid = false, timeLeft = "") =>
    set({ dataSource: s, tokenValid: valid, tokenTimeLeft: timeLeft }),
  toggleSound: () => set((st) => ({ soundEnabled: !st.soundEnabled })),
  setDesktopEnabled: (v) => set({ desktopEnabled: v }),
}));

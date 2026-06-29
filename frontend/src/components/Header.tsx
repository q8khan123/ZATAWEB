import { useStore } from "../store/useStore";
import { requestNotificationPermission } from "../utils/notify";
import { SymbolTabs } from "./SymbolTabs";

const connStyles: Record<string, string> = {
  live: "bg-accent-put/20 text-accent-put",
  connecting: "bg-accent-gold/20 text-accent-gold animate-pulseglow",
  disconnected: "bg-accent-call/20 text-accent-call",
};

export function Header() {
  const connection = useStore((s) => s.connection);
  const dataSource = useStore((s) => s.dataSource);
  const tokenValid = useStore((s) => s.tokenValid);
  const tokenTimeLeft = useStore((s) => s.tokenTimeLeft);
  const soundEnabled = useStore((s) => s.soundEnabled);
  const desktopEnabled = useStore((s) => s.desktopEnabled);
  const unseen = useStore((s) => s.unseenAlerts);
  const toggleSound = useStore((s) => s.toggleSound);
  const onToggleDesktop = async () => {
    if (!desktopEnabled) {
      const ok = await requestNotificationPermission();
      setDesktopEnabled(ok);
    } else {
      setDesktopEnabled(false);
    }
  };
  const setDesktopEnabled = useStore((s) => s.setDesktopEnabled);
  const clearUnseen = useStore((s) => s.clearUnseen);

  return (
    <header className="flex items-center justify-between gap-4 px-5 py-2 border-b border-base-600 bg-base-800/80 backdrop-blur sticky top-0 z-30 flex-wrap sm:flex-nowrap">
      <div className="flex items-center gap-3">
        <div className="grid place-items-center w-9 h-9 rounded-lg bg-gradient-to-br from-accent-gold to-accent-call font-black text-base-900">
          W
        </div>
        <div>
          <h1 className="text-base font-bold leading-tight tracking-tight">
            Writer Hunt <span className="text-accent-gold">Pro</span>
          </h1>
          <p className="text-[11px] text-slate-500 leading-tight">
            Option-writer detection &amp; cascade engine
          </p>
        </div>
      </div>

      {/* Render compact Symbol Tabs inline inside the header row */}
      <SymbolTabs />

      <div className="flex items-center gap-2 sm:gap-3">
        <span className="hidden sm:inline-flex badge bg-base-600 text-slate-300 items-center gap-1.5">
          src: <span className="text-accent-info font-mono">{dataSource}</span>
          {dataSource === "kite" && (
            <span className={`text-[10px] ${tokenValid ? "text-accent-put font-medium" : "text-accent-call font-bold animate-pulse"}`}>
              ({tokenValid ? `Active · Expiry ${tokenTimeLeft}` : "Invalid/Expired Token"})
            </span>
          )}
        </span>
        <span className={`badge ${connStyles[connection]}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-current" />
          {connection}
        </span>

        <button
          onClick={toggleSound}
          title="Toggle alert sound"
          className={`grid place-items-center w-8 h-8 rounded-lg border border-base-600 transition ${
            soundEnabled ? "text-accent-gold" : "text-slate-500"
          } hover:bg-base-600`}
        >
          {soundEnabled ? "🔔" : "🔕"}
        </button>

        <button
          onClick={onToggleDesktop}
          title="Toggle desktop notifications"
          className={`hidden sm:grid place-items-center w-8 h-8 rounded-lg border border-base-600 transition ${
            desktopEnabled ? "text-accent-info" : "text-slate-500"
          } hover:bg-base-600`}
        >
          🖥️
        </button>

        <button
          onClick={clearUnseen}
          title="Alerts"
          className="relative grid place-items-center w-8 h-8 rounded-lg border border-base-600 hover:bg-base-600"
        >
          🚨
          {unseen > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 grid place-items-center text-[10px] font-bold rounded-full bg-accent-call text-white">
              {unseen > 9 ? "9+" : unseen}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}

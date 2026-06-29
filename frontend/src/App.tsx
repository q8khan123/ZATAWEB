import { useLiveData } from "./hooks/useLiveData";
import { useStore } from "./store/useStore";
import { Header } from "./components/Header";
import { ChartsGroup } from "./components/ChartsGroup";
import { Heatmap } from "./components/Heatmap";
import { MetricsPanel } from "./components/MetricsPanel";
import { CascadePanel } from "./components/CascadePanel";
import { WriterPanel } from "./components/WriterPanel";
import { StopLossZones } from "./components/StopLossZones";
import { PremiumVelocity } from "./components/PremiumVelocity";
import { AlertsFeed } from "./components/AlertsFeed";
import { Toasts } from "./components/Toasts";
import { SqueezeSimulator } from "./components/SqueezeSimulator";
import { OIDistribution } from "./components/OIDistribution";
import { IVGauges } from "./components/IVGauges";
import { SqueezeAlarm } from "./components/SqueezeAlarm";

export default function App() {
  useLiveData();
  const symbol = useStore((s) => s.activeSymbol);
  const hasData = useStore((s) => Object.keys(s.snapshots).length > 0);

  const queryParams = new URLSearchParams(window.location.search);
  const isPopout = queryParams.get("popout") === "charts";
  const popoutSymbol = queryParams.get("symbol") || symbol;

  if (!popoutSymbol || !hasData) {
    return (
      <div className="flex-1 min-h-screen grid place-items-center text-slate-500 bg-base-900">
        <div className="text-center">
          <div className="text-3xl mb-2 animate-pulseglow">📡</div>
          Connecting to market feed…
        </div>
      </div>
    );
  }

  if (isPopout) {
    return (
      <div className="w-screen h-screen bg-base-900 text-slate-200 antialiased p-2 overflow-hidden">
        <ChartsGroup symbol={popoutSymbol} />
      </div>
    );
  }

  return (
    <div className="min-h-full flex flex-col">
      <Header />
      <Toasts />
      <SqueezeAlarm />

      <main className="flex-1 px-3 sm:px-5 pb-6">
        <div className="grid grid-cols-12 gap-4">
          {/* Left/main column */}
          <div className="col-span-12 xl:col-span-8 flex flex-col gap-4">
            <ChartsGroup symbol={symbol} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <CascadePanel symbol={symbol} />
              <StopLossZones symbol={symbol} />
            </div>
            <PremiumVelocity symbol={symbol} />
            <MetricsPanel symbol={symbol} />
          </div>

          {/* Right column */}
          <div className="col-span-12 xl:col-span-4 flex flex-col gap-4">
            <div className="h-[420px]">
              <Heatmap symbol={symbol} />
            </div>
            <OIDistribution symbol={symbol} />
            <IVGauges symbol={symbol} />
            <div className="h-[280px]">
              <WriterPanel symbol={symbol} />
            </div>
            <SqueezeSimulator symbol={symbol} />
            <div className="h-[280px]">
              <AlertsFeed />
            </div>
          </div>
        </div>

        <footer className="mt-6 text-center text-[11px] text-slate-600">
          Writer Hunt Pro · Analytics/educational tool — not financial advice.
          Data may be simulated.
        </footer>
      </main>
    </div>
  );
}

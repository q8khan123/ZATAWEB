import { useEffect, useRef, useCallback } from "react";
import { useStore } from "../store/useStore";

// Alarm sound generator using Web Audio API (no external files needed)
function createAlarmSound(ctx: AudioContext, type: "warning" | "critical") {
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const gainNode = ctx.createGain();

  osc1.connect(gainNode);
  osc2.connect(gainNode);
  gainNode.connect(ctx.destination);

  if (type === "critical") {
    // Two-tone urgent beep
    osc1.frequency.setValueAtTime(880, ctx.currentTime);
    osc1.frequency.setValueAtTime(440, ctx.currentTime + 0.15);
    osc2.frequency.setValueAtTime(1100, ctx.currentTime);
    osc2.frequency.setValueAtTime(550, ctx.currentTime + 0.15);
    gainNode.gain.setValueAtTime(0.15, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc1.start(ctx.currentTime);
    osc2.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + 0.4);
    osc2.stop(ctx.currentTime + 0.4);
  } else {
    // Single soft ping
    osc1.frequency.setValueAtTime(660, ctx.currentTime);
    osc2.frequency.setValueAtTime(880, ctx.currentTime);
    gainNode.gain.setValueAtTime(0.08, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
    osc1.start(ctx.currentTime);
    osc2.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + 0.3);
    osc2.stop(ctx.currentTime + 0.3);
  }
}

export function SqueezeAlarm() {
  const snapshots = useStore((s) => s.snapshots);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastAlarmRef = useRef<Record<string, number>>({});
  const alarmCooldownMs = 30_000; // 30s between same alarm

  const getAudioCtx = useCallback(() => {
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  useEffect(() => {
    for (const [sym, snap] of Object.entries(snapshots)) {
      const zones = snap.stop_loss_zones || [];
      const now = Date.now();

      for (const zone of zones) {
        const alarmKey = `${sym}-${zone.side}-${zone.trigger_level}`;
        const lastFired = lastAlarmRef.current[alarmKey] || 0;
        if (now - lastFired < alarmCooldownMs) continue;

        // Critical: squeeze pressure > 80%
        if (zone.squeeze_pressure >= 80) {
          try {
            const ctx = getAudioCtx();
            createAlarmSound(ctx, "critical");
          } catch { /* audio not available */ }
          lastAlarmRef.current[alarmKey] = now;
        }
        // Warning: squeeze pressure > 60%
        else if (zone.squeeze_pressure >= 60) {
          try {
            const ctx = getAudioCtx();
            createAlarmSound(ctx, "warning");
          } catch { /* audio not available */ }
          lastAlarmRef.current[alarmKey] = now;
        }
      }

      // Cascade warning
      const cascade = snap.cascade;
      const cascadeKey = `${sym}-cascade-${cascade?.direction}`;
      const lastCascade = lastAlarmRef.current[cascadeKey] || 0;
      if (cascade?.probability >= 75 && now - lastCascade > alarmCooldownMs) {
        try {
          const ctx = getAudioCtx();
          createAlarmSound(ctx, cascade.probability >= 85 ? "critical" : "warning");
        } catch { /* audio not available */ }
        lastAlarmRef.current[cascadeKey] = now;
      }
    }
  }, [snapshots, getAudioCtx]);

  return null; // invisible component, just plays audio
}

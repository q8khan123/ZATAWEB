import type { Alert, AlertLevel } from "../types";

// ─── Audio alerts via Web Audio API (no asset files needed) ──────
let audioCtx: AudioContext | null = null;

function ctx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  return audioCtx;
}

const TONES: Record<AlertLevel, { freq: number; beeps: number }> = {
  INFO: { freq: 660, beeps: 1 },
  WARNING: { freq: 880, beeps: 2 },
  CRITICAL: { freq: 1040, beeps: 3 },
};

export function playAlertSound(level: AlertLevel): void {
  const ac = ctx();
  if (!ac) return;
  if (ac.state === "suspended") ac.resume().catch(() => {});
  const { freq, beeps } = TONES[level];
  const now = ac.currentTime;
  for (let i = 0; i < beeps; i++) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const start = now + i * 0.18;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
    osc.connect(gain).connect(ac.destination);
    osc.start(start);
    osc.stop(start + 0.16);
  }
}

// ─── Desktop notifications ───────────────────────────────────────
export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof Notification === "undefined") return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  const perm = await Notification.requestPermission();
  return perm === "granted";
}

export function showDesktopNotification(alert: Alert): void {
  if (typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  try {
    new Notification(alert.title, {
      body: alert.message,
      tag: `${alert.symbol}-${alert.level}`,
      silent: true, // we play our own tone
    });
  } catch {
    /* ignore */
  }
}

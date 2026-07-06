import { useEffect } from 'react';
import { useAppStore } from '../store/appStore';
import { DEFAULT_CAPTURE_INTERVAL_MS } from '../types';

const STORAGE_KEY = 'undext:settings';

interface PersistedSettings {
  captureIntervalMs: number;
}

function loadSettings(): PersistedSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as PersistedSettings;
  } catch { /* ignore */ }
  return { captureIntervalMs: DEFAULT_CAPTURE_INTERVAL_MS };
}

function saveSettings(s: PersistedSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch { /* ignore */ }
}

/**
 * On mount: loads persisted settings into the Zustand store.
 * Whenever captureIntervalMs changes in the store: persists to localStorage.
 *
 * Usage: call once in App.tsx (already done).
 */
export function useSettings() {
  const setCaptureInterval = useAppStore((s) => s.setCaptureInterval);
  const captureIntervalMs  = useAppStore((s) => s.captureIntervalMs);

  // Load on first mount
  useEffect(() => {
    const saved = loadSettings();
    setCaptureInterval(saved.captureIntervalMs);
  }, []);

  // Persist on change
  useEffect(() => {
    saveSettings({ captureIntervalMs });
  }, [captureIntervalMs]);
}
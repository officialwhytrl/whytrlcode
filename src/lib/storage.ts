/**
 * Browser-storage persistence for the standalone web build.
 * Files, tabs, settings and snapshots live in localStorage on this device.
 * (A future account/cloud sync can replace this module without touching UI.)
 */

const PREFIX = "whytrl-code:";

export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full/unavailable: editing continues in memory.
  }
}

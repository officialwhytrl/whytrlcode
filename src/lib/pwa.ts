/**
 * WHYTRL Code PWA support (v3.3): installable + offline app shell.
 *
 * The service worker (public/sw.js) caches the app shell and hashed
 * static assets under a versioned cache name; navigations are
 * network-first so a new deploy is picked up immediately when online,
 * and the cached shell serves when offline. API responses
 * (/api/assistant) and cross-origin requests (e.g. the Pyodide CDN)
 * are never cached by the service worker.
 *
 * Keep PWA_CACHE_VERSION in sync with CACHE_VERSION in public/sw.js —
 * bumping it discards every old cache on activate.
 */

export const PWA_CACHE_VERSION = "whytrl-code-v3.3.0";
export const SERVICE_WORKER_PATH = "/sw.js";
export const MANIFEST_PATH = "/manifest.webmanifest";

/**
 * Should the service worker handle/cache this request at all?
 * Mirrors the rules in public/sw.js (kept pure here for tests).
 */
export function shouldCacheRequest(url: string, method: string, origin: string): boolean {
  if (method !== "GET") return false;
  let parsed: URL;
  try {
    parsed = new URL(url, origin);
  } catch {
    return false;
  }
  if (parsed.origin !== origin) return false;
  if (parsed.pathname.startsWith("/api/")) return false;
  return true;
}

/** True when the app is already running as an installed PWA. */
export function isStandaloneDisplay(
  matchMediaFn: (query: string) => { matches: boolean },
  navigatorStandalone?: boolean,
): boolean {
  if (navigatorStandalone) return true;
  try {
    return matchMediaFn("(display-mode: standalone)").matches;
  } catch {
    return false;
  }
}

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * Register the service worker. Production only, so local development
 * never serves a stale shell. Failures are silent — the editor works
 * exactly the same without offline support.
 */
export function registerServiceWorker(): void {
  if (process.env.NODE_ENV !== "production") return;
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register(SERVICE_WORKER_PATH).catch(() => {
      // Offline support is progressive enhancement; ignore failures.
    });
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}

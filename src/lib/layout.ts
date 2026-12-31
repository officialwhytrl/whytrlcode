/**
 * WHYTRL Code layout logic (v3.2): sidebar / bottom-panel sizing and
 * mobile defaults, kept pure so it can be unit-tested without a DOM.
 *
 * The sidebar is an overlay on small screens, so its width must never
 * exceed the viewport, and it starts closed there unless the user has
 * explicitly chosen otherwise (their toggle is remembered).
 */

export const MOBILE_BREAKPOINT = 760;
export const SIDEBAR_DEFAULT_WIDTH = 260;
export const SIDEBAR_MIN_WIDTH = 180;
export const SIDEBAR_MAX_WIDTH = 560;
export const ASSISTANT_MIN_WIDTH = 360;
export const BOTTOM_DEFAULT_HEIGHT = 220;
export const BOTTOM_MIN_HEIGHT = 100;

export function isMobileWidth(viewportWidth: number): boolean {
  return viewportWidth <= MOBILE_BREAKPOINT;
}

/** Clamp a user-chosen sidebar width to the sensible desktop range. */
export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return SIDEBAR_DEFAULT_WIDTH;
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(width)));
}

/**
 * Width actually rendered: the assistant view wants at least
 * ASSISTANT_MIN_WIDTH, but nothing may exceed 92% of the viewport
 * (so a 360px assistant never overflows a phone screen).
 */
export function effectiveSidebarWidth(
  preferredWidth: number,
  viewportWidth: number,
  view: string,
): number {
  const wanted =
    view === "assistant"
      ? Math.max(clampSidebarWidth(preferredWidth), ASSISTANT_MIN_WIDTH)
      : clampSidebarWidth(preferredWidth);
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return wanted;
  return Math.min(wanted, Math.floor(viewportWidth * 0.92));
}

/**
 * Initial sidebar state: a remembered user preference always wins;
 * otherwise open on desktop, closed on small screens.
 */
export function defaultSidebarOpen(
  viewportWidth: number,
  savedPreference: boolean | null | undefined,
): boolean {
  if (typeof savedPreference === "boolean") return savedPreference;
  return !isMobileWidth(viewportWidth);
}

/** Clamp bottom-panel height: at least BOTTOM_MIN_HEIGHT, at most 70% of the viewport height. */
export function clampBottomHeight(height: number, viewportHeight: number): number {
  if (!Number.isFinite(height)) return BOTTOM_DEFAULT_HEIGHT;
  const max =
    Number.isFinite(viewportHeight) && viewportHeight > 0
      ? Math.max(BOTTOM_MIN_HEIGHT, Math.floor(viewportHeight * 0.7))
      : 600;
  return Math.min(max, Math.max(BOTTOM_MIN_HEIGHT, Math.round(height)));
}

export interface LayoutPreference {
  sidebarOpen?: boolean;
  sidebarWidth?: number;
  bottomHeight?: number;
}

/** Sanitize a persisted layout object (older/corrupt saves fall back safely). */
export function sanitizeLayout(raw: unknown): LayoutPreference {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: LayoutPreference = {};
  if (typeof r.sidebarOpen === "boolean") out.sidebarOpen = r.sidebarOpen;
  if (typeof r.sidebarWidth === "number") out.sidebarWidth = clampSidebarWidth(r.sidebarWidth);
  if (typeof r.bottomHeight === "number") {
    out.bottomHeight = clampBottomHeight(r.bottomHeight, Number.NaN);
  }
  return out;
}

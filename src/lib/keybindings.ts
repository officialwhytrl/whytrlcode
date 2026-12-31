/**
 * WHYTRL Code keybindings (v3.0).
 *
 * Combos are strings like "ctrl+shift+p". `ctrl` matches Ctrl on
 * Windows/Linux and Cmd (meta) on macOS, so one binding works everywhere.
 *
 * Default choices avoid browser conflicts where possible: debug is
 * Ctrl+Alt+D because F5 reloads the page and Ctrl+Shift+D is
 * "bookmark all tabs" in Chrome. Ctrl+S (snapshot) and Ctrl+K are
 * intercepted by the editor while it has focus.
 */

export type KeyAction =
  | "palette"
  | "inlineEdit"
  | "terminal"
  | "sidebar"
  | "snapshot"
  | "format"
  | "debug"
  | "extensions"
  | "references";

export const KEY_ACTIONS: KeyAction[] = [
  "palette",
  "inlineEdit",
  "terminal",
  "sidebar",
  "snapshot",
  "format",
  "debug",
  "extensions",
  "references",
];

export const DEFAULT_KEYBINDINGS: Record<KeyAction, string> = {
  palette: "ctrl+shift+p",
  inlineEdit: "ctrl+k",
  terminal: "ctrl+`",
  sidebar: "ctrl+b",
  snapshot: "ctrl+s",
  format: "shift+alt+f",
  debug: "ctrl+alt+d",
  extensions: "ctrl+shift+x",
  references: "shift+f12",
};

const MODIFIER_ALIASES: Record<string, string> = {
  ctrl: "ctrl",
  control: "ctrl",
  meta: "meta",
  cmd: "meta",
  command: "meta",
  alt: "alt",
  option: "alt",
  shift: "shift",
};

const NAMED_KEYS = new Set([
  "esc", "escape", "enter", "space", "tab", "backspace", "delete",
  "arrowup", "arrowdown", "arrowleft", "arrowright", "home", "end",
  "pageup", "pagedown", ...Array.from({ length: 12 }, (_, i) => `f${i + 1}`),
]);

function normalizeKeyName(key: string): string {
  const lower = key.toLowerCase();
  if (lower === " ") return "space";
  if (lower === "escape") return "esc";
  return lower;
}

/**
 * Validate and canonicalize a combo ("Shift + Alt + F" -> "shift+alt+f").
 * Modifier order is ctrl/meta, shift, alt. Returns null when invalid:
 * empty, duplicate/unknown modifiers, or not exactly one non-modifier key.
 */
export function normalizeCombo(input: string): string | null {
  const parts = input
    .split("+")
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length > 0);
  if (parts.length === 0) return null;
  const modifiers = new Set<string>();
  const keys: string[] = [];
  for (const part of parts) {
    const modifier = MODIFIER_ALIASES[part];
    if (modifier) {
      if (modifiers.has(modifier)) return null;
      modifiers.add(modifier);
    } else {
      keys.push(normalizeKeyName(part));
    }
  }
  if (keys.length !== 1) return null;
  const key = keys[0];
  if (key.length !== 1 && !NAMED_KEYS.has(key)) return null;
  const ordered = ["ctrl", "meta", "shift", "alt"].filter((m) => modifiers.has(m));
  return [...ordered, key].join("+");
}

export interface KeyEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/**
 * Does a keyboard event match a combo? `ctrl` in the combo matches Ctrl
 * or Cmd; modifiers not in the combo must not be held (so plain "f5"
 * does not match Ctrl+F5).
 */
export function matchKeybinding(event: KeyEventLike, combo: string): boolean {
  const normalized = normalizeCombo(combo);
  if (!normalized) return false;
  const parts = normalized.split("+");
  const key = parts[parts.length - 1];
  const modifiers = new Set(parts.slice(0, -1));
  const wantsCtrlOrMeta = modifiers.has("ctrl") || modifiers.has("meta");
  if (wantsCtrlOrMeta !== (event.ctrlKey || event.metaKey)) return false;
  if (modifiers.has("alt") !== event.altKey) return false;
  if (modifiers.has("shift") !== event.shiftKey) return false;
  return normalizeKeyName(event.key) === key;
}

/**
 * Action names whose combos collide. `ctrl+k` and `meta+k` count as the
 * same combo because both match Ctrl/Cmd at runtime.
 */
export function findConflicts(bindings: Record<KeyAction, string>): string[] {
  const byCombo = new Map<string, string[]>();
  for (const [action, combo] of Object.entries(bindings)) {
    const normalized = normalizeCombo(combo);
    if (!normalized) continue;
    const canonical = normalized.replace(/^meta\+/, "ctrl+");
    const group = byCombo.get(canonical) ?? [];
    group.push(action);
    byCombo.set(canonical, group);
  }
  return [...byCombo.values()].filter((g) => g.length > 1).flat();
}

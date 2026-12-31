/**
 * WHYTRL Code settings sync file (v3.3): export/import editor settings
 * as a small JSON file the user can carry between devices (there is no
 * account/cloud sync yet — this file is the honest bridge).
 *
 * Safety contract: the export is built field-by-field from a whitelist
 * (theme, editor settings, keybindings, layout, UI language, and
 * installed/enabled extension ids). Secrets, API keys, file contents
 * and workspace data can never enter the file, and import validates
 * every field, applying what is valid and reporting what was skipped.
 */

import {
  KEY_ACTIONS,
  normalizeCombo,
  type KeyAction,
} from "./keybindings";
import { sanitizeLayout, type LayoutPreference } from "./layout";
import type { UiLang } from "./i18n";
import { DEFAULT_SETTINGS, type EditorSettings } from "./types";

export const SETTINGS_SYNC_KIND = "whytrl-code-settings";
export const SETTINGS_SYNC_VERSION = 1;
export const SETTINGS_SYNC_FILENAME = "whytrl-code-settings.json";
/** Refuse absurdly large "settings" files before parsing them. */
export const SETTINGS_SYNC_MAX_BYTES = 256 * 1024;

export interface ExtensionSyncEntry {
  id: string;
  enabled: boolean;
}

export interface SettingsSyncFile {
  kind: typeof SETTINGS_SYNC_KIND;
  version: number;
  exportedAt: string;
  theme: string;
  settings: EditorSettings;
  keybindings: Partial<Record<KeyAction, string>>;
  layout: LayoutPreference;
  uiLang: UiLang;
  extensions: ExtensionSyncEntry[];
}

export interface SettingsSyncInput {
  theme: string;
  settings: EditorSettings;
  keybindings: Record<KeyAction, string>;
  layout: LayoutPreference;
  uiLang: UiLang;
  extensions: ExtensionSyncEntry[];
}

/**
 * Build the export object from whitelisted fields only. Anything else
 * on the input object (tokens, files, storage) is structurally unable
 * to leak into the result.
 */
export function buildSettingsExport(
  input: SettingsSyncInput,
  now: Date = new Date(),
): SettingsSyncFile {
  const keybindings: Partial<Record<KeyAction, string>> = {};
  for (const action of KEY_ACTIONS) {
    const combo = normalizeCombo(input.keybindings[action] ?? "");
    if (combo) keybindings[action] = combo;
  }
  return {
    kind: SETTINGS_SYNC_KIND,
    version: SETTINGS_SYNC_VERSION,
    exportedAt: now.toISOString(),
    theme: input.theme,
    settings: {
      fontSize: input.settings.fontSize,
      tabSize: input.settings.tabSize,
      wordWrap: input.settings.wordWrap,
      minimap: input.settings.minimap,
      lineNumbers: input.settings.lineNumbers,
      nextEdit: input.settings.nextEdit,
    },
    keybindings,
    layout: sanitizeLayout(input.layout),
    uiLang: input.uiLang === "bn" ? "bn" : "en",
    extensions: sanitizeExtensionEntries(input.extensions),
  };
}

const EXT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]*\.[a-z0-9][a-z0-9_-]*$/i;
const THEME_PATTERN = /^[a-z0-9][a-z0-9:_-]*$/i;

export function sanitizeExtensionEntries(raw: unknown): ExtensionSyncEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ExtensionSyncEntry[] = [];
  for (const entry of raw.slice(0, 200)) {
    if (!entry || typeof entry !== "object") continue;
    const { id, enabled } = entry as Record<string, unknown>;
    if (typeof id !== "string" || !EXT_ID_PATTERN.test(id)) continue;
    const normalized = id.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    out.push({ id: normalized, enabled: enabled !== false });
  }
  return out;
}

export interface SettingsImportResult {
  ok: boolean;
  /** Fatal problems (not a settings file, wrong version, bad JSON). */
  errors: string[];
  /** Human-readable list of what will be applied. */
  applied: string[];
  /** Human-readable list of what was ignored and why. */
  skipped: string[];
  value?: {
    theme?: string;
    settings?: EditorSettings;
    keybindings?: Partial<Record<KeyAction, string>>;
    layout?: LayoutPreference;
    uiLang?: UiLang;
    extensions?: ExtensionSyncEntry[];
  };
}

/**
 * Parse + validate a settings sync file. Individual bad fields are
 * skipped (and reported) rather than failing the whole import; only a
 * file that is not a WHYTRL Code settings file at all is rejected.
 */
export function parseSettingsImport(text: string): SettingsImportResult {
  const errors: string[] = [];
  const applied: string[] = [];
  const skipped: string[] = [];

  if (text.length > SETTINGS_SYNC_MAX_BYTES) {
    return {
      ok: false,
      errors: ["That file is too large to be a WHYTRL Code settings file."],
      applied,
      skipped,
    };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {
      ok: false,
      errors: ["That file is not valid JSON, so it cannot be a settings sync file."],
      applied,
      skipped,
    };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: ["That file is not a WHYTRL Code settings file."], applied, skipped };
  }
  const file = raw as Record<string, unknown>;
  if (file.kind !== SETTINGS_SYNC_KIND) {
    return {
      ok: false,
      errors: [
        "That file is not a WHYTRL Code settings sync file (export one from Settings first).",
      ],
      applied,
      skipped,
    };
  }
  if (typeof file.version !== "number" || file.version > SETTINGS_SYNC_VERSION) {
    return {
      ok: false,
      errors: [
        `This settings file is version ${String(file.version)}, newer than this editor understands (${SETTINGS_SYNC_VERSION}). Update WHYTRL Code first.`,
      ],
      applied,
      skipped,
    };
  }

  const knownKeys = new Set([
    "kind", "version", "exportedAt", "theme", "settings",
    "keybindings", "layout", "uiLang", "extensions",
  ]);
  for (const key of Object.keys(file)) {
    if (!knownKeys.has(key)) skipped.push(`unknown field "${key}"`);
  }

  const value: NonNullable<SettingsImportResult["value"]> = {};

  if (file.theme !== undefined) {
    if (typeof file.theme === "string" && THEME_PATTERN.test(file.theme)) {
      value.theme = file.theme;
      applied.push(`theme (${file.theme})`);
    } else {
      skipped.push("theme (invalid value)");
    }
  }

  if (file.settings !== undefined) {
    if (file.settings && typeof file.settings === "object" && !Array.isArray(file.settings)) {
      const s = file.settings as Record<string, unknown>;
      const settings: EditorSettings = { ...DEFAULT_SETTINGS };
      let count = 0;
      if (typeof s.fontSize === "number" && Number.isFinite(s.fontSize)) {
        settings.fontSize = Math.min(22, Math.max(11, Math.round(s.fontSize)));
        count += 1;
      } else if (s.fontSize !== undefined) skipped.push("settings.fontSize (invalid)");
      if (s.tabSize === 2 || s.tabSize === 4) {
        settings.tabSize = s.tabSize;
        count += 1;
      } else if (s.tabSize !== undefined) skipped.push("settings.tabSize (must be 2 or 4)");
      for (const key of ["wordWrap", "minimap", "lineNumbers", "nextEdit"] as const) {
        if (typeof s[key] === "boolean") {
          settings[key] = s[key];
          count += 1;
        } else if (s[key] !== undefined) {
          skipped.push(`settings.${key} (must be true/false)`);
        }
      }
      if (count > 0) {
        value.settings = settings;
        applied.push(`editor settings (${count} value${count === 1 ? "" : "s"})`);
      }
    } else {
      skipped.push("settings (not an object)");
    }
  }

  if (file.keybindings !== undefined) {
    if (file.keybindings && typeof file.keybindings === "object" && !Array.isArray(file.keybindings)) {
      const rawBindings = file.keybindings as Record<string, unknown>;
      const bindings: Partial<Record<KeyAction, string>> = {};
      for (const [action, combo] of Object.entries(rawBindings)) {
        if (!(KEY_ACTIONS as string[]).includes(action)) {
          skipped.push(`keybinding "${action}" (unknown action)`);
          continue;
        }
        const normalized = typeof combo === "string" ? normalizeCombo(combo) : null;
        if (normalized) bindings[action as KeyAction] = normalized;
        else skipped.push(`keybinding "${action}" (invalid combo)`);
      }
      const count = Object.keys(bindings).length;
      if (count > 0) {
        value.keybindings = bindings;
        applied.push(`keyboard shortcuts (${count})`);
      }
    } else {
      skipped.push("keybindings (not an object)");
    }
  }

  if (file.layout !== undefined) {
    const layout = sanitizeLayout(file.layout);
    if (Object.keys(layout).length > 0) {
      value.layout = layout;
      applied.push("layout (sidebar/panel sizes)");
    } else {
      skipped.push("layout (no valid values)");
    }
  }

  if (file.uiLang !== undefined) {
    if (file.uiLang === "en" || file.uiLang === "bn") {
      value.uiLang = file.uiLang;
      applied.push(`UI language (${file.uiLang === "bn" ? "Bangla" : "English"})`);
    } else {
      skipped.push("uiLang (must be \"en\" or \"bn\")");
    }
  }

  if (file.extensions !== undefined) {
    const extensions = sanitizeExtensionEntries(file.extensions);
    if (extensions.length > 0) {
      value.extensions = extensions;
      applied.push(`extension list (${extensions.length} id${extensions.length === 1 ? "" : "s"})`);
    } else {
      skipped.push("extensions (no valid entries)");
    }
  }

  if (applied.length === 0) {
    errors.push("Nothing usable was found in that settings file.");
    return { ok: false, errors, applied, skipped };
  }
  return { ok: true, errors, applied, skipped, value };
}

/** One-line summary for a toast/notice after import. */
export function summarizeSettingsImport(result: SettingsImportResult): string {
  if (!result.ok) return result.errors.join(" ");
  const base = `Settings imported: ${result.applied.join(", ")}.`;
  return result.skipped.length > 0
    ? `${base} Skipped: ${result.skipped.join(", ")}.`
    : base;
}

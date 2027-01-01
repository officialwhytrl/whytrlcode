/**
 * Installed-extension state for WHYTRL Code (v3.1).
 *
 * An extension is installed (present, persisted in browser storage) and
 * separately enabled/disabled — like VS Code. The 9 former built-in packs
 * migrate to pre-installed gallery extensions, preserving the user's old
 * on/off choices from the v3.0 `extensions` storage key.
 */

import { GALLERY, type GalleryExtension } from "./extGallery";
import {
  compareVersions,
  extId,
  type ExtManifest,
} from "./extManifest";

export type ExtensionSource = "gallery" | "file" | "url" | "whyext" | "vsix" | "json";

export interface InstalledExtension {
  /** `${publisher}.${name}` lowercased. */
  id: string;
  manifest: ExtManifest;
  /** Extension entry code (code extensions only; declarative have none). */
  main?: string;
  /** Package JS/JSON files for relative require() in the host (v3.6). */
  files?: Record<string, string>;
  /** Entry path inside `files`. */
  entryPath?: string;
  readme?: string;
  source: ExtensionSource;
  enabled: boolean;
  /** User accepted the permissions prompt for this code extension. */
  consented?: boolean;
  /** Values for contributes.configuration properties, by property key. */
  config: Record<string, unknown>;
  /** Per-extension key/value storage (whytrl.storage). */
  storage: Record<string, unknown>;
  installedAt: number;
}

export function isCodeExtension(ext: InstalledExtension): boolean {
  return typeof ext.main === "string" && ext.main.length > 0;
}

/** Pre-installed built-in packs, honoring v3.0 toggle state when present. */
export function defaultInstalled(
  legacyState?: Record<string, boolean> | null,
): InstalledExtension[] {
  return GALLERY.filter((g) => g.builtin).map((g) => ({
    id: extId(g.manifest),
    manifest: g.manifest,
    main: g.main,
    readme: g.readme,
    source: "gallery" as const,
    enabled: legacyState?.[g.manifest.name] ?? g.manifest.name !== "language-bn",
    config: {},
    storage: {},
    installedAt: 0,
  }));
}

export interface InstallEntry {
  manifest: ExtManifest;
  main?: string;
  files?: Record<string, string>;
  entryPath?: string;
  readme?: string;
  source: ExtensionSource;
}

/**
 * Install or update. Updating preserves enabled state, configuration,
 * storage and consent; a same-version reinstall refreshes manifest/code.
 */
export function installExtension(
  list: InstalledExtension[],
  entry: InstallEntry,
): { list: InstalledExtension[]; action: "installed" | "updated"; id: string } {
  const id = extId(entry.manifest);
  const existing = list.find((e) => e.id === id);
  if (!existing) {
    return {
      list: [
        ...list,
        {
          id,
          manifest: entry.manifest,
          main: entry.main,
          files: entry.files,
          entryPath: entry.entryPath,
          readme: entry.readme,
          source: entry.source,
          enabled: true,
          config: {},
          storage: {},
          installedAt: Date.now(),
        },
      ],
      action: "installed",
      id,
    };
  }
  return {
    list: list.map((e) =>
      e.id === id
        ? {
            ...e,
            manifest: entry.manifest,
            main: entry.main,
            files: entry.files ?? e.files,
            entryPath: entry.entryPath ?? e.entryPath,
            readme: entry.readme ?? e.readme,
            source: entry.source,
          }
        : e,
    ),
    action: "updated",
    id,
  };
}

export function setExtensionEnabled(
  list: InstalledExtension[],
  id: string,
  enabled: boolean,
): InstalledExtension[] {
  return list.map((e) => (e.id === id ? { ...e, enabled } : e));
}

export function uninstallExtension(
  list: InstalledExtension[],
  id: string,
): InstalledExtension[] {
  return list.filter((e) => e.id !== id);
}

export function markConsented(
  list: InstalledExtension[],
  id: string,
): InstalledExtension[] {
  return list.map((e) => (e.id === id ? { ...e, consented: true } : e));
}

export function setExtensionConfig(
  list: InstalledExtension[],
  id: string,
  key: string,
  value: unknown,
): InstalledExtension[] {
  return list.map((e) =>
    e.id === id ? { ...e, config: { ...e.config, [key]: value } } : e,
  );
}

export function setExtensionStorage(
  list: InstalledExtension[],
  id: string,
  key: string,
  value: unknown,
): InstalledExtension[] {
  return list.map((e) =>
    e.id === id ? { ...e, storage: { ...e.storage, [key]: value } } : e,
  );
}

/** Is a built-in pack (by manifest name, e.g. "formatter") installed+enabled? */
export function isPackEnabled(list: InstalledExtension[], name: string): boolean {
  return list.some((e) => e.manifest.name === name && e.enabled);
}

/** Gallery entry with a newer version than the installed one, if any. */
export function updateAvailable(
  installed: InstalledExtension,
): GalleryExtension | undefined {
  const gallery = GALLERY.find((g) => extId(g.manifest) === installed.id);
  if (!gallery) return undefined;
  return compareVersions(gallery.manifest.version, installed.manifest.version) > 0
    ? gallery
    : undefined;
}

/** Configuration value: user setting, else manifest default. */
export function configValue(
  ext: InstalledExtension,
  key: string,
): unknown {
  if (key in ext.config) return ext.config[key];
  return ext.manifest.contributes?.configuration?.properties?.[key]?.default;
}

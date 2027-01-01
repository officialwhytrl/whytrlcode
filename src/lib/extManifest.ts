/**
 * Extension manifest model for WHYTRL Code (API 3.1.0).
 *
 * Manifests intentionally follow the familiar `package.json` shape used by
 * VS Code-style extensions (`publisher`, `name`, `engines`, `contributes`,
 * `activationEvents`) so authors feel at home. The runtime API is WHYTRL
 * Code's own (`whytrl.*`); since v3.6 a `vscode` API shim (extHost.ts)
 * also lets simple VS Code-style code extensions run sandboxed, and
 * `.vsix` import applies declarative contributions plus a compatibility
 * report (extCompat.ts). Not every VS Code extension can run here — many
 * need Node/desktop APIs, native binaries, language servers or
 * debuggers — and Marketplace terms restrict Marketplace extensions in
 * other editors, so WHYTRL Code never fetches from the Marketplace.
 */

import type { ExtCompatReport } from "./extCompat";

export interface ExtCommand {
  command: string;
  title: string;
  category?: string;
}

export interface ExtKeybinding {
  command: string;
  key: string;
  when?: string;
}

export interface ExtTheme {
  id: string;
  label: string;
  /** e.g. "vs-dark" / "vs" when imported, or "dark" / "light". */
  uiTheme?: string;
  /** WHYTRL Code color keys: bg, bg2, bg3, panel, border, text, muted,
   *  accent, accent2, sel, keyword, string, number, comment, function, type. */
  colors: Record<string, string>;
}

export interface ExtSnippet {
  language: string;
  prefix: string;
  body: string | string[];
  description?: string;
}

export interface ExtLanguage {
  id: string;
  aliases?: string[];
  extensions: string[];
  /** Basic language configuration imported from VS Code (v3.6). */
  configuration?: {
    lineComment?: string;
    blockComment?: [string, string];
    brackets?: [string, string][];
  };
}

export interface ExtGrammar {
  language: string;
  scopeName: string;
  path?: string;
}

export interface ExtView {
  id: string;
  name: string;
  icon?: string;
}

export interface ExtMenuItem {
  command: string;
  group?: string;
}

export interface ExtConfigProp {
  type: "string" | "number" | "boolean";
  default?: string | number | boolean;
  description?: string;
  enum?: (string | number)[];
}

export interface ExtContributes {
  commands?: ExtCommand[];
  keybindings?: ExtKeybinding[];
  themes?: ExtTheme[];
  snippets?: ExtSnippet[];
  languages?: ExtLanguage[];
  grammars?: ExtGrammar[];
  views?: ExtView[];
  menus?: Record<string, ExtMenuItem[]>;
  configuration?: {
    title?: string;
    properties: Record<string, ExtConfigProp>;
  };
}

export interface ExtManifest {
  name: string;
  publisher: string;
  version: string;
  displayName?: string;
  description?: string;
  categories?: string[];
  icon?: string;
  engines?: { whytrl?: string; vscode?: string };
  activationEvents?: string[];
  main?: string;
  browser?: string;
  capabilities?: string[];
  contributes?: ExtContributes;
  /** Compatibility report from import analysis (v3.6), when known. */
  compat?: ExtCompatReport;
}

/** Version of the WHYTRL Code extension API implemented by this build. */
export const EXT_API_VERSION = "3.1.0";

/** Canonical extension id: `<publisher>.<name>`, lowercased. */
export function extId(manifest: Pick<ExtManifest, "publisher" | "name">): string {
  return `${manifest.publisher}.${manifest.name}`.toLowerCase();
}

/* ------------------------------------------------------------------ */
/* Versions                                                            */
/* ------------------------------------------------------------------ */

function parseVersion(v: string): { core: number[]; pre: string } {
  const [corePart, ...preParts] = v.trim().replace(/^v/i, "").split("-");
  const core = corePart
    .split("+")[0]
    .split(".")
    .map((p) => {
      const n = parseInt(p, 10);
      return Number.isFinite(n) ? n : 0;
    });
  while (core.length < 3) core.push(0);
  return { core, pre: preParts.join("-") };
}

/** Semver-ish numeric comparison. Returns <0, 0 or >0. */
export function compareVersions(a: string, b: string): number {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    if (va.core[i] !== vb.core[i]) return va.core[i] - vb.core[i];
  }
  // A prerelease sorts before the plain release: 1.0.0-beta < 1.0.0.
  if (va.pre === vb.pre) return 0;
  if (va.pre === "") return 1;
  if (vb.pre === "") return -1;
  return va.pre < vb.pre ? -1 : 1;
}

function satisfiesToken(token: string, version: string): boolean {
  const t = token.trim();
  if (t === "" || t === "*" || t.toLowerCase() === "x") return true;

  const opMatch = t.match(/^(\^|~|>=|<=|>|<|=)?\s*(.+)$/);
  if (!opMatch) return false;
  const op = opMatch[1] ?? "";
  const range = opMatch[2].trim();

  // Wildcards: "3.x", "3.1.*", "x.y.z" style segments.
  const segments = range.split(".");
  const hasWildcard = segments.some((s) => s === "*" || s.toLowerCase() === "x");
  if (hasWildcard && (op === "" || op === "=")) {
    const v = parseVersion(version).core;
    for (let i = 0; i < segments.length && i < 3; i++) {
      const s = segments[i];
      if (s === "*" || s.toLowerCase() === "x") continue;
      if (parseInt(s, 10) !== v[i]) return false;
    }
    return true;
  }

  const base = parseVersion(range).core;
  const cmp = compareVersions(version, range);

  switch (op) {
    case ">=":
      return cmp >= 0;
    case ">":
      return cmp > 0;
    case "<=":
      return cmp <= 0;
    case "<":
      return cmp < 0;
    case "=":
      return cmp === 0;
    case "^": {
      if (cmp < 0) return false;
      const upper =
        base[0] > 0
          ? `${base[0] + 1}.0.0`
          : base[1] > 0
            ? `0.${base[1] + 1}.0`
            : `0.0.${base[2] + 1}`;
      return compareVersions(version, upper) < 0;
    }
    case "~": {
      if (cmp < 0) return false;
      const upper =
        segments.length >= 2 ? `${base[0]}.${base[1] + 1}.0` : `${base[0] + 1}.0.0`;
      return compareVersions(version, upper) < 0;
    }
    default: {
      // Bare version: "3.1.0" exact, "3.1" means 3.1.x, "3" means 3.x.
      if (segments.length >= 3) return cmp === 0;
      const v = parseVersion(version).core;
      for (let i = 0; i < segments.length; i++) {
        if (parseInt(segments[i], 10) !== v[i]) return false;
      }
      return true;
    }
  }
}

/**
 * Does `version` (default: this build's API version) satisfy an
 * `engines.whytrl` range? Supports `*`, `^x.y.z`, `~x.y.z`, `>=`, `>`,
 * `<=`, `<`, `=` prefixes, bare versions and `x` wildcards such as `3.x`.
 * Space-separated tokens are ANDed. An absent range always satisfies.
 */
export function enginesSatisfied(
  range: string | undefined,
  version: string = EXT_API_VERSION,
): boolean {
  if (range === undefined) return true;
  const trimmed = range.trim();
  if (trimmed === "" || trimmed === "*") return true;
  // Allow ">= 3.0.0 < 4.0.0" by gluing operators to their version.
  const glued = trimmed.replace(/(\^|~|>=|<=|>|<|=)\s+/g, "$1");
  return glued.split(/\s+/).every((token) => satisfiesToken(token, version));
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PUBLISHER_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

const KNOWN_ACTIVATION_PREFIXES = [
  "onCommand:",
  "onLanguage:",
  "onView:",
  "workspaceContains:",
];
const KNOWN_ACTIVATION_EVENTS = new Set(["*", "onStartupFinished", "onStartup"]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim() !== "";
}

export type ValidateManifestResult =
  | { ok: true; manifest: ExtManifest; warnings: string[] }
  | { ok: false; errors: string[] };

/**
 * Validate an unknown value as an extension manifest. On success returns a
 * normalized copy: `categories` defaults to `[]`, `contributes` to `{}`,
 * and `activationEvents` is derived as `onCommand:<id>` for every
 * contributed command when the extension has code (`main`/`browser`) but
 * declares no activation events. Declarative-only extensions get `[]`.
 */
export function validateManifest(input: unknown): ValidateManifestResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(input)) {
    return { ok: false, errors: ["Manifest must be a JSON object."] };
  }
  const m = input as Record<string, unknown>;

  if (!isNonEmptyString(m.name)) {
    errors.push("Manifest is missing required field \"name\".");
  } else if (!NAME_RE.test(m.name)) {
    errors.push(
      `Invalid extension name "${m.name}": use lowercase kebab-case (letters, digits and single hyphens).`,
    );
  }

  if (!isNonEmptyString(m.publisher)) {
    errors.push("Manifest is missing required field \"publisher\".");
  } else if (!PUBLISHER_RE.test(m.publisher)) {
    errors.push(
      `Invalid publisher "${m.publisher}": use letters, digits, hyphens or underscores.`,
    );
  }

  if (!isNonEmptyString(m.version)) {
    errors.push("Manifest is missing required field \"version\".");
  } else if (!SEMVER_RE.test(m.version.trim())) {
    errors.push(
      `Invalid version "${m.version}": expected a semantic version like "1.0.0".`,
    );
  }

  if (!isNonEmptyString(m.displayName)) {
    warnings.push("Manifest has no \"displayName\"; the extension name will be shown instead.");
  }
  if (!isNonEmptyString(m.description)) {
    warnings.push("Manifest has no \"description\".");
  }

  if (m.categories !== undefined) {
    if (!Array.isArray(m.categories) || m.categories.some((c) => typeof c !== "string")) {
      errors.push("\"categories\" must be an array of strings.");
    }
  }
  if (m.icon !== undefined && typeof m.icon !== "string") {
    errors.push("\"icon\" must be a string.");
  }
  for (const field of ["main", "browser"] as const) {
    if (m[field] !== undefined && !isNonEmptyString(m[field])) {
      errors.push(`"${field}" must be a non-empty string path.`);
    }
  }
  if (m.capabilities !== undefined) {
    if (
      !Array.isArray(m.capabilities) ||
      m.capabilities.some((c) => typeof c !== "string")
    ) {
      errors.push("\"capabilities\" must be an array of strings.");
    }
  }

  // engines
  let engines: ExtManifest["engines"];
  if (m.engines !== undefined) {
    if (!isRecord(m.engines)) {
      errors.push("\"engines\" must be an object like { \"whytrl\": \"^3.1.0\" }.");
    } else {
      engines = m.engines as ExtManifest["engines"];
      if (engines?.whytrl !== undefined && typeof engines.whytrl !== "string") {
        errors.push("\"engines.whytrl\" must be a version range string.");
      } else if (
        engines?.whytrl !== undefined &&
        !enginesSatisfied(engines.whytrl)
      ) {
        errors.push(
          `This extension requires WHYTRL Code API "${engines.whytrl}", but this build provides API ${EXT_API_VERSION}. Update WHYTRL Code or use a compatible version of the extension.`,
        );
      }
      if (engines?.whytrl === undefined && engines?.vscode !== undefined) {
        warnings.push(
          "Manifest declares \"engines.vscode\" but no \"engines.whytrl\"; WHYTRL Code has its own extension API and is not compatible with VS Code code extensions.",
        );
      }
    }
  }

  // activationEvents
  let activationEvents: string[] | undefined;
  if (m.activationEvents !== undefined) {
    if (
      !Array.isArray(m.activationEvents) ||
      m.activationEvents.some((e) => typeof e !== "string")
    ) {
      errors.push("\"activationEvents\" must be an array of strings.");
    } else {
      activationEvents = [...(m.activationEvents as string[])];
      for (const event of activationEvents) {
        const known =
          KNOWN_ACTIVATION_EVENTS.has(event) ||
          KNOWN_ACTIVATION_PREFIXES.some((p) => event.startsWith(p));
        if (!known) {
          warnings.push(`Unknown activation event "${event}"; it will never fire in WHYTRL Code.`);
        }
      }
    }
  }

  // contributes (light shape checks)
  let contributes: ExtContributes = {};
  if (m.contributes !== undefined) {
    if (!isRecord(m.contributes)) {
      errors.push("\"contributes\" must be an object.");
    } else {
      contributes = m.contributes as ExtContributes;
      const c = m.contributes;

      const checkArray = (
        key: string,
        check: (item: Record<string, unknown>, index: number) => void,
      ) => {
        const value = c[key];
        if (value === undefined) return;
        if (!Array.isArray(value)) {
          errors.push(`"contributes.${key}" must be an array.`);
          return;
        }
        value.forEach((item, i) => {
          if (!isRecord(item)) {
            errors.push(`"contributes.${key}[${i}]" must be an object.`);
            return;
          }
          check(item, i);
        });
      };

      checkArray("commands", (item, i) => {
        if (!isNonEmptyString(item.command) || !isNonEmptyString(item.title)) {
          errors.push(
            `"contributes.commands[${i}]" needs both "command" and "title".`,
          );
        }
      });
      checkArray("keybindings", (item, i) => {
        if (!isNonEmptyString(item.command) || !isNonEmptyString(item.key)) {
          errors.push(
            `"contributes.keybindings[${i}]" needs both "command" and "key".`,
          );
        }
      });
      checkArray("themes", (item, i) => {
        if (
          !isNonEmptyString(item.id) ||
          !isNonEmptyString(item.label) ||
          !isRecord(item.colors)
        ) {
          errors.push(
            `"contributes.themes[${i}]" needs "id", "label" and a "colors" object.`,
          );
        }
      });
      checkArray("snippets", (item, i) => {
        const bodyOk =
          typeof item.body === "string" ||
          (Array.isArray(item.body) &&
            item.body.every((line) => typeof line === "string"));
        if (!isNonEmptyString(item.language) || !isNonEmptyString(item.prefix) || !bodyOk) {
          errors.push(
            `"contributes.snippets[${i}]" needs "language", "prefix" and "body" (string or string array).`,
          );
        }
      });
      checkArray("languages", (item, i) => {
        if (
          !isNonEmptyString(item.id) ||
          !Array.isArray(item.extensions) ||
          item.extensions.some((e) => typeof e !== "string")
        ) {
          errors.push(
            `"contributes.languages[${i}]" needs "id" and an "extensions" string array.`,
          );
        }
      });
      checkArray("views", (item, i) => {
        if (!isNonEmptyString(item.id) || !isNonEmptyString(item.name)) {
          errors.push(`"contributes.views[${i}]" needs both "id" and "name".`);
        }
      });

      if (c.menus !== undefined) {
        if (!isRecord(c.menus)) {
          errors.push("\"contributes.menus\" must be an object of menu id to item arrays.");
        } else {
          for (const [menuId, items] of Object.entries(c.menus)) {
            if (!Array.isArray(items)) {
              errors.push(`"contributes.menus.${menuId}" must be an array.`);
              continue;
            }
            items.forEach((item, i) => {
              if (!isRecord(item) || !isNonEmptyString(item.command)) {
                errors.push(
                  `"contributes.menus.${menuId}[${i}]" needs a "command".`,
                );
              }
            });
          }
        }
      }

      if (c.configuration !== undefined) {
        if (!isRecord(c.configuration) || !isRecord(c.configuration.properties)) {
          errors.push(
            "\"contributes.configuration\" needs a \"properties\" object.",
          );
        } else {
          for (const [key, prop] of Object.entries(c.configuration.properties)) {
            if (
              !isRecord(prop) ||
              (prop.type !== "string" && prop.type !== "number" && prop.type !== "boolean")
            ) {
              errors.push(
                `Configuration property "${key}" needs "type" of "string", "number" or "boolean".`,
              );
            }
          }
        }
      }
    }
  }

  if (errors.length > 0) return { ok: false, errors };

  const hasCode = isNonEmptyString(m.main) || isNonEmptyString(m.browser);
  if (activationEvents === undefined) {
    activationEvents = hasCode
      ? (contributes.commands ?? []).map((cmd) => `onCommand:${cmd.command}`)
      : [];
  }

  const manifest: ExtManifest = {
    ...(m as unknown as ExtManifest),
    name: m.name as string,
    publisher: m.publisher as string,
    version: (m.version as string).trim(),
    categories: Array.isArray(m.categories) ? [...(m.categories as string[])] : [],
    activationEvents,
    contributes,
  };
  if (engines !== undefined) manifest.engines = engines;

  return { ok: true, manifest, warnings };
}

/* ------------------------------------------------------------------ */
/* Glob + activation                                                   */
/* ------------------------------------------------------------------ */

/**
 * Minimal glob matcher supporting `**` (any number of path segments),
 * `*` (within one segment) and `?` (one character within a segment).
 * A pattern without a `/` also matches against the file's base name, so
 * `package.json` matches `src/package.json`.
 */
export function globMatch(pattern: string, path: string): boolean {
  const pat = pattern.trim().replace(/^\.\//, "");
  const target = path.replace(/^\.\//, "");
  if (pat === "") return false;

  let re = "^";
  for (let i = 0; i < pat.length; i++) {
    const ch = pat[i];
    if (ch === "*") {
      if (pat[i + 1] === "*") {
        // "**"
        if (pat[i + 2] === "/") {
          re += "(?:.*/)?"; // "**/" also matches zero directories
          i += 2;
        } else if (i > 0 && pat[i - 1] === "/" && i + 2 === pat.length) {
          // trailing "/**": the slash was already emitted; make it optional
          re = re.slice(0, -1) + "(?:/.*)?";
          i += 1;
        } else {
          re += ".*";
          i += 1;
        }
      } else {
        re += "[^/]*";
      }
    } else if (ch === "?") {
      re += "[^/]";
    } else {
      re += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  re += "$";
  const regex = new RegExp(re);
  if (regex.test(target)) return true;
  if (!pat.includes("/")) {
    const base = target.split("/").pop() ?? target;
    return regex.test(base);
  }
  return false;
}

export interface ActivationTrigger {
  type: "startup" | "command" | "language" | "view" | "workspace";
  value?: string;
  files?: string[];
}

/**
 * Does any of the extension's activation events match this trigger?
 * `*` / `onStartupFinished` match startup, `onCommand:<id>` a command,
 * `onLanguage:<id>` a language (case-insensitive), `onView:<id>` a view,
 * and `workspaceContains:<glob>` a workspace whose files match the glob.
 */
export function activationMatches(
  events: string[] | undefined,
  trigger: ActivationTrigger,
): boolean {
  if (!events || events.length === 0) return false;
  for (const event of events) {
    switch (trigger.type) {
      case "startup":
        if (event === "*" || event === "onStartupFinished" || event === "onStartup") {
          return true;
        }
        break;
      case "command":
        if (trigger.value !== undefined && event === `onCommand:${trigger.value}`) {
          return true;
        }
        break;
      case "language":
        if (
          trigger.value !== undefined &&
          event.toLowerCase() === `onlanguage:${trigger.value.toLowerCase()}`
        ) {
          return true;
        }
        break;
      case "view":
        if (trigger.value !== undefined && event === `onView:${trigger.value}`) {
          return true;
        }
        break;
      case "workspace":
        if (event.startsWith("workspaceContains:")) {
          const glob = event.slice("workspaceContains:".length);
          if ((trigger.files ?? []).some((file) => globMatch(glob, file))) {
            return true;
          }
        }
        break;
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Permissions + contributions                                         */
/* ------------------------------------------------------------------ */

const DEFAULT_CODE_CAPABILITIES = [
  "editor.read",
  "editor.write",
  "workspace.read",
  "ui.message",
  "storage",
];

/**
 * Capabilities the user is asked to consent to. Declared `capabilities`
 * win; code extensions without a declaration get the default set;
 * declarative-only extensions need none.
 */
export function permissionsOf(manifest: ExtManifest): string[] {
  if (manifest.capabilities && manifest.capabilities.length > 0) {
    return [...manifest.capabilities];
  }
  if (manifest.main || manifest.browser) return [...DEFAULT_CODE_CAPABILITIES];
  return [];
}

export interface CollectedContributions {
  commands: (ExtCommand & { extId: string })[];
  keybindings: (ExtKeybinding & { extId: string })[];
  themes: (ExtTheme & { extId: string })[];
  snippets: (ExtSnippet & { extId: string })[];
  languages: (ExtLanguage & { extId: string })[];
  views: (ExtView & { extId: string })[];
  menus: Record<string, (ExtMenuItem & { extId: string })[]>;
}

/**
 * Merge contributions from enabled extensions, tagging each item with its
 * extension id. Commands, themes and views are deduped by id (first
 * enabled extension wins); keybindings, snippets and languages are all kept.
 */
export function collectContributions(
  installed: { manifest: ExtManifest; enabled: boolean }[],
): CollectedContributions {
  const out: CollectedContributions = {
    commands: [],
    keybindings: [],
    themes: [],
    snippets: [],
    languages: [],
    views: [],
    menus: {},
  };
  const seenCommands = new Set<string>();
  const seenThemes = new Set<string>();
  const seenViews = new Set<string>();

  for (const { manifest, enabled } of installed) {
    if (!enabled) continue;
    const id = extId(manifest);
    const c = manifest.contributes ?? {};

    for (const command of c.commands ?? []) {
      if (seenCommands.has(command.command)) continue;
      seenCommands.add(command.command);
      out.commands.push({ ...command, extId: id });
    }
    for (const keybinding of c.keybindings ?? []) {
      out.keybindings.push({ ...keybinding, extId: id });
    }
    for (const theme of c.themes ?? []) {
      if (seenThemes.has(theme.id)) continue;
      seenThemes.add(theme.id);
      out.themes.push({ ...theme, extId: id });
    }
    for (const snippet of c.snippets ?? []) {
      out.snippets.push({ ...snippet, extId: id });
    }
    for (const language of c.languages ?? []) {
      out.languages.push({ ...language, extId: id });
    }
    for (const view of c.views ?? []) {
      if (seenViews.has(view.id)) continue;
      seenViews.add(view.id);
      out.views.push({ ...view, extId: id });
    }
    for (const [menuId, items] of Object.entries(c.menus ?? {})) {
      const list = (out.menus[menuId] ??= []);
      for (const item of items) list.push({ ...item, extId: id });
    }
  }
  return out;
}

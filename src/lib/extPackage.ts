import {
  EXT_API_VERSION,
  validateManifest,
  type ExtLanguage,
  type ExtManifest,
  type ExtSnippet,
  type ExtTheme,
} from "./extManifest";
import { createZip } from "./zip";

/**
 * Extension package handling for WHYTRL Code:
 *
 * - `.whyext` (a ZIP with `package.json` at the root) is the native format.
 * - `.vsix` files are imported DECLARATIVE-ONLY: WHYTRL Code has its own
 *   extension API/host and is not compatible with VS Code code extensions,
 *   so `main`/`browser`/activation events are stripped and only themes,
 *   snippets and languages are converted.
 * - Bare `.json` files may be a manifest, a VS Code theme, or a snippet file.
 */

export interface ExtPackage {
  manifest: ExtManifest;
  /** Extension-host entry code, when the package contains code. */
  main?: string;
  readme?: string;
  /** All package files, path (relative to package root) to text content. */
  files: Record<string, string>;
  source: "whyext" | "vsix" | "json";
}

export type ParsePackageResult =
  | { ok: true; pkg: ExtPackage; warnings: string[] }
  | { ok: false; errors: string[] };

const MAX_ENTRIES = 500;
const MAX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024; // 20 MB declared

const decoder = new TextDecoder("utf-8");

function decode(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

function parseJsonText(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(
      `${what} is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/* ------------------------------------------------------------------ */
/* ZIP reading                                                         */
/* ------------------------------------------------------------------ */

/**
 * Read a ZIP archive (STORE and DEFLATE entries) via its central
 * directory. Guards against oversized archives: at most 500 entries and
 * 20 MB of declared uncompressed data.
 */
export async function unzipEntries(
  data: ArrayBuffer | Uint8Array,
): Promise<Record<string, Uint8Array>> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length < 22) throw new Error("File is too small to be a ZIP archive.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Find the End Of Central Directory record (scan backwards, allowing a
  // trailing comment of up to 64 KiB).
  let eocd = -1;
  const scanStart = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= scanStart; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error("Not a ZIP archive (no end-of-central-directory record).");

  const totalEntries = view.getUint16(eocd + 10, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (totalEntries > MAX_ENTRIES) {
    throw new Error(
      `Archive has ${totalEntries} entries; WHYTRL Code accepts at most ${MAX_ENTRIES}.`,
    );
  }
  if (centralOffset >= bytes.length) {
    throw new Error("Corrupt ZIP archive (central directory out of bounds).");
  }

  interface CentralEntry {
    name: string;
    method: number;
    compressedSize: number;
    uncompressedSize: number;
    localOffset: number;
  }
  const entries: CentralEntry[] = [];
  let declaredTotal = 0;
  let pos = centralOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error("Corrupt ZIP archive (bad central directory entry).");
    }
    const method = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      throw new Error("ZIP64 archives are not supported.");
    }
    const name = decode(bytes.subarray(pos + 46, pos + 46 + nameLen)).replace(/\\/g, "/");
    declaredTotal += uncompressedSize;
    if (declaredTotal > MAX_UNCOMPRESSED_BYTES) {
      throw new Error(
        `Archive declares more than ${MAX_UNCOMPRESSED_BYTES / (1024 * 1024)} MB uncompressed; refusing to open it.`,
      );
    }
    if (!name.endsWith("/")) {
      entries.push({ name, method, compressedSize, uncompressedSize, localOffset });
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }

  const out: Record<string, Uint8Array> = {};
  for (const entry of entries) {
    const local = entry.localOffset;
    if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) {
      throw new Error(`Corrupt ZIP archive (bad local header for "${entry.name}").`);
    }
    const localNameLen = view.getUint16(local + 26, true);
    const localExtraLen = view.getUint16(local + 28, true);
    const dataStart = local + 30 + localNameLen + localExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + entry.compressedSize);
    if (compressed.length < entry.compressedSize) {
      throw new Error(`Corrupt ZIP archive (truncated entry "${entry.name}").`);
    }

    if (entry.method === 0) {
      out[entry.name] = new Uint8Array(compressed);
    } else if (entry.method === 8) {
      if (typeof DecompressionStream === "undefined") {
        throw new Error(
          `Entry "${entry.name}" is DEFLATE-compressed, but this environment has no DecompressionStream to inflate it.`,
        );
      }
      const stream = new Blob([compressed as BlobPart])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));
      const inflated = new Uint8Array(await new Response(stream).arrayBuffer());
      if (inflated.length > MAX_UNCOMPRESSED_BYTES) {
        throw new Error(`Entry "${entry.name}" inflates beyond the size limit.`);
      }
      out[entry.name] = inflated;
    } else {
      throw new Error(
        `Unsupported ZIP compression method ${entry.method} for "${entry.name}" (only STORE and DEFLATE are supported).`,
      );
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* VS Code theme colors -> WHYTRL Code colors                          */
/* ------------------------------------------------------------------ */

const OUR_COLOR_KEYS = [
  "bg", "bg2", "bg3", "panel", "border", "text", "muted",
  "accent", "accent2", "sel", "keyword", "string", "number",
  "comment", "function", "type",
];

/** Workbench color key -> WHYTRL Code color key, in preference order. */
const VSCODE_COLOR_MAP: [string, string][] = [
  ["editor.background", "bg"],
  ["activityBar.background", "bg2"],
  ["editorWidget.background", "bg3"],
  ["tab.inactiveBackground", "bg3"],
  ["sideBar.background", "panel"],
  ["editor.foreground", "text"],
  ["foreground", "text"],
  ["descriptionForeground", "muted"],
  ["sideBar.foreground", "muted"],
  ["focusBorder", "accent"],
  ["button.background", "accent"],
  ["textLink.foreground", "accent2"],
  ["editor.selectionBackground", "sel"],
  ["list.activeSelectionBackground", "sel"],
  ["panel.border", "border"],
  ["sideBar.border", "border"],
];

/**
 * Map a VS Code theme's `colors` record onto WHYTRL Code color keys.
 * Keys that are already WHYTRL Code keys pass through unchanged and win
 * over mapped values.
 */
export function themeColorsFromVsCode(
  colors: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of OUR_COLOR_KEYS) {
    if (typeof colors[key] === "string") out[key] = colors[key];
  }
  for (const [vsKey, ourKey] of VSCODE_COLOR_MAP) {
    if (out[ourKey] === undefined && typeof colors[vsKey] === "string") {
      out[ourKey] = colors[vsKey];
    }
  }
  return out;
}

/** Token-color scopes -> WHYTRL Code syntax color keys. */
const TOKEN_SCOPE_MAP: [string, string][] = [
  ["comment", "comment"],
  ["string", "string"],
  ["constant.numeric", "number"],
  ["keyword", "keyword"],
  ["storage", "keyword"],
  ["entity.name.function", "function"],
  ["support.function", "function"],
  ["entity.name.type", "type"],
  ["support.type", "type"],
  ["storage.type", "type"],
];

function colorsFromVsCodeTheme(themeJson: Record<string, unknown>): Record<string, string> {
  const colors = isRecord(themeJson.colors)
    ? themeColorsFromVsCode(themeJson.colors as Record<string, string>)
    : {};
  if (Array.isArray(themeJson.tokenColors)) {
    for (const rule of themeJson.tokenColors) {
      if (!isRecord(rule) || !isRecord(rule.settings)) continue;
      const foreground = rule.settings.foreground;
      if (typeof foreground !== "string") continue;
      const scopes = Array.isArray(rule.scope)
        ? rule.scope.filter((s): s is string => typeof s === "string")
        : typeof rule.scope === "string"
          ? rule.scope.split(",").map((s) => s.trim())
          : [];
      for (const scope of scopes) {
        for (const [prefix, key] of TOKEN_SCOPE_MAP) {
          if ((scope === prefix || scope.startsWith(prefix + ".")) && colors[key] === undefined) {
            colors[key] = foreground;
          }
        }
      }
    }
  }
  return colors;
}

/* ------------------------------------------------------------------ */
/* Snippet files                                                       */
/* ------------------------------------------------------------------ */

function snippetsFromJson(
  json: Record<string, unknown>,
  language: string,
): ExtSnippet[] {
  const snippets: ExtSnippet[] = [];
  for (const [label, value] of Object.entries(json)) {
    if (!isRecord(value)) continue;
    const prefixes = Array.isArray(value.prefix)
      ? value.prefix.filter((p): p is string => typeof p === "string")
      : typeof value.prefix === "string"
        ? [value.prefix]
        : [];
    const body =
      typeof value.body === "string"
        ? value.body
        : Array.isArray(value.body) &&
            value.body.every((line) => typeof line === "string")
          ? (value.body as string[])
          : undefined;
    if (prefixes.length === 0 || body === undefined) continue;
    for (const prefix of prefixes) {
      snippets.push({
        language,
        prefix,
        body,
        description:
          typeof value.description === "string" ? value.description : label,
      });
    }
  }
  return snippets;
}

function looksLikeSnippetFile(json: Record<string, unknown>): boolean {
  const values = Object.values(json);
  return (
    values.length > 0 &&
    values.every(
      (v) =>
        isRecord(v) &&
        (typeof v.prefix === "string" || Array.isArray(v.prefix)) &&
        (typeof v.body === "string" || Array.isArray(v.body)),
    )
  );
}

/* ------------------------------------------------------------------ */
/* Package parsing                                                     */
/* ------------------------------------------------------------------ */

function normalizeEntryPath(path: string): string {
  return path.replace(/^\.\//, "").replace(/^\//, "");
}

function filesUnderPrefix(
  entries: Record<string, Uint8Array>,
  prefix: string,
): Record<string, string> {
  const files: Record<string, string> = {};
  for (const [path, bytes] of Object.entries(entries)) {
    if (prefix === "" || path.startsWith(prefix)) {
      files[path.slice(prefix.length)] = decode(bytes);
    }
  }
  return files;
}

function findReadme(files: Record<string, string>): string | undefined {
  const key = Object.keys(files).find((p) => /^readme(\.md)?$/i.test(p));
  return key ? files[key] : undefined;
}

async function parseWhyext(
  data: ArrayBuffer,
): Promise<ParsePackageResult> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = await unzipEntries(data);
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }

  // package.json at the root, or under a single top-level folder.
  let prefix = "";
  if (!entries["package.json"]) {
    const nested = Object.keys(entries).filter((p) => /^[^/]+\/package\.json$/.test(p));
    if (nested.length === 1) {
      prefix = nested[0].slice(0, -"package.json".length);
    } else {
      return {
        ok: false,
        errors: [
          "No package.json found at the package root (or under a single top-level folder). A .whyext package needs a manifest.",
        ],
      };
    }
  }

  let rawManifest: unknown;
  try {
    rawManifest = parseJsonText(decode(entries[prefix + "package.json"]), "package.json");
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }

  const validated = validateManifest(rawManifest);
  if (!validated.ok) return { ok: false, errors: validated.errors };
  const manifest = validated.manifest;
  const warnings = [...validated.warnings];

  const files = filesUnderPrefix(entries, prefix);

  let main: string | undefined;
  const entryPoint = manifest.main ?? manifest.browser;
  if (entryPoint) {
    const entryPath = normalizeEntryPath(entryPoint);
    if (files[entryPath] !== undefined) {
      main = files[entryPath];
    } else {
      warnings.push(
        `Manifest declares entry point "${entryPoint}" but that file is not in the package; the extension's code will not run.`,
      );
    }
  }

  return {
    ok: true,
    warnings,
    pkg: { manifest, main, readme: findReadme(files), files, source: "whyext" },
  };
}

async function parseVsix(data: ArrayBuffer): Promise<ParsePackageResult> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = await unzipEntries(data);
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }

  const manifestPath = entries["extension/package.json"]
    ? "extension/package.json"
    : entries["package.json"]
      ? "package.json"
      : undefined;
  if (!manifestPath) {
    return {
      ok: false,
      errors: ["No extension/package.json found; this does not look like a .vsix file."],
    };
  }
  const prefix = manifestPath.slice(0, -"package.json".length);
  const files = filesUnderPrefix(entries, prefix);

  let raw: unknown;
  try {
    raw = parseJsonText(decode(entries[manifestPath]), "extension/package.json");
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }
  if (!isRecord(raw)) {
    return { ok: false, errors: ["extension/package.json must contain a JSON object."] };
  }

  const warnings: string[] = [
    "VS Code code extensions are not compatible with WHYTRL Code: the WHYTRL Code extension API and host are different from VS Code's, so extension code cannot run here. Only declarative contributions (themes, snippets, languages) were imported; any code, commands, keybindings and views were stripped.",
  ];

  const rawContributes = isRecord(raw.contributes) ? raw.contributes : {};
  const dropped = ["commands", "keybindings", "views", "menus", "configuration"].filter(
    (key) => rawContributes[key] !== undefined,
  );
  if (dropped.length > 0) {
    warnings.push(`Dropped contributions that need extension code: ${dropped.join(", ")}.`);
  }

  // Themes: resolve `path` theme JSON files into WHYTRL Code colors.
  const themes: ExtTheme[] = [];
  if (Array.isArray(rawContributes.themes)) {
    for (const item of rawContributes.themes) {
      if (!isRecord(item)) continue;
      if (isRecord(item.colors) && typeof item.label === "string") {
        themes.push({
          id: typeof item.id === "string" ? item.id : slugify(item.label),
          label: item.label,
          uiTheme: typeof item.uiTheme === "string" ? item.uiTheme : undefined,
          colors: themeColorsFromVsCode(item.colors as Record<string, string>),
        });
        continue;
      }
      const themePath =
        typeof item.path === "string" ? normalizeEntryPath(item.path) : undefined;
      if (!themePath || files[themePath] === undefined) {
        warnings.push(
          `Theme "${typeof item.label === "string" ? item.label : "?"}" was skipped: its theme file was not found in the package.`,
        );
        continue;
      }
      try {
        const themeJson = parseJsonText(files[themePath], themePath);
        if (!isRecord(themeJson)) throw new Error("theme file is not a JSON object");
        const label =
          typeof item.label === "string"
            ? item.label
            : typeof themeJson.name === "string"
              ? themeJson.name
              : "Imported Theme";
        themes.push({
          id: typeof item.id === "string" ? item.id : slugify(label) || "imported-theme",
          label,
          uiTheme:
            typeof item.uiTheme === "string"
              ? item.uiTheme
              : themeJson.type === "light"
                ? "vs"
                : "vs-dark",
          colors: colorsFromVsCodeTheme(themeJson),
        });
      } catch (err) {
        warnings.push(
          `Theme file "${themePath}" was skipped: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  // Snippets: resolve {language, path} into snippet entries.
  const snippets: ExtSnippet[] = [];
  if (Array.isArray(rawContributes.snippets)) {
    for (const item of rawContributes.snippets) {
      if (!isRecord(item)) continue;
      const language = typeof item.language === "string" ? item.language : "javascript";
      if (typeof item.prefix === "string" && item.body !== undefined) {
        snippets.push(item as unknown as ExtSnippet);
        continue;
      }
      const snippetPath =
        typeof item.path === "string" ? normalizeEntryPath(item.path) : undefined;
      if (!snippetPath || files[snippetPath] === undefined) {
        warnings.push(
          `Snippets for "${language}" were skipped: the snippet file was not found in the package.`,
        );
        continue;
      }
      try {
        const snippetJson = parseJsonText(files[snippetPath], snippetPath);
        if (!isRecord(snippetJson)) throw new Error("snippet file is not a JSON object");
        snippets.push(...snippetsFromJson(snippetJson, language));
      } catch (err) {
        warnings.push(
          `Snippet file "${snippetPath}" was skipped: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  // Languages: keep id/aliases/extensions.
  const languages: ExtLanguage[] = [];
  if (Array.isArray(rawContributes.languages)) {
    for (const item of rawContributes.languages) {
      if (!isRecord(item) || typeof item.id !== "string") continue;
      languages.push({
        id: item.id,
        aliases: Array.isArray(item.aliases)
          ? item.aliases.filter((a): a is string => typeof a === "string")
          : undefined,
        extensions: Array.isArray(item.extensions)
          ? item.extensions.filter((e): e is string => typeof e === "string")
          : [],
      });
    }
  }

  if (themes.length === 0 && snippets.length === 0 && languages.length === 0) {
    return {
      ok: false,
      errors: [
        "This .vsix contains no declarative contributions (themes, snippets or languages) that WHYTRL Code can import. VS Code code extensions are not compatible with the WHYTRL Code extension API/host, so its code cannot run here.",
      ],
    };
  }

  const imported: Record<string, unknown> = {
    name: typeof raw.name === "string" ? slugify(raw.name) || raw.name : raw.name,
    publisher: raw.publisher,
    version: raw.version,
    displayName: raw.displayName,
    description: raw.description,
    categories: raw.categories,
    engines: { whytrl: `^${EXT_API_VERSION}` },
    activationEvents: [],
    contributes: {
      ...(themes.length ? { themes } : {}),
      ...(snippets.length ? { snippets } : {}),
      ...(languages.length ? { languages } : {}),
    },
  };

  const validated = validateManifest(imported);
  if (!validated.ok) return { ok: false, errors: validated.errors };
  warnings.push(...validated.warnings);

  return {
    ok: true,
    warnings,
    pkg: {
      manifest: validated.manifest,
      main: undefined,
      readme: findReadme(files),
      files,
      source: "vsix",
    },
  };
}

/**
 * Parse an extension package file: `.whyext`/`.zip` (native), `.vsix`
 * (declarative-only import) or `.json` (manifest / theme / snippets).
 */
export async function parseExtensionPackage(
  data: ArrayBuffer,
  filename: string,
): Promise<ParsePackageResult> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".json")) {
    return parseExtensionJson(decode(new Uint8Array(data)), filename);
  }
  if (lower.endsWith(".vsix")) return parseVsix(data);
  if (lower.endsWith(".whyext") || lower.endsWith(".zip") || !lower.includes(".")) {
    return parseWhyext(data);
  }
  return {
    ok: false,
    errors: [
      `Unsupported extension file "${filename}". WHYTRL Code installs .whyext packages, imports declarative contributions from .vsix files, and reads manifest/theme/snippet .json files.`,
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Bare JSON: manifest, theme, or snippets                             */
/* ------------------------------------------------------------------ */

const KNOWN_SNIPPET_LANGUAGES = new Set([
  "javascript", "typescript", "typescriptreact", "javascriptreact",
  "python", "cpp", "c", "java", "html", "css", "json", "markdown",
  "go", "rust", "php", "ruby", "shell", "bash", "sql", "xml", "yaml",
]);

/** Parse a bare `.json` file as a manifest, a theme, or a snippet file. */
export function parseExtensionJson(
  text: string,
  filename: string,
): ParsePackageResult {
  let json: unknown;
  try {
    json = parseJsonText(text, filename || "JSON file");
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }
  if (!isRecord(json)) {
    return { ok: false, errors: ["Expected a JSON object (manifest, theme or snippet file)."] };
  }

  const baseName = (filename.split("/").pop() ?? filename).replace(/\.json$/i, "");

  // 1) A manifest: identity fields or contributes.
  const looksLikeManifest =
    (typeof json.name === "string" &&
      typeof json.publisher === "string" &&
      typeof json.version === "string") ||
    json.contributes !== undefined;
  if (looksLikeManifest) {
    const validated = validateManifest(json);
    if (!validated.ok) return { ok: false, errors: validated.errors };
    const warnings = [...validated.warnings];
    if (validated.manifest.main || validated.manifest.browser) {
      warnings.push(
        "This manifest declares extension code (\"main\"/\"browser\"), but a single JSON file cannot carry code files; only its declarative contributions will work. Package it as a .whyext to include code.",
      );
    }
    return {
      ok: true,
      warnings,
      pkg: {
        manifest: validated.manifest,
        files: { "package.json": text },
        source: "json",
      },
    };
  }

  // 2) A theme: { name, colors: { ...workbench keys } }.
  if (isRecord(json.colors)) {
    const label = typeof json.name === "string" ? json.name : baseName || "Imported Theme";
    const slug = slugify(label) || "imported-theme";
    const manifest: ExtManifest = {
      name: slug,
      publisher: "imported",
      version: "1.0.0",
      displayName: label,
      description: `Imported theme "${label}".`,
      categories: ["Themes"],
      icon: "🎨",
      engines: { whytrl: `^${EXT_API_VERSION}` },
      activationEvents: [],
      contributes: {
        themes: [
          {
            id: slug,
            label,
            uiTheme: json.type === "light" ? "vs" : "vs-dark",
            colors: colorsFromVsCodeTheme(json),
          },
        ],
      },
    };
    const validated = validateManifest(manifest);
    if (!validated.ok) return { ok: false, errors: validated.errors };
    return {
      ok: true,
      warnings: validated.warnings,
      pkg: {
        manifest: validated.manifest,
        files: { [`${baseName || slug}.json`]: text },
        source: "json",
      },
    };
  }

  // 3) A snippet file: { "Label": { prefix, body, description } }.
  if (looksLikeSnippetFile(json)) {
    const guessed = baseName.toLowerCase();
    const warnings: string[] = [];
    let language = guessed;
    if (!KNOWN_SNIPPET_LANGUAGES.has(guessed)) {
      language = "javascript";
      warnings.push(
        `Could not tell which language these snippets are for from the filename "${filename}"; assuming "javascript". Rename the file (e.g. "python.json") to import for another language.`,
      );
    }
    const snippets = snippetsFromJson(json, language);
    if (snippets.length === 0) {
      return { ok: false, errors: ["No usable snippets found in this JSON file."] };
    }
    const manifest: ExtManifest = {
      name: `imported-${language}-snippets`,
      publisher: "imported",
      version: "1.0.0",
      displayName: `Imported ${language} Snippets`,
      description: `Snippets imported from ${filename} for ${language}.`,
      categories: ["Snippets"],
      icon: "📝",
      engines: { whytrl: `^${EXT_API_VERSION}` },
      activationEvents: [],
      contributes: { snippets },
    };
    const validated = validateManifest(manifest);
    if (!validated.ok) return { ok: false, errors: validated.errors };
    return {
      ok: true,
      warnings: [...warnings, ...validated.warnings],
      pkg: {
        manifest: validated.manifest,
        files: { [`${baseName || language}.json`]: text },
        source: "json",
      },
    };
  }

  return {
    ok: false,
    errors: [
      "Unrecognized JSON file. WHYTRL Code can import an extension manifest (package.json), a theme JSON ({ \"name\", \"colors\" }), or a snippet JSON ({ \"Label\": { \"prefix\", \"body\" } }).",
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Authoring: scaffold + package                                       */
/* ------------------------------------------------------------------ */

/**
 * Files for a new extension under `extensions/<slug>/`: a valid manifest
 * with a sample command, keybinding, configuration property and view, an
 * `activate` example using the `whytrl` API, and a README.
 */
export function scaffoldExtension(
  name: string,
): { path: string; content: string }[] {
  const slug = slugify(name) || "my-extension";
  const displayName =
    name.trim() ||
    slug
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  const folder = `extensions/${slug}`;
  const commandId = `${slug}.helloWorld`;
  const viewId = `${slug}.view`;

  const manifest: ExtManifest = {
    name: slug,
    publisher: "your-publisher",
    version: "0.1.0",
    displayName,
    description: `A WHYTRL Code extension: ${displayName}.`,
    categories: ["Other"],
    icon: "🧩",
    engines: { whytrl: `^${EXT_API_VERSION}` },
    main: "./main.js",
    activationEvents: [`onCommand:${commandId}`, `onView:${viewId}`],
    capabilities: ["ui.message"],
    contributes: {
      commands: [{ command: commandId, title: "Say Hello", category: displayName }],
      keybindings: [{ command: commandId, key: "ctrl+shift+alt+h" }],
      views: [{ id: viewId, name: displayName, icon: "🧩" }],
      configuration: {
        title: displayName,
        properties: {
          [`${slug}.greeting`]: {
            type: "string",
            default: `Hello from ${displayName}!`,
            description: "Message shown by the Say Hello command.",
          },
        },
      },
    },
  };

  const mainJs = [
    "// " + displayName + " — a WHYTRL Code extension.",
    "// The host provides the WHYTRL Code API as require(\"whytrl\")",
    "// (and as the global `whytrl` object). Code runs in a sandboxed",
    "// extension host; it can only use the capabilities declared in",
    "// package.json and approved by the user.",
    "",
    "let whytrl = null;",
    "try { whytrl = require(\"whytrl\"); } catch (e) { whytrl = null; }",
    "if (!whytrl) whytrl = globalThis.whytrl;",
    "",
    "function activate(context) {",
    "  const disposable = whytrl.commands.registerCommand(",
    "    " + JSON.stringify(commandId) + ",",
    "    async function () {",
    "      const greeting = await whytrl.configuration.get(" +
      JSON.stringify(`${slug}.greeting`) +
      ");",
    "      await whytrl.views.setContent(",
    "        " + JSON.stringify(viewId) + ",",
    "        String(greeting || " + JSON.stringify(`Hello from ${displayName}!`) + ")",
    "      );",
    "      await whytrl.window.showInformationMessage(",
    "        String(greeting || " + JSON.stringify(`Hello from ${displayName}!`) + ")",
    "      );",
    "    }",
    "  );",
    "  if (context && Array.isArray(context.subscriptions) && disposable) {",
    "    context.subscriptions.push(disposable);",
    "  }",
    "}",
    "",
    "exports.activate = activate;",
    "module.exports = { activate: activate };",
    "",
  ].join("\n");

  const readme = [
    `# ${displayName}`,
    "",
    "A WHYTRL Code extension.",
    "",
    "## Develop",
    "",
    "1. Edit `package.json` — change `publisher` to your own name and",
    "   declare the commands, views, keybindings and configuration your",
    "   extension contributes. `engines.whytrl` states which WHYTRL Code",
    `   extension API versions you support (this scaffold targets ^${EXT_API_VERSION}).`,
    "2. Write your code in `main.js`. Export `activate(context)` and use",
    "   the `whytrl` API (`whytrl.commands`, `whytrl.window`,",
    "   `whytrl.editor`, `whytrl.workspace`, `whytrl.views`,",
    "   `whytrl.output`, `whytrl.statusBar`, `whytrl.storage`,",
    "   `whytrl.configuration`). Declare every capability you use in",
    "   `capabilities` — users approve them at install time.",
    "3. Package the folder into a `.whyext` file from WHYTRL Code",
    "   (Extensions view → Package Extension), then install the `.whyext`",
    "   to try it, or share the file with others.",
    "",
    "WHYTRL Code extensions use the WHYTRL Code API. They are not VS Code",
    "extensions and cannot be published to the VS Code Marketplace.",
    "",
  ].join("\n");

  return [
    { path: `${folder}/package.json`, content: JSON.stringify(manifest, null, 2) + "\n" },
    { path: `${folder}/main.js`, content: mainJs },
    { path: `${folder}/README.md`, content: readme },
  ];
}

/**
 * Package the workspace folder `folder` into a `.whyext` archive. The
 * folder must contain a valid `package.json`; a declared entry point
 * (`main`/`browser`) must exist in the folder.
 */
export function packageWorkspaceExtension(
  nodes: { path: string; content?: string; type?: string }[],
  folder: string,
): { ok: true; bytes: Uint8Array; filename: string } | { ok: false; errors: string[] } {
  const root = folder.replace(/^\/+|\/+$/g, "");
  if (root === "") {
    return { ok: false, errors: ["Choose an extension folder to package."] };
  }
  const prefix = root + "/";
  const files = nodes
    .filter(
      (n) =>
        n.path.startsWith(prefix) &&
        n.type !== "folder" &&
        (n.type === "file" || n.content !== undefined),
    )
    .map((n) => ({ path: n.path.slice(prefix.length), content: n.content ?? "" }))
    .filter((f) => f.path !== "");

  if (files.length === 0) {
    return { ok: false, errors: [`No files found under "${root}/".`] };
  }

  const manifestFile = files.find((f) => f.path === "package.json");
  if (!manifestFile) {
    return {
      ok: false,
      errors: [`"${root}/package.json" not found; an extension folder needs a manifest.`],
    };
  }

  let rawManifest: unknown;
  try {
    rawManifest = parseJsonText(manifestFile.content, `${root}/package.json`);
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }
  const validated = validateManifest(rawManifest);
  if (!validated.ok) return { ok: false, errors: validated.errors };
  const manifest = validated.manifest;

  const entryPoint = manifest.main ?? manifest.browser;
  if (entryPoint && !files.some((f) => f.path === normalizeEntryPath(entryPoint))) {
    return {
      ok: false,
      errors: [
        `Manifest declares entry point "${entryPoint}" but "${root}/${normalizeEntryPath(entryPoint)}" does not exist.`,
      ],
    };
  }

  const entries = [...files].sort((a, b) => {
    if (a.path === "package.json") return -1;
    if (b.path === "package.json") return 1;
    return a.path < b.path ? -1 : 1;
  });

  return {
    ok: true,
    bytes: createZip(entries),
    filename: `${manifest.publisher}.${manifest.name}-${manifest.version}.whyext`,
  };
}

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PYODIDE_INDEX_URL,
  PYODIDE_VERSION,
  isPythonPath,
  pythonLoadErrorMessage,
  splitOutputLines,
} from "@/lib/pythonRunner";
import {
  PWA_CACHE_VERSION,
  isStandaloneDisplay,
  shouldCacheRequest,
} from "@/lib/pwa";
import { canRun, canRunJavaScript } from "@/lib/run";
import {
  SETTINGS_SYNC_KIND,
  buildSettingsExport,
  parseSettingsImport,
  sanitizeExtensionEntries,
  summarizeSettingsImport,
} from "@/lib/settingsSync";
import { DEFAULT_KEYBINDINGS } from "@/lib/keybindings";
import { DEFAULT_SETTINGS } from "@/lib/types";
import { executeCommand } from "@/lib/terminal";
import { starterNodes } from "@/data/starter";

describe("python runner helpers", () => {
  it("pins an exact Pyodide version on the jsDelivr CDN", () => {
    expect(PYODIDE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(PYODIDE_INDEX_URL).toBe(
      `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`,
    );
  });

  it("recognizes python files and runnability", () => {
    expect(isPythonPath("src/main.py")).toBe(true);
    expect(isPythonPath("src/main.cpp")).toBe(false);
    expect(canRun("src/main.py")).toBe(true);
    expect(canRun("script.js")).toBe(true);
    expect(canRun("src/main.cpp")).toBe(false);
    expect(canRunJavaScript("src/main.py")).toBe(false);
  });

  it("splits stdout chunks into display lines", () => {
    expect(splitOutputLines("hello\n")).toEqual(["hello"]);
    expect(splitOutputLines("a\nb\nc")).toEqual(["a", "b", "c"]);
    expect(splitOutputLines("")).toEqual([]);
    expect(splitOutputLines("x\r\ny\r\n")).toEqual(["x", "y"]);
    expect(splitOutputLines("\n")).toEqual([""]);
  });

  it("explains load failures honestly, online and offline", () => {
    expect(pythonLoadErrorMessage("404", true)).toContain("first Python run needs internet");
    expect(pythonLoadErrorMessage("", false)).toContain("offline");
  });

  it("terminal run/python commands target the run action", () => {
    const nodes = starterNodes();
    expect(executeCommand("python src/main.py", nodes).actions).toEqual([
      { type: "run", path: "src/main.py" },
    ]);
    expect(executeCommand("help", nodes).lines.join("\n")).toContain("Python");
  });
});

describe("pwa helpers", () => {
  it("never caches API, non-GET or cross-origin requests", () => {
    const origin = "https://whytrl-code.vercel.app";
    expect(shouldCacheRequest(`${origin}/api/assistant`, "POST", origin)).toBe(false);
    expect(shouldCacheRequest(`${origin}/api/assistant`, "GET", origin)).toBe(false);
    expect(shouldCacheRequest("https://cdn.jsdelivr.net/pyodide/x.js", "GET", origin)).toBe(false);
    expect(shouldCacheRequest(`${origin}/_next/static/chunk.js`, "GET", origin)).toBe(true);
    expect(shouldCacheRequest(`${origin}/`, "GET", origin)).toBe(true);
  });

  it("detects standalone display mode", () => {
    expect(isStandaloneDisplay(() => ({ matches: true }))).toBe(true);
    expect(isStandaloneDisplay(() => ({ matches: false }))).toBe(false);
    expect(isStandaloneDisplay(() => ({ matches: false }), true)).toBe(true);
  });

  it("service worker cache version matches the app constant", () => {
    const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
    expect(sw).toContain(`"${PWA_CACHE_VERSION}"`);
    expect(sw).toContain("/api/");
    const manifest = JSON.parse(
      readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"),
    ) as { name: string; display: string; icons: { sizes: string; purpose: string }[] };
    expect(manifest.name).toBe("WHYTRL Code");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable")).toBe(true);
  });
});

describe("settings sync file", () => {
  const input = {
    theme: "nebula",
    settings: { ...DEFAULT_SETTINGS, fontSize: 16, wordWrap: true },
    keybindings: { ...DEFAULT_KEYBINDINGS, palette: "ctrl+shift+p" },
    layout: { sidebarOpen: false, sidebarWidth: 320, bottomHeight: 260 },
    uiLang: "bn" as const,
    extensions: [
      { id: "WhyTRL.Formatter", enabled: true },
      { id: "whytrl.language-bn", enabled: false },
    ],
  };

  it("exports whitelisted fields only — secrets/files cannot leak", () => {
    const dirty = {
      ...input,
      apiKey: "sk-secret",
      nodes: [{ path: "secret.txt", content: "hunter2" }],
      storage: { token: "abc" },
    } as typeof input;
    const out = buildSettingsExport(dirty, new Date("2026-12-31T00:00:00Z"));
    const text = JSON.stringify(out);
    expect(out.kind).toBe(SETTINGS_SYNC_KIND);
    expect(out.version).toBe(1);
    expect(text).not.toContain("sk-secret");
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain("token");
    expect(out.extensions).toEqual([
      { id: "whytrl.formatter", enabled: true },
      { id: "whytrl.language-bn", enabled: false },
    ]);
  });

  it("round-trips export -> import", () => {
    const text = JSON.stringify(buildSettingsExport(input));
    const result = parseSettingsImport(text);
    expect(result.ok).toBe(true);
    expect(result.value?.theme).toBe("nebula");
    expect(result.value?.settings?.fontSize).toBe(16);
    expect(result.value?.settings?.wordWrap).toBe(true);
    expect(result.value?.uiLang).toBe("bn");
    expect(result.value?.layout?.sidebarWidth).toBe(320);
    expect(result.value?.extensions).toHaveLength(2);
    expect(summarizeSettingsImport(result)).toContain("Settings imported");
  });

  it("rejects non-settings and future-version files", () => {
    expect(parseSettingsImport("not json").ok).toBe(false);
    expect(parseSettingsImport(JSON.stringify({ hello: 1 })).ok).toBe(false);
    const future = JSON.stringify({ kind: SETTINGS_SYNC_KIND, version: 99, theme: "nebula" });
    const result = parseSettingsImport(future);
    expect(result.ok).toBe(false);
    expect(result.errors.join(" ")).toContain("newer than this editor");
  });

  it("skips invalid fields but applies the rest, reporting both", () => {
    const text = JSON.stringify({
      kind: SETTINGS_SYNC_KIND,
      version: 1,
      theme: "nebula",
      settings: { fontSize: 999, tabSize: 3, wordWrap: "yes" },
      keybindings: { palette: "ctrl+shift+p", bogus: "ctrl+x", format: "not a combo!!" },
      uiLang: "fr",
      extensions: [{ id: "bad id!", enabled: true }, { id: "whytrl.formatter", enabled: true }],
      apiKey: "sk-should-be-ignored",
    });
    const result = parseSettingsImport(text);
    expect(result.ok).toBe(true);
    expect(result.value?.theme).toBe("nebula");
    expect(result.value?.settings?.fontSize).toBe(22); // clamped
    expect(result.value?.keybindings).toEqual({ palette: "ctrl+shift+p" });
    expect(result.value?.extensions).toEqual([{ id: "whytrl.formatter", enabled: true }]);
    const skipped = result.skipped.join(" ");
    expect(skipped).toContain("tabSize");
    expect(skipped).toContain("bogus");
    expect(skipped).toContain("apiKey");
    expect(JSON.stringify(result.value)).not.toContain("sk-should-be-ignored");
  });

  it("sanitizes extension entries (dedupe, id shape, cap)", () => {
    expect(
      sanitizeExtensionEntries([
        { id: "a.b", enabled: true },
        { id: "A.B", enabled: false },
        { id: "no-dot", enabled: true },
        "junk",
        { id: "c.d" },
      ]),
    ).toEqual([
      { id: "a.b", enabled: true },
      { id: "c.d", enabled: true },
    ]);
    expect(sanitizeExtensionEntries("nope")).toEqual([]);
  });
});

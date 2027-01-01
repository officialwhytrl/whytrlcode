import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  EXT_API_VERSION,
  activationMatches,
  collectContributions,
  compareVersions,
  enginesSatisfied,
  extId,
  globMatch,
  permissionsOf,
  validateManifest,
  type ExtManifest,
} from "@/lib/extManifest";
import { GALLERY, galleryById } from "@/lib/extGallery";
import {
  packageWorkspaceExtension,
  parseExtensionJson,
  parseExtensionPackage,
  scaffoldExtension,
  themeColorsFromVsCode,
  unzipEntries,
} from "@/lib/extPackage";
import { crc32, createZip } from "@/lib/zip";

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}

const baseManifest = {
  name: "my-ext",
  publisher: "acme",
  version: "1.2.3",
  displayName: "My Ext",
  description: "Does things.",
  engines: { whytrl: "^3.1.0" },
};

/* ------------------------------------------------------------------ */
/* extManifest: versions + engines                                     */
/* ------------------------------------------------------------------ */

describe("compareVersions / extId", () => {
  it("compares numerically, not lexicographically", () => {
    expect(compareVersions("3.10.0", "3.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("0.9.0", "1.0.0")).toBeLessThan(0);
    expect(compareVersions("1.0.0-beta", "1.0.0")).toBeLessThan(0);
  });

  it("builds lowercased publisher.name ids", () => {
    expect(extId({ publisher: "WHYTRL", name: "Todo-Tools" })).toBe("whytrl.todo-tools");
  });
});

describe("enginesSatisfied", () => {
  it("accepts absent and star ranges", () => {
    expect(enginesSatisfied(undefined)).toBe(true);
    expect(enginesSatisfied("*")).toBe(true);
    expect(enginesSatisfied("")).toBe(true);
  });

  it("handles caret ranges", () => {
    expect(enginesSatisfied("^3.1.0", "3.1.0")).toBe(true);
    expect(enginesSatisfied("^3.1.0", "3.9.2")).toBe(true);
    expect(enginesSatisfied("^3.1.0", "4.0.0")).toBe(false);
    expect(enginesSatisfied("^3.1.0", "3.0.9")).toBe(false);
    expect(enginesSatisfied("^0.2.3", "0.2.9")).toBe(true);
    expect(enginesSatisfied("^0.2.3", "0.3.0")).toBe(false);
  });

  it("handles tilde ranges", () => {
    expect(enginesSatisfied("~3.1.0", "3.1.9")).toBe(true);
    expect(enginesSatisfied("~3.1.0", "3.2.0")).toBe(false);
    expect(enginesSatisfied("~3", "3.9.0")).toBe(true);
    expect(enginesSatisfied("~3", "4.0.0")).toBe(false);
  });

  it("handles comparators and ANDed ranges", () => {
    expect(enginesSatisfied(">=3.0.0", "3.1.0")).toBe(true);
    expect(enginesSatisfied(">3.1.0", "3.1.0")).toBe(false);
    expect(enginesSatisfied("<=3.1.0", "3.1.0")).toBe(true);
    expect(enginesSatisfied("<3.1.0", "3.1.0")).toBe(false);
    expect(enginesSatisfied("=3.1.0", "3.1.0")).toBe(true);
    expect(enginesSatisfied(">=3.0.0 <4.0.0", "3.1.0")).toBe(true);
    expect(enginesSatisfied(">= 3.0.0 < 4.0.0", "4.0.0")).toBe(false);
  });

  it("handles bare versions and wildcards", () => {
    expect(enginesSatisfied("3.1.0", "3.1.0")).toBe(true);
    expect(enginesSatisfied("3.1.0", "3.1.1")).toBe(false);
    expect(enginesSatisfied("3.1", "3.1.7")).toBe(true);
    expect(enginesSatisfied("3.x", "3.99.0")).toBe(true);
    expect(enginesSatisfied("3.x", "4.0.0")).toBe(false);
    expect(enginesSatisfied("3.1.x", "3.1.0")).toBe(true);
    expect(enginesSatisfied("x", "9.9.9")).toBe(true);
  });

  it("defaults to the current API version", () => {
    expect(enginesSatisfied(`^${EXT_API_VERSION}`)).toBe(true);
    expect(enginesSatisfied("^2.0.0")).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* extManifest: validation                                             */
/* ------------------------------------------------------------------ */

describe("validateManifest", () => {
  it("accepts a good manifest and normalizes defaults", () => {
    const result = validateManifest({ ...baseManifest });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toEqual([]);
    expect(result.manifest.categories).toEqual([]);
    expect(result.manifest.activationEvents).toEqual([]); // declarative-only
    expect(result.manifest.contributes).toEqual({});
  });

  it("derives onCommand activation events for code extensions", () => {
    const result = validateManifest({
      ...baseManifest,
      main: "./main.js",
      contributes: {
        commands: [
          { command: "myExt.go", title: "Go" },
          { command: "myExt.stop", title: "Stop" },
        ],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.activationEvents).toEqual([
      "onCommand:myExt.go",
      "onCommand:myExt.stop",
    ]);
  });

  it("respects explicitly declared activation events", () => {
    const result = validateManifest({
      ...baseManifest,
      main: "./main.js",
      activationEvents: ["onStartupFinished"],
      contributes: { commands: [{ command: "myExt.go", title: "Go" }] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.activationEvents).toEqual(["onStartupFinished"]);
  });

  it("warns about missing displayName/description and unknown activation events", () => {
    const result = validateManifest({
      name: "my-ext",
      publisher: "acme",
      version: "1.0.0",
      activationEvents: ["onDebug", "onCommand:myExt.go"],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings.some((w) => w.includes("displayName"))).toBe(true);
    expect(result.warnings.some((w) => w.includes("description"))).toBe(true);
    expect(result.warnings.some((w) => w.includes("onDebug"))).toBe(true);
  });

  it("rejects bad name, publisher and version", () => {
    const bad = validateManifest({
      name: "My Ext!",
      publisher: "",
      version: "1.0",
    });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.errors.length).toBeGreaterThanOrEqual(3);
    expect(validateManifest(null).ok).toBe(false);
    expect(validateManifest("nope").ok).toBe(false);
  });

  it("rejects incompatible engines.whytrl with a clear message", () => {
    const result = validateManifest({
      ...baseManifest,
      engines: { whytrl: "^2.0.0" },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]).toContain("^2.0.0");
    expect(result.errors[0]).toContain(EXT_API_VERSION);
  });

  it("warns (not errors) on engines.vscode without engines.whytrl", () => {
    const result = validateManifest({
      ...baseManifest,
      engines: { vscode: "^1.80.0" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings.some((w) => w.includes("not compatible"))).toBe(true);
  });

  it("validates contributes shapes lightly", () => {
    const result = validateManifest({
      ...baseManifest,
      contributes: {
        commands: [{ command: "x.y" }],
        keybindings: [{ key: "ctrl+x" }],
        themes: [{ id: "t", label: "T" }],
        snippets: [{ language: "python", prefix: "p" }],
        views: [{ id: "v" }],
        languages: [{ id: "lang" }],
        configuration: { properties: { "x.y": { type: "object" } } },
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.length).toBe(7);
  });
});

/* ------------------------------------------------------------------ */
/* extManifest: glob, activation, permissions, contributions           */
/* ------------------------------------------------------------------ */

describe("globMatch", () => {
  it("supports **, * and ?", () => {
    expect(globMatch("**/*.json", "package.json")).toBe(true);
    expect(globMatch("**/*.json", "src/deep/data.json")).toBe(true);
    expect(globMatch("*.json", "data.json")).toBe(true);
    expect(globMatch("*.json", "src/data.json")).toBe(true); // base-name match
    expect(globMatch("src/*.ts", "src/main.ts")).toBe(true);
    expect(globMatch("src/*.ts", "src/deep/main.ts")).toBe(false);
    expect(globMatch("src/**", "src/deep/main.ts")).toBe(true);
    expect(globMatch("src/**", "src")).toBe(true);
    expect(globMatch("file?.txt", "file1.txt")).toBe(true);
    expect(globMatch("file?.txt", "file12.txt")).toBe(false);
    expect(globMatch("**", "any/thing.txt")).toBe(true);
    expect(globMatch("package.json", "src/package.json")).toBe(true);
    expect(globMatch("**/test_*.py", "tests/test_main.py")).toBe(true);
    expect(globMatch("**/test_*.py", "tests/main.py")).toBe(false);
  });
});

describe("activationMatches", () => {
  it("matches startup events", () => {
    expect(activationMatches(["*"], { type: "startup" })).toBe(true);
    expect(activationMatches(["onStartupFinished"], { type: "startup" })).toBe(true);
    expect(activationMatches(["onCommand:x.y"], { type: "startup" })).toBe(false);
    expect(activationMatches(undefined, { type: "startup" })).toBe(false);
    expect(activationMatches([], { type: "startup" })).toBe(false);
  });

  it("matches command, language (case-insensitive) and view events", () => {
    expect(
      activationMatches(["onCommand:todo.scan"], { type: "command", value: "todo.scan" }),
    ).toBe(true);
    expect(
      activationMatches(["onCommand:todo.scan"], { type: "command", value: "todo.other" }),
    ).toBe(false);
    expect(
      activationMatches(["onLanguage:JSON"], { type: "language", value: "json" }),
    ).toBe(true);
    expect(
      activationMatches(["onLanguage:json"], { type: "language", value: "python" }),
    ).toBe(false);
    expect(
      activationMatches(["onView:todo.view"], { type: "view", value: "todo.view" }),
    ).toBe(true);
    expect(
      activationMatches(["onView:todo.view"], { type: "view", value: "other.view" }),
    ).toBe(false);
  });

  it("matches workspaceContains globs against workspace files", () => {
    const events = ["workspaceContains:**/package.json"];
    expect(
      activationMatches(events, { type: "workspace", files: ["src/main.ts", "package.json"] }),
    ).toBe(true);
    expect(
      activationMatches(events, { type: "workspace", files: ["src/main.ts"] }),
    ).toBe(false);
    expect(activationMatches(events, { type: "workspace" })).toBe(false);
  });
});

describe("permissionsOf", () => {
  const manifest = (extra: Partial<ExtManifest>): ExtManifest => ({
    name: "x",
    publisher: "acme",
    version: "1.0.0",
    ...extra,
  });

  it("uses declared capabilities when present", () => {
    expect(
      permissionsOf(manifest({ main: "./main.js", capabilities: ["ui.message"] })),
    ).toEqual(["ui.message"]);
  });

  it("defaults for code extensions and none for declarative ones", () => {
    expect(permissionsOf(manifest({ main: "./main.js" }))).toEqual([
      "editor.read",
      "editor.write",
      "workspace.read",
      "ui.message",
      "storage",
    ]);
    expect(permissionsOf(manifest({ browser: "./main.js" })).length).toBe(5);
    expect(permissionsOf(manifest({}))).toEqual([]);
  });
});

describe("collectContributions", () => {
  const a: ExtManifest = {
    name: "a",
    publisher: "acme",
    version: "1.0.0",
    contributes: {
      commands: [{ command: "shared.cmd", title: "From A" }],
      keybindings: [{ command: "shared.cmd", key: "ctrl+a" }],
      themes: [{ id: "shared-theme", label: "A Theme", colors: { bg: "#000" } }],
      snippets: [{ language: "python", prefix: "pa", body: "pass" }],
      views: [{ id: "shared.view", name: "A View" }],
      menus: { "editor/context": [{ command: "shared.cmd" }] },
    },
  };
  const b: ExtManifest = {
    name: "b",
    publisher: "acme",
    version: "1.0.0",
    contributes: {
      commands: [
        { command: "shared.cmd", title: "From B" },
        { command: "b.only", title: "B Only" },
      ],
      keybindings: [{ command: "shared.cmd", key: "ctrl+b" }],
      themes: [{ id: "shared-theme", label: "B Theme", colors: { bg: "#fff" } }],
      languages: [{ id: "mylang", extensions: [".my"] }],
      views: [{ id: "shared.view", name: "B View" }],
      menus: { "editor/context": [{ command: "b.only" }] },
    },
  };
  const off: ExtManifest = {
    name: "off",
    publisher: "acme",
    version: "1.0.0",
    contributes: { commands: [{ command: "off.cmd", title: "Off" }] },
  };

  it("merges enabled only, dedupes commands/themes/views, keeps keybindings", () => {
    const collected = collectContributions([
      { manifest: a, enabled: true },
      { manifest: b, enabled: true },
      { manifest: off, enabled: false },
    ]);
    expect(collected.commands.map((c) => c.command)).toEqual(["shared.cmd", "b.only"]);
    expect(collected.commands[0].title).toBe("From A"); // first wins
    expect(collected.commands[0].extId).toBe("acme.a");
    expect(collected.keybindings).toHaveLength(2);
    expect(collected.themes).toHaveLength(1);
    expect(collected.themes[0].label).toBe("A Theme");
    expect(collected.views).toHaveLength(1);
    expect(collected.snippets).toHaveLength(1);
    expect(collected.languages).toHaveLength(1);
    expect(collected.menus["editor/context"].map((m) => m.command)).toEqual([
      "shared.cmd",
      "b.only",
    ]);
  });
});

/* ------------------------------------------------------------------ */
/* extGallery                                                          */
/* ------------------------------------------------------------------ */

describe("GALLERY", () => {
  it("has exactly 17 extensions: 9 builtin packs + 8 recommended", () => {
    expect(GALLERY).toHaveLength(17);
    expect(GALLERY.filter((e) => e.builtin)).toHaveLength(9);
    expect(GALLERY.filter((e) => e.recommended)).toHaveLength(8);
  });

  it("preserves the 9 existing pack names", () => {
    const packNames = GALLERY.filter((e) => e.builtin).map((e) => e.manifest.name);
    expect(packNames).toEqual([
      "formatter",
      "lint-plus",
      "snippets-react",
      "snippets-python",
      "snippets-cpp",
      "themes-plus",
      "language-bn",
      "github-import",
      "test-runner",
    ]);
  });

  it("every gallery manifest validates cleanly with honest metadata", () => {
    for (const ext of GALLERY) {
      const result = validateManifest(ext.manifest);
      expect(result.ok, ext.manifest.name).toBe(true);
      if (result.ok) expect(result.warnings, ext.manifest.name).toEqual([]);
      expect(ext.manifest.publisher).toBe("whytrl");
      expect(ext.manifest.engines?.whytrl).toBe("^3.1.0");
      expect(ext.manifest.icon).toBeTruthy();
      expect(ext.manifest.categories?.length).toBeGreaterThan(0);
      expect(ext.readme.length).toBeGreaterThan(40);
      // No fake marketplace stats anywhere.
      const serialized = JSON.stringify(ext.manifest).toLowerCase();
      expect(serialized).not.toContain("download");
      expect(serialized).not.toContain("rating");
      expect(serialized).not.toContain("whytrl ai");
    }
  });

  it("packs declare their real contributions", () => {
    const formatter = galleryById("whytrl.formatter");
    expect(formatter?.manifest.contributes?.commands).toEqual([
      { command: "whytrl.formatDocument", title: "Format Document", category: "WHYTRL" },
    ]);
    expect(formatter?.manifest.contributes?.keybindings).toEqual([
      { command: "whytrl.formatDocument", key: "shift+alt+f" },
    ]);

    const lint = galleryById("lint-plus");
    const props = lint?.manifest.contributes?.configuration?.properties ?? {};
    expect(props["lintPlus.maxLineLength"]).toMatchObject({ type: "number", default: 120 });
    expect(props["lintPlus.noVar"]).toMatchObject({ type: "boolean", default: true });

    const reactPrefixes = new Set(
      galleryById("snippets-react")?.manifest.contributes?.snippets?.map((s) => s.prefix),
    );
    expect(reactPrefixes).toEqual(new Set(["rfc", "usestate", "useeffect"]));
    expect(
      galleryById("snippets-python")?.manifest.contributes?.snippets?.map((s) => s.prefix),
    ).toEqual(["dataclass", "tryexcept", "listcomp"]);
    expect(
      galleryById("snippets-cpp")?.manifest.contributes?.snippets?.map((s) => s.prefix),
    ).toEqual(["forrange", "classcpp", "vec"]);

    const themes = galleryById("themes-plus")?.manifest.contributes?.themes ?? [];
    expect(themes.map((t) => t.id)).toEqual(["ocean", "rose"]);
    for (const theme of themes) {
      expect(Object.keys(theme.colors).sort()).toEqual(
        [
          "accent", "accent2", "bg", "bg2", "bg3", "border", "comment",
          "function", "keyword", "muted", "number", "panel", "sel",
          "string", "text", "type",
        ].sort(),
      );
    }

    expect(galleryById("language-bn")?.manifest.categories).toEqual(["Language Packs"]);
    expect(galleryById("language-bn")?.manifest.description).toContain("Bangla");
    expect(
      galleryById("github-import")?.manifest.contributes?.commands?.[0],
    ).toMatchObject({ command: "whytrl.importGithub", title: "Import from GitHub…" });
    expect(
      galleryById("test-runner")?.manifest.contributes?.commands?.[0],
    ).toMatchObject({ command: "whytrl.runTests", title: "Run All Tests" });
  });

  it("code extensions have main code and activation events; declarative ones do not", () => {
    for (const name of [
      "fidarar-prompt-pack",
      "todo-tools",
      "json-tools",
      "markdown-tools",
      "git-helper",
    ]) {
      const ext = galleryById(name);
      expect(ext, name).toBeDefined();
      expect(ext?.main, name).toContain("exports.activate");
      expect(ext?.manifest.main, name).toBe("./main.js");
      expect(ext?.manifest.activationEvents?.length, name).toBeGreaterThan(0);
      expect(permissionsOf(ext!.manifest).length, name).toBeGreaterThan(0);
    }
    const bangla = galleryById("bangla-snippets");
    expect(bangla?.main).toBeUndefined();
    expect(bangla?.manifest.main).toBeUndefined();
    expect(permissionsOf(bangla!.manifest)).toEqual([]);
    const prefixes = bangla?.manifest.contributes?.snippets?.map((s) => s.prefix) ?? [];
    expect(prefixes).toContain("bnlog");
    expect(prefixes).toContain("bnfn");
    expect(prefixes).toContain("bnprint");
  });

  it("galleryById accepts full id and bare name, case-insensitively", () => {
    expect(galleryById("WHYTRL.Todo-Tools")?.manifest.name).toBe("todo-tools");
    expect(galleryById("todo-tools")?.manifest.name).toBe("todo-tools");
    expect(galleryById("nope")).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ */
/* Gallery extension code, run against a fake whytrl API               */
/* ------------------------------------------------------------------ */

interface FakeState {
  handlers: Map<string, () => Promise<void> | void>;
  messages: string[];
  errors: string[];
  inserted: string[];
  replacedSelection: string[];
  replacedAll: string[];
  viewContent: Map<string, string>;
  outputLines: string[];
  storage: Map<string, unknown>;
}

function loadExtension(name: string, overrides: Record<string, unknown> = {}) {
  const ext = galleryById(name);
  if (!ext?.main) throw new Error(`no main code for ${name}`);
  const state: FakeState = {
    handlers: new Map(),
    messages: [],
    errors: [],
    inserted: [],
    replacedSelection: [],
    replacedAll: [],
    viewContent: new Map(),
    outputLines: [],
    storage: new Map(),
  };
  const editor = {
    getSelection: async () => "",
    insertText: async (text: string) => void state.inserted.push(text),
    replaceSelection: async (text: string) => void state.replacedSelection.push(text),
    getActiveFile: async () => ({ path: "src/main.ts", language: "typescript", text: "" }),
    getText: async () => "",
    replaceAll: async (text: string) => void state.replacedAll.push(text),
    ...((overrides.editor as object) ?? {}),
  };
  const whytrl = {
    commands: {
      registerCommand: (id: string, handler: () => Promise<void> | void) => {
        state.handlers.set(id, handler);
        return { dispose: () => state.handlers.delete(id) };
      },
    },
    window: {
      showInformationMessage: async (msg: string) => void state.messages.push(msg),
      showErrorMessage: async (msg: string) => void state.errors.push(msg),
      showInputBox: async () => undefined,
      ...((overrides.window as object) ?? {}),
    },
    editor,
    workspace: {
      listFiles: async () => [] as string[],
      readFile: async () => null as string | null,
      ...((overrides.workspace as object) ?? {}),
    },
    views: {
      setContent: async (viewId: string, content: string) =>
        void state.viewContent.set(viewId, content),
    },
    output: {
      createChannel: async () => ({
        appendLine: async (line: string) => void state.outputLines.push(line),
      }),
    },
    statusBar: { setItem: async () => undefined },
    storage: {
      get: async (key: string) => state.storage.get(key),
      set: async (key: string, value: unknown) => void state.storage.set(key, value),
    },
    configuration: {
      get: async () => undefined,
      ...((overrides.configuration as object) ?? {}),
    },
  };
  const moduleObj: { exports: Record<string, unknown> } = { exports: {} };
  const requireFn = (id: string) => {
    if (id === "whytrl") return whytrl;
    throw new Error(`unknown module ${id}`);
  };
  const factory = new Function("require", "exports", "module", ext.main);
  factory(requireFn, moduleObj.exports, moduleObj);
  const activate = moduleObj.exports.activate as (ctx: unknown) => void;
  expect(typeof activate).toBe("function");
  activate({ subscriptions: [] });
  return state;
}

describe("gallery extension code (fake host)", () => {
  it("fidarar-prompt-pack inserts prompts and explain blocks", async () => {
    const state = loadExtension("fidarar-prompt-pack", {
      window: { showInputBox: async () => "make this faster" },
      editor: { getSelection: async () => "const x = 1;" },
    });
    await state.handlers.get("fidarar.insertPrompt")!();
    expect(state.inserted[0]).toContain("// FIDARAR AI prompt: make this faster");
    expect(state.storage.get("lastPrompt")).toBe("make this faster");

    await state.handlers.get("fidarar.explainSelection")!();
    expect(state.replacedSelection[0]).toContain("const x = 1;");
    expect(state.replacedSelection[0]).toContain("FIDARAR AI: explain request");
    expect(state.errors).toEqual([]);
  });

  it("todo-tools scans workspace TODO/FIXME into view + output", async () => {
    const files: Record<string, string> = {
      "src/a.ts": "// TODO: write tests\nconst x = 1;\n// FIXME broken edge case\n",
      "README.md": "Nothing here.\n",
    };
    const state = loadExtension("todo-tools", {
      workspace: {
        listFiles: async () => Object.keys(files),
        readFile: async (path: string) => files[path] ?? null,
      },
    });
    await state.handlers.get("todo.scan")!();
    const view = state.viewContent.get("todo.view") ?? "";
    expect(view).toContain("src/a.ts:1");
    expect(view).toContain("src/a.ts:3");
    expect(view).toContain("write tests");
    expect(state.outputLines.join("\n")).toContain("FIXME");
    expect(state.messages[0]).toContain("2");
    expect(state.errors).toEqual([]);
  });

  it("json-tools sorts, minifies, pretty-prints and reports bad JSON", async () => {
    let text = '{"b":1,"a":{"d":4,"c":3}}';
    const state = loadExtension("json-tools", {
      editor: { getText: async () => text },
    });
    await state.handlers.get("json.sortKeys")!();
    expect(state.replacedAll[0]).toBe(
      '{\n  "a": {\n    "c": 3,\n    "d": 4\n  },\n  "b": 1\n}\n',
    );
    await state.handlers.get("json.minify")!();
    expect(state.replacedAll[1]).toBe('{"b":1,"a":{"d":4,"c":3}}');
    text = "{not json";
    await state.handlers.get("json.pretty")!();
    expect(state.errors[0]).toContain("invalid JSON");
    expect(state.replacedAll).toHaveLength(2);
  });

  it("markdown-tools inserts a TOC and a table", async () => {
    const state = loadExtension("markdown-tools", {
      window: { showInputBox: async () => "Name, Role" },
      editor: {
        getText: async () => "# Title\n\n```\n# not a heading\n```\n\n## Getting Started\n",
      },
    });
    await state.handlers.get("md.insertToc")!();
    expect(state.inserted[0]).toContain("- [Title](#title)");
    expect(state.inserted[0]).toContain("- [Getting Started](#getting-started)");
    expect(state.inserted[0]).not.toContain("not a heading");
    await state.handlers.get("md.insertTable")!();
    expect(state.inserted[1]).toContain("| Name | Role |");
    expect(state.inserted[1]).toContain("| --- | --- |");
  });

  it("git-helper inserts a template and reports workspace stats", async () => {
    const state = loadExtension("git-helper", {
      workspace: {
        listFiles: async () => ["src/a.ts", "src/b.ts", "README.md", "LICENSE"],
      },
    });
    await state.handlers.get("git.commitTemplate")!();
    expect(state.inserted[0]).toContain("feat(scope):");
    await state.handlers.get("git.workspaceStats")!();
    expect(state.messages[0]).toContain("4 file(s)");
    expect(state.messages[0]).toContain("ts: 2");
  });
});

/* ------------------------------------------------------------------ */
/* extPackage: theme colors                                            */
/* ------------------------------------------------------------------ */

describe("themeColorsFromVsCode", () => {
  it("maps workbench keys and passes our keys through", () => {
    const colors = themeColorsFromVsCode({
      "editor.background": "#101010",
      "sideBar.background": "#181818",
      "activityBar.background": "#0c0c0c",
      "editorWidget.background": "#202020",
      "editor.foreground": "#eeeeee",
      descriptionForeground: "#999999",
      focusBorder: "#ff0000",
      "button.background": "#00ff00",
      "editor.selectionBackground": "#333399",
      "panel.border": "#444444",
      bg: "#abcdef", // already ours: wins over editor.background
    });
    expect(colors).toMatchObject({
      bg: "#abcdef",
      bg2: "#0c0c0c",
      bg3: "#202020",
      panel: "#181818",
      text: "#eeeeee",
      muted: "#999999",
      accent: "#ff0000",
      sel: "#333399",
      border: "#444444",
    });
  });
});

/* ------------------------------------------------------------------ */
/* extPackage: bare JSON                                               */
/* ------------------------------------------------------------------ */

describe("parseExtensionJson", () => {
  it("parses a manifest JSON", () => {
    const result = parseExtensionJson(JSON.stringify(baseManifest), "package.json");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pkg.source).toBe("json");
    expect(result.pkg.manifest.name).toBe("my-ext");
  });

  it("warns when a manifest JSON declares code it cannot carry", () => {
    const result = parseExtensionJson(
      JSON.stringify({ ...baseManifest, main: "./main.js" }),
      "package.json",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings.some((w) => w.includes(".whyext"))).toBe(true);
  });

  it("synthesizes a theme extension from theme JSON", () => {
    const result = parseExtensionJson(
      JSON.stringify({
        name: "Midnight Owl",
        type: "dark",
        colors: {
          "editor.background": "#011627",
          "editor.foreground": "#d6deeb",
          "sideBar.background": "#01111d",
        },
        tokenColors: [
          { scope: "keyword", settings: { foreground: "#c792ea" } },
          { scope: ["string"], settings: { foreground: "#ecc48d" } },
        ],
      }),
      "midnight-owl.json",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pkg.manifest.publisher).toBe("imported");
    expect(result.pkg.manifest.name).toBe("midnight-owl");
    const theme = result.pkg.manifest.contributes?.themes?.[0];
    expect(theme?.label).toBe("Midnight Owl");
    expect(theme?.colors.bg).toBe("#011627");
    expect(theme?.colors.panel).toBe("#01111d");
    expect(theme?.colors.keyword).toBe("#c792ea");
    expect(theme?.colors.string).toBe("#ecc48d");
  });

  it("synthesizes a snippet extension, guessing language from filename", () => {
    const result = parseExtensionJson(
      JSON.stringify({
        "Print line": { prefix: "pl", body: ["print($1)"], description: "Print" },
      }),
      "python.json",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pkg.manifest.contributes?.snippets).toEqual([
      { language: "python", prefix: "pl", body: ["print($1)"], description: "Print" },
    ]);
    expect(result.warnings).toEqual([]);
  });

  it("falls back to javascript with a warning for unknown snippet filenames", () => {
    const result = parseExtensionJson(
      JSON.stringify({ Log: { prefix: ["log", "cl"], body: "console.log($1);" } }),
      "my-snippets.json",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings.some((w) => w.includes("javascript"))).toBe(true);
    const snippets = result.pkg.manifest.contributes?.snippets ?? [];
    expect(snippets.map((s) => s.prefix)).toEqual(["log", "cl"]);
    expect(snippets[0].language).toBe("javascript");
  });

  it("rejects garbage and unrecognized JSON", () => {
    expect(parseExtensionJson("{oops", "x.json").ok).toBe(false);
    expect(parseExtensionJson('{"hello":"world"}', "x.json").ok).toBe(false);
    expect(parseExtensionJson("[1,2]", "x.json").ok).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* extPackage: .whyext / .vsix                                         */
/* ------------------------------------------------------------------ */

describe("parseExtensionPackage (.whyext)", () => {
  const manifest = {
    ...baseManifest,
    main: "./main.js",
    contributes: { commands: [{ command: "myExt.go", title: "Go" }] },
  };

  it("round-trips a .whyext built with createZip", async () => {
    const bytes = createZip([
      { path: "package.json", content: JSON.stringify(manifest) },
      { path: "main.js", content: "exports.activate = function () {};" },
      { path: "README.md", content: "# My Ext\n" },
    ]);
    const result = await parseExtensionPackage(toArrayBuffer(bytes), "acme.my-ext-1.2.3.whyext");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pkg.source).toBe("whyext");
    expect(result.pkg.manifest.name).toBe("my-ext");
    expect(result.pkg.main).toContain("exports.activate");
    expect(result.pkg.readme).toContain("# My Ext");
    expect(Object.keys(result.pkg.files).sort()).toEqual([
      "README.md",
      "main.js",
      "package.json",
    ]);
    expect(result.pkg.manifest.activationEvents).toEqual(["onCommand:myExt.go"]);
  });

  it("accepts package.json under a single top folder", async () => {
    const bytes = createZip([
      { path: "my-ext/package.json", content: JSON.stringify(manifest) },
      { path: "my-ext/main.js", content: "exports.activate = function () {};" },
    ]);
    const result = await parseExtensionPackage(toArrayBuffer(bytes), "my-ext.zip");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pkg.main).toContain("activate");
    expect(Object.keys(result.pkg.files).sort()).toEqual(["main.js", "package.json"]);
  });

  it("warns when the declared entry point is missing", async () => {
    const bytes = createZip([
      { path: "package.json", content: JSON.stringify(manifest) },
    ]);
    const result = await parseExtensionPackage(toArrayBuffer(bytes), "x.whyext");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pkg.main).toBeUndefined();
    expect(result.warnings.some((w) => w.includes("main.js"))).toBe(true);
  });

  it("rejects archives without a manifest and non-zip files", async () => {
    const noManifest = createZip([{ path: "main.js", content: "x" }]);
    expect((await parseExtensionPackage(toArrayBuffer(noManifest), "x.whyext")).ok).toBe(false);
    const garbage = new TextEncoder().encode("not a zip at all, just text........");
    expect((await parseExtensionPackage(toArrayBuffer(garbage), "x.whyext")).ok).toBe(false);
    expect((await parseExtensionPackage(toArrayBuffer(garbage), "x.tar.gz")).ok).toBe(false);
  });
});

describe("parseExtensionPackage (.vsix compatibility import)", () => {
  it("imports themes/snippets/languages and reports Node code as skipped", async () => {
    const vsixManifest = {
      name: "cool-theme-pack",
      publisher: "someone",
      version: "2.0.0",
      displayName: "Cool Theme Pack",
      description: "Themes and snippets.",
      engines: { vscode: "^1.80.0" },
      main: "./out/extension.js",
      activationEvents: ["onCommand:cool.go"],
      contributes: {
        commands: [{ command: "cool.go", title: "Go" }],
        themes: [
          { label: "Cool Dark", uiTheme: "vs-dark", path: "./themes/cool-dark.json" },
        ],
        snippets: [{ language: "python", path: "./snippets/python.json" }],
        languages: [{ id: "cool", aliases: ["Cool"], extensions: [".cool"] }],
      },
    };
    const bytes = createZip([
      { path: "extension/package.json", content: JSON.stringify(vsixManifest) },
      {
        path: "extension/out/extension.js",
        content: "const fs = require('fs'); exports.activate = () => fs.readFileSync('x');",
      },
      {
        path: "extension/themes/cool-dark.json",
        content: JSON.stringify({
          name: "Cool Dark",
          type: "dark",
          colors: {
            "editor.background": "#0d1117",
            "editor.foreground": "#e6edf3",
            "sideBar.background": "#010409",
            focusBorder: "#2f81f7",
          },
          tokenColors: [{ scope: "comment", settings: { foreground: "#8b949e" } }],
        }),
      },
      {
        path: "extension/snippets/python.json",
        content: JSON.stringify({
          "Main guard": {
            prefix: "main",
            body: ["if __name__ == '__main__':", "    $0"],
          },
        }),
      },
      { path: "extension/README.md", content: "# Cool Theme Pack\n" },
    ]);

    const result = await parseExtensionPackage(toArrayBuffer(bytes), "cool.vsix");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pkg.source).toBe("vsix");
    expect(result.pkg.main).toBeUndefined();
    expect(result.pkg.manifest.main).toBeUndefined();
    expect(result.pkg.manifest.activationEvents).toEqual([]);
    expect(result.pkg.manifest.engines?.whytrl).toBe(`^${EXT_API_VERSION}`);
    expect(result.pkg.compat?.level).toBe("declarative");
    expect(result.pkg.compat?.codeRuns).toBe(false);
    expect(
      result.pkg.compat?.skipped.some((entry) => entry.reason === "nodeApi"),
    ).toBe(true);
    expect(
      result.pkg.compat?.skipped.some((entry) => entry.area === "commands"),
    ).toBe(true);
    expect(result.warnings.some((w) => w.includes("Not every VS Code extension"))).toBe(true);

    const contributes = result.pkg.manifest.contributes ?? {};
    expect(contributes.commands).toBeUndefined();
    expect(contributes.themes?.[0]).toMatchObject({
      id: "cool-dark",
      label: "Cool Dark",
      uiTheme: "vs-dark",
    });
    expect(contributes.themes?.[0].colors).toMatchObject({
      bg: "#0d1117",
      text: "#e6edf3",
      panel: "#010409",
      accent: "#2f81f7",
      comment: "#8b949e",
    });
    expect(contributes.snippets).toEqual([
      {
        language: "python",
        prefix: "main",
        body: ["if __name__ == '__main__':", "    $0"],
        description: "Main guard",
      },
    ]);
    expect(contributes.languages).toEqual([
      { id: "cool", aliases: ["Cool"], extensions: [".cool"] },
    ]);
    expect(result.pkg.readme).toContain("Cool Theme Pack");
  });

  it("rejects a Node-only code .vsix with a clear compatibility error", async () => {
    const bytes = createZip([
      {
        path: "extension/package.json",
        content: JSON.stringify({
          name: "code-only",
          publisher: "someone",
          version: "1.0.0",
          engines: { vscode: "^1.80.0" },
          main: "./out/extension.js",
          contributes: { commands: [{ command: "x.go", title: "Go" }] },
        }),
      },
      {
        path: "extension/out/extension.js",
        content: "const cp = require('child_process'); exports.activate = () => cp.exec('ls');",
      },
    ]);
    const result = await parseExtensionPackage(toArrayBuffer(bytes), "code-only.vsix");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]).toContain("not compatible");
  });
});

describe("unzipEntries", () => {
  it("reads DEFLATE-compressed entries", async () => {
    const content = "hello deflate ".repeat(50);
    const compressed = deflateRawSync(Buffer.from(content, "utf8"));
    const bytes = makeZip([{ path: "big.txt", data: Buffer.from(content), compressed }]);
    const entries = await unzipEntries(bytes);
    expect(new TextDecoder().decode(entries["big.txt"])).toBe(content);
  });

  it("rejects archives with too many entries", async () => {
    const many = Array.from({ length: 501 }, (_, i) => ({
      path: `f${i}.txt`,
      content: "x",
    }));
    await expect(unzipEntries(createZip(many))).rejects.toThrow(/at most 500/);
  });
});

/** Minimal ZIP builder for DEFLATE fixtures (createZip only writes STORE). */
function makeZip(
  entries: { path: string; data: Buffer; compressed?: Buffer }[],
): Uint8Array {
  const chunks: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.path, "utf8");
    const method = entry.compressed ? 8 : 0;
    const payload = entry.compressed ?? entry.data;
    const crc = crc32(new Uint8Array(entry.data));

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    chunks.push(local, name, payload);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(method, 10);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(payload.length, 20);
    cen.writeUInt32LE(entry.data.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, name);

    offset += 30 + name.length + payload.length;
  }
  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...chunks, ...central, end]));
}

/* ------------------------------------------------------------------ */
/* extPackage: scaffold + packaging round-trip                         */
/* ------------------------------------------------------------------ */

describe("scaffoldExtension + packageWorkspaceExtension", () => {
  it("scaffolds a valid extension that packages and re-parses", async () => {
    const files = scaffoldExtension("Hello World");
    expect(files.map((f) => f.path)).toEqual([
      "extensions/hello-world/package.json",
      "extensions/hello-world/main.js",
      "extensions/hello-world/README.md",
    ]);

    const manifestJson = JSON.parse(files[0].content) as ExtManifest;
    const validated = validateManifest(manifestJson);
    expect(validated.ok).toBe(true);
    expect(manifestJson.contributes?.commands?.[0].command).toBe("hello-world.helloWorld");
    expect(manifestJson.contributes?.keybindings?.length).toBe(1);
    expect(manifestJson.contributes?.views?.length).toBe(1);
    expect(
      manifestJson.contributes?.configuration?.properties["hello-world.greeting"],
    ).toBeDefined();
    expect(files[1].content).toContain("exports.activate");
    // The scaffolded code parses as JavaScript.
    expect(() => new Function("require", "exports", "module", files[1].content)).not.toThrow();

    const nodes = files.map((f) => ({ path: f.path, content: f.content, type: "file" }));
    const packaged = packageWorkspaceExtension(nodes, "extensions/hello-world");
    expect(packaged.ok).toBe(true);
    if (!packaged.ok) return;
    expect(packaged.filename).toBe("your-publisher.hello-world-0.1.0.whyext");

    const parsed = await parseExtensionPackage(
      toArrayBuffer(packaged.bytes),
      packaged.filename,
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.pkg.manifest.name).toBe("hello-world");
    expect(parsed.pkg.main).toContain("hello-world.helloWorld");
    expect(parsed.pkg.readme).toContain("Hello World");
  });

  it("reports packaging errors clearly", () => {
    expect(packageWorkspaceExtension([], "extensions/nope").ok).toBe(false);
    const noManifest = packageWorkspaceExtension(
      [{ path: "extensions/x/main.js", content: "x", type: "file" }],
      "extensions/x",
    );
    expect(noManifest.ok).toBe(false);
    if (!noManifest.ok) expect(noManifest.errors[0]).toContain("package.json");

    const missingMain = packageWorkspaceExtension(
      [
        {
          path: "extensions/x/package.json",
          content: JSON.stringify({ ...baseManifest, main: "./main.js" }),
          type: "file",
        },
      ],
      "extensions/x",
    );
    expect(missingMain.ok).toBe(false);
    if (!missingMain.ok) expect(missingMain.errors[0]).toContain("main.js");
  });
});

import { afterEach, describe, expect, it } from "vitest";
import {
  analyzeExtensionCode,
  compatLevel,
  compatSummary,
  isSupportedActivationEvent,
} from "@/lib/extCompat";
import { parseExtensionPackage } from "@/lib/extPackage";
import { ExtensionHost, type ExtApiHandler } from "@/lib/extHost";
import { GALLERY, galleryById } from "@/lib/extGallery";
import { createZip } from "@/lib/zip";

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

function vsix(manifest: Record<string, unknown>, files: Record<string, string>) {
  return toArrayBuffer(
    createZip([
      { path: "extension/package.json", content: JSON.stringify(manifest) },
      ...Object.entries(files).map(([path, content]) => ({
        path: `extension/${path}`,
        content,
      })),
    ]),
  );
}

describe("extCompat analysis", () => {
  it("detects Node blockers, vscode API, network and unsupported APIs", () => {
    const analysis = analyzeExtensionCode(
      [
        "const vscode = require('vscode');",
        "const fs = require('fs');",
        "const helper = require('./helper');",
        "vscode.debug.startDebugging();",
        "fetch('https://example.com');",
      ].join("\n"),
      ["dist/extension.js", "bin/tool.node"],
    );
    expect(analysis.nodeModules).toEqual(["fs"]);
    expect(analysis.relativeModules).toEqual(["./helper"]);
    expect(analysis.usesVscodeApi).toBe(true);
    expect(analysis.unsupportedApis).toContain("debugger");
    expect(analysis.usesNetwork).toBe(true);
    expect(analysis.nativeFiles).toEqual(["bin/tool.node"]);
  });

  it("classifies compatibility levels honestly", () => {
    expect(compatLevel({ hasCode: true, codeRuns: true, appliedCount: 3, skippedCount: 0 })).toBe("full");
    expect(compatLevel({ hasCode: true, codeRuns: true, appliedCount: 3, skippedCount: 1 })).toBe("partial");
    expect(compatLevel({ hasCode: true, codeRuns: false, appliedCount: 2, skippedCount: 4 })).toBe("declarative");
    expect(compatLevel({ hasCode: true, codeRuns: false, appliedCount: 0, skippedCount: 4 })).toBe("incompatible");
    expect(compatLevel({ hasCode: false, codeRuns: false, appliedCount: 1, skippedCount: 0 })).toBe("declarative");
    expect(
      compatSummary({
        level: "partial",
        source: "vsix",
        codeRuns: true,
        applied: [{ area: "code", detail: "x" }],
        skipped: [{ area: "api", detail: "debugger", reason: "debugger" }],
        warnings: [],
      }),
    ).toContain("Partially compatible");
  });

  it("knows which activation events can fire", () => {
    expect(isSupportedActivationEvent("onCommand:x.y")).toBe(true);
    expect(isSupportedActivationEvent("onLanguage:python")).toBe(true);
    expect(isSupportedActivationEvent("onStartupFinished")).toBe(true);
    expect(isSupportedActivationEvent("onDebug")).toBe(false);
    expect(isSupportedActivationEvent("onWebviewPanel:cat")).toBe(false);
    expect(isSupportedActivationEvent("onTaskType:npm")).toBe(false);
  });
});

describe(".vsix import with vscode shim code", () => {
  it("applies contributes and runs simple vscode-API code", async () => {
    const result = await parseExtensionPackage(
      vsix(
        {
          name: "hello-vscode",
          publisher: "acme",
          version: "1.0.0",
          displayName: "Hello VS Code",
          description: "A simple VS Code-style extension.",
          engines: { vscode: "^1.80.0" },
          main: "./out/extension.js",
          activationEvents: ["onDebug"],
          contributes: {
            commands: [{ command: "hello.say", title: "Say Hello", category: "Hello" }],
            keybindings: [{ command: "hello.say", key: "ctrl+alt+h", when: "editorTextFocus" }],
            menus: {
              "editor/title": [{ command: "hello.say" }],
              "explorer/context": [{ command: "hello.say" }],
            },
            views: { explorer: [{ id: "hello.view", name: "Hello" }] },
            languages: [
              {
                id: "hello-lang",
                aliases: ["Hello"],
                extensions: [".hello"],
                configuration: "./language-configuration.json",
              },
            ],
            grammars: [
              { language: "hello-lang", scopeName: "source.hello", path: "./syntaxes/hello.json" },
            ],
            configuration: {
              title: "Hello",
              properties: {
                "hello.greeting": { type: "string", default: "Hi", description: "Greeting" },
                "hello.deep": { type: "object", default: {} },
              },
            },
            debuggers: [{ type: "hello-debug" }],
          },
        },
        {
          "out/extension.js":
            "const vscode = require('vscode'); const { greet } = require('./helper'); " +
            "exports.activate = (ctx) => { ctx.subscriptions.push(vscode.commands.registerCommand('hello.say', () => vscode.window.showInformationMessage(greet()))); };",
          "out/helper.js": "exports.greet = () => 'Hello from helper';",
          "language-configuration.json": JSON.stringify({
            comments: { lineComment: "//" },
            brackets: [["{", "}"]],
          }),
          "syntaxes/hello.json": "{}",
          "README.md": "# Hello\n",
        },
      ),
      "hello.vsix",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pkg.main).toContain("require('vscode')");
    expect(result.pkg.entryPath).toBe("out/extension.js");
    expect(result.pkg.files["out/helper.js"]).toContain("greet");
    expect(result.pkg.compat?.codeRuns).toBe(true);
    expect(result.pkg.compat?.level).toBe("partial");
    const skippedReasons = result.pkg.compat?.skipped.map((s) => s.reason);
    expect(skippedReasons).toContain("activationUnsupported");
    expect(skippedReasons).toContain("menuUnsupported");
    expect(skippedReasons).toContain("configType");
    expect(skippedReasons).toContain("grammarHighlight");
    expect(skippedReasons).toContain("contributionUnsupported");
    const c = result.pkg.manifest.contributes ?? {};
    expect(c.commands?.[0].command).toBe("hello.say");
    expect(c.keybindings?.[0].key).toBe("ctrl+alt+h");
    expect(c.menus?.["editor/title"]?.[0].command).toBe("hello.say");
    expect(c.views?.[0].id).toBe("hello.view");
    expect(c.languages?.[0].configuration?.lineComment).toBe("//");
    expect(c.grammars?.[0].scopeName).toBe("source.hello");
    expect(c.configuration?.properties["hello.greeting"].default).toBe("Hi");
    expect(result.pkg.manifest.activationEvents).toContain("onCommand:hello.say");
    expect(result.pkg.manifest.activationEvents).toContain("onView:hello.view");
    expect(result.pkg.manifest.activationEvents).not.toContain("onDebug");
    expect(result.pkg.manifest.compat?.level).toBe("partial");
  });

  it("keeps declarative parts when code needs Node, with a report", async () => {
    const result = await parseExtensionPackage(
      vsix(
        {
          name: "nodey",
          publisher: "acme",
          version: "1.0.0",
          displayName: "Nodey",
          engines: { vscode: "^1.80.0" },
          main: "./out/extension.js",
          contributes: {
            commands: [{ command: "nodey.go", title: "Go" }],
            themes: [{ label: "Nodey Dark", uiTheme: "vs-dark", path: "./themes/dark.json" }],
          },
        },
        {
          "out/extension.js": "const fs = require('fs'); exports.activate = () => {};",
          "themes/dark.json": JSON.stringify({
            name: "Nodey Dark",
            colors: { "editor.background": "#111111" },
          }),
        },
      ),
      "nodey.vsix",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pkg.main).toBeUndefined();
    expect(result.pkg.compat?.level).toBe("declarative");
    expect(result.pkg.manifest.contributes?.themes).toHaveLength(1);
    expect(result.pkg.manifest.contributes?.commands).toBeUndefined();
  });
});

/* Fake worker harness (same approach as extensions-host.test.ts). */
class FakeBlob {
  readonly source: string;
  constructor(parts: string[]) {
    this.source = parts.join("");
  }
}
class FakeWorker {
  static blobSources = new Map<string, string>();
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  private readonly selfShim: {
    onmessage: ((event: { data: unknown }) => void) | null;
    postMessage: (message: unknown) => void;
    addEventListener: () => void;
  };
  constructor(url: string) {
    const source = FakeWorker.blobSources.get(url);
    if (source === undefined) throw new Error(`Unknown blob URL: ${url}`);
    this.selfShim = {
      onmessage: null,
      postMessage: (message) => {
        queueMicrotask(() => this.onmessage?.({ data: message }));
      },
      addEventListener: () => {},
    };
    new Function("self", "console", source)(this.selfShim, console);
  }
  postMessage(message: unknown): void {
    queueMicrotask(() => this.selfShim.onmessage?.({ data: message }));
  }
  terminate(): void {}
}

let restoreEnv: (() => void) | null = null;
function installFakeWorkerEnv(): void {
  FakeWorker.blobSources = new Map();
  const globals = globalThis as Record<string, unknown>;
  const urlStatics = URL as unknown as Record<string, unknown>;
  const original = {
    Worker: globals.Worker,
    Blob: globals.Blob,
    createObjectURL: urlStatics.createObjectURL,
    revokeObjectURL: urlStatics.revokeObjectURL,
  };
  let seq = 0;
  globals.Worker = FakeWorker;
  globals.Blob = FakeBlob;
  urlStatics.createObjectURL = (blob: FakeBlob) => {
    const url = `blob:fake-${++seq}`;
    FakeWorker.blobSources.set(url, blob.source);
    return url;
  };
  urlStatics.revokeObjectURL = (url: string) => {
    FakeWorker.blobSources.delete(url);
  };
  restoreEnv = () => {
    globals.Worker = original.Worker;
    globals.Blob = original.Blob;
    urlStatics.createObjectURL = original.createObjectURL;
    urlStatics.revokeObjectURL = original.revokeObjectURL;
  };
}

const ORIGINAL_FETCH = globalThis.fetch;
afterEach(() => {
  // The worker bootstrap gates fetch on its global; in the fake worker
  // that is Node's globalThis, so restore it between tests.
  globalThis.fetch = ORIGINAL_FETCH;
  restoreEnv?.();
  restoreEnv = null;
  delete (globalThis as Record<string, unknown>).whytrl;
  delete (globalThis as Record<string, unknown>).vscode;
});

const SNAPSHOT = {
  language: "en",
  active: {
    path: "src/main.js",
    languageId: "javascript",
    text: "hello brave new world\nsecond line here",
  },
  selectionStart: 0,
  selectionEnd: 5,
  documents: [
    {
      path: "src/main.js",
      languageId: "javascript",
      text: "hello brave new world\nsecond line here",
    },
  ],
};

function makeHost(calls: { method: string; params: unknown }[], logs: string[]) {
  const handler: ExtApiHandler = async (_extId, method, params) => {
    calls.push({ method, params });
    switch (method) {
      case "editor.snapshot":
        return SNAPSHOT;
      case "configuration.all":
        return { "wordCounter.showStatusBar": true };
      case "storage.all":
        return {};
      case "window.showMessage":
        return "Copy summary";
      case "window.showQuickPick":
        return 0;
      case "window.showInputBox":
        return "typed";
      case "workspace.listFiles":
        return ["src/main.js", "README.md"];
      case "workspace.readFile":
        return "file body";
      default:
        return null;
    }
  };
  return new ExtensionHost(handler, (_id, line) => logs.push(line));
}

describe("vscode API shim in the extension host", () => {
  it("activates a vscode-style extension and runs its command", async () => {
    installFakeWorkerEnv();
    const calls: { method: string; params: unknown }[] = [];
    const logs: string[] = [];
    const host = makeHost(calls, logs);
    const code = [
      "const vscode = require('vscode');",
      "exports.activate = (context) => {",
      "  context.subscriptions.push(vscode.commands.registerCommand('demo.run', async () => {",
      "    const editor = vscode.window.activeTextEditor;",
      "    const doc = editor.document;",
      "    const sel = doc.getText(editor.selection);",
      "    const cfg = vscode.workspace.getConfiguration('wordCounter').get('showStatusBar');",
      "    const uri = vscode.Uri.file('/src/main.js');",
      "    const pos = new vscode.Position(1, 2);",
      "    const range = new vscode.Range(pos, pos.translate(0, 3));",
      "    await editor.edit((b) => b.replace(range, 'XYZ'));",
      "    const picked = await vscode.window.showQuickPick([{ label: 'One' }]);",
      "    const input = await vscode.window.showInputBox({ prompt: 'Name?' });",
      "    const files = await vscode.workspace.findFiles('**/*.js');",
      "    await vscode.window.showInformationMessage(",
      "      [doc.fileName, doc.languageId, sel, cfg, uri.fsPath, picked.label, input, files.length, vscode.env.language, vscode.version].join('|')",
      "    );",
      "  }));",
      "};",
    ].join("\n");
    const activated = await host.activate({ id: "acme.demo", main: code });
    expect(activated.ok).toBe(true);
    const exec = await host.executeCommand("acme.demo", "demo.run");
    expect(exec.ok).toBe(true);
    const edits = calls.find((c) => c.method === "editor.applyEdits");
    expect(edits?.params).toMatchObject({ path: "src/main.js" });
    const message = calls.find((c) => c.method === "window.showMessage");
    expect((message?.params as { message: string }).message).toBe(
      "src/main.js|javascript|hello|true|/src/main.js|One|typed|1|en|1.90.0",
    );
    host.disposeAll();
  });

  it("resolves relative requires from package files", async () => {
    installFakeWorkerEnv();
    const calls: { method: string; params: unknown }[] = [];
    const host = makeHost(calls, []);
    const activated = await host.activate({
      id: "acme.rel",
      main: "const { greet } = require('./helper'); const vscode = require('vscode'); exports.activate = (ctx) => { ctx.subscriptions.push(vscode.commands.registerCommand('rel.go', () => vscode.window.showInformationMessage(greet()))); };",
      files: {
        "out/extension.js":
          "const { greet } = require('./helper'); const vscode = require('vscode'); exports.activate = (ctx) => { ctx.subscriptions.push(vscode.commands.registerCommand('rel.go', () => vscode.window.showInformationMessage(greet()))); };",
        "out/helper.js": "exports.greet = () => 'hi from helper';",
      },
      entryPath: "out/extension.js",
    });
    expect(activated.ok).toBe(true);
    expect((await host.executeCommand("acme.rel", "rel.go")).ok).toBe(true);
    const message = calls.find((c) => c.method === "window.showMessage");
    expect((message?.params as { message: string }).message).toBe("hi from helper");
    host.disposeAll();
  });

  it("unsupported APIs fail clearly and network is blocked without consent", async () => {
    installFakeWorkerEnv();
    const logs: string[] = [];
    const host = makeHost([], logs);
    const code = [
      "const vscode = require('vscode');",
      "exports.activate = (context) => {",
      "  vscode.languages.registerHoverProvider('javascript', {});",
      "  context.subscriptions.push(vscode.commands.registerCommand('demo.webview', () => {",
      "    vscode.window.createWebviewPanel('x', 'X', 1);",
      "  }));",
      "  context.subscriptions.push(vscode.commands.registerCommand('demo.net', async () => {",
      "    await fetch('https://example.com');",
      "  }));",
      "};",
    ].join("\n");
    expect((await host.activate({ id: "acme.bad", main: code })).ok).toBe(true);
    const webview = await host.executeCommand("acme.bad", "demo.webview");
    expect(webview.ok).toBe(false);
    expect(webview.error).toContain("not supported in WHYTRL Code");
    const net = await host.executeCommand("acme.bad", "demo.net");
    expect(net.ok).toBe(false);
    expect(net.error).toContain("Network access is blocked");
    expect(logs.some((l) => l.includes("registerHoverProvider"))).toBe(true);
    host.disposeAll();
  });

  it("gallery VS Code API samples activate and run their commands", async () => {
    installFakeWorkerEnv();
    for (const id of ["whytrl.word-counter-vscode", "whytrl.line-tools-vscode"]) {
      const sample = galleryById(id);
      expect(sample?.main).toContain('require("vscode")');
    }
    const calls: { method: string; params: unknown }[] = [];
    const host = makeHost(calls, []);
    const counter = galleryById("whytrl.word-counter-vscode")!;
    expect(
      (await host.activate({ id: "whytrl.word-counter-vscode", main: counter.main! })).ok,
    ).toBe(true);
    expect(
      (await host.executeCommand("whytrl.word-counter-vscode", "wordCounter.count")).ok,
    ).toBe(true);
    const message = calls.find((c) => c.method === "window.showMessage");
    expect((message?.params as { message: string }).message).toContain("7 word(s)");
    expect(calls.some((c) => c.method === "statusBar.setItem")).toBe(true);

    const lineTools = galleryById("whytrl.line-tools-vscode")!;
    expect(
      (await host.activate({ id: "whytrl.line-tools-vscode", main: lineTools.main! })).ok,
    ).toBe(true);
    expect(
      (await host.executeCommand("whytrl.line-tools-vscode", "lineTools.transform")).ok,
    ).toBe(true);
    const edits = calls.filter((c) => c.method === "editor.applyEdits");
    expect(edits.length).toBeGreaterThan(0);
    host.disposeAll();
  });

  it("gallery has 17 extensions including the two VS Code API samples", () => {
    expect(GALLERY).toHaveLength(17);
    expect(galleryById("word-counter-vscode")?.recommended).toBe(true);
    expect(galleryById("line-tools-vscode")?.recommended).toBe(true);
  });
});

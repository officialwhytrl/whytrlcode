/**
 * VS Code extension compatibility analysis for WHYTRL Code (v3.6).
 *
 * Honest scope, stated plainly: NOT every VS Code extension can run in
 * WHYTRL Code. Many need Node.js/desktop APIs, native binaries, language
 * servers or debuggers, and the VS Code Marketplace terms restrict using
 * Marketplace extensions in other editors — WHYTRL Code therefore never
 * fetches from the Marketplace. What genuinely works is implemented:
 *
 * - Declarative contributions from a user-supplied `.vsix`: themes,
 *   snippets, languages (+ basic language configuration), grammars
 *   (language association only), keybindings, commands/menus/views
 *   declarations and configuration defaults.
 * - Simple code extensions whose entry point only uses the `vscode` API
 *   shim (see extHost.ts) or the native `whytrl` API, running sandboxed
 *   in a Web Worker with permission consent and no network unless the
 *   extension declares the `network` capability and the user consents.
 *
 * This module statically analyzes a package and produces the
 * compatibility report shown in the Extensions view before/after install
 * and stored with the installed extension.
 */

export type CompatLevel = "full" | "partial" | "declarative" | "incompatible";

export interface CompatEntry {
  /** Area key, localized by the UI: themes, snippets, code, api, … */
  area: string;
  /** Technical detail (ids, counts, module names) — not prose. */
  detail: string;
  /** Reason code for skipped entries, localized by the UI. */
  reason?: string;
}

export interface ExtCompatReport {
  level: CompatLevel;
  source: "vsix" | "whyext" | "gallery" | "json";
  /** True when extension code will actually run in the sandboxed host. */
  codeRuns: boolean;
  applied: CompatEntry[];
  skipped: CompatEntry[];
  warnings: string[];
}

/** Node.js built-ins that can never exist in a browser Web Worker. */
export const NODE_BUILTINS = new Set([
  "assert", "async_hooks", "buffer", "child_process", "cluster", "console",
  "constants", "crypto", "dgram", "diagnostics_channel", "dns", "domain",
  "events", "fs", "http", "http2", "https", "inspector", "module", "net",
  "os", "path", "perf_hooks", "process", "punycode", "querystring",
  "readline", "repl", "stream", "string_decoder", "sys", "timers", "tls",
  "trace_events", "tty", "url", "util", "v8", "vm", "wasi", "worker_threads",
  "zlib",
]);

/**
 * `vscode.*` API surface the shim implements for real (extHost.ts).
 * Anything else an extension touches is reported as partial/unsupported
 * and throws a clear error (or logs) at runtime instead of crashing.
 */
export const SUPPORTED_VSCODE_APIS = [
  "window.showInformationMessage",
  "window.showWarningMessage",
  "window.showErrorMessage",
  "window.showInputBox",
  "window.showQuickPick",
  "window.activeTextEditor",
  "window.visibleTextEditors",
  "window.onDidChangeActiveTextEditor",
  "window.createOutputChannel",
  "window.createStatusBarItem",
  "window.showTextDocument",
  "window.withProgress",
  "commands.registerCommand",
  "commands.registerTextEditorCommand",
  "commands.executeCommand",
  "commands.getCommands",
  "workspace.getConfiguration",
  "workspace.workspaceFolders",
  "workspace.textDocuments",
  "workspace.onDidChangeConfiguration",
  "workspace.onDidOpenTextDocument",
  "workspace.onDidCloseTextDocument",
  "workspace.onDidChangeTextDocument",
  "workspace.onDidSaveTextDocument",
  "workspace.findFiles",
  "workspace.fs.readFile",
  "workspace.fs.stat",
  "workspace.openTextDocument",
  "workspace.asRelativePath",
  "env.language",
  "env.appName",
  "env.appHost",
  "env.uriScheme",
  "env.clipboard",
  "env.openExternal",
  "extensions.getExtension",
  "extensions.all",
  "Uri",
  "Position",
  "Range",
  "Selection",
  "Disposable",
  "EventEmitter",
  "CancellationTokenSource",
  "MarkdownString",
  "SnippetString",
  "ThemeIcon",
  "ThemeColor",
  "RelativePattern",
  "StatusBarAlignment",
  "ProgressLocation",
  "version",
] as const;

/** API areas that cannot work in a browser editor, with reason codes. */
const UNSUPPORTED_API_PATTERNS: { pattern: RegExp; area: string; reason: string }[] = [
  { pattern: /\bvscode\.debug\b|\bdebug\.registerDebug|\bdebug\.startDebugging/, area: "api", reason: "debugger" },
  { pattern: /\bvscode\.tasks\b|\btasks\.registerTaskProvider|\btasks\.executeTask/, area: "api", reason: "tasks" },
  { pattern: /\bvscode\.scm\b|\bscm\.createSourceControl/, area: "api", reason: "scm" },
  { pattern: /\bvscode\.authentication\b|\bauthentication\.getSession/, area: "api", reason: "authentication" },
  { pattern: /\bvscode\.notebooks\b|\bregisterNotebook/, area: "api", reason: "notebooks" },
  { pattern: /\bvscode\.tests\b|\btests\.createTestController/, area: "api", reason: "testController" },
  { pattern: /\bvscode\.chat\b|\bvscode\.lm\b|\bchat\.createChatParticipant/, area: "api", reason: "chatApi" },
  { pattern: /\bcreateWebviewPanel\b|\bregisterWebviewViewProvider\b|\bregisterCustomEditorProvider\b/, area: "api", reason: "webview" },
  { pattern: /\bregisterTreeDataProvider\b|\bcreateTreeView\b/, area: "api", reason: "treeView" },
  { pattern: /\bcreateTerminal\b|\bwindow\.terminals\b/, area: "api", reason: "terminal" },
  { pattern: /\blanguages\.register\w+Provider\b|\blanguages\.createDiagnosticCollection\b/, area: "api", reason: "languageProvider" },
  { pattern: /\bworkspace\.fs\.(writeFile|delete|rename|createDirectory)\b/, area: "api", reason: "fsWrite" },
  { pattern: /\bregisterFileSystemProvider\b|\bregisterTextDocumentContentProvider\b/, area: "api", reason: "fsProvider" },
  { pattern: /\bwindow\.registerUriHandler\b|\bregisterTerminalLinkProvider\b/, area: "api", reason: "uriHandler" },
];

/** Activation events WHYTRL Code can fire. Others are reported skipped. */
export const SUPPORTED_ACTIVATION_PREFIXES = [
  "onCommand:",
  "onLanguage:",
  "onView:",
  "workspaceContains:",
];
export const SUPPORTED_ACTIVATION_EVENTS = new Set([
  "*",
  "onStartupFinished",
  "onStartup",
]);

export function isSupportedActivationEvent(event: string): boolean {
  return (
    SUPPORTED_ACTIVATION_EVENTS.has(event) ||
    SUPPORTED_ACTIVATION_PREFIXES.some((p) => event.startsWith(p))
  );
}

export interface CodeAnalysis {
  /** Bare module specifiers passed to require()/import. */
  requires: string[];
  /** Node built-ins required (blockers). */
  nodeModules: string[];
  /** Other bare specifiers (bundled deps must be in the package). */
  externalModules: string[];
  /** Relative specifiers (resolved from package files by the host loader). */
  relativeModules: string[];
  usesVscodeApi: boolean;
  usesWhytrlApi: boolean;
  /** Unsupported API areas detected, as reason codes. */
  unsupportedApis: string[];
  /** fetch/XMLHttpRequest/WebSocket usage (needs network capability). */
  usesNetwork: boolean;
  /** Native binary files in the package (blockers). */
  nativeFiles: string[];
}

const REQUIRE_RE =
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)|\bfrom\s+["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

/** Statically scan extension entry code for compatibility signals. */
export function analyzeExtensionCode(
  code: string,
  packageFiles: string[] = [],
): CodeAnalysis {
  const requires = new Set<string>();
  for (const match of code.matchAll(REQUIRE_RE)) {
    const spec = match[1] ?? match[2] ?? match[3];
    if (spec) requires.add(spec);
  }
  const nodeModules: string[] = [];
  const externalModules: string[] = [];
  const relativeModules: string[] = [];
  for (const spec of requires) {
    const bare = spec.replace(/^node:/, "");
    if (spec.startsWith("./") || spec.startsWith("../") || spec.startsWith("/")) {
      relativeModules.push(spec);
    } else if (NODE_BUILTINS.has(bare) || NODE_BUILTINS.has(bare.split("/")[0])) {
      nodeModules.push(spec);
    } else if (spec !== "vscode" && spec !== "whytrl") {
      externalModules.push(spec);
    }
  }
  const unsupportedApis: string[] = [];
  for (const { pattern, reason } of UNSUPPORTED_API_PATTERNS) {
    if (pattern.test(code) && !unsupportedApis.includes(reason)) {
      unsupportedApis.push(reason);
    }
  }
  return {
    requires: [...requires],
    nodeModules,
    externalModules,
    relativeModules,
    usesVscodeApi: requires.has("vscode") || /\bvscode\./.test(code),
    usesWhytrlApi: requires.has("whytrl") || /\bwhytrl\./.test(code),
    unsupportedApis,
    usesNetwork: /\bfetch\s*\(|\bXMLHttpRequest\b|\bnew\s+WebSocket\b/.test(code),
    nativeFiles: packageFiles.filter((p) =>
      /\.(node|dll|so|dylib|exe)$/i.test(p),
    ),
  };
}

/**
 * Decide the overall compatibility level from what was applied/skipped
 * and whether code runs. `blockers` are skipped entries that prevent the
 * extension's main purpose (its code) from working at all.
 */
export function compatLevel(input: {
  hasCode: boolean;
  codeRuns: boolean;
  appliedCount: number;
  skippedCount: number;
}): CompatLevel {
  if (input.hasCode && !input.codeRuns) {
    return input.appliedCount > 0 ? "declarative" : "incompatible";
  }
  if (!input.hasCode) {
    return input.appliedCount > 0 ? "declarative" : "incompatible";
  }
  return input.skippedCount > 0 ? "partial" : "full";
}

/** One-line English summary (UI localizes its own; this is for logs/docs). */
export function compatSummary(report: ExtCompatReport): string {
  const applied = report.applied.length;
  const skipped = report.skipped.length;
  switch (report.level) {
    case "full":
      return `Fully compatible: code runs in the sandbox, ${applied} contribution area(s) applied.`;
    case "partial":
      return `Partially compatible: code runs in the sandbox, ${applied} area(s) applied, ${skipped} skipped (see report).`;
    case "declarative":
      return report.codeRuns
        ? `Declarative contributions applied (${applied}); no code to run.`
        : `Declarative only: ${applied} area(s) applied, extension code cannot run here (${skipped} skipped).`;
    case "incompatible":
      return `Not compatible with WHYTRL Code: nothing could be applied (${skipped} skipped).`;
  }
}

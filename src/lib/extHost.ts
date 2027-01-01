/**
 * Sandboxed extension host for WHYTRL Code (v3.1 extension system).
 *
 * Code extensions run inside a dedicated Web Worker: no DOM, no Node, no
 * direct access to editor internals. The worker bootstrap below defines a
 * `whytrl` API object (also returned by `require("whytrl")`) plus a
 * `vscode` API shim (v3.6, `require("vscode")`) mapping common VS Code
 * APIs onto the same RPC host so simple VS Code-style extensions run
 * sandboxed; every API call
 * except `commands.registerCommand` is an async RPC message to the host,
 * which routes it to the supplied {@link ExtApiHandler}. Command handlers
 * stay inside the worker and are invoked via `executeCommand` messages.
 *
 * Extension code is only ever evaluated inside the worker — never on the
 * main thread. Errors in extension code (syntax errors, throws in
 * `activate`/command handlers, worker crashes, timeouts) are reported as
 * `{ ok: false, error }` plus a log line; they never crash the editor.
 */

import type { ExtManifest } from "./extManifest";

/**
 * Host-side handler for extension API calls. Receives the calling
 * extension's id, the RPC method name (e.g. "editor.getSelection",
 * "storage.get") and the params object sent by the worker. The resolved
 * value is sent back to the worker; a rejection becomes a rejected promise
 * inside the extension.
 */
export type ExtApiHandler = (
  extId: string,
  method: string,
  params: unknown,
) => Promise<unknown>;

/** An extension ready to activate: its id and its main entry code. */
export interface ActivatableExtension {
  id: string;
  /** Source code of the extension's main entry (manifest `main`/`browser`). */
  main: string;
  /** The parsed manifest, when available (informational for the host). */
  manifest?: ExtManifest;
  /** Package text files (JS/JSON) for relative require() resolution. */
  files?: Record<string, string>;
  /** Entry path inside `files`, when the package shipped its files. */
  entryPath?: string;
  /** Network allowed only with declared capability + user consent. */
  allowNetwork?: boolean;
}

export interface ExtensionHostOptions {
  /** Max time to wait for `activate()` before terminating. Default 8000. */
  activateTimeoutMs?: number;
  /** Max time to wait for a command handler. Default 30000. */
  commandTimeoutMs?: number;
}

type HostResult = { ok: boolean; error?: string };

/** Build an RPC request message (worker -> host). */
export function makeRpcRequest(
  id: number,
  method: string,
  params: unknown,
): object {
  return { type: "rpc", id, method, params: params ?? null };
}

/** True when `data` is a well-formed RPC request message. */
export function isRpcMessage(data: unknown): boolean {
  if (typeof data !== "object" || data === null) return false;
  const msg = data as Record<string, unknown>;
  return (
    msg.type === "rpc" &&
    typeof msg.id === "number" &&
    typeof msg.method === "string" &&
    "params" in msg
  );
}

/**
 * The worker bootstrap source. Exported for tests and inspection.
 *
 * Plain script (no modules): defines the `whytrl` API, a `require` shim
 * that only resolves "whytrl", console forwarding, and the message loop
 * for init / rpc-result / execute / deactivate. It deliberately contains
 * no DOM access — a worker has none.
 */
export function buildWorkerSource(): string {
  return WORKER_BOOTSTRAP;
}

const WORKER_BOOTSTRAP = [
  "'use strict';",
  "// WHYTRL Code extension host worker. Extension code runs here, isolated",
  "// from the editor: no DOM, no Node, editor access only via the whytrl API.",
  "var __extId = null;",
  "var __commands = Object.create(null);",
  "var __rpcSeq = 0;",
  "var __pending = Object.create(null);",
  "var __exports = null;",
  "var __context = null;",
  "",
  "function __post(msg) { self.postMessage(msg); }",
  "",
  "function __errorMessage(err) {",
  "  if (err instanceof Error) return err.message || String(err);",
  "  return String(err);",
  "}",
  "",
  "function __formatArg(arg) {",
  "  if (typeof arg === 'string') return arg;",
  "  if (arg instanceof Error) return arg.stack || arg.message;",
  "  try {",
  "    var text = JSON.stringify(arg);",
  "    return text === undefined ? String(arg) : text;",
  "  } catch (e) { return String(arg); }",
  "}",
  "",
  "['log', 'info', 'warn', 'error'].forEach(function (level) {",
  "  var original = console[level] ? console[level].bind(console) : null;",
  "  console[level] = function () {",
  "    var args = Array.prototype.slice.call(arguments);",
  "    try {",
  "      __post({ type: 'log', level: level, line: args.map(__formatArg).join(' ') });",
  "    } catch (e) { /* logging must never break the extension */ }",
  "    if (original) { try { original.apply(null, args); } catch (e) {} }",
  "  };",
  "});",
  "",
  "if (typeof self.addEventListener === 'function') {",
  "  self.addEventListener('error', function (event) {",
  "    __post({ type: 'log', level: 'error', line: 'Uncaught error: ' + __errorMessage(event && (event.error || event.message)) });",
  "  });",
  "  self.addEventListener('unhandledrejection', function (event) {",
  "    __post({ type: 'log', level: 'error', line: 'Unhandled rejection: ' + __errorMessage(event && event.reason) });",
  "  });",
  "}",
  "",
  "function rpc(method, params) {",
  "  return new Promise(function (resolve, reject) {",
  "    var id = ++__rpcSeq;",
  "    __pending[id] = { resolve: resolve, reject: reject };",
  "    __post({ type: 'rpc', id: id, method: method, params: params === undefined ? null : params });",
  "  });",
  "}",
  "",
  "var whytrl = {",
  "  commands: {",
  "    // Handlers stay in this worker; registration is local, not RPC.",
  "    registerCommand: function (id, handler) {",
  "      if (typeof id !== 'string' || !id) {",
  "        throw new Error('registerCommand: id must be a non-empty string.');",
  "      }",
  "      if (typeof handler !== 'function') {",
  "        throw new Error('registerCommand: handler for \"' + id + '\" must be a function.');",
  "      }",
  "      __commands[id] = handler;",
  "      return {",
  "        dispose: function () {",
  "          if (__commands[id] === handler) delete __commands[id];",
  "        },",
  "      };",
  "    },",
  "  },",
  "  window: {",
  "    showInformationMessage: function (message) {",
  "      return rpc('window.showInformationMessage', { message: String(message) });",
  "    },",
  "    showErrorMessage: function (message) {",
  "      return rpc('window.showErrorMessage', { message: String(message) });",
  "    },",
  "    showInputBox: function (options) {",
  "      return rpc('window.showInputBox', { options: options || {} });",
  "    },",
  "  },",
  "  editor: {",
  "    getSelection: function () { return rpc('editor.getSelection', {}); },",
  "    insertText: function (text) { return rpc('editor.insertText', { text: String(text) }); },",
  "    replaceSelection: function (text) {",
  "      return rpc('editor.replaceSelection', { text: String(text) });",
  "    },",
  "    getActiveFile: function () { return rpc('editor.getActiveFile', {}); },",
  "    getText: function () { return rpc('editor.getText', {}); },",
  "    replaceAll: function (text) { return rpc('editor.replaceAll', { text: String(text) }); },",
  "  },",
  "  workspace: {",
  "    listFiles: function () { return rpc('workspace.listFiles', {}); },",
  "    readFile: function (path) { return rpc('workspace.readFile', { path: String(path) }); },",
  "  },",
  "  views: {",
  "    setContent: function (viewId, content) {",
  "      return rpc('views.setContent', { viewId: String(viewId), content: content });",
  "    },",
  "  },",
  "  statusBar: {",
  "    setItem: function (item) { return rpc('statusBar.setItem', { item: item }); },",
  "    removeItem: function (id) { return rpc('statusBar.removeItem', { id: String(id) }); },",
  "  },",
  "  configuration: {",
  "    get: function (key) { return rpc('configuration.get', { key: String(key) }); },",
  "  },",
  "  output: {",
  "    createChannel: function (name) {",
  "      var channel = String(name);",
  "      return {",
  "        appendLine: function (line) {",
  "          return rpc('output.appendLine', { channel: channel, line: String(line) });",
  "        },",
  "        show: function () { return rpc('output.show', { channel: channel }); },",
  "      };",
  "    },",
  "  },",
  "  storage: {",
  "    get: function (key) { return rpc('storage.get', { key: String(key) }); },",
  "    set: function (key, value) { return rpc('storage.set', { key: String(key), value: value }); },",
  "  },",
  "};",
  "",
"// ---- vscode API shim (v3.6) -------------------------------------------",
"// Maps the common VS Code extension API onto the whytrl RPC host so simple",
"// VS Code-style extensions run sandboxed here. Unsupported APIs throw a",
"// clear error (or log + return a disposable for provider registration)",
"// instead of crashing the editor. This is a compatibility shim, not VS",
"// Code: Node/desktop APIs, native modules, language servers, debuggers",
"// and webviews cannot work in a browser editor.",
"var __files = Object.create(null);",
"var __moduleCache = Object.create(null);",
"var __allowNetwork = false;",
"var __snapshot = null;",
"var __configCache = Object.create(null);",
"var __storageCache = Object.create(null);",
"var __activeEditorListeners = [];",
"var __configListeners = [];",
"var __docListeners = { open: [], close: [], change: [], save: [] };",
"var __statusSeq = 0;",
"",
"function __unsupported(api) {",
"  return new Error(",
"    \"vscode.\" + api + \" is not supported in WHYTRL Code. \" +",
"    \"WHYTRL Code runs extensions in a browser sandbox: Node/desktop APIs, \" +",
"    \"native modules, language servers, debuggers and webviews cannot run here.\"",
"  );",
"}",
"function __logUnsupported(api) {",
"  try {",
"    __post({ type: 'log', level: 'warn', line: \"Unsupported API ignored: vscode.\" + api + \" (not available in WHYTRL Code's browser sandbox).\" });",
"  } catch (e) {}",
"}",
"function __disposable(fn) {",
"  return { dispose: function () { if (fn) { try { fn(); } catch (e) {} } } };",
"}",
"function __event(list) {",
"  return function (listener) {",
"    if (typeof listener === 'function') list.push(listener);",
"    return __disposable(function () {",
"      var i = list.indexOf(listener);",
"      if (i >= 0) list.splice(i, 1);",
"    });",
"  };",
"}",
"function __fire(list, arg) {",
"  list.slice().forEach(function (fn) { try { fn(arg); } catch (e) {} });",
"}",
"",
"// Network gate: no network unless the extension declared the `network`",
"// capability and the user consented (host sets __allowNetwork at init).",
"function __gateNetwork() {",
"  var blocked = function () {",
"    return Promise.reject(new Error(",
"      \"Network access is blocked for this extension. Declare the \\\"network\\\" \" +",
"      \"capability in package.json and get user consent to use the network.\"",
"    ));",
"  };",
"  var __gate = function () { return __allowNetwork ? __origFetch.apply(self, arguments) : blocked(); };",
  "  try { self.fetch = __gate; } catch (e) {}",
  "  try { if (typeof globalThis !== 'undefined') globalThis.fetch = __gate; } catch (e) {}",
"  try {",
"    self.XMLHttpRequest = function () {",
"      if (!__allowNetwork) throw new Error(\"Network access is blocked for this extension (no \\\"network\\\" capability consent).\");",
"      return new __OrigXHR();",
"    };",
"  } catch (e) {}",
"  try {",
"    self.WebSocket = function (url, protocols) {",
"      if (!__allowNetwork) throw new Error(\"Network access is blocked for this extension (no \\\"network\\\" capability consent).\");",
"      return new __OrigWS(url, protocols);",
"    };",
"  } catch (e) {}",
"}",
"var __origFetch = typeof self.fetch === 'function' ? self.fetch : null;",
"var __OrigXHR = typeof self.XMLHttpRequest === 'function' ? self.XMLHttpRequest : null;",
"var __OrigWS = typeof self.WebSocket === 'function' ? self.WebSocket : null;",
"__gateNetwork();",
"",
"function Position(line, character) {",
"  this.line = Math.max(0, line | 0);",
"  this.character = Math.max(0, character | 0);",
"}",
"Position.prototype.isBefore = function (other) {",
"  return this.line < other.line || (this.line === other.line && this.character < other.character);",
"};",
"Position.prototype.isBeforeOrEqual = function (other) { return this.isBefore(other) || this.isEqual(other); };",
"Position.prototype.isAfter = function (other) { return other.isBefore(this); };",
"Position.prototype.isAfterOrEqual = function (other) { return other.isBeforeOrEqual(this); };",
"Position.prototype.isEqual = function (other) { return this.line === other.line && this.character === other.character; };",
"Position.prototype.compareTo = function (other) {",
"  if (this.isBefore(other)) return -1;",
"  if (this.isAfter(other)) return 1;",
"  return 0;",
"};",
"Position.prototype.translate = function (lineDelta, characterDelta) {",
"  if (lineDelta && typeof lineDelta === 'object') {",
"    characterDelta = lineDelta.characterDelta;",
"    lineDelta = lineDelta.lineDelta;",
"  }",
"  return new Position(this.line + (lineDelta || 0), this.character + (characterDelta || 0));",
"};",
"Position.prototype.with = function (line, character) {",
"  if (line && typeof line === 'object') { character = line.character; line = line.line; }",
"  return new Position(line === undefined ? this.line : line, character === undefined ? this.character : character);",
"};",
"",
"function Range(start, end, endLine, endCharacter) {",
"  if (typeof start === 'number') {",
"    this.start = new Position(start, end);",
"    this.end = new Position(endLine, endCharacter);",
"  } else {",
"    this.start = start;",
"    this.end = end;",
"  }",
"  if (this.end.isBefore(this.start)) {",
"    var tmp = this.start; this.start = this.end; this.end = tmp;",
"  }",
"  this.isEmpty = this.start.isEqual(this.end);",
"  this.isSingleLine = this.start.line === this.end.line;",
"}",
"Range.prototype.contains = function (posOrRange) {",
"  if (posOrRange instanceof Range) {",
"    return this.contains(posOrRange.start) && this.contains(posOrRange.end);",
"  }",
"  return !posOrRange.isBefore(this.start) && !this.end.isBefore(posOrRange);",
"};",
"Range.prototype.intersection = function (other) {",
"  var start = this.start.isAfter(other.start) ? this.start : other.start;",
"  var end = this.end.isBefore(other.end) ? this.end : other.end;",
"  if (end.isBefore(start)) return undefined;",
"  return new Range(start, end);",
"};",
"Range.prototype.union = function (other) {",
"  var start = this.start.isBefore(other.start) ? this.start : other.start;",
"  var end = this.end.isAfter(other.end) ? this.end : other.end;",
"  return new Range(start, end);",
"};",
"Range.prototype.with = function (start, end) {",
"  return new Range(start || this.start, end || this.end);",
"};",
"",
"function Selection(anchor, active, activeLine, activeCharacter) {",
"  if (typeof anchor === 'number') {",
"    Range.call(this, anchor, active, activeLine, activeCharacter);",
"    this.anchor = new Position(anchor, active);",
"    this.active = new Position(activeLine, activeCharacter);",
"  } else {",
"    Range.call(this, anchor, active);",
"    this.anchor = anchor;",
"    this.active = active;",
"  }",
"  this.isReversed = this.active.isBefore(this.anchor);",
"}",
"Selection.prototype = Object.create(Range.prototype);",
"Selection.prototype.constructor = Selection;",
"",
"function Uri(scheme, authority, path, query, fragment) {",
"  this.scheme = scheme || 'file';",
"  this.authority = authority || '';",
"  this.path = path || '';",
"  this.query = query || '';",
"  this.fragment = fragment || '';",
"  this.fsPath = this.path;",
"}",
"Uri.file = function (path) {",
"  var p = String(path);",
"  if (p.charAt(0) !== '/') p = '/' + p;",
"  return new Uri('file', '', p, '', '');",
"};",
"Uri.parse = function (value) {",
"  var m = String(value).match(/^([a-zA-Z][a-zA-Z0-9+.-]*):(\\/\\/([^/?#]*))?([^?#]*)(\\?([^#]*))?(#(.*))?$/);",
"  if (!m) throw new Error('Invalid URI: ' + value);",
"  return new Uri(m[1], m[3] || '', m[4] || '', m[6] || '', m[8] || '');",
"};",
"Uri.joinPath = function (base) {",
"  var parts = [base.path];",
"  for (var i = 1; i < arguments.length; i++) parts.push(String(arguments[i]));",
"  var joined = parts.join('/').replace(/\\/{2,}/g, '/');",
"  return new Uri(base.scheme, base.authority, joined, '', '');",
"};",
"Uri.prototype.toString = function () {",
"  var out = this.scheme + ':';",
"  if (this.authority) out += '//' + this.authority;",
"  out += this.path;",
"  if (this.query) out += '?' + this.query;",
"  if (this.fragment) out += '#' + this.fragment;",
"  return out;",
"};",
"Uri.prototype.with = function (change) {",
"  change = change || {};",
"  return new Uri(",
"    change.scheme !== undefined ? change.scheme : this.scheme,",
"    change.authority !== undefined ? change.authority : this.authority,",
"    change.path !== undefined ? change.path : this.path,",
"    change.query !== undefined ? change.query : this.query,",
"    change.fragment !== undefined ? change.fragment : this.fragment",
"  );",
"};",
"Uri.prototype.toJSON = function () {",
"  return { scheme: this.scheme, authority: this.authority, path: this.path, query: this.query, fragment: this.fragment, fsPath: this.fsPath };",
"};",
"",
"function Disposable(fn) { this.__fn = fn; }",
"Disposable.prototype.dispose = function () { if (this.__fn) { var f = this.__fn; this.__fn = null; f(); } };",
"Disposable.from = function () {",
"  var items = Array.prototype.slice.call(arguments);",
"  return new Disposable(function () {",
"    items.forEach(function (d) { try { d.dispose(); } catch (e) {} });",
"  });",
"};",
"",
"function EventEmitter() { this.__listeners = []; var self2 = this; this.event = __event(this.__listeners); this.__self = self2; }",
"EventEmitter.prototype.fire = function (data) { __fire(this.__listeners, data); };",
"EventEmitter.prototype.dispose = function () { this.__listeners = []; };",
"",
"function CancellationTokenSource() {",
"  this.token = {",
"    isCancellationRequested: false,",
"    onCancellationRequested: function () { return __disposable(null); },",
"  };",
"}",
"CancellationTokenSource.prototype.cancel = function () { this.token.isCancellationRequested = true; };",
"CancellationTokenSource.prototype.dispose = function () {};",
"",
"function MarkdownString(value) { this.value = value || ''; this.isTrusted = false; this.supportThemeIcons = false; }",
"MarkdownString.prototype.appendText = function (v) { this.value += String(v); return this; };",
"MarkdownString.prototype.appendMarkdown = function (v) { this.value += String(v); return this; };",
"MarkdownString.prototype.appendCodeblock = function (v, lang) {",
"  this.value += '\\n```' + (lang || '') + '\\n' + String(v) + '\\n```\\n';",
"  return this;",
"};",
"",
"function SnippetString(value) { this.value = value || ''; }",
"SnippetString.prototype.appendText = function (v) { this.value += String(v); return this; };",
"SnippetString.prototype.appendPlaceholder = function (v) { this.value += '${1:' + String(v) + '}'; return this; };",
"SnippetString.prototype.appendTabstop = function (n) { this.value += '$' + (n || 0); return this; };",
"",
"function ThemeIcon(id) { this.id = id; }",
"ThemeIcon.File = new ThemeIcon('file');",
"ThemeIcon.Folder = new ThemeIcon('folder');",
"function ThemeColor(id) { this.id = id; }",
"function RelativePattern(base, pattern) {",
"  this.baseUri = base && base.uri ? base.uri : base;",
"  this.base = this.baseUri && this.baseUri.fsPath ? this.baseUri.fsPath : String(base || '');",
"  this.pattern = pattern;",
"}",
"",
"function __offsetAt(text, position) {",
"  var lines = String(text).split('\\n');",
"  var line = Math.min(position.line, lines.length - 1);",
"  var offset = 0;",
"  for (var i = 0; i < line; i++) offset += lines[i].length + 1;",
"  return offset + Math.min(position.character, lines[line].length);",
"}",
"function __positionAt(text, offset) {",
"  var upto = String(text).slice(0, Math.max(0, offset));",
"  var lines = upto.split('\\n');",
"  return new Position(lines.length - 1, lines[lines.length - 1].length);",
"}",
"",
"function __makeDocument(doc) {",
"  var text = doc && typeof doc.text === 'string' ? doc.text : '';",
"  var path = doc && doc.path ? String(doc.path) : '';",
"  var lines = text.split('\\n');",
"  return {",
"    uri: Uri.file('/' + path.replace(/^\\//, '')),",
"    fileName: path,",
"    languageId: doc && doc.languageId ? String(doc.languageId) : 'plaintext',",
"    version: 1,",
"    isDirty: false,",
"    isUntitled: false,",
"    isClosed: false,",
"    eol: 1,",
"    lineCount: lines.length,",
"    getText: function (range) {",
"      if (!range) return text;",
"      return text.slice(__offsetAt(text, range.start), __offsetAt(text, range.end));",
"    },",
"    lineAt: function (lineOrPos) {",
"      var n = typeof lineOrPos === 'number' ? lineOrPos : lineOrPos.line;",
"      n = Math.max(0, Math.min(n, lines.length - 1));",
"      var lineText = lines[n];",
"      var firstNonWs = lineText.search(/\\S/);",
"      return {",
"        lineNumber: n,",
"        text: lineText,",
"        range: new Range(new Position(n, 0), new Position(n, lineText.length)),",
"        rangeIncludingLineBreak: new Range(new Position(n, 0), new Position(n, lineText.length + 1)),",
"        firstNonWhitespaceCharacterIndex: firstNonWs === -1 ? lineText.length : firstNonWs,",
"        isEmptyOrWhitespace: lineText.trim() === '',",
"      };",
"    },",
"    offsetAt: function (position) { return __offsetAt(text, position); },",
"    positionAt: function (offset) { return __positionAt(text, offset); },",
"    getWordRangeAtPosition: function (position) {",
"      var lineText = lines[Math.min(position.line, lines.length - 1)] || '';",
"      var isWord = function (ch) { return /[A-Za-z0-9_$]/.test(ch || ''); };",
"      var start = position.character;",
"      var end = position.character;",
"      while (start > 0 && isWord(lineText[start - 1])) start--;",
"      while (end < lineText.length && isWord(lineText[end])) end++;",
"      if (start === end) return undefined;",
"      return new Range(new Position(position.line, start), new Position(position.line, end));",
"    },",
"    save: function () { return Promise.resolve(true); },",
"  };",
"}",
"",
"function __makeEditor() {",
"  var snap = __snapshot;",
"  if (!snap || !snap.active) return undefined;",
"  var document = __makeDocument(snap.active);",
"  var selStart = typeof snap.selectionStart === 'number' ? snap.selectionStart : 0;",
"  var selEnd = typeof snap.selectionEnd === 'number' ? snap.selectionEnd : selStart;",
"  var selection = new Selection(",
"    __positionAt(document.getText(), selStart),",
"    __positionAt(document.getText(), selEnd)",
"  );",
"  var editor = {",
"    document: document,",
"    selection: selection,",
"    selections: [selection],",
"    visibleRanges: [new Range(new Position(0, 0), document.positionAt(document.getText().length))],",
"    options: { tabSize: 2, insertSpaces: true },",
"    viewColumn: 1,",
"    edit: function (callback) {",
"      var ops = [];",
"      var builder = {",
"        insert: function (position, text) {",
"          var off = __offsetAt(document.getText(), position);",
"          ops.push({ start: off, end: off, text: String(text) });",
"        },",
"        replace: function (rangeOrSelection, text) {",
"          ops.push({",
"            start: __offsetAt(document.getText(), rangeOrSelection.start),",
"            end: __offsetAt(document.getText(), rangeOrSelection.end),",
"            text: String(text),",
"          });",
"        },",
"        delete: function (range) {",
"          ops.push({",
"            start: __offsetAt(document.getText(), range.start),",
"            end: __offsetAt(document.getText(), range.end),",
"            text: '',",
"          });",
"        },",
"        setEndOfLine: function () {},",
"      };",
"      try { callback(builder); } catch (err) { return Promise.reject(err); }",
"      if (ops.length === 0) return Promise.resolve(true);",
"      return rpc('editor.applyEdits', { path: document.fileName, ops: ops })",
"        .then(function () { return true; });",
"    },",
"    insertSnippet: function (snippet, location) {",
"      var text = snippet && snippet.value !== undefined ? String(snippet.value) : String(snippet);",
"      text = text.replace(/\\$\\{\\d+:([^}]*)\\}/g, '$1').replace(/\\$\\d+/g, '');",
"      var pos = location && location.start ? location.start : selection.active;",
"      return editor.edit(function (b) { b.insert(pos, text); });",
"    },",
"    setDecorations: function () { __logUnsupported('window.activeTextEditor.setDecorations'); },",
"    revealRange: function () {},",
"    show: function () {},",
"    hide: function () {},",
"  };",
"  return editor;",
"}",
"",
"function __messageItems(args) {",
"  var items = [];",
"  for (var i = 1; i < args.length; i++) {",
"    var item = args[i];",
"    if (typeof item === 'string') items.push(item);",
"    else if (item && typeof item.title === 'string') items.push(item.title);",
"  }",
"  return items;",
"}",
"function __showMessage(level, args) {",
"  var message = String(args[0] === undefined ? '' : args[0]);",
"  var items = __messageItems(args);",
"  return rpc('window.showMessage', { level: level, message: message, items: items })",
"    .then(function (picked) {",
"      if (picked === null || picked === undefined) return undefined;",
"      for (var i = 1; i < args.length; i++) {",
"        var item = args[i];",
"        if (item === picked) return item;",
"        if (item && item.title === picked) return item;",
"      }",
"      return picked;",
"    });",
"}",
"",
"function __configuration(section) {",
"  var prefix = section ? String(section).replace(/\\.$/, '') + '.' : '';",
"  function lookup(key) {",
"    var full = prefix + String(key);",
"    if (full in __configCache) return __configCache[full];",
"    if (String(key) in __configCache) return __configCache[String(key)];",
"    return undefined;",
"  }",
"  return {",
"    get: function (key, defaultValue) {",
"      var value = lookup(key);",
"      return value === undefined ? defaultValue : value;",
"    },",
"    has: function (key) { return lookup(key) !== undefined; },",
"    inspect: function (key) {",
"      var value = lookup(key);",
"      return { key: prefix + String(key), defaultValue: value, globalValue: value, workspaceValue: value };",
"    },",
"    update: function (key, value) {",
"      var full = prefix + String(key);",
"      __configCache[full] = value;",
"      return rpc('configuration.set', { key: full, value: value === undefined ? null : value })",
"        .then(function () { return undefined; });",
"    },",
"  };",
"}",
"",
"function __outputChannel(name) {",
"  var channel = String(name || 'Extension');",
"  var write = function (line) {",
"    return rpc('output.appendLine', { channel: channel, line: String(line) });",
"  };",
"  return {",
"    name: channel,",
"    append: function (value) { return write(value); },",
"    appendLine: function (value) { return write(value); },",
"    replace: function (value) { return write(value); },",
"    clear: function () {},",
"    show: function () { return rpc('output.show', { channel: channel }); },",
"    hide: function () {},",
"    dispose: function () {},",
"  };",
"}",
"",
"function __statusBarItem(alignment, priority) {",
"  var id = 'vscode-item-' + (++__statusSeq);",
"  var item = {",
"    id: id,",
"    alignment: alignment,",
"    priority: priority,",
"    text: '',",
"    tooltip: undefined,",
"    command: undefined,",
"    name: undefined,",
"    color: undefined,",
"    backgroundColor: undefined,",
"    show: function () {",
"      return rpc('statusBar.setItem', {",
"        item: {",
"          id: id,",
"          text: String(item.text || ''),",
"          tooltip: item.tooltip ? String(item.tooltip) : undefined,",
"          command: typeof item.command === 'string' ? item.command : undefined,",
"        },",
"      });",
"    },",
"    hide: function () { return rpc('statusBar.removeItem', { id: id }); },",
"    dispose: function () { return rpc('statusBar.removeItem', { id: id }); },",
"  };",
"  return item;",
"}",
"",
"function __providerStub(api) {",
"  return function () {",
"    __logUnsupported(api);",
"    return __disposable(null);",
"  };",
"}",
"",
"var vscode = {",
"  version: '1.90.0',",
"  Position: Position,",
"  Range: Range,",
"  Selection: Selection,",
"  Uri: Uri,",
"  Disposable: Disposable,",
"  EventEmitter: EventEmitter,",
"  CancellationTokenSource: CancellationTokenSource,",
"  MarkdownString: MarkdownString,",
"  SnippetString: SnippetString,",
"  ThemeIcon: ThemeIcon,",
"  ThemeColor: ThemeColor,",
"  RelativePattern: RelativePattern,",
"  StatusBarAlignment: { Left: 1, Right: 2 },",
"  ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },",
"  ViewColumn: { Active: -1, Beside: -2, One: 1, Two: 2, Three: 3 },",
"  EndOfLine: { LF: 1, CRLF: 2 },",
"  FileType: { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 },",
"  ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },",
"  ExtensionMode: { Production: 1, Development: 2, Test: 3 },",
"  UIKind: { Desktop: 1, Web: 2 },",
"  window: {",
"    showInformationMessage: function () { return __showMessage('info', arguments); },",
"    showWarningMessage: function () { return __showMessage('warning', arguments); },",
"    showErrorMessage: function () { return __showMessage('error', arguments); },",
"    showInputBox: function (options) {",
"      return rpc('window.showInputBox', { options: options || {} })",
"        .then(function (v) { return v === null ? undefined : v; });",
"    },",
"    showQuickPick: function (items, options) {",
"      var list = (items || []).map(function (item) {",
"        return typeof item === 'string' ? { label: item } : item;",
"      });",
"      return rpc('window.showQuickPick', {",
"        items: list.map(function (i) {",
"          return { label: String(i.label), description: i.description, detail: i.detail };",
"        }),",
"        options: options || {},",
"      }).then(function (index) {",
"        if (index === null || index === undefined || index < 0) return undefined;",
"        return list[index];",
"      });",
"    },",
"    showOpenDialog: function () { return Promise.reject(__unsupported('window.showOpenDialog')); },",
"    showSaveDialog: function () { return Promise.reject(__unsupported('window.showSaveDialog')); },",
"    createOutputChannel: function (name) { return __outputChannel(name); },",
"    createStatusBarItem: function (alignment, priority) {",
"      if (alignment && typeof alignment === 'object') {",
"        return __statusBarItem(alignment.alignment, alignment.priority);",
"      }",
"      return __statusBarItem(alignment, priority);",
"    },",
"    setStatusBarMessage: function (text) {",
"      var item = __statusBarItem(1, 0);",
"      item.text = String(text);",
"      item.show();",
"      return __disposable(function () { item.dispose(); });",
"    },",
"    showTextDocument: function (docOrUri) {",
"      var path = '';",
"      if (typeof docOrUri === 'string') path = docOrUri;",
"      else if (docOrUri && docOrUri.fileName) path = docOrUri.fileName;",
"      else if (docOrUri && docOrUri.fsPath) path = docOrUri.fsPath.replace(/^\\//, '');",
"      else if (docOrUri && docOrUri.path) path = String(docOrUri.path).replace(/^\\//, '');",
"      return rpc('editor.openFile', { path: path }).then(function () { return __makeEditor(); });",
"    },",
"    withProgress: function (options, task) {",
"      var progress = { report: function () {} };",
"      var token = { isCancellationRequested: false, onCancellationRequested: function () { return __disposable(null); } };",
"      return Promise.resolve().then(function () { return task(progress, token); });",
"    },",
"    onDidChangeActiveTextEditor: __event(__activeEditorListeners),",
"    onDidChangeTextEditorSelection: function () { __logUnsupported('window.onDidChangeTextEditorSelection'); return __disposable(null); },",
"    registerTreeDataProvider: __providerStub('window.registerTreeDataProvider'),",
"    createTreeView: function () { __logUnsupported('window.createTreeView'); return { dispose: function () {}, onDidChangeSelection: __event([]), reveal: function () { return Promise.resolve(); } }; },",
"    createWebviewPanel: function () { throw __unsupported('window.createWebviewPanel'); },",
"    registerWebviewViewProvider: __providerStub('window.registerWebviewViewProvider'),",
"    createTerminal: function () { throw __unsupported('window.createTerminal'); },",
"    registerUriHandler: __providerStub('window.registerUriHandler'),",
"    registerCustomEditorProvider: __providerStub('window.registerCustomEditorProvider'),",
"  },",
"  commands: {",
"    registerCommand: function (id, handler) { return whytrl.commands.registerCommand(id, handler); },",
"    registerTextEditorCommand: function (id, handler) {",
"      return whytrl.commands.registerCommand(id, function () {",
"        var editor = __makeEditor();",
"        var args = [editor, editor ? {",
"          insert: function () {}, replace: function () {}, delete: function () {}, setEndOfLine: function () {},",
"        } : null].concat(Array.prototype.slice.call(arguments));",
"        return handler.apply(null, args);",
"      });",
"    },",
"    executeCommand: function (id) {",
"      var args = Array.prototype.slice.call(arguments, 1);",
"      if (__commands[id]) {",
"        return Promise.resolve().then(function () { return __commands[id].apply(null, args); });",
"      }",
"      return rpc('commands.execute', { command: String(id), args: args });",
"    },",
"    getCommands: function () {",
"      return rpc('commands.list', {}).then(function (ids) {",
"        var all = Object.keys(__commands);",
"        (ids || []).forEach(function (id) { if (all.indexOf(id) === -1) all.push(id); });",
"        return all;",
"      });",
"    },",
"  },",
"  workspace: {",
"    getConfiguration: function (section) { return __configuration(section); },",
"    onDidChangeConfiguration: __event(__configListeners),",
"    onDidOpenTextDocument: __event(__docListeners.open),",
"    onDidCloseTextDocument: __event(__docListeners.close),",
"    onDidChangeTextDocument: __event(__docListeners.change),",
"    onDidSaveTextDocument: __event(__docListeners.save),",
"    onDidCreateFiles: function () { __logUnsupported('workspace.onDidCreateFiles'); return __disposable(null); },",
"    onDidDeleteFiles: function () { __logUnsupported('workspace.onDidDeleteFiles'); return __disposable(null); },",
"    onDidRenameFiles: function () { __logUnsupported('workspace.onDidRenameFiles'); return __disposable(null); },",
"    createFileSystemWatcher: function () {",
"      __logUnsupported('workspace.createFileSystemWatcher');",
"      return {",
"        onDidCreate: __event([]), onDidChange: __event([]), onDidDelete: __event([]),",
"        ignoreCreateEvents: false, ignoreChangeEvents: false, ignoreDeleteEvents: false,",
"        dispose: function () {},",
"      };",
"    },",
"    findFiles: function (include) {",
"      var pattern = include && include.pattern ? include.pattern : String(include || '**/*');",
"      return rpc('workspace.listFiles', {}).then(function (files) {",
"        var suffix = pattern.replace(/^\\*\\*\\//, '').replace(/^\\*/, '');",
"        return (files || [])",
"          .filter(function (f) { return suffix === '' || f.endsWith(suffix) || f.indexOf(suffix) !== -1; })",
"          .map(function (f) { return Uri.file('/' + f); });",
"      });",
"    },",
"    openTextDocument: function (uriOrPath) {",
"      var path = '';",
"      if (typeof uriOrPath === 'string') path = uriOrPath;",
"      else if (uriOrPath && uriOrPath.fsPath) path = uriOrPath.fsPath.replace(/^\\//, '');",
"      else if (uriOrPath && uriOrPath.path) path = String(uriOrPath.path).replace(/^\\//, '');",
"      if (uriOrPath && typeof uriOrPath === 'object' && uriOrPath.language) {",
"        return Promise.resolve(__makeDocument({",
"          path: 'untitled', languageId: uriOrPath.language, text: uriOrPath.content || '',",
"        }));",
"      }",
"      return rpc('workspace.readFile', { path: path }).then(function (text) {",
"        if (text === null || text === undefined) throw new Error('File not found in workspace: ' + path);",
"        var ext = path.split('.').pop() || '';",
"        return __makeDocument({ path: path, languageId: ext, text: String(text) });",
"      });",
"    },",
"    asRelativePath: function (pathOrUri) {",
"      if (typeof pathOrUri === 'string') return pathOrUri.replace(/^\\//, '');",
"      if (pathOrUri && pathOrUri.fsPath) return pathOrUri.fsPath.replace(/^\\//, '');",
"      return String(pathOrUri || '');",
"    },",
"    getWorkspaceFolder: function () {",
"      return { uri: Uri.file('/'), name: 'workspace', index: 0 };",
"    },",
"    fs: {",
"      readFile: function (uri) {",
"        var path = uri && uri.fsPath ? uri.fsPath.replace(/^\\//, '') : String(uri || '');",
"        return rpc('workspace.readFile', { path: path }).then(function (text) {",
"          if (text === null || text === undefined) throw new Error('File not found in workspace: ' + path);",
"          return new TextEncoder().encode(String(text));",
"        });",
"      },",
"      stat: function (uri) {",
"        var path = uri && uri.fsPath ? uri.fsPath.replace(/^\\//, '') : String(uri || '');",
"        return rpc('workspace.readFile', { path: path }).then(function (text) {",
"          if (text === null || text === undefined) throw new Error('File not found in workspace: ' + path);",
"          return { type: 1, ctime: 0, mtime: 0, size: String(text).length };",
"        });",
"      },",
"      writeFile: function () { return Promise.reject(__unsupported('workspace.fs.writeFile')); },",
"      delete: function () { return Promise.reject(__unsupported('workspace.fs.delete')); },",
"      rename: function () { return Promise.reject(__unsupported('workspace.fs.rename')); },",
"      createDirectory: function () { return Promise.reject(__unsupported('workspace.fs.createDirectory')); },",
"      readDirectory: function () {",
"        return rpc('workspace.listFiles', {}).then(function (files) {",
"          return (files || []).map(function (f) { return [f, 1]; });",
"        });",
"      },",
"    },",
"    registerTextDocumentContentProvider: __providerStub('workspace.registerTextDocumentContentProvider'),",
"    registerFileSystemProvider: __providerStub('workspace.registerFileSystemProvider'),",
"    registerTaskProvider: __providerStub('workspace.registerTaskProvider'),",
"  },",
"  languages: {",
"    registerCompletionItemProvider: __providerStub('languages.registerCompletionItemProvider'),",
"    registerHoverProvider: __providerStub('languages.registerHoverProvider'),",
"    registerDefinitionProvider: __providerStub('languages.registerDefinitionProvider'),",
"    registerReferenceProvider: __providerStub('languages.registerReferenceProvider'),",
"    registerDocumentFormattingEditProvider: __providerStub('languages.registerDocumentFormattingEditProvider'),",
"    registerCodeActionsProvider: __providerStub('languages.registerCodeActionsProvider'),",
"    registerDocumentSymbolProvider: __providerStub('languages.registerDocumentSymbolProvider'),",
"    createDiagnosticCollection: function () {",
"      __logUnsupported('languages.createDiagnosticCollection');",
"      return { set: function () {}, delete: function () {}, clear: function () {}, dispose: function () {}, name: 'diagnostics' };",
"    },",
"    getLanguages: function () { return Promise.resolve(['javascript', 'typescript', 'python', 'html', 'css', 'json', 'markdown', 'cpp']); },",
"    setTextDocumentLanguage: function () { return Promise.reject(__unsupported('languages.setTextDocumentLanguage')); },",
"  },",
"  env: {",
"    appName: 'WHYTRL Code',",
"    appHost: 'web',",
"    uriScheme: 'whytrl-code',",
"    uiKind: 2,",
"    clipboard: {",
"      readText: function () { return rpc('env.clipboardRead', {}).then(function (v) { return v || ''; }); },",
"      writeText: function (text) { return rpc('env.clipboardWrite', { text: String(text) }).then(function () { return undefined; }); },",
"    },",
"    openExternal: function (uri) {",
"      return rpc('env.openExternal', { uri: String(uri && uri.toString ? uri.toString() : uri) })",
"        .then(function () { return true; });",
"    },",
"    asExternalUri: function (uri) { return Promise.resolve(uri); },",
"  },",
"  extensions: {",
"    getExtension: function (id) {",
"      if (String(id).toLowerCase() === String(__extId || '').toLowerCase()) {",
"        return { id: __extId, isActive: true, extensionUri: Uri.file('/extensions/' + __extId), exports: __exports || {} };",
"      }",
"      return undefined;",
"    },",
"  },",
"  debug: {",
"    registerDebugConfigurationProvider: __providerStub('debug.registerDebugConfigurationProvider'),",
"    startDebugging: function () { return Promise.reject(__unsupported('debug.startDebugging')); },",
"  },",
"  tasks: {",
"    registerTaskProvider: __providerStub('tasks.registerTaskProvider'),",
"    executeTask: function () { return Promise.reject(__unsupported('tasks.executeTask')); },",
"  },",
"  scm: {",
"    createSourceControl: function () { throw __unsupported('scm.createSourceControl'); },",
"  },",
"  authentication: {",
"    getSession: function () { return Promise.reject(__unsupported('authentication.getSession')); },",
"    registerAuthenticationProvider: __providerStub('authentication.registerAuthenticationProvider'),",
"  },",
"  notebooks: {",
"    registerNotebookSerializer: __providerStub('notebooks.registerNotebookSerializer'),",
"  },",
"  tests: {",
"    createTestController: function () { throw __unsupported('tests.createTestController'); },",
"  },",
"  chat: {",
"    createChatParticipant: function () { throw __unsupported('chat.createChatParticipant'); },",
"  },",
"  lm: {",
"    selectChatModels: function () { return Promise.reject(__unsupported('lm.selectChatModels')); },",
"  },",
"};",
"Object.defineProperty(vscode.window, 'activeTextEditor', {",
"  enumerable: true,",
"  get: function () { return __makeEditor(); },",
"});",
"Object.defineProperty(vscode.window, 'visibleTextEditors', {",
"  enumerable: true,",
"  get: function () { var e = __makeEditor(); return e ? [e] : []; },",
"});",
"Object.defineProperty(vscode.window, 'terminals', {",
"  enumerable: true,",
"  get: function () { return []; },",
"});",
"Object.defineProperty(vscode.workspace, 'workspaceFolders', {",
"  enumerable: true,",
"  get: function () { return [{ uri: Uri.file('/'), name: 'workspace', index: 0 }]; },",
"});",
"Object.defineProperty(vscode.workspace, 'textDocuments', {",
"  enumerable: true,",
"  get: function () {",
"    var docs = (__snapshot && __snapshot.documents) || [];",
"    return docs.map(__makeDocument);",
"  },",
"});",
"Object.defineProperty(vscode.workspace, 'name', { enumerable: true, get: function () { return 'workspace'; } });",
"Object.defineProperty(vscode.env, 'language', {",
"  enumerable: true,",
"  get: function () { return (__snapshot && __snapshot.language) || 'en'; },",
"});",
"Object.defineProperty(vscode.extensions, 'all', {",
"  enumerable: true,",
"  get: function () {",
"    return __extId ? [{ id: __extId, isActive: true, extensionUri: Uri.file('/extensions/' + __extId) }] : [];",
"  },",
"});",
"self.vscode = vscode;",
"if (typeof globalThis !== 'undefined') globalThis.vscode = vscode;",
"",
"// Relative CommonJS loader over package files shipped with the extension.",
"function __resolveModule(fromDir, spec) {",
"  var parts = (fromDir ? fromDir.split('/') : []).concat(spec.split('/'));",
"  var out = [];",
"  parts.forEach(function (part) {",
"    if (part === '' || part === '.') return;",
"    if (part === '..') out.pop();",
"    else out.push(part);",
"  });",
"  var base = out.join('/');",
"  var candidates = [base, base + '.js', base + '.json', base + '/index.js'];",
"  for (var i = 0; i < candidates.length; i++) {",
"    if (candidates[i] in __files) return candidates[i];",
"  }",
"  return null;",
"}",
"function __loadModule(path) {",
"  if (__moduleCache[path]) return __moduleCache[path].exports;",
"  var code = __files[path];",
"  if (code === undefined) throw new Error('Cannot find module \"' + path + '\" in extension package.');",
"  var moduleShim = { exports: {} };",
"  __moduleCache[path] = moduleShim;",
"  if (path.endsWith('.json')) {",
"    moduleShim.exports = JSON.parse(code);",
"    return moduleShim.exports;",
"  }",
"  var dir = path.indexOf('/') === -1 ? '' : path.slice(0, path.lastIndexOf('/'));",
"  var localRequire = function (name) { return __requireFrom(dir, name); };",
"  var factory = new Function(",
"    'module', 'exports', 'require', '__filename', '__dirname', String(code)",
"  );",
"  factory(moduleShim, moduleShim.exports, localRequire, '/' + path, '/' + dir);",
"  return moduleShim.exports;",
"}",
"function __requireFrom(dir, name) {",
"  if (name === 'vscode') return vscode;",
"  if (name === 'whytrl') return whytrl;",
"  if (name.charAt(0) === '.' || name.charAt(0) === '/') {",
"    var resolved = __resolveModule(dir, name.replace(/^\\//, ''));",
"    if (!resolved) {",
"      throw new Error('Cannot find module \"' + name + '\" in the extension package. Bundle dependencies into the package files.');",
"    }",
"    return __loadModule(resolved);",
"  }",
"  var bare = name.replace(/^node:/, '').split('/')[0];",
"  var nodeBuiltins = ['fs','path','os','child_process','net','http','https','crypto','util','stream','events','buffer','url','zlib','worker_threads','vm','assert','querystring','readline','tty','dns','tls','module','process','timers','string_decoder','punycode','constants','domain','cluster','dgram','inspector','perf_hooks','v8','wasi','async_hooks','diagnostics_channel','trace_events','http2','repl','sys'];",
"  if (nodeBuiltins.indexOf(bare) !== -1) {",
"    throw new Error(",
"      'Node.js module \"' + name + '\" is not available in WHYTRL Code. ' +",
"      'Extensions run in a browser Web Worker sandbox with no Node/desktop APIs; ' +",
"      'use the vscode/whytrl API instead.'",
"    );",
"  }",
"  var inNodeModules = __resolveModule('', 'node_modules/' + name);",
"  if (inNodeModules) return __loadModule(inNodeModules);",
"  throw new Error(",
"    'Cannot find module \"' + name + '\". WHYTRL Code extensions can require(\"vscode\"), ' +",
"    'require(\"whytrl\"), or files bundled in the extension package.'",
"  );",
"}",
  "",
  "// Bare `whytrl` in extension code resolves to this worker global, so",
  "// both `whytrl.window...` and `const whytrl = require('whytrl')` work.",
  "self.whytrl = whytrl;",
  "if (typeof globalThis !== 'undefined') globalThis.whytrl = whytrl;",
  "",
  "function __require(name) { return __requireFrom('', name); }",
  "",
  "function __init(msg) {",
  "  __extId = msg.extId;",
  "  __files = msg.files || Object.create(null);",
  "  __allowNetwork = msg.allowNetwork === true;",
  "  var moduleShim = { exports: {} };",
  "  __context = {",
  "    extensionId: msg.extId,",
  "    extensionUri: Uri.file('/extensions/' + msg.extId),",
  "    extensionPath: '/extensions/' + msg.extId,",
  "    extensionMode: 1,",
  "    subscriptions: [],",
  "    asAbsolutePath: function (rel) { return '/extensions/' + __extId + '/' + String(rel).replace(/^\\//, ''); },",
  "    globalState: {",
  "      get: function (key, def) { return key in __storageCache ? __storageCache[key] : def; },",
  "      update: function (key, value) { __storageCache[key] = value; return rpc('storage.set', { key: String(key), value: value === undefined ? null : value }).then(function () { return undefined; }); },",
  "      keys: function () { return Object.keys(__storageCache); },",
  "      setKeysForSync: function () {},",
  "    },",
  "    workspaceState: {",
  "      get: function (key, def) { return key in __storageCache ? __storageCache[key] : def; },",
  "      update: function (key, value) { __storageCache[key] = value; return rpc('storage.set', { key: String(key), value: value === undefined ? null : value }).then(function () { return undefined; }); },",
  "      keys: function () { return Object.keys(__storageCache); },",
  "    },",
  "    secrets: {",
  "      get: function (key) { return rpc('storage.get', { key: 'secret:' + String(key) }).then(function (v) { return v === null ? undefined : v; }); },",
  "      store: function (key, value) { return rpc('storage.set', { key: 'secret:' + String(key), value: String(value) }).then(function () { return undefined; }); },",
  "      delete: function (key) { return rpc('storage.set', { key: 'secret:' + String(key), value: null }).then(function () { return undefined; }); },",
  "      onDidChange: function () { return __disposable(null); },",
  "    },",
  "    storage: {",
  "      get: function (key) { return rpc('storage.get', { key: String(key) }); },",
  "      set: function (key, value) {",
  "        return rpc('storage.set', { key: String(key), value: value });",
  "      },",
  "    },",
  "  };",
  "  Promise.all([",
  "    rpc('editor.snapshot', {}).catch(function () { return null; }),",
  "    rpc('configuration.all', {}).catch(function () { return {}; }),",
  "    rpc('storage.all', {}).catch(function () { return {}; }),",
  "  ])",
  "    .then(function (results) {",
  "      __snapshot = results[0] || null;",
  "      __configCache = results[1] || Object.create(null);",
  "      __storageCache = results[2] || Object.create(null);",
  "      if (msg.entryPath && msg.entryPath in __files) {",
  "        __exports = __loadModule(msg.entryPath) || {};",
  "      } else {",
  "        var factory = new Function('module', 'exports', 'require', '__filename', '__dirname', String(msg.code || ''));",
  "        factory(moduleShim, moduleShim.exports, __require, '/extension.js', '/');",
  "        __exports = moduleShim.exports || {};",
  "      }",
  "      if (typeof __exports.activate === 'function') {",
  "        return __exports.activate(__context);",
  "      }",
  "      return undefined;",
  "    })",
  "    .then(function () { __post({ type: 'activated' }); })",
  "    .catch(function (err) {",
  "      __post({ type: 'activate-error', error: __errorMessage(err) });",
  "    });",
  "}",
  "",
  "function __execute(msg) {",
  "  var handler = __commands[msg.command];",
  "  if (typeof handler !== 'function') {",
  "    __post({",
  "      type: 'execute-result',",
  "      id: msg.id,",
  "      ok: false,",
  "      error: 'Command \"' + msg.command + '\" is not registered by extension \"' + __extId + '\".',",
  "    });",
  "    return;",
  "  }",
  "  Promise.resolve()",
  "    .then(function () { return handler.apply(null, Array.isArray(msg.args) ? msg.args : [msg.args]); })",
  "    .then(function () { __post({ type: 'execute-result', id: msg.id, ok: true }); })",
  "    .catch(function (err) {",
  "      __post({ type: 'execute-result', id: msg.id, ok: false, error: __errorMessage(err) });",
  "    });",
  "}",
  "",
  "function __deactivate() {",
  "  var done = function () { __post({ type: 'deactivated' }); };",
  "  Promise.resolve()",
  "    .then(function () {",
  "      if (__context && __context.subscriptions) {",
  "        __context.subscriptions.forEach(function (sub) {",
  "          try {",
  "            if (sub && typeof sub.dispose === 'function') sub.dispose();",
  "          } catch (e) { /* best effort */ }",
  "        });",
  "      }",
  "      if (__exports && typeof __exports.deactivate === 'function') {",
  "        return __exports.deactivate();",
  "      }",
  "      return undefined;",
  "    })",
  "    .then(done, done);",
  "}",
  "",
  "self.onmessage = function (event) {",
  "  var msg = event && event.data;",
  "  if (!msg || typeof msg !== 'object') return;",
  "  if (msg.type === 'init') {",
  "    __init(msg);",
  "  } else if (msg.type === 'rpc-result') {",
  "    var pending = __pending[msg.id];",
  "    if (!pending) return;",
  "    delete __pending[msg.id];",
  "    if (msg.ok) pending.resolve(msg.value);",
  "    else pending.reject(new Error(msg.error || 'Extension API call failed.'));",
  "  } else if (msg.type === 'execute') {",
  "    __execute(msg);",
  "  } else if (msg.type === 'editor-state') {",
  "    var prevPath = __snapshot && __snapshot.active ? __snapshot.active.path : null;",
  "    __snapshot = msg.snapshot || null;",
  "    var nextPath = __snapshot && __snapshot.active ? __snapshot.active.path : null;",
  "    if (prevPath !== nextPath) __fire(__activeEditorListeners, __makeEditor());",
  "  } else if (msg.type === 'deactivate') {",
  "    __deactivate();",
  "  }",
  "};",
  "",
].join("\n");

interface PendingExec {
  resolve: (result: HostResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface WorkerRecord {
  extId: string;
  worker: Worker;
  objectUrl: string;
  state: "activating" | "active";
  seq: number;
  pendingExec: Map<number, PendingExec>;
  activation: Promise<HostResult>;
  settleActivation: ((result: HostResult) => void) | null;
  activationTimer: ReturnType<typeof setTimeout> | null;
  graceTimer: ReturnType<typeof setTimeout> | null;
  terminated: boolean;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message || String(err);
  return String(err);
}

function workersAvailable(): boolean {
  return (
    typeof Worker !== "undefined" &&
    typeof Blob !== "undefined" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  );
}

const DEACTIVATE_GRACE_MS = 250;

export class ExtensionHost {
  private readonly handler: ExtApiHandler;
  private readonly onLog: (extId: string, line: string) => void;
  private readonly activateTimeoutMs: number;
  private readonly commandTimeoutMs: number;
  private readonly records = new Map<string, WorkerRecord>();

  constructor(
    handler: ExtApiHandler,
    onLog: (extId: string, line: string) => void,
    options: ExtensionHostOptions = {},
  ) {
    this.handler = handler;
    this.onLog = onLog;
    this.activateTimeoutMs = options.activateTimeoutMs ?? 8000;
    this.commandTimeoutMs = options.commandTimeoutMs ?? 30000;
  }

  /**
   * Start the extension's worker and run its `activate(context)`.
   * Idempotent: an already-active (or still-activating) extension returns
   * the existing activation result without starting a second worker.
   */
  activate(ext: ActivatableExtension): Promise<HostResult> {
    const existing = this.records.get(ext.id);
    if (existing) {
      return existing.state === "active"
        ? Promise.resolve({ ok: true })
        : existing.activation;
    }

    if (!workersAvailable()) {
      const error = "Web Workers are not available in this environment";
      this.log(ext.id, `Activation failed: ${error}.`);
      return Promise.resolve({ ok: false, error });
    }

    let worker: Worker;
    let objectUrl: string;
    try {
      const blob = new Blob([buildWorkerSource()], {
        type: "text/javascript",
      });
      objectUrl = URL.createObjectURL(blob);
      worker = new Worker(objectUrl);
    } catch (err) {
      const error = `Could not start extension worker: ${errorMessage(err)}`;
      this.log(ext.id, `Activation failed: ${error}`);
      return Promise.resolve({ ok: false, error });
    }

    let settle: (result: HostResult) => void = () => {};
    const activation = new Promise<HostResult>((resolve) => {
      settle = resolve;
    });

    const record: WorkerRecord = {
      extId: ext.id,
      worker,
      objectUrl,
      state: "activating",
      seq: 0,
      pendingExec: new Map(),
      activation,
      settleActivation: settle,
      activationTimer: null,
      graceTimer: null,
      terminated: false,
    };
    this.records.set(ext.id, record);

    worker.onmessage = (event: MessageEvent) => {
      this.onWorkerMessage(record, event.data);
    };
    worker.onerror = (event: ErrorEvent) => {
      const detail = event.message || "unknown worker error";
      this.log(ext.id, `Extension worker error: ${detail}`);
      this.failRecord(record, `Extension worker error: ${detail}`);
    };

    record.activationTimer = setTimeout(() => {
      const error = `Extension "${ext.id}" did not finish activating within ${this.activateTimeoutMs}ms.`;
      this.log(ext.id, `Activation failed: ${error}`);
      // A hung activate() cannot be trusted; terminate the worker.
      this.failRecord(record, error);
    }, this.activateTimeoutMs);

    const sent = this.postToWorker(record, {
      type: "init",
      extId: ext.id,
      code: ext.main,
      files: ext.files ?? {},
      entryPath: ext.entryPath,
      allowNetwork: ext.allowNetwork === true,
    });
    if (!sent) {
      const error = "Could not send extension code to its worker.";
      this.log(ext.id, `Activation failed: ${error}`);
      this.failRecord(record, error);
    }

    return activation;
  }

  /**
   * Run a command handler registered by the extension. If the extension is
   * still activating, waits for activation first.
   */
  async executeCommand(
    extId: string,
    command: string,
    args?: unknown,
  ): Promise<HostResult> {
    const record = this.records.get(extId);
    if (!record) {
      return {
        ok: false,
        error: `Extension "${extId}" is not active, so command "${command}" cannot run.`,
      };
    }
    if (record.state === "activating") {
      const activation = await record.activation;
      if (!activation.ok) {
        return {
          ok: false,
          error: `Extension "${extId}" failed to activate: ${activation.error ?? "unknown error"}`,
        };
      }
      // The record may have been deactivated while we waited.
      if (this.records.get(extId) !== record) {
        return {
          ok: false,
          error: `Extension "${extId}" is not active, so command "${command}" cannot run.`,
        };
      }
    }

    const id = ++record.seq;
    return new Promise<HostResult>((resolve) => {
      const timer = setTimeout(() => {
        record.pendingExec.delete(id);
        const error = `Command "${command}" did not finish within ${this.commandTimeoutMs}ms.`;
        this.log(extId, error);
        // The worker is kept: a slow command is not proof of a hang, and
        // its late reply will simply be ignored.
        resolve({ ok: false, error });
      }, this.commandTimeoutMs);
      record.pendingExec.set(id, { resolve, timer });

      const sent = this.postToWorker(record, {
        type: "execute",
        id,
        command,
        args: args ?? null,
      });
      if (!sent) {
        record.pendingExec.delete(id);
        clearTimeout(timer);
        resolve({
          ok: false,
          error: `Could not send command "${command}" to extension "${extId}".`,
        });
      }
    });
  }

  /**
   * Stop an extension: ask it to run `deactivate()` (best effort, short
   * grace period), then terminate the worker. `terminate()` is
   * authoritative. Pending commands resolve `{ ok: false }`.
   */
  deactivate(extId: string): void {
    const record = this.records.get(extId);
    if (!record) return;
    this.records.delete(extId);

    this.settleActivation(record, {
      ok: false,
      error: `Extension "${extId}" was deactivated during activation.`,
    });
    this.resolvePendingExec(
      record,
      `Extension "${extId}" was deactivated.`,
    );

    const sent = this.postToWorker(record, { type: "deactivate" });
    if (!sent) {
      this.terminateWorker(record);
      return;
    }
    // Give deactivate() a brief chance to finish (RPC during the grace
    // period is still serviced, e.g. a final storage write), then kill.
    record.graceTimer = setTimeout(() => {
      this.terminateWorker(record);
    }, DEACTIVATE_GRACE_MS);
  }

  disposeAll(): void {
    for (const extId of [...this.records.keys()]) {
      this.deactivate(extId);
    }
  }

  isActive(extId: string): boolean {
    return this.records.get(extId)?.state === "active";
  }

  /** Push the current editor snapshot to all extension workers. */
  broadcastEditorState(snapshot: unknown): void {
    for (const record of this.records.values()) {
      this.postToWorker(record, { type: "editor-state", snapshot });
    }
  }

  activeIds(): string[] {
    return [...this.records.values()]
      .filter((record) => record.state === "active")
      .map((record) => record.extId);
  }

  // -- internals ----------------------------------------------------------

  private log(extId: string, line: string): void {
    try {
      this.onLog(extId, line);
    } catch {
      // A throwing log sink must never crash the host.
    }
  }

  private postToWorker(record: WorkerRecord, message: object): boolean {
    if (record.terminated) return false;
    try {
      record.worker.postMessage(message);
      return true;
    } catch {
      return false;
    }
  }

  private onWorkerMessage(record: WorkerRecord, data: unknown): void {
    if (typeof data !== "object" || data === null) return;
    const msg = data as Record<string, unknown>;

    switch (msg.type) {
      case "activated": {
        if (record.settleActivation) {
          record.state = "active";
          this.settleActivation(record, { ok: true });
        }
        break;
      }
      case "activate-error": {
        const error =
          typeof msg.error === "string" ? msg.error : "Activation failed.";
        this.log(record.extId, `Activation failed: ${error}`);
        this.failRecord(record, error);
        break;
      }
      case "rpc": {
        if (isRpcMessage(data)) {
          void this.handleRpc(
            record,
            msg.id as number,
            msg.method as string,
            msg.params,
          );
        }
        break;
      }
      case "execute-result": {
        const id = typeof msg.id === "number" ? msg.id : -1;
        const pending = record.pendingExec.get(id);
        if (!pending) break; // timed out or deactivated; ignore late reply
        record.pendingExec.delete(id);
        clearTimeout(pending.timer);
        if (msg.ok === true) {
          pending.resolve({ ok: true });
        } else {
          const error =
            typeof msg.error === "string" ? msg.error : "Command failed.";
          this.log(record.extId, `Command failed: ${error}`);
          pending.resolve({ ok: false, error });
        }
        break;
      }
      case "log": {
        const line = typeof msg.line === "string" ? msg.line : "";
        const level = typeof msg.level === "string" ? msg.level : "log";
        this.log(
          record.extId,
          level === "log" ? line : `${level}: ${line}`,
        );
        break;
      }
      case "deactivated": {
        this.terminateWorker(record);
        break;
      }
      default:
        break;
    }
  }

  private async handleRpc(
    record: WorkerRecord,
    id: number,
    method: string,
    params: unknown,
  ): Promise<void> {
    try {
      const value = await this.handler(record.extId, method, params);
      const sent = this.postToWorker(record, {
        type: "rpc-result",
        id,
        ok: true,
        value: value === undefined ? null : value,
      });
      if (!sent && !record.terminated) {
        // Likely a non-cloneable return value; report it to the extension
        // as a rejected promise instead of leaving it hanging.
        this.postToWorker(record, {
          type: "rpc-result",
          id,
          ok: false,
          error: `Result of "${method}" could not be sent to the extension.`,
        });
      }
    } catch (err) {
      this.postToWorker(record, {
        type: "rpc-result",
        id,
        ok: false,
        error: errorMessage(err),
      });
    }
  }

  private settleActivation(record: WorkerRecord, result: HostResult): void {
    if (record.activationTimer) {
      clearTimeout(record.activationTimer);
      record.activationTimer = null;
    }
    const settle = record.settleActivation;
    record.settleActivation = null;
    settle?.(result);
  }

  private resolvePendingExec(record: WorkerRecord, error: string): void {
    for (const pending of record.pendingExec.values()) {
      clearTimeout(pending.timer);
      pending.resolve({ ok: false, error });
    }
    record.pendingExec.clear();
  }

  /** Mark the extension inactive and terminate its worker. */
  private failRecord(record: WorkerRecord, error: string): void {
    if (this.records.get(record.extId) === record) {
      this.records.delete(record.extId);
    }
    this.settleActivation(record, { ok: false, error });
    this.resolvePendingExec(record, error);
    this.terminateWorker(record);
  }

  private terminateWorker(record: WorkerRecord): void {
    if (record.graceTimer) {
      clearTimeout(record.graceTimer);
      record.graceTimer = null;
    }
    if (record.terminated) return;
    record.terminated = true;
    try {
      record.worker.terminate();
    } catch {
      // Already gone; nothing to do.
    }
    try {
      URL.revokeObjectURL(record.objectUrl);
    } catch {
      // Revoking is best-effort cleanup.
    }
  }
}

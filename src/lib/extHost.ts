/**
 * Sandboxed extension host for WHYTRL Code (v3.1 extension system).
 *
 * Code extensions run inside a dedicated Web Worker: no DOM, no Node, no
 * direct access to editor internals. The worker bootstrap below defines a
 * `whytrl` API object (also returned by `require("whytrl")`); every API call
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
  "// Bare `whytrl` in extension code resolves to this worker global, so",
  "// both `whytrl.window...` and `const whytrl = require('whytrl')` work.",
  "self.whytrl = whytrl;",
  "if (typeof globalThis !== 'undefined') globalThis.whytrl = whytrl;",
  "",
  "function __require(name) {",
  "  if (name === 'whytrl') return whytrl;",
  "  throw new Error(",
  "    'Cannot find module \"' + name + '\". WHYTRL Code extensions can only ' +",
  "    'require(\"whytrl\"); bundle any other dependencies into your extension code.'",
  "  );",
  "}",
  "",
  "function __init(msg) {",
  "  __extId = msg.extId;",
  "  var moduleShim = { exports: {} };",
  "  __context = {",
  "    extensionId: msg.extId,",
  "    subscriptions: [],",
  "    storage: {",
  "      get: function (key) { return rpc('storage.get', { key: String(key) }); },",
  "      set: function (key, value) {",
  "        return rpc('storage.set', { key: String(key), value: value });",
  "      },",
  "    },",
  "  };",
  "  Promise.resolve()",
  "    .then(function () {",
  "      var factory = new Function('module', 'exports', 'require', String(msg.code || ''));",
  "      factory(moduleShim, moduleShim.exports, __require);",
  "      __exports = moduleShim.exports || {};",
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
  "    .then(function () { return handler(msg.args); })",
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

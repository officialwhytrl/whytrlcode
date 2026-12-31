/**
 * WHYTRL Code Python runner (v3.3): real CPython in the browser via
 * Pyodide (WebAssembly), loaded lazily from a pinned CDN build only when
 * the user runs a .py file — the editor itself stays light.
 *
 * The interpreter runs in a dedicated Web Worker, so a runaway loop
 * never freezes the editor tab: on timeout the worker is terminated
 * and a fresh one is created for the next run. The first run downloads
 * the Pyodide runtime (several MB) and needs internet; later runs reuse
 * the loaded interpreter (and the browser HTTP cache across reloads).
 *
 * Honest scope: standard library only (no pip / loadPackage downloads),
 * `input()` is not supported (it raises EOFError with an explanation),
 * and files the script writes live only inside the worker's in-memory
 * filesystem for that run — they do not appear in the workspace.
 */

import { extensionOf } from "./types";

/** Pinned Pyodide release — bump deliberately, never float on "latest". */
export const PYODIDE_VERSION = "0.29.5";
export const PYODIDE_INDEX_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

/** First load downloads the runtime; allow slow connections time. */
export const PYTHON_LOAD_TIMEOUT_MS = 90_000;
/** A single run may take at most this long before the worker is killed. */
export const PYTHON_RUN_TIMEOUT_MS = 30_000;

export function isPythonPath(path: string): boolean {
  return extensionOf(path) === "py";
}

/**
 * Split a stdout/stderr chunk into display lines. Pyodide's batched
 * callbacks hand us line-ish chunks, but a chunk may contain several
 * lines or a trailing partial line; normalize both.
 */
export function splitOutputLines(chunk: string): string[] {
  if (!chunk) return [];
  const normalized = chunk.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Human explanation when the runtime cannot be fetched/started. */
export function pythonLoadErrorMessage(detail: string, online: boolean): string {
  const base = online
    ? "Could not download the Python runtime (Pyodide) from the CDN."
    : "You appear to be offline, and the Python runtime (Pyodide) has not been downloaded yet.";
  return `${base} The first Python run needs internet once (several MB, then it is cached by the browser). Check your connection and press Run again.${detail ? ` (${detail})` : ""}`;
}

export type PythonRunEvent =
  | { type: "loading" }
  | { type: "ready" }
  | { type: "line"; stream: "stdout" | "stderr"; text: string };

export interface PythonRunResult {
  lines: string[];
  error?: string;
  timedOut?: boolean;
  loadFailed?: boolean;
}

type WorkerMessage =
  | { type: "loading" }
  | { type: "ready" }
  | { type: "stdout" | "stderr"; text: string }
  | { type: "done"; id: number }
  | { type: "error"; id: number; message: string }
  | { type: "load-error"; message: string };

/**
 * Worker source. Kept as a string so no bundler worker config is
 * needed; the only network fetch is the pinned Pyodide CDN build.
 */
const WORKER_SOURCE = [
  '"use strict";',
  `var INDEX_URL = ${JSON.stringify(PYODIDE_INDEX_URL)};`,
  "var pyodidePromise = null;",
  "function post(msg) { self.postMessage(msg); }",
  "function loadRuntime() {",
  "  if (!pyodidePromise) {",
  '    post({ type: "loading" });',
  "    pyodidePromise = (async function () {",
  '      importScripts(INDEX_URL + "pyodide.js");',
  "      var pyodide = await self.loadPyodide({ indexURL: INDEX_URL });",
  "      pyodide.setStdout({ batched: function (text) { post({ type: 'stdout', text: String(text) }); } });",
  "      pyodide.setStderr({ batched: function (text) { post({ type: 'stderr', text: String(text) }); } });",
  '      post({ type: "ready" });',
  "      return pyodide;",
  "    })();",
  "    pyodidePromise.catch(function () { pyodidePromise = null; });",
  "  }",
  "  return pyodidePromise;",
  "}",
  "self.onmessage = async function (event) {",
  "  var data = event.data || {};",
  '  if (data.type !== "run") return;',
  "  var pyodide;",
  "  try {",
  "    pyodide = await loadRuntime();",
  "  } catch (err) {",
  '    post({ type: "load-error", message: String((err && err.message) || err) });',
  "    return;",
  "  }",
  "  try {",
  "    // input() cannot block a worker waiting for the editor UI; fail",
  "    // honestly instead of hanging forever.",
  "    await pyodide.runPythonAsync([",
  "      'import builtins as _whytrl_builtins',",
  "      'def _whytrl_input(prompt=\"\"):',",
  "      '    raise EOFError(\"input() is not supported in WHYTRL Code yet — set the value in code instead.\")',",
  "      '_whytrl_builtins.input = _whytrl_input',",
  "    ].join('\\n'));",
  "    var globals = pyodide.toPy({ __name__: '__main__', __file__: data.filename || 'main.py' });",
  "    try {",
  "      await pyodide.runPythonAsync(data.code, { globals: globals, filename: data.filename || 'main.py' });",
  "    } finally {",
  "      if (globals && globals.destroy) globals.destroy();",
  "    }",
  '    post({ type: "done", id: data.id });',
  "  } catch (err) {",
  '    post({ type: "error", id: data.id, message: String((err && err.message) || err) });',
  "  }",
  "};",
].join("\n");

let worker: Worker | null = null;
let workerUrl: string | null = null;
let runtimeReady = false;
let nextRunId = 1;
let busy = false;

function ensureWorker(): Worker {
  if (!worker) {
    workerUrl = URL.createObjectURL(
      new Blob([WORKER_SOURCE], { type: "text/javascript" }),
    );
    worker = new Worker(workerUrl);
    runtimeReady = false;
  }
  return worker;
}

/** Terminate the Python worker (timeout / user stop). Next run reloads. */
export function stopPython(): void {
  if (worker) worker.terminate();
  worker = null;
  runtimeReady = false;
  busy = false;
  if (workerUrl) URL.revokeObjectURL(workerUrl);
  workerUrl = null;
}

export function isPythonBusy(): boolean {
  return busy;
}

export function isPythonRuntimeReady(): boolean {
  return runtimeReady;
}

/**
 * Run Python code in the worker. Lines stream to `onEvent` as they are
 * printed; the resolved result carries every line plus a readable
 * traceback in `error` when the script raised.
 */
export function runPython(
  code: string,
  filename: string,
  onEvent?: (event: PythonRunEvent) => void,
): Promise<PythonRunResult> {
  if (busy) {
    return Promise.resolve({
      lines: [],
      error: "Python is already running — wait for it to finish (or it will time out).",
    });
  }
  busy = true;
  const id = nextRunId++;
  const lines: string[] = [];
  const w = ensureWorker();

  return new Promise<PythonRunResult>((resolve) => {
    let settled = false;
    let loadTimer: number | undefined;
    let runTimer: number | undefined;

    const finish = (result: PythonRunResult) => {
      if (settled) return;
      settled = true;
      busy = false;
      window.clearTimeout(loadTimer);
      window.clearTimeout(runTimer);
      w.removeEventListener("message", onMessage);
      w.removeEventListener("error", onWorkerError);
      resolve(result);
    };

    const armRunTimer = () => {
      window.clearTimeout(runTimer);
      runTimer = window.setTimeout(() => {
        stopPython();
        finish({
          lines,
          timedOut: true,
          error: `Python run timed out after ${PYTHON_RUN_TIMEOUT_MS / 1000}s and was stopped (possible infinite loop). The editor was not affected; press Run to try again.`,
        });
      }, PYTHON_RUN_TIMEOUT_MS);
    };

    const onMessage = (event: MessageEvent<WorkerMessage>) => {
      const msg = event.data;
      switch (msg.type) {
        case "loading":
          onEvent?.({ type: "loading" });
          break;
        case "ready":
          runtimeReady = true;
          window.clearTimeout(loadTimer);
          armRunTimer();
          onEvent?.({ type: "ready" });
          break;
        case "stdout":
        case "stderr":
          for (const line of splitOutputLines(msg.text)) {
            lines.push(line);
            onEvent?.({ type: "line", stream: msg.type, text: line });
          }
          break;
        case "done":
          if (msg.id === id) {
            if (lines.length === 0) lines.push("(no output)");
            finish({ lines });
          }
          break;
        case "error":
          if (msg.id === id) finish({ lines, error: msg.message.trim() });
          break;
        case "load-error":
          stopPython();
          finish({
            lines,
            loadFailed: true,
            error: pythonLoadErrorMessage(
              msg.message,
              typeof navigator === "undefined" ? true : navigator.onLine,
            ),
          });
          break;
      }
    };

    const onWorkerError = (event: ErrorEvent) => {
      const wasReady = runtimeReady;
      stopPython();
      finish({
        lines,
        loadFailed: !wasReady,
        error: wasReady
          ? `Python worker error: ${event.message || "unknown error"}`
          : pythonLoadErrorMessage(
              event.message || "",
              typeof navigator === "undefined" ? true : navigator.onLine,
            ),
      });
    };

    w.addEventListener("message", onMessage);
    w.addEventListener("error", onWorkerError);

    if (runtimeReady) {
      armRunTimer();
    } else {
      loadTimer = window.setTimeout(() => {
        stopPython();
        finish({
          lines,
          loadFailed: true,
          timedOut: true,
          error: pythonLoadErrorMessage(
            `timed out after ${PYTHON_LOAD_TIMEOUT_MS / 1000}s`,
            typeof navigator === "undefined" ? true : navigator.onLine,
          ),
        });
      }, PYTHON_LOAD_TIMEOUT_MS);
    }

    w.postMessage({ type: "run", id, code, filename });
  });
}

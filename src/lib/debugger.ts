/**
 * WHYTRL Code JavaScript debugger core (v3.0).
 *
 * Honest scope: this is a source-instrumentation debugger for plain
 * JavaScript, not a full engine debugger. It rewrites the user's code so
 * that statement lines `await __whytrl_bp(line, localsThunk)` first, turns
 * declared functions (`function name() {}`, `const name = () => {}`) into
 * async functions, and await-prefixes calls to those declared names so
 * pausing inside them pauses the caller too.
 *
 * Known limitations (also stated in the UI):
 * - JavaScript only. TypeScript/Python/C++ are not debugged here.
 * - Breakpoints inside class/object methods, getters, constructors,
 *   generators, and callbacks handed to other functions (e.g. setTimeout,
 *   array .map) do not pause: those bodies are left untouched so their
 *   return values and timing are not changed.
 * - Event/timer callbacks may run after the session reports "done".
 * - A tight loop with no instrumented line inside it (e.g. `while (true) {}`)
 *   can still hang the tab. Save first.
 * - The call stack is a static approximation from declaration ranges.
 * - Locals are every declared name in the file; names not in scope at the
 *   paused line read as `undefined`.
 * - Instrumentation is line-based and approximate around exotic syntax
 *   (regex literals containing braces, nested template literals, ...).
 *   `__whytrl_bp` is a reserved name in debugged code.
 *
 * Safety guards: a session aborts after 200,000 instrumented lines or 15s
 * of active (non-paused) time, whichever comes first.
 */

export interface PauseInfo {
  line: number; // 1-based, in the original source
  locals: Record<string, unknown>;
  /** Approximate call stack, innermost first, ending with "main". */
  stack: string[];
}

export interface DebugResult {
  output: string[];
  error?: string;
  done: boolean;
}

export interface DebugSession {
  start(): Promise<DebugResult>;
  continue_(): void;
  /** Resume and pause at the next instrumented line (step into). */
  step(): void;
  stop(): void;
  evaluate(expr: string): Promise<string>;
  readonly pausedLine: number | null;
}

export interface DebugCallbacks {
  onPause: (info: PauseInfo) => void;
  onOutput: (line: string) => void;
}

export const MAX_INSTRUMENTED_LINES = 200_000;
export const MAX_ACTIVE_MS = 15_000;

const RESERVED = new Set([
  "break", "case", "catch", "class", "const", "continue", "debugger",
  "default", "delete", "do", "else", "export", "extends", "finally",
  "for", "function", "if", "import", "in", "instanceof", "new", "return",
  "super", "switch", "this", "throw", "try", "typeof", "var", "void",
  "while", "with", "yield", "let", "static", "enum", "await", "async",
  "of", "get", "set", "console", "__whytrl_bp", "undefined", "true",
  "false", "null", "NaN", "Infinity",
]);

const IDENT = "[A-Za-z_$][\\w$]*";

/** Format a value for display: JSON when possible, truncated when long. */
export function formatDebugValue(value: unknown): string {
  let text: string;
  if (typeof value === "string") text = JSON.stringify(value);
  else if (value instanceof Error) text = `${value.name}: ${value.message}`;
  else if (typeof value === "function") text = `[function ${value.name || "anonymous"}]`;
  else if (typeof value === "undefined") text = "undefined";
  else {
    try {
      text = JSON.stringify(value) ?? String(value);
    } catch {
      text = String(value);
    }
  }
  return text.length > 300 ? `${text.slice(0, 297)}…` : text;
}

/* ------------------------------------------------------------------ */
/* Static analysis helpers                                             */
/* ------------------------------------------------------------------ */

function parseParams(paramText: string, into: Set<string>): void {
  for (const rawPart of paramText.split(",")) {
    const part = rawPart.trim();
    if (!part) continue;
    if (part.startsWith("{") || part.startsWith("[")) {
      // Destructuring: collect identifiers that are binding targets
      // (approx: every identifier not followed by `:`).
      for (const m of part.matchAll(new RegExp(IDENT, "g"))) {
        const after = part.slice((m.index ?? 0) + m[0].length).trimStart();
        if (!after.startsWith(":") && !RESERVED.has(m[0])) into.add(m[0]);
      }
      continue;
    }
    const m = new RegExp(`^(?:\\.\\.\\.)?(${IDENT})`).exec(part);
    if (m && !RESERVED.has(m[1])) into.add(m[1]);
  }
}

/** All declared names in the file (variables, functions, classes, params). */
export function collectDeclaredNames(code: string): string[] {
  const names = new Set<string>();
  const add = (n: string | undefined) => {
    if (n && !RESERVED.has(n)) names.add(n);
  };
  for (const m of code.matchAll(new RegExp(`\\b(?:let|const|var)\\s+(${IDENT})`, "g"))) add(m[1]);
  // Extra declarators: `let a = 1, b = 2;` (approx, same line).
  for (const m of code.matchAll(new RegExp(`\\b(?:let|const|var)\\s+[^;\\n]*,\\s*(${IDENT})\\s*(?==|;|,|\\bof\\b|\\bin\\b)`, "g"))) add(m[1]);
  for (const m of code.matchAll(new RegExp(`\\bfunction\\s+(${IDENT})\\s*\\(`, "g"))) add(m[1]);
  for (const m of code.matchAll(new RegExp(`\\bclass\\s+(${IDENT})`, "g"))) add(m[1]);
  for (const m of code.matchAll(new RegExp(`\\bcatch\\s*\\(\\s*(${IDENT})`, "g"))) add(m[1]);
  // Function / arrow / method parameters.
  for (const m of code.matchAll(/\bfunction\s*(?:[A-Za-z_$][\w$]*)?\s*\(([^)]*)\)/g)) parseParams(m[1], names);
  for (const m of code.matchAll(/\(([^()]*)\)\s*=>/g)) parseParams(m[1], names);
  for (const m of code.matchAll(new RegExp(`(?<![\\w$.])(${IDENT})\\s*=>`, "g"))) add(m[1]);
  for (const m of code.matchAll(new RegExp(`^\\s*(?:async\\s+|static\\s+|get\\s+|set\\s+)*${IDENT}\\s*\\(([^)]*)\\)\\s*\\{`, "gm"))) {
    parseParams(m[1], names);
  }
  return [...names];
}

/** Names declared as functions whose calls we may await-prefix. */
export function collectFunctionNames(code: string): string[] {
  const names = new Set<string>();
  for (const m of code.matchAll(new RegExp(`\\bfunction\\s+(${IDENT})\\s*\\(`, "g"))) {
    if (!RESERVED.has(m[1])) names.add(m[1]);
  }
  const assigned = new RegExp(
    `\\b(?:const|let|var)\\s+(${IDENT})\\s*=\\s*(?:async\\s+)?(?:function\\b|\\([^)]*\\)\\s*=>|${IDENT}\\s*=>)`,
    "g",
  );
  for (const m of code.matchAll(assigned)) {
    if (!RESERVED.has(m[1])) names.add(m[1]);
  }
  return [...names];
}

/**
 * Approximate stack for a line: declared functions whose brace range
 * contains the line (innermost first), plus "main".
 */
export function approximateStack(code: string, line: number): string[] {
  const lines = code.split("\n");
  const ranges: { name: string; start: number; end: number; span: number }[] = [];
  const declRe = new RegExp(
    `\\bfunction\\s+(${IDENT})\\s*\\(|\\b(?:const|let|var)\\s+(${IDENT})\\s*=\\s*(?:async\\s+)?(?:\\([^)]*\\)|${IDENT})\\s*=>`,
  );
  lines.forEach((text, i) => {
    const m = declRe.exec(text);
    if (!m) return;
    const name = m[1] ?? m[2];
    // Find the opening brace of the body (this or a following line).
    let depth = 0;
    let opened = false;
    let end = lines.length;
    outer: for (let j = i; j < lines.length; j++) {
      for (const ch of lines[j]) {
        if (ch === "{") { depth += 1; opened = true; }
        else if (ch === "}") {
          depth -= 1;
          if (opened && depth === 0) { end = j + 1; break outer; }
        }
      }
      if (!opened && j > i + 2) { end = i + 1; break; }
    }
    ranges.push({ name, start: i + 1, end, span: end - i });
  });
  const enclosing = ranges
    .filter((r) => line >= r.start && line <= r.end)
    .sort((a, b) => a.span - b.span)
    .map((r) => `${r.name}()`);
  return [...enclosing, "main"];
}

/* ------------------------------------------------------------------ */
/* Line scanner: strings / comments / templates / brace events         */
/* ------------------------------------------------------------------ */

interface ScanState {
  inBlockComment: boolean;
  inTemplate: boolean;
}

interface BraceEvent {
  kind: "open" | "close";
  index: number;
}

interface LineScan {
  braces: BraceEvent[];
  parenDelta: number;
  bracketDelta: number;
  endState: ScanState;
  /** True when the line has code outside strings/comments. */
  hasCode: boolean;
}

function scanLine(line: string, start: ScanState): LineScan {
  const state: ScanState = { ...start };
  const braces: BraceEvent[] = [];
  let parenDelta = 0;
  let bracketDelta = 0;
  let hasCode = false;
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    const next = line[i + 1] ?? "";
    if (state.inBlockComment) {
      if (ch === "*" && next === "/") { state.inBlockComment = false; i += 2; continue; }
      i += 1; continue;
    }
    if (state.inTemplate) {
      if (ch === "\\") { i += 2; continue; }
      if (ch === "`") { state.inTemplate = false; i += 1; continue; }
      i += 1; continue;
    }
    if (ch === "/" && next === "/") break; // line comment
    if (ch === "/" && next === "*") { state.inBlockComment = true; i += 2; continue; }
    if (ch === "'" || ch === '"') {
      hasCode = true;
      i += 1;
      while (i < line.length && line[i] !== ch) {
        if (line[i] === "\\") i += 1;
        i += 1;
      }
      i += 1; continue;
    }
    if (ch === "`") { hasCode = true; state.inTemplate = true; i += 1; continue; }
    if (!/\s/.test(ch)) hasCode = true;
    if (ch === "{") braces.push({ kind: "open", index: i });
    else if (ch === "}") braces.push({ kind: "close", index: i });
    else if (ch === "(") parenDelta += 1;
    else if (ch === ")") parenDelta -= 1;
    else if (ch === "[") bracketDelta += 1;
    else if (ch === "]") bracketDelta -= 1;
    i += 1;
  }
  return { braces, parenDelta, bracketDelta, endState: state, hasCode };
}

type BraceKind = "block" | "object" | "class" | "asyncFn" | "syncFn";

/** Classify a `{` from the text before it on the line and the stack top. */
function classifyBrace(
  line: string,
  braceIndex: number,
  stackTop: BraceKind | undefined,
  functionNames: Set<string>,
): BraceKind {
  const before = line.slice(0, braceIndex).trimEnd();
  // Arrow body.
  if (/=>$/.test(before)) {
    const assigned = new RegExp(
      `(?:\\b(?:const|let|var)\\s+(${IDENT})\\s*=|(?<![\\w$.])(${IDENT})\\s*=)\\s*(async\\s+)?(?:\\([^)]*\\)|${IDENT})\\s*=>$`,
    ).exec(before);
    void functionNames;
    if (assigned && assigned[3]) return "asyncFn";
    if (/\basync\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>$/.test(before)) return "asyncFn";
    return "syncFn";
  }
  // Function body.
  const fn = new RegExp(`\\b(async\\s+)?function\\s*(${IDENT})?\\s*\\([^)]*\\)$`).exec(before);
  if (fn) {
    if (fn[1]) return "asyncFn"; // includes declarations we transformed
    return "syncFn";
  }
  // Class body.
  if (new RegExp(`\\bclass\\s+${IDENT}(?:\\s+extends\\s+[\\w$.]+)?$`).test(before) || /\bclass$/.test(before)) {
    return "class";
  }
  // Method body inside a class/object: `name(args)`, `async name(args)`,
  // `static name(args)`, `get name()`, `constructor(args)`.
  if (stackTop === "class" || stackTop === "object") {
    const method = new RegExp(
      `^(?:(async)\\s+)?(?:static\\s+)?(?:get\\s+|set\\s+)?(${IDENT})\\s*\\([^)]*\\)$`,
    ).exec(before.trim());
    if (method && !["if", "for", "while", "switch", "catch", "with"].includes(method[2])) {
      return method[1] ? "asyncFn" : "syncFn";
    }
  }
  // Object literal / destructuring pattern.
  if (/(?:=|\(|,|:|\[|return|=>|\?|&&|\|\||!)$/.test(before)) return "object";
  if (new RegExp(`\\b(?:const|let|var)\\s*$`).test(before)) return "object";
  return "block";
}

/** Split a line into code vs string/comment/template segments. */
function codeSegments(line: string): { text: string; code: boolean }[] {
  const segments: { text: string; code: boolean }[] = [];
  let buf = "";
  let i = 0;
  const flush = (code: boolean) => {
    if (buf) segments.push({ text: buf, code });
    buf = "";
  };
  while (i < line.length) {
    const ch = line[i];
    const next = line[i + 1] ?? "";
    if (ch === "/" && next === "/") {
      flush(true);
      segments.push({ text: line.slice(i), code: false });
      return segments;
    }
    if (ch === "/" && next === "*") {
      flush(true);
      const end = line.indexOf("*/", i + 2);
      const stop = end === -1 ? line.length : end + 2;
      segments.push({ text: line.slice(i, stop), code: false });
      i = stop;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      flush(true);
      let j = i + 1;
      while (j < line.length && line[j] !== ch) {
        if (line[j] === "\\") j += 1;
        j += 1;
      }
      j = Math.min(j + 1, line.length);
      segments.push({ text: line.slice(i, j), code: false });
      i = j;
      continue;
    }
    buf += ch;
    i += 1;
  }
  flush(true);
  return segments;
}

/** Make declared functions async and await-prefix their calls on one line. */
function transformLine(
  line: string,
  functionNames: Set<string>,
  awaitAllowed: boolean,
  inMethodContext: boolean,
): string {
  let out = line;
  // `function name(` -> `async function name(` (not generators, not already async).
  out = out.replace(
    new RegExp(`(?<!async\\s)(?<![\\w$.])function\\s+(${IDENT})\\s*\\(`, "g"),
    (whole, name: string) => (functionNames.has(name) ? `async function ${name}(` : whole),
  );
  // `const name = function(` -> async; `const name = (args) => {` -> async arrow.
  out = out.replace(
    new RegExp(`(\\b(?:const|let|var)\\s+(${IDENT})\\s*=\\s*)(async\\s+)?(function\\b|\\([^)]*\\)\\s*=>|${IDENT}\\s*=>)`, "g"),
    (
      whole,
      prefix: string,
      name: string,
      asyncKw: string | undefined,
      tail: string,
      offset: number,
      full: string,
    ) => {
      if (!functionNames.has(name) || asyncKw) return whole;
      // Expression-body arrows stay sync; `await value` still works.
      // Only transform when a block body opens on this line.
      if (tail.endsWith("=>") && !/^\s*\{/.test(full.slice(offset + whole.length))) {
        return whole;
      }
      return `${prefix}async ${tail}`;
    },
  );
  if (!awaitAllowed || functionNames.size === 0) return out;

  const trimmed = out.trimStart();
  const isMethodDef =
    inMethodContext &&
    new RegExp(`^(?:async\\s+|static\\s+|get\\s+|set\\s+)*(${IDENT})\\s*\\(`).test(trimmed);

  return codeSegments(out)
    .map((segment) => {
      if (!segment.code) return segment.text;
      let text = segment.text;
      for (const name of functionNames) {
        const callRe = new RegExp(`(?<![\\w$.])${name}\\s*\\(`, "g");
        text = text.replace(callRe, (whole, offset: number, full: string) => {
          const before = full.slice(0, offset);
          if (/\b(?:await|function|new|typeof|void|delete)\s*$/.test(before)) return whole;
          if (new RegExp(`\\b(?:const|let|var)\\s+$`).test(before)) return whole;
          if (isMethodDef && before.trim() === "") return whole;
          return `await ${whole}`;
        });
      }
      return text;
    })
    .join("");
}

/**
 * Instrument source: insert `await __whytrl_bp(line, localsThunk)` before
 * statement lines. `breakpoints` is accepted for API symmetry; every
 * statement line is instrumented so stepping and the instruction guard
 * work even between breakpoints.
 */
export function instrumentCode(code: string, breakpoints: Set<number>): string {
  void breakpoints;
  const declared = collectDeclaredNames(code);
  const functionNames = new Set(collectFunctionNames(code));
  const thunk =
    declared.length === 0
      ? "() => ({})"
      : `() => ({ ${declared
          .map(
            (n) =>
              `${JSON.stringify(n)}: (() => { try { return ${n}; } catch { return undefined; } })()`,
          )
          .join(", ")} })`;

  const lines = code.split("\n");
  const out: string[] = [];
  const stack: BraceKind[] = [];
  let state: ScanState = { inBlockComment: false, inTemplate: false };
  let parenDepth = 0;
  let bracketDepth = 0;
  let prevTrimmed = "";

  const asyncAllowed = (): boolean => {
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i] === "asyncFn") return true;
      if (stack[i] === "syncFn") return false;
    }
    return true; // top level runs inside an async wrapper
  };

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    const trimmed = line.trim();
    const startedInCommentOrTemplate = state.inBlockComment || state.inTemplate;
    const scan = scanLine(line, state);
    const stackTop = stack[stack.length - 1];
    const inObjectOrClass = stackTop === "object" || stackTop === "class";

    const isStatement =
      !startedInCommentOrTemplate &&
      scan.hasCode &&
      trimmed.length > 0 &&
      !trimmed.startsWith("//") &&
      !trimmed.startsWith("/*") &&
      !/^[})\]]/.test(trimmed) &&
      !trimmed.startsWith("{") &&
      !trimmed.startsWith(".") &&
      !/^(?:else|catch|finally|case\b|default\s*:)/.test(trimmed) &&
      !inObjectOrClass &&
      parenDepth <= 0 &&
      bracketDepth <= 0 &&
      asyncAllowed() &&
      // Previous line must not make this line a continuation or a
      // brace-less body (inserting a statement there would change meaning).
      !/^(?:if|for|while|with)\s*\(.*\)$/.test(prevTrimmed) &&
      !/^(?:else|do)$/.test(prevTrimmed) &&
      !(
        /(?:\+|-|\*|\/|%|=|==|===|!=|!==|&&|\|\||\?\?|\?|:|,|\.|=>|<|>|&|\||\^)$/.test(prevTrimmed) &&
        !/^(?:case\b.*|default\s*:)$/.test(prevTrimmed)
      ) &&
      !/\b(?:return|throw|yield|await|typeof|void|delete|new|in|instanceof|case)$/.test(prevTrimmed) &&
      // Lines starting with `[`, `(`, a template or an operator may be a
      // continuation of the previous expression (ASI hazards).
      !(
        /^[([`+\-/]/.test(trimmed) &&
        prevTrimmed.length > 0 &&
        !/[;{}:]$/.test(prevTrimmed)
      );

    const transformed = startedInCommentOrTemplate
      ? line
      : transformLine(line, functionNames, asyncAllowed() && !inObjectOrClass, inObjectOrClass);

    if (isStatement) {
      const indent = /^\s*/.exec(line)?.[0] ?? "";
      out.push(`${indent}await __whytrl_bp(${lineNo}, ${thunk});`);
    }
    out.push(transformed);

    // Update structural state. Brace kinds are classified from the
    // transformed line so async transforms are visible to the classifier.
    const transformedScan = startedInCommentOrTemplate
      ? scan
      : scanLine(transformed, state);
    for (const brace of transformedScan.braces) {
      if (brace.kind === "open") {
        stack.push(
          classifyBrace(transformed, brace.index, stack[stack.length - 1], functionNames),
        );
      } else {
        stack.pop();
      }
    }
    parenDepth = Math.max(0, parenDepth + scan.parenDelta);
    bracketDepth = Math.max(0, bracketDepth + scan.bracketDelta);
    state = scan.endState;
    if (!startedInCommentOrTemplate && scan.hasCode) {
      // Track the code portion only, so trailing comments cannot make the
      // next line look like an expression continuation.
      const codeOnly = codeSegments(line)
        .filter((segment) => segment.code)
        .map((segment) => segment.text)
        .join("")
        .trim();
      if (codeOnly) prevTrimmed = codeOnly;
    }
  });

  return out.join("\n");
}

/* ------------------------------------------------------------------ */
/* Session                                                             */
/* ------------------------------------------------------------------ */

class DebugStopped extends Error {
  constructor() {
    super("Debug session stopped.");
    this.name = "DebugStopped";
  }
}

export function createDebugSession(
  code: string,
  breakpoints: Set<number>,
  callbacks: DebugCallbacks,
): DebugSession {
  const output: string[] = [];
  let pausedLine: number | null = null;
  let pausedLocals: Record<string, unknown> = {};
  let resolvePause: (() => void) | null = null;
  let rejectPause: ((err: Error) => void) | null = null;
  let stepping = false;
  let stopped = false;
  let started = false;
  let finished = false;
  let startPromise: Promise<DebugResult> | null = null;
  let instructionCount = 0;
  let startedAt = 0;
  let pausedAccumMs = 0;
  let pauseStartedAt = 0;

  const emit = (line: string) => {
    output.push(line);
    try {
      callbacks.onOutput(line);
    } catch {
      /* listener errors must not break the session */
    }
  };

  const formatArg = (v: unknown): string =>
    typeof v === "string" ? v : formatDebugValue(v);
  const fakeConsole = {
    log: (...args: unknown[]) => emit(args.map(formatArg).join(" ")),
    info: (...args: unknown[]) => emit(args.map(formatArg).join(" ")),
    debug: (...args: unknown[]) => emit(args.map(formatArg).join(" ")),
    warn: (...args: unknown[]) => emit("⚠ " + args.map(formatArg).join(" ")),
    error: (...args: unknown[]) => emit("✖ " + args.map(formatArg).join(" ")),
  };

  const activeMs = (): number =>
    Date.now() - startedAt - pausedAccumMs;

  async function bp(
    line: number,
    localsThunk: () => Record<string, unknown>,
  ): Promise<void> {
    instructionCount += 1;
    if (stopped) throw new DebugStopped();
    if (instructionCount > MAX_INSTRUMENTED_LINES || activeMs() > MAX_ACTIVE_MS) {
      throw new Error(
        `Debug session stopped: exceeded the safety limit ` +
          `(${MAX_INSTRUMENTED_LINES.toLocaleString()} instrumented lines / ` +
          `${MAX_ACTIVE_MS / 1000}s active time). Possible infinite loop.`,
      );
    }
    if (!breakpoints.has(line) && !stepping) return;
    stepping = false;
    let locals: Record<string, unknown> = {};
    try {
      locals = localsThunk();
    } catch {
      locals = {};
    }
    pausedLine = line;
    pausedLocals = locals;
    pauseStartedAt = Date.now();
    try {
      callbacks.onPause({ line, locals, stack: approximateStack(code, line) });
    } catch {
      /* listener errors must not break the session */
    }
    try {
      await new Promise<void>((resolve, reject) => {
        resolvePause = resolve;
        rejectPause = reject;
      });
    } finally {
      pausedAccumMs += Date.now() - pauseStartedAt;
      pausedLine = null;
      resolvePause = null;
      rejectPause = null;
    }
    if (stopped) throw new DebugStopped();
  }

  const resume = () => {
    if (resolvePause) resolvePause();
  };

  return {
    get pausedLine() {
      return pausedLine;
    },

    start(): Promise<DebugResult> {
      if (startPromise) return startPromise;
      started = true;
      startedAt = Date.now();
      startPromise = (async (): Promise<DebugResult> => {
        try {
          const instrumented = instrumentCode(code, breakpoints);
          const AsyncFunction = Object.getPrototypeOf(
            async function () {},
          ).constructor as new (
            ...args: string[]
          ) => (
            console: typeof fakeConsole,
            bpFn: typeof bp,
          ) => Promise<unknown>;
          const fn = new AsyncFunction(
            "console",
            "__whytrl_bp",
            `"use strict";\n${instrumented}`,
          );
          const result = await fn(fakeConsole, bp);
          if (result !== undefined) emit(`→ ${formatArg(result)}`);
          if (output.length === 0) emit("(no output)");
          return { output, done: true };
        } catch (err) {
          if (err instanceof DebugStopped) {
            emit("⏹ Debug session stopped.");
            return { output, done: true };
          }
          return {
            output,
            error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
            done: true,
          };
        } finally {
          finished = true;
          pausedLine = null;
        }
      })();
      return startPromise;
    },

    continue_(): void {
      stepping = false;
      resume();
    },

    step(): void {
      if (finished) return;
      stepping = true;
      resume();
    },

    stop(): void {
      stopped = true;
      if (rejectPause) rejectPause(new DebugStopped());
      else if (!started) {
        // Stopping before start: start() will hit the first bp and stop.
      }
    },

    async evaluate(expr: string): Promise<string> {
      if (pausedLine === null) {
        return "Not paused — evaluate is available while paused at a breakpoint.";
      }
      const trimmed = expr.trim();
      if (!trimmed) return "Enter an expression to evaluate.";
      const names = Object.keys(pausedLocals).filter(
        (n) => new RegExp(`^${IDENT}$`).test(n) && !RESERVED.has(n),
      );
      const values = names.map((n) => pausedLocals[n]);
      try {
        let fn: (...args: unknown[]) => unknown;
        try {
          fn = new Function(...names, `"use strict"; return (${trimmed});`) as typeof fn;
        } catch {
          fn = new Function(...names, `"use strict"; ${trimmed}`) as typeof fn;
        }
        const value = await fn(...values);
        return formatDebugValue(value);
      } catch (err) {
        return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      }
    },
  };
}

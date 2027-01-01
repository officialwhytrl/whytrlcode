import { parseConflicts } from "./mergeConflicts";
import { extensionOf, type WorkspaceNode } from "./types";

export type ProblemSeverity = "error" | "warning" | "info";

export interface Problem {
  nodeId: string;
  path: string;
  line: number; // 1-based
  severity: ProblemSeverity;
  message: string;
  source: string;
}

const TODO_RE = /\b(TODO|FIXME|XXX|HACK)\b[:\s]*(.*)/;

export interface CheckOptions {
  /** Extra rules from the Lint+ extension pack. */
  lintPlus?: boolean;
}

/** Lightweight, honest checks: TODO markers, bracket balance, JS syntax, trailing whitespace. */
export function checkFile(node: WorkspaceNode, options: CheckOptions = {}): Problem[] {
  if (node.type !== "file" || node.content === undefined) return [];
  const problems: Problem[] = [];
  const lines = node.content.split("\n");
  const ext = extensionOf(node.path);

  // Unresolved merge conflicts (v3.4) are errors until resolved.
  for (const conflict of parseConflicts(node.content)) {
    problems.push({
      nodeId: node.id,
      path: node.path,
      line: conflict.startLine,
      severity: "error",
      message: `Merge conflict (${conflict.currentLabel || "current"} vs ${conflict.incomingLabel || "incoming"}) — resolve it from the bar above the editor`,
      source: "whytrl-merge",
    });
  }

  lines.forEach((line, i) => {
    const todo = TODO_RE.exec(line);
    if (todo) {
      problems.push({
        nodeId: node.id,
        path: node.path,
        line: i + 1,
        severity: todo[1] === "FIXME" ? "warning" : "info",
        message: `${todo[1]}${todo[2] ? `: ${todo[2].trim()}` : ""}`,
        source: "whytrl-todo",
      });
    }
    if (/[ \t]+$/.test(line) && line.trim().length > 0) {
      problems.push({
        nodeId: node.id,
        path: node.path,
        line: i + 1,
        severity: "info",
        message: "Trailing whitespace",
        source: "whytrl-style",
      });
    }
    if (options.lintPlus && (ext === "js" || ext === "ts" || ext === "tsx" || ext === "mjs")) {
      const push = (message: string) =>
        problems.push({ nodeId: node.id, path: node.path, line: i + 1, severity: "warning", message, source: "whytrl-lint-plus" });
      if (/\bvar\s+[A-Za-z_$]/.test(line)) push("Use let/const instead of var (Lint+)");
      if (/[^=!<>]==[^=]/.test(line) || /!=[^=]/.test(line)) push("Use === / !== instead of == / != (Lint+)");
      if (line.length > 120) push(`Line is ${line.length} characters (over 120) (Lint+)`);
      if (/\beval\s*\(/.test(line)) push("Avoid eval() (Lint+)");
      if (/\bdebugger\b/.test(line)) push("debugger statement left in code (Lint+)");
    }
    if ((ext === "js" || ext === "ts") && /\bconsole\.log\s*\(/.test(line)) {
      problems.push({
        nodeId: node.id,
        path: node.path,
        line: i + 1,
        severity: "info",
        message: "console.log statement",
        source: "whytrl-style",
      });
    }
  });

  // Bracket balance outside strings/comments is approximated by stripping them.
  const stripped = stripStringsAndComments(node.content, ext);
  const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  const closers = new Set(Object.values(pairs));
  const stack: { ch: string; line: number }[] = [];
  const strippedLines = stripped.split("\n");
  let bracketError: Problem | null = null;
  outer: for (let i = 0; i < strippedLines.length; i++) {
    for (const ch of strippedLines[i]) {
      if (pairs[ch]) stack.push({ ch, line: i + 1 });
      else if (closers.has(ch)) {
        const top = stack.pop();
        if (!top || pairs[top.ch] !== ch) {
          bracketError = {
            nodeId: node.id,
            path: node.path,
            line: i + 1,
            severity: "error",
            message: `Unmatched closing '${ch}'`,
            source: "whytrl-syntax",
          };
          break outer;
        }
      }
    }
  }
  if (!bracketError && stack.length > 0) {
    const top = stack[stack.length - 1];
    bracketError = {
      nodeId: node.id,
      path: node.path,
      line: top.line,
      severity: "error",
      message: `Unclosed '${top.ch}'`,
      source: "whytrl-syntax",
    };
  }
  if (bracketError) problems.push(bracketError);

  // Real JavaScript syntax check via the engine's parser (parse only, never run).
  if (ext === "js" || ext === "mjs") {
    try {
      new Function(node.content);
    } catch (err) {
      if (err instanceof SyntaxError) {
        problems.push({
          nodeId: node.id,
          path: node.path,
          line: 1,
          severity: "error",
          message: `Syntax error: ${err.message}`,
          source: "whytrl-syntax",
        });
      }
    }
  }

  if (ext === "json" && node.content.trim()) {
    try {
      JSON.parse(node.content);
    } catch (err) {
      problems.push({
        nodeId: node.id,
        path: node.path,
        line: 1,
        severity: "error",
        message: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
        source: "whytrl-syntax",
      });
    }
  }

  return problems.sort((a, b) => a.line - b.line);
}

export function checkWorkspace(nodes: WorkspaceNode[], options: CheckOptions = {}): Problem[] {
  return nodes.flatMap((n) => checkFile(n, options));
}

export interface ProblemCounts {
  errors: number;
  warnings: number;
  infos: number;
  /** Errors + warnings only — the number every badge/status shows. */
  total: number;
}

/**
 * Single counting rule for the bottom-panel PROBLEMS badge, the status
 * bar and the activity badge (v3.5.1): informational notes (TODO,
 * console.log, trailing whitespace) are listed in Problems but never
 * inflate the count, so "PROBLEMS (2)" can no longer sit next to a
 * status bar showing 0 errors / 0 warnings.
 */
export function countProblems(problems: Problem[]): ProblemCounts {
  let errors = 0;
  let warnings = 0;
  let infos = 0;
  for (const p of problems) {
    if (p.severity === "error") errors += 1;
    else if (p.severity === "warning") warnings += 1;
    else infos += 1;
  }
  return { errors, warnings, infos, total: errors + warnings };
}

function stripStringsAndComments(content: string, ext: string): string {
  let out = content.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  if (ext === "py") {
    out = out.replace(/#.*$/gm, "");
  } else if (ext !== "html" && ext !== "md") {
    out = out.replace(/\/\/.*$/gm, "");
  }
  out = out.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, (m) =>
    m.replace(/[^\n]/g, " "),
  );
  return out;
}

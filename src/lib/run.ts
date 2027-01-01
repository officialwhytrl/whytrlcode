import { baseName, extensionOf, type WorkspaceNode } from "./types";
import { escapeHtml } from "./highlight";

export interface RunResult {
  lines: string[];
  error?: string;
}

/**
 * Run the user's own JavaScript in-page with console capture.
 * This executes code the user wrote in their own browser tab — the same
 * trust level as opening the file locally. It has no server access.
 */
export function runJavaScript(code: string): RunResult {
  const lines: string[] = [];
  const format = (v: unknown): string => {
    if (typeof v === "string") return v;
    if (v instanceof Error) return `${v.name}: ${v.message}`;
    try {
      return JSON.stringify(v) ?? String(v);
    } catch {
      return String(v);
    }
  };
  const fakeConsole = {
    log: (...args: unknown[]) => lines.push(args.map(format).join(" ")),
    info: (...args: unknown[]) => lines.push(args.map(format).join(" ")),
    warn: (...args: unknown[]) => lines.push("⚠ " + args.map(format).join(" ")),
    error: (...args: unknown[]) => lines.push("✖ " + args.map(format).join(" ")),
  };
  try {
    const fn = new Function("console", `"use strict";\n${code}`);
    const result = fn(fakeConsole);
    if (result !== undefined) lines.push(`→ ${format(result)}`);
    if (lines.length === 0) lines.push("(no output)");
    return { lines };
  } catch (err) {
    return {
      lines,
      error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
    };
  }
}

/** Build a self-contained preview document for HTML, inlining linked CSS/JS. */
export function buildHtmlPreview(node: WorkspaceNode, nodes: WorkspaceNode[]): string {
  let html = node.content ?? "";
  const byBase = new Map<string, WorkspaceNode>();
  for (const n of nodes) if (n.type === "file") byBase.set(baseName(n.path), n);

  html = html.replace(
    /<link[^>]+href="([^"]+\.css)"[^>]*>/gi,
    (whole, href: string) => {
      const css = byBase.get(baseName(href));
      return css ? `<style>\n${css.content ?? ""}\n</style>` : whole;
    },
  );
  html = html.replace(
    /<script[^>]+src="([^"]+\.js)"[^>]*>\s*<\/script>/gi,
    (whole, src: string) => {
      const js = byBase.get(baseName(src));
      return js ? `<script>\n${js.content ?? ""}\n</script>` : whole;
    },
  );
  return html;
}

/** Tiny Markdown → HTML renderer for preview (headings, bold, code, lists, links). */
export function markdownToHtml(md: string): string {
  const lines = md.split("\n");
  const out: string[] = [];
  let inCode = false;
  let inList = false;
  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      out.push(inCode ? "</code></pre>" : "<pre><code>");
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(escapeHtml(line));
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)/.exec(line);
    if (heading) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      if (!inList) { out.push("<ul>"); inList = true; }
      out.push(`<li>${inline(line.replace(/^\s*[-*]\s+/, ""))}</li>`);
      continue;
    }
    if (inList) { out.push("</ul>"); inList = false; }
    if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (inList) out.push("</ul>");
  if (inCode) out.push("</code></pre>");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body{font-family:system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;line-height:1.6}
    code{background:#8883;padding:.1em .3em;border-radius:4px} pre{background:#8882;padding:1rem;border-radius:8px;overflow:auto}
  </style></head><body>${out.join("\n")}</body></html>`;
}

export function canPreview(path: string): boolean {
  return ["html", "htm", "md"].includes(extensionOf(path));
}

/** JavaScript runs in-page; Python runs via Pyodide in a worker (v3.3). */
export function canRun(path: string): boolean {
  return ["js", "mjs", "py"].includes(extensionOf(path));
}

export function canRunJavaScript(path: string): boolean {
  return ["js", "mjs"].includes(extensionOf(path));
}

/**
 * What pressing Run should do for a file (v3.5.1). One decision used by
 * every entry point — header button, command palette, terminal `run`,
 * automations — so they can never disagree:
 * - javascript / python: execute in the browser, output to Output panel
 * - preview: HTML/Markdown open the live Preview directly (never a
 *   dead-end "use Preview" message)
 * - info: anything else gets a friendly explanation in Output; it is
 *   information, never a problem/error
 */
export type RunAction =
  | { kind: "javascript" }
  | { kind: "python" }
  | { kind: "preview" }
  | { kind: "info"; reason: "cpp" | "css" | "json" | "generic" };

export function decideRunAction(path: string): RunAction {
  const ext = extensionOf(path);
  if (ext === "js" || ext === "mjs") return { kind: "javascript" };
  if (ext === "py") return { kind: "python" };
  if (ext === "html" || ext === "htm" || ext === "md") return { kind: "preview" };
  if (ext === "cpp" || ext === "cc" || ext === "cxx" || ext === "c" || ext === "h" || ext === "hpp")
    return { kind: "info", reason: "cpp" };
  if (ext === "css") return { kind: "info", reason: "css" };
  if (ext === "json") return { kind: "info", reason: "json" };
  return { kind: "info", reason: "generic" };
}

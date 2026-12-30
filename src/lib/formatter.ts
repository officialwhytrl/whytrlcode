/**
 * WHYTRL Code formatter (v3.0).
 *
 * Honest scope: a lightweight, dependency-free re-indenter — not Prettier.
 * It normalizes indentation, trailing whitespace, blank-line runs and the
 * final newline. It never rewrites expressions, so it cannot change what
 * code means. Python/YAML indentation is semantic, so only trailing
 * whitespace / blank lines / final newline are touched there.
 * Formatting is idempotent: format(format(x)) === format(x).
 */

import { extensionOf } from "./types";

export interface FormatResult {
  content: string;
  changed: boolean;
}

function finish(original: string, formatted: string): FormatResult {
  return { content: formatted, changed: formatted !== original };
}

/** Collapse blank-line runs to one, trim trailing ws, ensure final newline.
 * Lines flagged protected (inside template literals / code fences) are
 * kept verbatim so string content is never altered. */
function normalizeLines(lines: string[], protectedFlags?: boolean[]): string {
  const out: string[] = [];
  let blankRun = 0;
  lines.forEach((raw, i) => {
    if (protectedFlags?.[i]) {
      blankRun = 0;
      out.push(raw);
      return;
    }
    const line = raw.replace(/[ \t]+$/, "");
    if (line.trim() === "") {
      blankRun += 1;
      if (blankRun <= 1 && out.length > 0) out.push("");
      return;
    }
    blankRun = 0;
    out.push(line);
  });
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.length === 0 ? "" : out.join("\n") + "\n";
}

function formatJson(content: string, tabSize: number): string | null {
  try {
    const parsed: unknown = JSON.parse(content);
    return JSON.stringify(parsed, null, tabSize) + "\n";
  } catch {
    return null; // invalid JSON: leave untouched
  }
}

/** CSS: one declaration per line, indent by brace depth. String/comment aware. */
function collapseWsOutsideStrings(text: string): string {
  return text
    .split(/("[^"]*"|'[^']*')/g)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/\s+/g, " ")))
    .join("");
}

function formatCss(content: string, indentUnit: string): string {
  const lines: string[] = [];
  let depth = 0;
  let buf = "";
  const flush = (terminate = false) => {
    let text = collapseWsOutsideStrings(buf.trim());
    buf = "";
    if (!text) return;
    // Normalize `prop:value` to `prop: value` (first colon outside
    // strings/parens, so url(http://...) values are left alone).
    let paren = 0;
    for (let k = 0; k < text.length; k++) {
      const c = text[k];
      if (c === "(") paren += 1;
      else if (c === ")") paren -= 1;
      else if (c === ":" && paren === 0) {
        text = text.slice(0, k) + ": " + text.slice(k + 1).trimStart();
        break;
      }
    }
    if (terminate && !text.endsWith(";") && !text.endsWith("}")) text += ";";
    lines.push(indentUnit.repeat(depth) + text);
  };
  let i = 0;
  while (i < content.length) {
    const ch = content[i];
    const next = content[i + 1] ?? "";
    if (ch === "/" && next === "*") {
      const end = content.indexOf("*/", i + 2);
      const stop = end === -1 ? content.length : end + 2;
      buf += content.slice(i, stop);
      i = stop;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < content.length && content[j] !== ch) {
        if (content[j] === "\\") j += 1;
        j += 1;
      }
      buf += content.slice(i, Math.min(j + 1, content.length));
      i = j + 1;
      continue;
    }
    if (ch === "{") {
      buf = collapseWsOutsideStrings(buf.trim());
      lines.push(indentUnit.repeat(depth) + buf + " {");
      buf = "";
      depth += 1;
    } else if (ch === "}") {
      flush(true);
      depth = Math.max(0, depth - 1);
      lines.push(indentUnit.repeat(depth) + "}");
    } else if (ch === ";") {
      buf += ";";
      flush();
    } else {
      buf += ch;
    }
    i += 1;
  }
  flush();
  return normalizeLines(lines);
}

const VOID_ELEMENTS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
  "meta", "param", "source", "track", "wbr",
]);

/**
 * HTML: indent by tag nesting (void-element aware), text lines trimmed.
 * Approx: raw-text element contents (script/style/pre) are treated like
 * other lines, so avoid formatting files where that whitespace matters.
 */
function formatHtml(content: string, indentUnit: string): string {
  const tokens = content.match(/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g) ?? [];
  const lines: string[] = [];
  let depth = 0;
  for (const token of tokens) {
    if (token.startsWith("<")) {
      const closing = /^<\/\s*([A-Za-z][\w-]*)/.exec(token);
      const opening = /^<\s*([A-Za-z][\w-]*)/.exec(token);
      const selfClosing = /\/\s*>$/.test(token);
      if (closing) {
        depth = Math.max(0, depth - 1);
        lines.push(indentUnit.repeat(depth) + token.trim());
      } else if (opening) {
        lines.push(indentUnit.repeat(depth) + token.trim());
        if (!selfClosing && !VOID_ELEMENTS.has(opening[1].toLowerCase())) depth += 1;
      } else {
        // doctype, comment, processing instruction
        lines.push(indentUnit.repeat(depth) + token.trim());
      }
    } else {
      for (const part of token.split("\n")) {
        const text = part.trim();
        if (text) lines.push(indentUnit.repeat(depth) + text);
      }
    }
  }
  return normalizeLines(lines);
}

/** Markdown: trailing ws, blank line before headings, collapse blanks. */
function formatMarkdown(content: string): string {
  const out: string[] = [];
  const protectedFlags: boolean[] = [];
  let inFence = false;
  for (const raw of content.split("\n")) {
    const wasInFence = inFence;
    if (/^\s*```/.test(raw)) inFence = !inFence;
    const isProtected = wasInFence || inFence;
    const line = isProtected ? raw : raw.replace(/[ \t]+$/, "");
    if (!isProtected && /^#{1,6}\s/.test(line)) {
      if (out.length > 0 && out[out.length - 1].trim() !== "") {
        out.push("");
        protectedFlags.push(false);
      }
      out.push(line);
      protectedFlags.push(false);
      continue;
    }
    out.push(line);
    protectedFlags.push(isProtected);
  }
  return normalizeLines(out, protectedFlags);
}

/** Net bracket depth change of a line, ignoring strings/comments. */
function depthDelta(line: string, state: { inBlockComment: boolean; inTemplate: boolean }): number {
  let delta = 0;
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
      if (ch === "`") state.inTemplate = false;
      i += 1; continue;
    }
    if (ch === "/" && next === "/") break;
    if (ch === "/" && next === "*") { state.inBlockComment = true; i += 2; continue; }
    if (ch === "'" || ch === '"') {
      i += 1;
      while (i < line.length && line[i] !== ch) {
        if (line[i] === "\\") i += 1;
        i += 1;
      }
      i += 1; continue;
    }
    if (ch === "`") { state.inTemplate = true; i += 1; continue; }
    if (ch === "{" || ch === "(" || ch === "[") delta += 1;
    else if (ch === "}" || ch === ")" || ch === "]") delta -= 1;
    i += 1;
  }
  return delta;
}

/**
 * Code (JS/TS/C++/Java/...): reindent by bracket depth. Lines inside
 * multi-line template literals or block comments are preserved as-is so
 * string/comment content is never altered. Expressions are not rewritten.
 */
function formatGenericCode(content: string, indentUnit: string): string {
  const out: string[] = [];
  const protectedFlags: boolean[] = [];
  const state = { inBlockComment: false, inTemplate: false };
  let depth = 0;
  for (const raw of content.split("\n")) {
    const trimmed = raw.trim();
    if (state.inTemplate || state.inBlockComment) {
      // Preserve verbatim (content-bearing), just track state/depth.
      out.push(raw);
      protectedFlags.push(true);
      depth = Math.max(0, depth + depthDelta(raw, state));
      continue;
    }
    if (trimmed === "") {
      out.push("");
      protectedFlags.push(false);
      continue;
    }
    const leadingClosers = /^[})\]]+/.exec(trimmed)?.[0].length ?? 0;
    let lineDepth = Math.max(0, depth - leadingClosers);
    if (/^(?:case\b.*|default\s*:)$/.test(trimmed)) {
      lineDepth = Math.max(0, depth - 1);
    } else if (trimmed.startsWith(".")) {
      lineDepth = depth + 1; // chained call continuation
    }
    out.push(indentUnit.repeat(lineDepth) + trimmed);
    depth = Math.max(0, depth + depthDelta(raw, state));
    // A line that opens a template/comment carries content after the
    // opener; protect it from trailing-whitespace trimming.
    protectedFlags.push(state.inTemplate || state.inBlockComment);
  }
  return normalizeLines(out, protectedFlags);
}

/**
 * Format a file by path/extension. Unknown types get the generic code
 * re-indenter; plain text only gets whitespace normalization.
 */
export function formatCode(path: string, content: string, tabSize = 2): FormatResult {
  if (content.trim() === "") return finish(content, "");
  const size = Math.min(8, Math.max(1, Math.floor(tabSize) || 2));
  const indentUnit = " ".repeat(size);
  const ext = extensionOf(path);
  switch (ext) {
    case "json": {
      const formatted = formatJson(content, size);
      return formatted === null ? finish(content, content) : finish(content, formatted);
    }
    case "css":
    case "scss":
      return finish(content, formatCss(content, indentUnit));
    case "html":
    case "htm":
    case "xml":
    case "svg":
      return finish(content, formatHtml(content, indentUnit));
    case "md":
    case "markdown":
      return finish(content, formatMarkdown(content));
    case "py":
    case "yaml":
    case "yml":
    case "txt":
      // Indentation is semantic (Python/YAML): never reindent.
      return finish(content, normalizeLines(content.split("\n")));
    default:
      return finish(content, formatGenericCode(content, indentUnit));
  }
}

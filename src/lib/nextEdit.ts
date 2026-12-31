/**
 * WHYTRL Code next-edit suggestion (v3.4): local, heuristic ghost text
 * that predicts the likely next edit while typing — the same idea as
 * Cursor Tab / Windsurf Supercomplete, but honestly much smaller: no
 * model, no network, just patterns in the current file. Tab accepts,
 * Esc dismisses; the autocomplete popup always takes precedence (the
 * editor only asks for a suggestion when no popup is open).
 *
 * A suggestion is only offered when the cursor sits at the end of a
 * line (ignoring trailing spaces), so accepting never eats code.
 */

import { extensionOf } from "./types";

export interface NextEditSuggestion {
  /** Text inserted at the cursor when accepted. */
  insert: string;
  /** Cursor offset within `insert` after accepting. */
  cursorOffset: number;
  /** i18n key describing why this was suggested (shown in the hint). */
  reasonKey: string;
}

const JS_LIKE = new Set(["js", "mjs", "ts", "tsx", "jsx", "java", "cs", "cpp", "cc", "cxx", "hpp", "h", "c"]);
const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "source", "track", "wbr",
]);

function indentOf(line: string): string {
  return /^[ \t]*/.exec(line)?.[0] ?? "";
}

/**
 * Suggest the next edit for `content` with the cursor at `cursor`
 * (character offset). `tabSize` only shapes generated indentation.
 * Returns null when no heuristic is confident.
 */
export function suggestNextEdit(
  path: string,
  content: string,
  cursor: number,
  tabSize = 2,
): NextEditSuggestion | null {
  if (cursor < 0 || cursor > content.length) return null;
  const ext = extensionOf(path);
  const tab = " ".repeat(Math.max(1, tabSize));
  const lineStart = content.lastIndexOf("\n", cursor - 1) + 1;
  let lineEnd = content.indexOf("\n", cursor);
  if (lineEnd === -1) lineEnd = content.length;
  const line = content.slice(lineStart, lineEnd);
  const beforeCursor = content.slice(lineStart, cursor);
  const afterCursor = content.slice(cursor, lineEnd);
  // Only at end of line: accepting must never overwrite typed code.
  if (afterCursor.trim() !== "") return null;
  const trimmed = beforeCursor.trim();
  const indent = indentOf(line);
  const prevLines = content.slice(0, lineStart).split("\n");
  const prevLine = prevLines.length >= 2 ? prevLines[prevLines.length - 2] : "";

  /* ---- repeated pattern with an incremented number ---- */
  // e.g.  const item1 = make(1);   /   const item2 = make(2);   /  <empty>
  //    ->  const item3 = make(3);
  if (trimmed === "" && prevLine.trim() !== "") {
    const beforePrev = prevLines.length >= 3 ? prevLines[prevLines.length - 3] : "";
    const inc = incrementPattern(beforePrev, prevLine);
    if (inc) {
      return { insert: inc, cursorOffset: inc.length, reasonKey: "nextEditPattern" };
    }
    return null;
  }
  if (trimmed === "") return null;

  /* ---- Python ---- */
  if (ext === "py") {
    // def foo(): / if cond: / for x in y: … -> indented body placeholder
    if (/^(?:async\s+)?(?:def|class|if|elif|else|for|while|try|except|finally|with)\b.*:$/.test(trimmed)) {
      const insert = `\n${indent}${tab}pass`;
      return { insert, cursorOffset: insert.length - 4, reasonKey: "nextEditBlock" };
    }
    if (/\bprint$/.test(trimmed)) {
      return { insert: "()", cursorOffset: 1, reasonKey: "nextEditCall" };
    }
    if (/^return$/.test(trimmed)) {
      return { insert: " ", cursorOffset: 1, reasonKey: "nextEditReturn" };
    }
    if (/^import\s+[\w.]+$/.test(trimmed) || /^from\s+[\w.]+\s+import$/.test(trimmed)) {
      return { insert: " ", cursorOffset: 1, reasonKey: "nextEditImport" };
    }
    return null;
  }

  /* ---- HTML ---- */
  if (ext === "html" || ext === "htm") {
    const tag = /<([A-Za-z][\w-]*)(?:\s[^<>]*)?>$/.exec(trimmed);
    if (tag && !VOID_TAGS.has(tag[1].toLowerCase()) && !trimmed.endsWith("/>")) {
      const close = `</${tag[1]}>`;
      if (!line.includes(close)) {
        return { insert: close, cursorOffset: 0, reasonKey: "nextEditTag" };
      }
    }
    return null;
  }

  /* ---- CSS ---- */
  if (ext === "css") {
    // color:  ->  color: |;
    if (/^[-\w]+\s*:$/.test(trimmed)) {
      return { insert: " ;", cursorOffset: 1, reasonKey: "nextEditValue" };
    }
    if (/\{$/.test(trimmed)) {
      const insert = `\n${indent}${tab}\n${indent}}`;
      return { insert, cursorOffset: 1 + indent.length + tab.length, reasonKey: "nextEditBlock" };
    }
    return null;
  }

  if (!JS_LIKE.has(ext) && ext !== "json") return null;

  /* ---- JS/TS and friends ---- */
  // console. -> console.log();
  if (/\bconsole\.$/.test(trimmed)) {
    return { insert: "log();", cursorOffset: 4, reasonKey: "nextEditCall" };
  }
  // import x from -> import x from "|";
  if (/^import\s+.+\s+from$/.test(trimmed)) {
    return { insert: ' "";', cursorOffset: 2, reasonKey: "nextEditImport" };
  }
  // const f = () => -> const f = () => { | };
  if (/=>\s*$/.test(trimmed) && /^(?:const|let|var)\s/.test(trimmed)) {
    const insert = " {};";
    return { insert, cursorOffset: 2, reasonKey: "nextEditBlock" };
  }
  // if (cond) / for (...) / while (...) / else / try -> add a block
  if (
    /^(?:if|for|while|switch|catch)\s*\(.*\)$/.test(trimmed) ||
    /^(?:else|try|finally|do)$/.test(trimmed) ||
    /^else\s+if\s*\(.*\)$/.test(trimmed)
  ) {
    const insert = ` {\n${indent}${tab}\n${indent}}`;
    return { insert, cursorOffset: 3 + indent.length + tab.length, reasonKey: "nextEditBlock" };
  }
  // function foo() / class Foo -> add a block
  if (/^(?:export\s+)?(?:async\s+)?function\s+\w+\s*\([^)]*\)$/.test(trimmed) ||
      /^(?:export\s+)?class\s+\w+(?:\s+extends\s+\w+)?$/.test(trimmed)) {
    const insert = ` {\n${indent}${tab}\n${indent}}`;
    return { insert, cursorOffset: 3 + indent.length + tab.length, reasonKey: "nextEditBlock" };
  }
  // return -> return |;
  if (/^return$/.test(trimmed)) {
    return { insert: " ;", cursorOffset: 1, reasonKey: "nextEditReturn" };
  }
  // const x = -> const x = |;
  if (/^(?:const|let|var)\s+\w+\s*=$/.test(trimmed)) {
    return { insert: " ;", cursorOffset: 1, reasonKey: "nextEditValue" };
  }
  return null;
}

/**
 * When `prev` is `beforePrev` with every number incremented by one
 * (const item1 = make(1); -> const item2 = make(2);), predict the
 * next line with numbers incremented again. Otherwise null.
 */
function incrementPattern(beforePrev: string, prev: string): string | null {
  if (!beforePrev.trim() || !/\d/.test(prev)) return null;
  const nums = (s: string) => [...s.matchAll(/\d+/g)].map((m) => Number(m[0]));
  const a = nums(beforePrev);
  const b = nums(prev);
  if (a.length === 0 || a.length !== b.length) return null;
  if (!b.every((n, i) => n === a[i] + 1)) return null;
  // The non-number skeleton must be identical.
  const skeleton = (s: string) => s.replace(/\d+/g, "#");
  if (skeleton(beforePrev) !== skeleton(prev)) return null;
  return prev.replace(/\d+/g, (m) => String(Number(m) + 1));
}

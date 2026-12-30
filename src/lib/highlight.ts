import { extensionOf } from "./types";

/**
 * Small, dependency-free syntax highlighter producing HTML with tok-* classes.
 * Input is always escaped first — file contents can never inject markup.
 */

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const KEYWORDS: Record<string, string[]> = {
  js: "const let var function return if else for while do switch case break continue new class extends import from export default async await try catch finally throw typeof instanceof in of null undefined true false this".split(" "),
  ts: "const let var function return if else for while switch case break continue new class extends import from export default async await try catch throw typeof instanceof in of null undefined true false this interface type enum implements public private readonly".split(" "),
  py: "def class return if elif else for while import from as pass break continue lambda with try except finally raise yield global nonlocal assert del in is not and or None True False print".split(" "),
  cpp: "int long short char bool void float double auto const static class struct public private protected virtual override return if else for while do switch case break continue new delete this namespace using template typename nullptr true false include".split(" "),
  css: [],
  html: [],
  md: [],
};

function keywordSet(ext: string): Set<string> {
  const key = ext === "tsx" ? "ts" : ext === "mjs" ? "js" : ext === "cc" || ext === "hpp" || ext === "h" ? "cpp" : ext;
  return new Set(KEYWORDS[key] ?? KEYWORDS.js);
}

export function highlightCode(path: string, code: string): string {
  const ext = extensionOf(path);
  if (ext === "html" || ext === "htm") return highlightHtml(code);
  if (ext === "css") return highlightCss(code);
  if (ext === "md") return highlightMarkdown(code);
  return highlightGeneric(code, ext);
}

function highlightGeneric(code: string, ext: string): string {
  const keywords = keywordSet(ext);
  const commentPattern =
    ext === "py" ? String.raw`#[^\n]*` : String.raw`\/\/[^\n]*|\/\*[\s\S]*?\*\/`;
  const tokenRe = new RegExp(
    `(${commentPattern})|("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`(?:\\\\.|[^\`\\\\])*\`)|\\b(\\d+(?:\\.\\d+)?)\\b|\\b([A-Za-z_$][\\w$]*)\\b`,
    "g",
  );
  let out = "";
  let last = 0;
  let bracketDepth = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(code)) !== null) {
    out += escapeHtml(code.slice(last, m.index));
    if (m[1]) out += `<span class="tok-comment">${escapeHtml(m[1])}</span>`;
    else if (m[2]) out += `<span class="tok-string">${escapeHtml(m[2])}</span>`;
    else if (m[3]) out += `<span class="tok-number">${escapeHtml(m[3])}</span>`;
    else if (m[4]) {
      const word = m[4];
      const after = code.slice(m.index + word.length);
      if (keywords.has(word)) out += `<span class="tok-keyword">${escapeHtml(word)}</span>`;
      else if (/^\s*\(/.test(after)) out += `<span class="tok-function">${escapeHtml(word)}</span>`;
      else if (/^[A-Z]/.test(word)) out += `<span class="tok-type">${escapeHtml(word)}</span>`;
      else out += escapeHtml(word);
    } else if (m[5]) {
      const ch = m[5];
      if ("([{".includes(ch)) {
        out += `<span class="tok-bracket-${bracketDepth % 4}">${escapeHtml(ch)}</span>`;
        bracketDepth += 1;
      } else {
        bracketDepth = Math.max(0, bracketDepth - 1);
        out += `<span class="tok-bracket-${bracketDepth % 4}">${escapeHtml(ch)}</span>`;
      }
    }
    last = m.index + m[0].length;
  }
  out += escapeHtml(code.slice(last));
  return out;
}

function highlightHtml(code: string): string {
  return escapeHtml(code)
    .replace(/(&lt;!--[\s\S]*?--&gt;)/g, '<span class="tok-comment">$1</span>')
    .replace(/(&lt;\/?)([a-zA-Z][\w-]*)/g, '$1<span class="tok-keyword">$2</span>')
    .replace(/([\w-]+)=(&quot;[^&]*?&quot;)/g, '<span class="tok-type">$1</span>=<span class="tok-string">$2</span>');
}

function highlightCss(code: string): string {
  return escapeHtml(code)
    .replace(/(\/\*[\s\S]*?\*\/)/g, '<span class="tok-comment">$1</span>')
    .replace(/^([^{}\n]+)(\{)/gm, '<span class="tok-keyword">$1</span>$2')
    .replace(/([\w-]+)(\s*:)/g, '<span class="tok-type">$1</span>$2')
    .replace(/(#[0-9a-fA-F]{3,8}|\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|s|ms)?\b)/g, '<span class="tok-number">$1</span>');
}

function highlightMarkdown(code: string): string {
  return code
    .split("\n")
    .map((line) => {
      if (/^#{1,6}\s/.test(line)) return `<span class="tok-keyword">${escapeHtml(line)}</span>`;
      return escapeHtml(line)
        .replace(/(\*\*[^*]+\*\*)/g, '<span class="tok-type">$1</span>')
        .replace(/(`[^`]+`)/g, '<span class="tok-string">$1</span>');
    })
    .join("\n");
}

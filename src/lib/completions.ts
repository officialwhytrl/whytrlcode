import { extensionOf } from "./types";

export interface Completion {
  label: string;
  insert: string;
  kind: "keyword" | "snippet" | "symbol";
  detail: string;
}

const SNIPPETS: Record<string, Completion[]> = {
  js: [
    { label: "clg", insert: "console.log($1);", kind: "snippet", detail: "console.log" },
    { label: "fn", insert: "function $1($2) {\n  $3\n}", kind: "snippet", detail: "function" },
    { label: "afn", insert: "const $1 = ($2) => {\n  $3\n};", kind: "snippet", detail: "arrow function" },
    { label: "for", insert: "for (let i = 0; i < $1; i++) {\n  $2\n}", kind: "snippet", detail: "for loop" },
    { label: "if", insert: "if ($1) {\n  $2\n}", kind: "snippet", detail: "if statement" },
    { label: "try", insert: "try {\n  $1\n} catch (err) {\n  console.error(err);\n}", kind: "snippet", detail: "try/catch" },
  ],
  html: [
    { label: "html5", insert: '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title>$1</title>\n</head>\n<body>\n  $2\n</body>\n</html>', kind: "snippet", detail: "HTML5 boilerplate" },
    { label: "div", insert: '<div class="$1">$2</div>', kind: "snippet", detail: "div" },
    { label: "btn", insert: '<button id="$1">$2</button>', kind: "snippet", detail: "button" },
  ],
  css: [
    { label: "flex", insert: "display: flex;\nalign-items: center;\njustify-content: center;", kind: "snippet", detail: "flex center" },
    { label: "grid", insert: "display: grid;\ngrid-template-columns: repeat($1, 1fr);\ngap: 1rem;", kind: "snippet", detail: "grid" },
  ],
  py: [
    { label: "def", insert: "def $1($2):\n    $3", kind: "snippet", detail: "function" },
    { label: "main", insert: 'if __name__ == "__main__":\n    $1', kind: "snippet", detail: "main guard" },
    { label: "pr", insert: "print($1)", kind: "snippet", detail: "print" },
  ],
  cpp: [
    { label: "main", insert: "#include <iostream>\n\nint main() {\n    $1\n    return 0;\n}", kind: "snippet", detail: "main" },
    { label: "cout", insert: "std::cout << $1 << std::endl;", kind: "snippet", detail: "std::cout" },
  ],
};

const KEYWORD_COMPLETIONS: Record<string, string[]> = {
  js: "const let function return if else for while class import export async await console document window Math JSON Array Object Promise setTimeout".split(" "),
  py: "def class return if elif else for while import from print len range str int list dict".split(" "),
  cpp: "int void class struct public private return if else for while namespace std cout endl string vector".split(" "),
  css: "display color background margin padding border font-size width height position flex grid".split(" "),
  html: "div span p a img button input form section header footer main nav ul li h1 h2".split(" "),
};

/** Completions for the word being typed, from snippets, keywords and file symbols. */
export function completionsFor(
  path: string,
  content: string,
  prefix: string,
): Completion[] {
  if (!prefix) return [];
  const ext = extensionOf(path);
  const key = ext === "tsx" || ext === "ts" || ext === "mjs" ? "js" : ext === "cc" || ext === "hpp" ? "cpp" : ext;
  const lower = prefix.toLowerCase();
  const out: Completion[] = [];

  for (const snip of SNIPPETS[key] ?? []) {
    if (snip.label.startsWith(lower)) out.push(snip);
  }
  for (const kw of KEYWORD_COMPLETIONS[key] ?? []) {
    if (kw.toLowerCase().startsWith(lower) && kw !== prefix) {
      out.push({ label: kw, insert: kw, kind: "keyword", detail: "keyword" });
    }
  }
  // Symbols already used in this file.
  const seen = new Set<string>();
  for (const m of content.matchAll(/\b[A-Za-z_$][\w$]{2,}\b/g)) {
    const word = m[0];
    if (word.toLowerCase().startsWith(lower) && word !== prefix && !seen.has(word)) {
      seen.add(word);
      out.push({ label: word, insert: word, kind: "symbol", detail: "in this file" });
    }
  }
  return out.slice(0, 12);
}

/** Expand $1/$2 tab stops: returns text with stops removed and cursor offset of $1. */
export function expandSnippet(insert: string): { text: string; cursorOffset: number } {
  const first = insert.indexOf("$1");
  const text = insert.replace(/\$\d/g, "");
  return { text, cursorOffset: first === -1 ? text.length : first };
}

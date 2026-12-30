import { extensionOf } from "./types";

export interface OutlineSymbol {
  name: string;
  kind: "function" | "class" | "heading" | "id" | "variable";
  line: number; // 1-based
}

export function outlineOf(path: string, content: string): OutlineSymbol[] {
  const ext = extensionOf(path);
  const symbols: OutlineSymbol[] = [];
  const lines = content.split("\n");
  lines.forEach((line, i) => {
    const ln = i + 1;
    let m: RegExpExecArray | null;
    if (ext === "md") {
      if ((m = /^(#{1,6})\s+(.+)/.exec(line))) {
        symbols.push({ name: m[2].trim(), kind: "heading", line: ln });
      }
      return;
    }
    if (ext === "html" || ext === "htm") {
      if ((m = /<h([1-6])[^>]*>([^<]+)</.exec(line))) {
        symbols.push({ name: m[2].trim(), kind: "heading", line: ln });
      } else if ((m = /\bid="([^"]+)"/.exec(line))) {
        symbols.push({ name: `#${m[1]}`, kind: "id", line: ln });
      }
      return;
    }
    if (ext === "css") {
      if ((m = /^([.#][\w-]+)\s*\{/.exec(line.trim()))) {
        symbols.push({ name: m[1], kind: "id", line: ln });
      }
      return;
    }
    if (ext === "py") {
      if ((m = /^\s*def\s+(\w+)\s*\(/.exec(line))) {
        symbols.push({ name: `${m[1]}()`, kind: "function", line: ln });
      } else if ((m = /^\s*class\s+(\w+)/.exec(line))) {
        symbols.push({ name: m[1], kind: "class", line: ln });
      }
      return;
    }
    // JS / TS / C++ / others
    if ((m = /\bfunction\s+(\w+)\s*\(/.exec(line))) {
      symbols.push({ name: `${m[1]}()`, kind: "function", line: ln });
    } else if ((m = /\bclass\s+(\w+)/.exec(line))) {
      symbols.push({ name: m[1], kind: "class", line: ln });
    } else if ((m = /\b(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(/.exec(line))) {
      symbols.push({ name: `${m[1]}()`, kind: "function", line: ln });
    } else if ((m = /^\s*(?:[\w:<>&*]+\s+)+(\w+)\s*\([^;]*\)\s*\{/.exec(line)) && ext.startsWith("c")) {
      symbols.push({ name: `${m[1]}()`, kind: "function", line: ln });
    }
  });
  return symbols;
}

/**
 * WHYTRL Code symbol tools (v3.0): word-at-cursor, go-to-definition,
 * find-references and rename.
 *
 * Honest scope: regex-based, not a language server. Definitions are found
 * for function/class/const/let/var/def declarations; references and rename
 * match whole-word occurrences everywhere in file text, including inside
 * strings and comments. Rename therefore deserves a quick review (the
 * editor's version history/snapshots make it easy to undo).
 */

import type { WorkspaceNode } from "./types";

const IDENT_RE = /^[A-Za-z_$][\w$]*$/;

const RESERVED = new Set([
  "break", "case", "catch", "class", "const", "continue", "debugger",
  "default", "delete", "do", "else", "export", "extends", "finally",
  "for", "function", "if", "import", "in", "instanceof", "new", "return",
  "super", "switch", "this", "throw", "try", "typeof", "var", "void",
  "while", "with", "yield", "let", "static", "await", "async", "of",
  "def", "None", "True", "False", "pass", "lambda", "print",
]);

export function isValidIdentifier(name: string): boolean {
  return IDENT_RE.test(name) && !RESERVED.has(name);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word pattern that also handles `$` in identifiers. */
function wordPattern(name: string, flags = "g"): RegExp {
  return new RegExp(`(?<![\\w$])${escapeRegExp(name)}(?![\\w$])`, flags);
}

/**
 * Identifier at a character offset (cursor may sit just after the word).
 * Returns null on whitespace/punctuation/numbers.
 */
export function wordAt(
  content: string,
  offset: number,
): { word: string; start: number; end: number } | null {
  if (!content) return null;
  let pos = Math.min(Math.max(offset, 0), content.length);
  const isWordChar = (ch: string | undefined) => ch !== undefined && /[\w$]/.test(ch);
  if (!isWordChar(content[pos]) && isWordChar(content[pos - 1])) pos -= 1;
  if (!isWordChar(content[pos])) return null;
  let start = pos;
  while (start > 0 && isWordChar(content[start - 1])) start -= 1;
  let end = pos;
  while (end < content.length && isWordChar(content[end])) end += 1;
  const word = content.slice(start, end);
  if (!/^[A-Za-z_$]/.test(word)) return null; // number-like
  return { word, start, end };
}

export interface DefinitionHit {
  path: string;
  line: number; // 1-based
}

/** Declaration sites for `name` across the workspace. */
export function findDefinition(nodes: WorkspaceNode[], name: string): DefinitionHit[] {
  if (!IDENT_RE.test(name)) return [];
  const n = escapeRegExp(name);
  const patterns = [
    new RegExp(`\\bfunction\\s+${n}\\s*\\(`),
    new RegExp(`\\bclass\\s+${n}\\b`),
    new RegExp(`\\b(?:const|let|var)\\s+${n}\\b`),
    new RegExp(`\\bdef\\s+${n}\\s*\\(`),
    new RegExp(`\\b(?:interface|type|enum)\\s+${n}\\b`),
  ];
  const hits: DefinitionHit[] = [];
  for (const node of nodes) {
    if (node.type !== "file" || node.content === undefined) continue;
    node.content.split("\n").forEach((line, i) => {
      if (patterns.some((re) => re.test(line))) {
        hits.push({ path: node.path, line: i + 1 });
      }
    });
  }
  return hits;
}

export interface ReferenceHit {
  path: string;
  line: number; // 1-based
  column: number; // 1-based
  lineText: string;
}

/** Whole-word occurrences of `name`, capped (default 200). */
export function findReferences(
  nodes: WorkspaceNode[],
  name: string,
  cap = 200,
): ReferenceHit[] {
  if (!IDENT_RE.test(name)) return [];
  const hits: ReferenceHit[] = [];
  for (const node of nodes) {
    if (node.type !== "file" || node.content === undefined) continue;
    const lines = node.content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const re = wordPattern(name);
      let m: RegExpExecArray | null;
      while ((m = re.exec(lines[i])) !== null) {
        hits.push({
          path: node.path,
          line: i + 1,
          column: m.index + 1,
          lineText: lines[i],
        });
        if (hits.length >= cap) return hits;
      }
    }
  }
  return hits;
}

export interface RenameResult {
  nodes: WorkspaceNode[];
  count: number;
  filesChanged: number;
}

/**
 * Rename every whole-word occurrence (strings/comments included — see the
 * honest-scope note above). With `scopePath`, only that file is touched.
 * An invalid new name (or renaming to the same name) changes nothing.
 */
export function renameSymbol(
  nodes: WorkspaceNode[],
  oldName: string,
  newName: string,
  scopePath?: string,
): RenameResult {
  if (!IDENT_RE.test(oldName) || !isValidIdentifier(newName) || oldName === newName) {
    return { nodes, count: 0, filesChanged: 0 };
  }
  let count = 0;
  let filesChanged = 0;
  const next = nodes.map((node) => {
    if (node.type !== "file" || node.content === undefined) return node;
    if (scopePath !== undefined && node.path !== scopePath) return node;
    let fileCount = 0;
    const content = node.content.replace(wordPattern(oldName), () => {
      fileCount += 1;
      return newName;
    });
    if (fileCount === 0) return node;
    count += fileCount;
    filesChanged += 1;
    return { ...node, content };
  });
  return { nodes: next, count, filesChanged };
}

export interface ReferenceGroup {
  path: string;
  refs: ReferenceHit[];
}

/** Group reference hits by file, preserving first-seen file order. */
export function groupReferences(refs: ReferenceHit[]): ReferenceGroup[] {
  const groups: ReferenceGroup[] = [];
  const byPath = new Map<string, ReferenceGroup>();
  for (const ref of refs) {
    let group = byPath.get(ref.path);
    if (!group) {
      group = { path: ref.path, refs: [] };
      byPath.set(ref.path, group);
      groups.push(group);
    }
    group.refs.push(ref);
  }
  return groups;
}

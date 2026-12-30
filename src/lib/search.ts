import type { WorkspaceNode } from "./types";

export interface SearchOptions {
  caseSensitive: boolean;
  regex: boolean;
}

export interface SearchMatch {
  nodeId: string;
  path: string;
  line: number; // 1-based
  column: number; // 1-based
  lineText: string;
  matchText: string;
}

function buildRegExp(query: string, options: SearchOptions): RegExp | null {
  if (!query) return null;
  try {
    const source = options.regex
      ? query
      : query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(source, options.caseSensitive ? "g" : "gi");
  } catch {
    return null;
  }
}

export function searchWorkspace(
  nodes: WorkspaceNode[],
  query: string,
  options: SearchOptions,
  maxResults = 500,
): { matches: SearchMatch[]; error?: string } {
  if (!query) return { matches: [] };
  const re = buildRegExp(query, options);
  if (!re) return { matches: [], error: "Invalid regular expression." };
  const matches: SearchMatch[] = [];
  for (const node of nodes) {
    if (node.type !== "file" || node.content === undefined) continue;
    const lines = node.content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(lines[i])) !== null) {
        matches.push({
          nodeId: node.id,
          path: node.path,
          line: i + 1,
          column: m.index + 1,
          lineText: lines[i],
          matchText: m[0],
        });
        if (matches.length >= maxResults) return { matches };
        if (m[0].length === 0) re.lastIndex += 1;
      }
    }
  }
  return { matches };
}

/** Replace all occurrences in one file's content. Returns new content + count. */
export function replaceInContent(
  content: string,
  query: string,
  replacement: string,
  options: SearchOptions,
): { content: string; count: number; error?: string } {
  const re = buildRegExp(query, options);
  if (!re) return { content, count: 0, error: "Invalid regular expression." };
  let count = 0;
  const next = content.replace(re, (...args) => {
    count += 1;
    // Support $1-style group references only in regex mode, like VS Code.
    if (!options.regex) return replacement;
    const groups = args.slice(1, -2) as (string | undefined)[];
    return replacement.replace(/\$(\d)/g, (_, d: string) => groups[Number(d) - 1] ?? "");
  });
  return { content: next, count };
}

export function replaceInWorkspace(
  nodes: WorkspaceNode[],
  query: string,
  replacement: string,
  options: SearchOptions,
): { nodes: WorkspaceNode[]; totalCount: number; filesChanged: number; error?: string } {
  let totalCount = 0;
  let filesChanged = 0;
  const next = nodes.map((node) => {
    if (node.type !== "file" || node.content === undefined) return node;
    const r = replaceInContent(node.content, query, replacement, options);
    if (r.error) return node;
    if (r.count > 0) {
      totalCount += r.count;
      filesChanged += 1;
      return { ...node, content: r.content };
    }
    return node;
  });
  if (query && !buildRegExp(query, options)) {
    return { nodes, totalCount: 0, filesChanged: 0, error: "Invalid regular expression." };
  }
  return { nodes: next, totalCount, filesChanged };
}

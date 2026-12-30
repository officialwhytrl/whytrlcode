import { baseName, newId, parentPath, type WorkspaceNode } from "./types";

/** Normalize a user-typed path: trim, drop leading/trailing slashes, collapse repeats. */
export function normalizePath(raw: string): string {
  return raw
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .replace(/\/{2,}/g, "/");
}

export function findNode(nodes: WorkspaceNode[], path: string): WorkspaceNode | undefined {
  const p = normalizePath(path);
  return nodes.find((n) => n.path === p);
}

export function pathExists(nodes: WorkspaceNode[], path: string): boolean {
  return findNode(nodes, path) !== undefined;
}

/** Ensure ancestor folder nodes exist for a path; returns possibly-extended list. */
function withAncestors(nodes: WorkspaceNode[], path: string): WorkspaceNode[] {
  const parts = path.split("/").slice(0, -1);
  let result = nodes;
  let acc = "";
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    if (!pathExists(result, acc)) {
      result = [...result, { id: newId("d"), path: acc, type: "folder" as const }];
    }
  }
  return result;
}

export interface CreateResult {
  nodes: WorkspaceNode[];
  created?: WorkspaceNode;
  error?: string;
}

export function createFile(
  nodes: WorkspaceNode[],
  rawPath: string,
  content = "",
): CreateResult {
  const path = normalizePath(rawPath);
  if (!path) return { nodes, error: "File name is empty." };
  if (pathExists(nodes, path)) return { nodes, error: `${path} already exists.` };
  const node: WorkspaceNode = { id: newId("f"), path, type: "file", content };
  return { nodes: [...withAncestors(nodes, path), node], created: node };
}

export function createFolder(nodes: WorkspaceNode[], rawPath: string): CreateResult {
  const path = normalizePath(rawPath);
  if (!path) return { nodes, error: "Folder name is empty." };
  if (pathExists(nodes, path)) return { nodes, error: `${path} already exists.` };
  const node: WorkspaceNode = { id: newId("d"), path, type: "folder" };
  return { nodes: [...withAncestors(nodes, path), node], created: node };
}

/** Rename a node (and, for folders, everything under it). New name is a base name or full path. */
export function renameNode(
  nodes: WorkspaceNode[],
  id: string,
  rawNewName: string,
): CreateResult {
  const target = nodes.find((n) => n.id === id);
  if (!target) return { nodes, error: "Item not found." };
  const trimmed = normalizePath(rawNewName);
  if (!trimmed) return { nodes, error: "Name is empty." };
  const parent = parentPath(target.path);
  const newPath = trimmed.includes("/")
    ? trimmed
    : parent
      ? `${parent}/${trimmed}`
      : trimmed;
  if (newPath === target.path) return { nodes, created: target };
  if (pathExists(nodes, newPath)) return { nodes, error: `${newPath} already exists.` };
  if (target.type === "folder" && (newPath + "/").startsWith(target.path + "/")) {
    return { nodes, error: "Cannot move a folder into itself." };
  }
  const renamed = nodes.map((n) => {
    if (n.id === id) return { ...n, path: newPath };
    if (n.path.startsWith(target.path + "/")) {
      return { ...n, path: newPath + n.path.slice(target.path.length) };
    }
    return n;
  });
  return { nodes: withAncestors(renamed, newPath), created: renamed.find((n) => n.id === id) };
}

/** Delete a node and, for folders, everything under it. Returns removed ids too. */
export function deleteNode(
  nodes: WorkspaceNode[],
  id: string,
): { nodes: WorkspaceNode[]; removedIds: string[] } {
  const target = nodes.find((n) => n.id === id);
  if (!target) return { nodes, removedIds: [] };
  const removed = nodes.filter(
    (n) => n.id === id || n.path.startsWith(target.path + "/"),
  );
  return {
    nodes: nodes.filter((n) => !removed.includes(n)),
    removedIds: removed.map((n) => n.id),
  };
}

export function updateContent(
  nodes: WorkspaceNode[],
  id: string,
  content: string,
): WorkspaceNode[] {
  return nodes.map((n) => (n.id === id ? { ...n, content } : n));
}

export interface TreeEntry {
  node: WorkspaceNode;
  depth: number;
}

/** Flatten nodes into display order: folders first, alphabetical, children under parents. */
export function flattenTree(nodes: WorkspaceNode[], collapsed: Set<string>): TreeEntry[] {
  const byParent = new Map<string, WorkspaceNode[]>();
  for (const n of nodes) {
    const p = parentPath(n.path);
    const list = byParent.get(p) ?? [];
    list.push(n);
    byParent.set(p, list);
  }
  const sortFn = (a: WorkspaceNode, b: WorkspaceNode) => {
    if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
    return baseName(a.path).localeCompare(baseName(b.path));
  };
  const out: TreeEntry[] = [];
  const walk = (parent: string, depth: number) => {
    const children = (byParent.get(parent) ?? []).slice().sort(sortFn);
    for (const child of children) {
      out.push({ node: child, depth });
      if (child.type === "folder" && !collapsed.has(child.path)) {
        walk(child.path, depth + 1);
      }
    }
  };
  walk("", 0);
  return out;
}

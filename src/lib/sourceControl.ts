import { createFile, deleteNode, findNode, updateContent } from "./fileTree";
import { newId, type WorkspaceNode } from "./types";

/**
 * Local source control for WHYTRL Code.
 *
 * This is a small, honest, browser-local version history: a "base" snapshot
 * (path -> content) plus a list of commits, each holding a full snapshot.
 * It is NOT Git and it is NOT GitHub — nothing leaves the browser, there are
 * no branches, remotes, merges, or pushes. Staging + committing simply
 * advances the base snapshot for the staged paths.
 */

export interface LocalCommit {
  id: string;
  message: string;
  createdAt: number;
  /** Full snapshot of the base after this commit: path -> content. */
  files: Record<string, string>;
}

export interface FileChange {
  path: string;
  status: "added" | "modified" | "deleted";
  /** Content in the base snapshot ("" when the file is newly added). */
  before: string;
  /** Content in the workspace ("" when the file was deleted). */
  after: string;
}

/** Map of file path -> content for every file node (folders excluded). */
export function filesMap(nodes: WorkspaceNode[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const node of nodes) {
    if (node.type === "file") map[node.path] = node.content ?? "";
  }
  return map;
}

/** Changes between the workspace and a base snapshot, sorted by path. */
export function computeChanges(
  nodes: WorkspaceNode[],
  base: Record<string, string>,
): FileChange[] {
  const current = filesMap(nodes);
  const paths = new Set([...Object.keys(base), ...Object.keys(current)]);
  const changes: FileChange[] = [];
  for (const path of paths) {
    const inBase = Object.prototype.hasOwnProperty.call(base, path);
    const inWorkspace = Object.prototype.hasOwnProperty.call(current, path);
    if (inBase && !inWorkspace) {
      changes.push({ path, status: "deleted", before: base[path], after: "" });
    } else if (!inBase && inWorkspace) {
      changes.push({ path, status: "added", before: "", after: current[path] });
    } else if (base[path] !== current[path]) {
      changes.push({ path, status: "modified", before: base[path], after: current[path] });
    }
  }
  changes.sort((a, b) => a.path.localeCompare(b.path));
  return changes;
}

/**
 * Commit the staged paths: the new base is the old base with each staged
 * path updated to (or removed to match) the workspace. Unstaged changes
 * stay as changes against the new base. The commit stores a full snapshot
 * of the new base so any file can later be restored from it.
 */
export function commitStaged(
  nodes: WorkspaceNode[],
  base: Record<string, string>,
  stagedPaths: string[],
  message: string,
): { commit: LocalCommit; base: Record<string, string> } {
  const current = filesMap(nodes);
  const nextBase: Record<string, string> = { ...base };
  for (const path of stagedPaths) {
    if (Object.prototype.hasOwnProperty.call(current, path)) {
      nextBase[path] = current[path];
    } else {
      delete nextBase[path];
    }
  }
  const commit: LocalCommit = {
    id: newId("c"),
    message: message.trim(),
    createdAt: Date.now(),
    files: { ...nextBase },
  };
  return { commit, base: nextBase };
}

/** Set (creating ancestors if needed) or remove one file in the workspace. */
function setFile(nodes: WorkspaceNode[], path: string, content: string | null): WorkspaceNode[] {
  const existing = findNode(nodes, path);
  if (content === null) {
    return existing ? deleteNode(nodes, existing.id).nodes : nodes;
  }
  if (existing && existing.type === "file") {
    return updateContent(nodes, existing.id, content);
  }
  const withoutFolder = existing ? deleteNode(nodes, existing.id).nodes : nodes;
  const result = createFile(withoutFolder, path, content);
  return result.error ? nodes : result.nodes;
}

/**
 * Restore one path from a commit snapshot: the file is set/created with the
 * commit content, or deleted when the path is absent in that commit.
 */
export function restoreFromCommit(
  nodes: WorkspaceNode[],
  commit: LocalCommit,
  path: string,
): WorkspaceNode[] {
  const content = Object.prototype.hasOwnProperty.call(commit.files, path)
    ? commit.files[path]
    : null;
  return setFile(nodes, path, content);
}

/**
 * Discard the workspace change for one path, reverting it to the base:
 * an added file is deleted, a deleted file is recreated, a modified file
 * gets its base content back.
 */
export function discardChange(
  nodes: WorkspaceNode[],
  base: Record<string, string>,
  path: string,
): WorkspaceNode[] {
  const content = Object.prototype.hasOwnProperty.call(base, path) ? base[path] : null;
  return setFile(nodes, path, content);
}

/**
 * WHYTRL Code workspace sharing + line comments (v3.0).
 *
 * Honest scope: sharing encodes the whole workspace (files only) into a
 * URL fragment (`#w=...`). There is no server and no short link: anyone
 * with the link can read the code, and large workspaces make very long
 * URLs — `shareLink` flags those instead of hiding the problem.
 * Line comments are local annotations stored with the workspace.
 */

import { newId, parentPath, type WorkspaceNode } from "./types";

/** Encoded payloads longer than this make unwieldy URLs. */
export const SHARE_URL_SOFT_LIMIT = 6000;

const MAX_FILES = 500;
const MAX_PATH_LENGTH = 300;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(encoded: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** Encode workspace files (folders are rebuilt on decode) as base64url. */
export function encodeWorkspace(nodes: WorkspaceNode[]): string {
  const files = nodes
    .filter((n) => n.type === "file")
    .map((n) => ({ path: n.path, content: n.content ?? "" }));
  const json = JSON.stringify(files);
  return bytesToBase64Url(new TextEncoder().encode(json));
}

function isSafePath(path: string): boolean {
  return (
    path.length > 0 &&
    path.length <= MAX_PATH_LENGTH &&
    !path.startsWith("/") &&
    !path.includes("\\") &&
    !path.split("/").some((part) => part === "" || part === "." || part === "..")
  );
}

/**
 * Decode a shared workspace. Returns null for anything malformed or unsafe
 * (bad base64, wrong shape, duplicate/unsafe paths, too many files).
 * Folder nodes are rebuilt and every node gets a fresh id.
 */
export function decodeWorkspace(encoded: string): WorkspaceNode[] | null {
  const bytes = base64UrlToBytes(encoded.trim());
  if (!bytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length > MAX_FILES) return null;
  const seen = new Set<string>();
  const files: { path: string; content: string }[] = [];
  for (const entry of parsed) {
    if (typeof entry !== "object" || entry === null) return null;
    const { path, content } = entry as { path?: unknown; content?: unknown };
    if (typeof path !== "string" || typeof content !== "string") return null;
    if (!isSafePath(path) || seen.has(path)) return null;
    seen.add(path);
    files.push({ path, content });
  }
  const folderPaths = new Set<string>();
  for (const file of files) {
    let parent = parentPath(file.path);
    while (parent) {
      folderPaths.add(parent);
      parent = parentPath(parent);
    }
  }
  const folders: WorkspaceNode[] = [...folderPaths]
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b))
    .map((path) => ({ id: newId("d"), path, type: "folder" as const }));
  const fileNodes: WorkspaceNode[] = files.map((f) => ({
    id: newId("f"),
    path: f.path,
    type: "file" as const,
    content: f.content,
  }));
  return [...folders, ...fileNodes];
}

export interface ShareLink {
  url: string;
  /** True when the encoded workspace is too large for a practical URL. */
  tooLarge: boolean;
}

export function shareLink(baseUrl: string, nodes: WorkspaceNode[]): ShareLink {
  const encoded = encodeWorkspace(nodes);
  const base = baseUrl.split("#")[0];
  return {
    url: `${base}#w=${encoded}`,
    tooLarge: encoded.length > SHARE_URL_SOFT_LIMIT,
  };
}

/* ---------------- Line comments ---------------- */

export interface LineComment {
  id: string;
  path: string;
  line: number; // 1-based
  text: string;
  createdAt: number;
  resolved?: boolean;
}

/** Append a comment (blank text is ignored, returning the list unchanged). */
export function addComment(
  comments: LineComment[],
  path: string,
  line: number,
  text: string,
): LineComment[] {
  const trimmed = text.trim();
  if (!trimmed || line < 1) return comments;
  return [
    ...comments,
    { id: newId("c"), path, line, text: trimmed, createdAt: Date.now() },
  ];
}

/** Comments for one file, ordered by line then creation time. */
export function commentsForFile(comments: LineComment[], path: string): LineComment[] {
  return comments
    .filter((c) => c.path === path)
    .sort((a, b) => a.line - b.line || a.createdAt - b.createdAt);
}

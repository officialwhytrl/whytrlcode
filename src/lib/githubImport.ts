import { createFile } from "./fileTree";
import { extensionOf, type WorkspaceNode } from "./types";

/**
 * Import a public GitHub repository into the workspace.
 *
 * Honest scope: this uses GitHub's public, unauthenticated API — no sign-in,
 * no token. Private repositories cannot be imported, and GitHub limits
 * unauthenticated use to about 60 API requests per hour per IP. Only text
 * files are imported, with caps (see MAX_FILES / MAX_FILE_BYTES); binary and
 * oversized files are skipped and reported, never silently dropped.
 */

export const MAX_IMPORT_FILES = 200;
export const MAX_IMPORT_FILE_BYTES = 512 * 1024;

const BINARY_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "ico", "bmp", "tif", "tiff", "avif",
  "pdf", "zip", "tar", "gz", "bz2", "xz", "7z", "rar",
  "exe", "dll", "so", "dylib", "bin", "class", "jar", "war", "o", "a", "lib",
  "mp3", "mp4", "mov", "avi", "mkv", "wav", "ogg", "webm", "flac",
  "woff", "woff2", "ttf", "otf", "eot",
  "psd", "ai", "sketch", "fig", "db", "sqlite", "sqlite3", "pyc", "pickle",
  "dmg", "iso", "img", "deb", "rpm", "msi", "apk",
]);

export interface ParsedGitHubRepo {
  owner: string;
  repo: string;
  branch?: string;
}

function validOwner(owner: string): boolean {
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(owner);
}

function validRepo(repo: string): boolean {
  return /^[A-Za-z0-9._-]+$/.test(repo) && repo !== "." && repo !== "..";
}

function validBranch(branch: string): boolean {
  return (
    branch.length > 0 &&
    !/\s/.test(branch) &&
    !branch.includes("..") &&
    !branch.startsWith("/") &&
    !branch.endsWith("/")
  );
}

function finish(owner: string, repoRaw: string, branch?: string): ParsedGitHubRepo | null {
  const repo = repoRaw.replace(/\.git$/i, "");
  if (!validOwner(owner) || !validRepo(repo)) return null;
  if (branch !== undefined && !validBranch(branch)) return null;
  return branch === undefined ? { owner, repo } : { owner, repo, branch };
}

/**
 * Parse "owner/repo", "owner/repo@branch", or a full
 * https://github.com/owner/repo(.git)(/tree/branch) URL.
 * Returns null for anything else.
 */
export function parseGitHubRepo(input: string): ParsedGitHubRepo | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;

  const urlMatch = /^https?:\/\/(?:www\.)?github\.com\/(.+)$/i.exec(text);
  if (urlMatch) {
    const rest = urlMatch[1].replace(/\/+$/, "");
    const parts = rest.split("/");
    if (parts.length === 2) return finish(parts[0], parts[1]);
    if (parts.length >= 4 && parts[2] === "tree") {
      return finish(parts[0], parts[1], parts.slice(3).join("/"));
    }
    return null;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return null; // other URLs / ssh form

  const at = text.indexOf("@");
  const pathPart = at === -1 ? text : text.slice(0, at);
  const branch = at === -1 ? undefined : text.slice(at + 1);
  const parts = pathPart.split("/");
  if (parts.length !== 2) return null;
  return finish(parts[0], parts[1], branch);
}

export interface GitHubImportResult {
  nodes: WorkspaceNode[];
  owner: string;
  repo: string;
  branch: string;
  /** Paths that were not imported (binary, oversized, vendored, over cap). */
  skipped: string[];
  /** True when the repo had more files than the import cap (or GitHub truncated the tree). */
  truncated: boolean;
}

interface TreeEntry {
  path: string;
  type: string;
  size?: number;
}

function isVendoredPath(path: string): boolean {
  return path.split("/").some((seg) => seg === "node_modules" || seg === ".git");
}

async function fetchOrThrow(fetchFn: typeof fetch, url: string, what: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetchFn(url, { headers: { Accept: "application/vnd.github+json" } });
  } catch {
    throw new Error(
      `Network error while contacting GitHub (${what}). Check your connection and try again.`,
    );
  }
  if (res.status === 404) {
    throw new Error(
      "Repository or branch not found. It may be private or the name/branch may be wrong — " +
        "WHYTRL Code imports public repositories only (no sign-in or token).",
    );
  }
  if (res.status === 403 || res.status === 429) {
    throw new Error(
      "GitHub rate limit reached. Unauthenticated imports allow about 60 API requests " +
        "per hour per IP — please wait a while and try again.",
    );
  }
  if (!res.ok) {
    throw new Error(`GitHub request failed (${what}, HTTP ${res.status}). Please try again.`);
  }
  return res;
}

/**
 * Import a public GitHub repository as workspace nodes (folders included).
 * Throws an Error with a user-readable message on failure.
 */
export async function importGitHubRepo(
  input: string,
  fetchFn: typeof fetch = fetch,
): Promise<GitHubImportResult> {
  const parsed = parseGitHubRepo(input);
  if (!parsed) {
    throw new Error(
      "Enter a repository as owner/repo, owner/repo@branch, or a full https://github.com/owner/repo URL.",
    );
  }
  const { owner, repo } = parsed;

  const repoRes = await fetchOrThrow(
    fetchFn,
    `https://api.github.com/repos/${owner}/${repo}`,
    "repository lookup",
  );
  const repoInfo = (await repoRes.json()) as { default_branch?: string };
  const branch = parsed.branch ?? repoInfo.default_branch ?? "main";

  const treeRes = await fetchOrThrow(
    fetchFn,
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    "file list",
  );
  const treeData = (await treeRes.json()) as { tree?: TreeEntry[]; truncated?: boolean };
  const entries = (treeData.tree ?? [])
    .filter((e) => e.type === "blob")
    .sort((a, b) => a.path.localeCompare(b.path));

  const skipped: string[] = [];
  const eligible: TreeEntry[] = [];
  for (const entry of entries) {
    if (
      isVendoredPath(entry.path) ||
      BINARY_EXTENSIONS.has(extensionOf(entry.path)) ||
      (entry.size !== undefined && entry.size > MAX_IMPORT_FILE_BYTES)
    ) {
      skipped.push(entry.path);
    } else {
      eligible.push(entry);
    }
  }

  let truncated = treeData.truncated === true;
  const toFetch = eligible.slice(0, MAX_IMPORT_FILES);
  if (eligible.length > MAX_IMPORT_FILES) {
    truncated = true;
    for (const extra of eligible.slice(MAX_IMPORT_FILES)) skipped.push(extra.path);
  }

  const branchPath = branch.split("/").map(encodeURIComponent).join("/");
  const contents = new Map<string, string>();
  const queue = [...toFetch];
  async function worker(): Promise<void> {
    for (;;) {
      const entry = queue.shift();
      if (!entry) return;
      const encodedPath = entry.path.split("/").map(encodeURIComponent).join("/");
      const url = `https://raw.githubusercontent.com/${owner}/${repo}/${branchPath}/${encodedPath}`;
      try {
        const res = await fetchFn(url);
        if (!res.ok) {
          skipped.push(entry.path);
          continue;
        }
        const text = await res.text();
        if (text.includes("\0") || text.length > MAX_IMPORT_FILE_BYTES) {
          skipped.push(entry.path);
          continue;
        }
        contents.set(entry.path, text);
      } catch {
        skipped.push(entry.path);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, toFetch.length) }, () => worker()));

  let nodes: WorkspaceNode[] = [];
  for (const entry of toFetch) {
    const content = contents.get(entry.path);
    if (content === undefined) continue;
    const result = createFile(nodes, entry.path, content);
    if (!result.error) nodes = result.nodes;
    else skipped.push(entry.path);
  }

  skipped.sort((a, b) => a.localeCompare(b));
  return { nodes, owner, repo, branch, skipped, truncated };
}

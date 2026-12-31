export type NodeType = "file" | "folder";

export interface WorkspaceNode {
  id: string;
  /** POSIX-style path relative to the workspace root, e.g. "src/main.py". */
  path: string;
  type: NodeType;
  /** File contents; undefined for folders. */
  content?: string;
}

export interface Snapshot {
  id: string;
  label: string;
  createdAt: number;
  nodes: WorkspaceNode[];
}

export interface EditorSettings {
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  minimap: boolean;
  lineNumbers: boolean;
  /** Next-edit ghost-text suggestion (v3.4), local heuristics only. */
  nextEdit: boolean;
}

/** Built-in theme ids, or `ext:<publisher>.<name>:<themeId>` for contributed themes. */
export type ThemeId = string;

export interface Theme {
  id: string;
  name: string;
  dark: boolean;
  /** True when the theme ships with the Themes+ extension pack. */
  extension?: boolean;
}

export const THEMES: Theme[] = [
  { id: "midnight", name: "Midnight", dark: true },
  { id: "nebula", name: "Nebula", dark: true },
  { id: "solarized", name: "Solarized", dark: true },
  { id: "ember", name: "Ember", dark: true },
  { id: "daylight", name: "Daylight", dark: false },
  { id: "ocean", name: "Ocean (Themes+)", dark: true, extension: true },
  { id: "rose", name: "Rose (Themes+)", dark: false, extension: true },
];

export const DEFAULT_SETTINGS: EditorSettings = {
  fontSize: 14,
  tabSize: 2,
  wordWrap: false,
  minimap: true,
  lineNumbers: true,
  nextEdit: true,
};

export function baseName(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

export function parentPath(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx === -1 ? "" : path.slice(0, idx);
}

export function extensionOf(path: string): string {
  const name = baseName(path);
  const idx = name.lastIndexOf(".");
  return idx === -1 ? "" : name.slice(idx + 1).toLowerCase();
}

export function languageOf(path: string): string {
  switch (extensionOf(path)) {
    case "html":
    case "htm":
      return "HTML";
    case "css":
      return "CSS";
    case "js":
    case "mjs":
      return "JavaScript";
    case "ts":
    case "tsx":
      return "TypeScript";
    case "py":
      return "Python";
    case "cpp":
    case "cc":
    case "cxx":
    case "hpp":
    case "h":
      return "C++";
    case "md":
      return "Markdown";
    case "json":
      return "JSON";
    case "csv":
      return "CSV";
    case "png":
    case "jpg":
    case "jpeg":
    case "gif":
    case "webp":
    case "svg":
      return "Image";
    default:
      return "Plain Text";
  }
}

let counter = 0;
export function newId(prefix = "n"): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

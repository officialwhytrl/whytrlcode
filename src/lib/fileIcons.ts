/**
 * File-type icon mapping (v3.5 professional polish).
 * Pure data: maps a path to an icon kind + brand-ish accent color,
 * rendered as inline SVG by src/components/icons.tsx. Colors are
 * muted to sit calmly in every theme (VS Code-style, not emoji).
 */

export type FileIconKind =
  | "folder" | "folder-open" | "html" | "css" | "js" | "ts" | "python"
  | "cpp" | "markdown" | "json" | "image" | "config" | "lock" | "git"
  | "test" | "archive" | "text" | "file";

export interface FileIconSpec {
  kind: FileIconKind;
  /** Accent color for the glyph (works on dark and light). */
  color: string;
  /** Short label drawn inside the file glyph, e.g. "JS". */
  label?: string;
}

const BY_EXTENSION: Record<string, FileIconSpec> = {
  html: { kind: "html", color: "#e34c26", label: "<>" },
  htm: { kind: "html", color: "#e34c26", label: "<>" },
  css: { kind: "css", color: "#3b82f6", label: "#" },
  scss: { kind: "css", color: "#d16ba5", label: "#" },
  sass: { kind: "css", color: "#d16ba5", label: "#" },
  less: { kind: "css", color: "#4a7fb5", label: "#" },
  js: { kind: "js", color: "#d9a514", label: "JS" },
  mjs: { kind: "js", color: "#d9a514", label: "JS" },
  cjs: { kind: "js", color: "#d9a514", label: "JS" },
  jsx: { kind: "js", color: "#38b6c9", label: "JSX" },
  ts: { kind: "ts", color: "#3178c6", label: "TS" },
  tsx: { kind: "ts", color: "#38b6c9", label: "TSX" },
  py: { kind: "python", color: "#4b8bbe", label: "PY" },
  cpp: { kind: "cpp", color: "#5b8db8", label: "C++" },
  cc: { kind: "cpp", color: "#5b8db8", label: "C++" },
  cxx: { kind: "cpp", color: "#5b8db8", label: "C++" },
  c: { kind: "cpp", color: "#7a9cc4", label: "C" },
  h: { kind: "cpp", color: "#9db8d2", label: "H" },
  hpp: { kind: "cpp", color: "#9db8d2", label: "H" },
  md: { kind: "markdown", color: "#7c93b8", label: "M↓" },
  markdown: { kind: "markdown", color: "#7c93b8", label: "M↓" },
  json: { kind: "json", color: "#c9a227", label: "{}" },
  jsonc: { kind: "json", color: "#c9a227", label: "{}" },
  png: { kind: "image", color: "#a78bfa" },
  jpg: { kind: "image", color: "#a78bfa" },
  jpeg: { kind: "image", color: "#a78bfa" },
  gif: { kind: "image", color: "#a78bfa" },
  svg: { kind: "image", color: "#e8a13a" },
  webp: { kind: "image", color: "#a78bfa" },
  ico: { kind: "image", color: "#a78bfa" },
  toml: { kind: "config", color: "#9a7b4f" },
  yaml: { kind: "config", color: "#b04a4a" },
  yml: { kind: "config", color: "#b04a4a" },
  ini: { kind: "config", color: "#8a93a6" },
  env: { kind: "lock", color: "#c9a227" },
  lock: { kind: "lock", color: "#8a93a6" },
  zip: { kind: "archive", color: "#b08954" },
  tar: { kind: "archive", color: "#b08954" },
  gz: { kind: "archive", color: "#b08954" },
  whyext: { kind: "archive", color: "#7c6bd9" },
  vsix: { kind: "archive", color: "#7c6bd9" },
  txt: { kind: "text", color: "#8a93a6" },
  log: { kind: "text", color: "#8a93a6" },
  csv: { kind: "text", color: "#4caf7d", label: "CSV" },
  sh: { kind: "text", color: "#6fae6f", label: "$_" },
  why: { kind: "text", color: "#7c6bd9", label: "?" },
};

const BY_NAME: Record<string, FileIconSpec> = {
  "package.json": { kind: "json", color: "#b04a4a", label: "{}" },
  "package-lock.json": { kind: "lock", color: "#8a93a6" },
  "tsconfig.json": { kind: "ts", color: "#3178c6", label: "TS" },
  ".gitignore": { kind: "git", color: "#e34c26" },
  ".env": { kind: "lock", color: "#c9a227" },
  ".env.example": { kind: "lock", color: "#c9a227" },
  "readme.md": { kind: "markdown", color: "#5b9bd5", label: "M↓" },
  "license": { kind: "text", color: "#c9a227" },
  "dockerfile": { kind: "config", color: "#3b82f6" },
  "manifest.webmanifest": { kind: "json", color: "#7c6bd9", label: "{}" },
};

const TEST_PATTERN = /(^|[./_-])(test|spec)\.[a-z]+$/i;

/** Icon spec for a workspace path (file). Never throws. */
export function fileIconSpec(path: string): FileIconSpec {
  const name = (path.split("/").pop() ?? path).toLowerCase();
  if (BY_NAME[name]) return BY_NAME[name];
  if (TEST_PATTERN.test(name)) return { kind: "test", color: "#4caf7d" };
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1) : "";
  return BY_EXTENSION[ext] ?? { kind: "file", color: "#8a93a6" };
}

export function folderIconSpec(open: boolean): FileIconSpec {
  return { kind: open ? "folder-open" : "folder", color: "#d9a514" };
}

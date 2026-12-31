"use client";

/**
 * WHYTRL Code icon set (v3.5 professional polish).
 * One inline-SVG family: 24×24 grid, 1.7 stroke, round caps/joins,
 * currentColor — the VS Code (Codicon-style) look, drawn for WHYTRL.
 * No emoji anywhere in the chrome.
 */

import type { ReactNode } from "react";
import { fileIconSpec, folderIconSpec } from "@/lib/fileIcons";

export type IconName =
  | "files" | "search" | "source" | "outline" | "references" | "problems"
  | "history" | "sparkle" | "debug" | "tests" | "tasks" | "extensions"
  | "comments" | "settings" | "play" | "pause" | "stop" | "step" | "close"
  | "check" | "error" | "warning" | "info" | "plus" | "upload" | "download"
  | "trash" | "edit" | "chevron-right" | "chevron-down" | "chevron-left"
  | "arrow-left" | "arrow-up" | "arrow-down" | "share" | "command" | "eye"
  | "eye-off" | "terminal" | "output" | "folder" | "folder-open" | "file"
  | "new-file" | "zip" | "star" | "dot" | "circle" | "info-circle"
  | "install" | "zen" | "format" | "rename" | "definition" | "snapshot"
  | "restore" | "diff" | "branch" | "clock" | "zap" | "book" | "key"
  | "lock" | "image" | "archive" | "git" | "test-file" | "spinner";

const PATHS: Record<IconName, ReactNode> = {
  files: (<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></>),
  search: (<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></>),
  source: (<><circle cx="6" cy="5" r="2.4" /><circle cx="6" cy="19" r="2.4" /><circle cx="18" cy="7" r="2.4" /><path d="M6 7.4v9.2M18 9.4c0 4.5-6 3.4-9.4 5.2" /></>),
  outline: (<><path d="M8 6h13M8 12h13M8 18h13" /><circle cx="4" cy="6" r="1" fill="currentColor" stroke="none" /><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="4" cy="18" r="1" fill="currentColor" stroke="none" /></>),
  references: (<><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3" /></>),
  problems: (<><path d="M12 4 2.8 20h18.4Z" /><path d="M12 10v4.4" /><circle cx="12" cy="17.2" r=".9" fill="currentColor" stroke="none" /></>),
  history: (<><path d="M4.5 5.5A8.5 8.5 0 1 1 3.6 13" /><path d="M3.4 4.6v4.4h4.4" /><path d="M12 8v4.6l3 1.8" /></>),
  sparkle: (<><path d="M12 3.5 13.8 9l5.5 1.8-5.5 1.8L12 18l-1.8-5.4L4.7 10.8 10.2 9Z" /><path d="M18.6 15.6l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7Z" /></>),
  debug: (<><path d="M8.5 8.5a3.5 3.5 0 0 1 7 0" /><rect x="6" y="8.5" width="12" height="10" rx="5" /><path d="M12 8.5v10M6 13H3.2M20.8 13H18M7.5 17.5 4.8 20M16.5 17.5l2.7 2.5M7.5 10 5 7.6M16.5 10 19 7.6" /></>),
  tests: (<><path d="M10 3.5h4M10.8 3.5v5.2L5.4 18a2 2 0 0 0 1.8 3h9.6a2 2 0 0 0 1.8-3L13.2 8.7V3.5" /><path d="M8.2 14.5h7.6" /></>),
  tasks: (<><rect x="4" y="4.5" width="16" height="15" rx="2.5" /><path d="m8 9 2.2 2.2L8 13.4M12.6 15.2H16" /></>),
  extensions: (<><path d="M9.5 4.5a2.3 2.3 0 1 1 4.6.9c.2 1 .9 1.6 1.9 1.7h3.5v6.4a2.3 2.3 0 1 1-4.6.9c-.2 1-.9 1.6-1.9 1.7H9.5v3.4H4.5v-6.4a2.3 2.3 0 1 0 .9-4.6c1-.2 1.6-.9 1.7-1.9Z" transform="translate(0.6 0.4) scale(0.95)" /></>),
  comments: (<><path d="M20 15.5a2 2 0 0 1-2 2H8.5L4 21v-15.5A2 2 0 0 1 6 3.5h12a2 2 0 0 1 2 2Z" /><path d="M8 8.5h8M8 12h5" /></>),
  settings: (<><circle cx="12" cy="12" r="3.2" /><path d="M12 3.4v2.6M12 18v2.6M3.4 12H6M18 12h2.6M5.9 5.9l1.9 1.9M16.2 16.2l1.9 1.9M18.1 5.9l-1.9 1.9M7.8 16.2l-1.9 1.9" /></>),
  play: (<path d="M7.5 4.8v14.4L19 12Z" fill="currentColor" stroke="none" />),
  pause: (<><rect x="6.5" y="4.8" width="3.6" height="14.4" rx="1" fill="currentColor" stroke="none" /><rect x="13.9" y="4.8" width="3.6" height="14.4" rx="1" fill="currentColor" stroke="none" /></>),
  stop: (<rect x="6.5" y="6.5" width="11" height="11" rx="1.6" fill="currentColor" stroke="none" />),
  step: (<><path d="M6 5.5v13" /><path d="M10 7.5 17 12l-7 4.5Z" fill="currentColor" stroke="none" /></>),
  close: (<path d="M6 6l12 12M18 6 6 18" />),
  check: (<path d="m4.5 12.5 5 5 10-11" />),
  error: (<><circle cx="12" cy="12" r="8.6" /><path d="m9 9 6 6M15 9l-6 6" /></>),
  warning: (<><path d="M12 4 2.8 20h18.4Z" /><path d="M12 10v4.4" /><circle cx="12" cy="17.2" r=".9" fill="currentColor" stroke="none" /></>),
  info: (<><circle cx="12" cy="12" r="8.6" /><path d="M12 11v5" /><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none" /></>),
  "info-circle": (<><circle cx="12" cy="12" r="8.6" /><path d="M12 11v5" /><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none" /></>),
  plus: (<path d="M12 5v14M5 12h14" />),
  upload: (<><path d="M12 16V4.5M7 9l5-4.5L17 9" /><path d="M4.5 19.5h15" /></>),
  download: (<><path d="M12 4.5V16M7 11.5l5 4.5 5-4.5" /><path d="M4.5 19.5h15" /></>),
  trash: (<><path d="M4.5 6.5h15M9.5 6V4.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V6M6.5 6.5l.8 12a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9l.8-12M10 10.5v6M14 10.5v6" /></>),
  edit: (<><path d="M15.5 4.6a2.1 2.1 0 0 1 3 3L8.2 17.9 3.8 19.2l1.3-4.4Z" /><path d="m13.8 6.3 3 3" /></>),
  "chevron-right": (<path d="m9 5 7 7-7 7" />),
  "chevron-down": (<path d="m5 9 7 7 7-7" />),
  "chevron-left": (<path d="m15 5-7 7 7 7" />),
  "arrow-left": (<><path d="M20 12H4.5M10 6l-6 6 6 6" /></>),
  "arrow-up": (<path d="M12 19V5M6 11l6-6 6 6" />),
  "arrow-down": (<path d="M12 5v14M6 13l6 6 6-6" />),
  share: (<><circle cx="6" cy="12" r="2.6" /><circle cx="17.5" cy="5.5" r="2.6" /><circle cx="17.5" cy="18.5" r="2.6" /><path d="m8.3 10.8 6.9-4M8.3 13.2l6.9 4" /></>),
  command: (<path d="M9.5 9.5v5a2.5 2.5 0 1 0 2.5-2.5h0a2.5 2.5 0 1 0 2.5 2.5v-5a2.5 2.5 0 1 0-2.5 2.5h0a2.5 2.5 0 1 0-2.5-2.5Z" />),
  eye: (<><path d="M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12Z" /><circle cx="12" cy="12" r="3" /></>),
  "eye-off": (<><path d="M4 4l16 16M9.9 6.2A9.6 9.6 0 0 1 12 5.8c6 0 9.2 6.2 9.2 6.2a17 17 0 0 1-2.7 3.3M6 8A16.4 16.4 0 0 0 2.8 12S6 18.2 12 18.2c1.2 0 2.3-.3 3.3-.7" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>),
  terminal: (<><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="m7.5 9.5 3 2.7-3 2.7M12.8 15.4h4" /></>),
  output: (<><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M7.5 9h9M7.5 12.5h9M7.5 16h5" /></>),
  folder: (<path d="M3.5 7A1.8 1.8 0 0 1 5.3 5.2h4l2.2 2.6h7.2A1.8 1.8 0 0 1 20.5 9.6v7.6a1.8 1.8 0 0 1-1.8 1.8H5.3a1.8 1.8 0 0 1-1.8-1.8Z" />),
  "folder-open": (<><path d="M3.5 7A1.8 1.8 0 0 1 5.3 5.2h4l2.2 2.6h7.2A1.8 1.8 0 0 1 20.5 9.6" /><path d="m5.4 10.2-1.6 7.4a1.8 1.8 0 0 0 1.8 2.2h12.3a1.8 1.8 0 0 0 1.8-1.4l1-5.6a1.8 1.8 0 0 0-1.8-2.2H7.2a1.8 1.8 0 0 0-1.8 1.4Z" /></>),
  file: (<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5" /></>),
  "new-file": (<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5M12 11.5v6M9 14.5h6" /></>),
  zip: (<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5M10.5 8h3v2.4h-3zM10.5 12.8h3v2.4h-3z" /></>),
  star: (<path d="m12 3.8 2.5 5.2 5.7.7-4.2 4 1.1 5.6L12 16.6l-5.1 2.7L8 13.7l-4.2-4 5.7-.7Z" />),
  dot: (<circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none" />),
  circle: (<circle cx="12" cy="12" r="7.5" />),
  install: (<><path d="M12 4v10.5M7.5 10.5 12 15l4.5-4.5" /><path d="M4.5 19.5h15" /></>),
  zen: (<><circle cx="12" cy="12" r="8.4" /><circle cx="12" cy="12" r="2.6" /></>),
  format: (<><path d="M5 5.5h14M8 5.5v3M5 10.5h14M16 10.5v3M5 15.5h14M10 15.5v3" /></>),
  rename: (<><path d="M4.5 19.5h15" /><path d="M15.8 4.4a2 2 0 0 1 2.8 2.8L9.4 16.4l-3.9 1 1-3.9Z" /></>),
  definition: (<><path d="M12 4.5v13M6.5 12.5 12 18l5.5-5.5" /><path d="M5 20.5h14" /></>),
  snapshot: (<><rect x="3.5" y="7" width="17" height="12.5" rx="2.5" /><path d="M8.5 7 10 4.5h4L15.5 7" /><circle cx="12" cy="13.2" r="3.4" /></>),
  restore: (<><path d="M4.8 5.2A8.5 8.5 0 1 1 3.9 13" /><path d="M3.7 4.3v4.4h4.4" /></>),
  diff: (<><path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M12 4v16" strokeDasharray="2.4 2.6" /></>),
  branch: (<><circle cx="6" cy="5" r="2.4" /><circle cx="6" cy="19" r="2.4" /><circle cx="18" cy="7" r="2.4" /><path d="M6 7.4v9.2M18 9.4c0 4.5-6 3.4-9.4 5.2" /></>),
  clock: (<><circle cx="12" cy="12" r="8.6" /><path d="M12 7.5V12l3 1.8" /></>),
  zap: (<path d="M13 2.8 4.8 13.4H11L9.8 21.2l8.4-10.8h-6.4Z" />),
  book: (<><path d="M5 4.5A1.8 1.8 0 0 1 6.8 2.7H19v16.6H6.8A1.8 1.8 0 0 0 5 21.1Z" /><path d="M5 17.5V4.5M19 19.3H6.8" /></>),
  key: (<><circle cx="8" cy="15.5" r="4.8" /><path d="m11.5 12 8-8M16.5 7.5l3 3M13.8 10.2l2.4 2.4" /></>),
  lock: (<><rect x="5.5" y="10.5" width="13" height="9.5" rx="2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /><circle cx="12" cy="15.2" r="1.3" fill="currentColor" stroke="none" /></>),
  image: (<><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="m5 18 5-5 3 3 2.5-2.5L20 18" /></>),
  archive: (<><rect x="3.5" y="4.5" width="17" height="4.5" rx="1.4" /><path d="M5.5 9v9.2A1.8 1.8 0 0 0 7.3 20h9.4a1.8 1.8 0 0 0 1.8-1.8V9M10 13h4" /></>),
  git: (<><circle cx="12" cy="12" r="3.4" /><path d="M12 2.8v5.8M12 15.4v5.8" /></>),
  "test-file": (<><path d="M10 3.5h4M10.8 3.5v5.2L5.4 18a2 2 0 0 0 1.8 3h9.6a2 2 0 0 0 1.8-3L13.2 8.7V3.5" /><path d="m9 15.5 2 2 4-4" /></>),
  spinner: (<path d="M12 3a9 9 0 1 0 9 9" />),
};

export function Icon({
  name,
  size = 16,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

/** WHYTRL wordmark glyph — angle brackets in a rounded square. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      className="logo-mark-svg"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="whytrl-logo-g" x1="0" y1="0" x2="32" y2="32">
          <stop offset="0%" stopColor="var(--accent)" />
          <stop offset="100%" stopColor="var(--accent2)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#whytrl-logo-g)" />
      <path
        d="M11.5 10.5 6.8 16l4.7 5.5M20.5 10.5l4.7 5.5-4.7 5.5"
        fill="none"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** File/folder glyph with per-type accent color + tiny label. */
export function FileIcon({
  path,
  folder,
  open,
  size = 16,
}: {
  path?: string;
  folder?: boolean;
  open?: boolean;
  size?: number;
}) {
  const spec = folder ? folderIconSpec(!!open) : fileIconSpec(path ?? "");
  if (spec.kind === "folder" || spec.kind === "folder-open") {
    return (
      <span className="file-icon" style={{ color: spec.color }} aria-hidden="true">
        <Icon name={spec.kind === "folder-open" ? "folder-open" : "folder"} size={size} />
      </span>
    );
  }
  if (spec.kind === "image" || spec.kind === "lock" || spec.kind === "archive" || spec.kind === "git" || spec.kind === "test") {
    const name: IconName =
      spec.kind === "image" ? "image"
      : spec.kind === "lock" ? "lock"
      : spec.kind === "archive" ? "archive"
      : spec.kind === "git" ? "git"
      : "test-file";
    return (
      <span className="file-icon" style={{ color: spec.color }} aria-hidden="true">
        <Icon name={name} size={size} />
      </span>
    );
  }
  return (
    <span className="file-icon file-icon-labeled" style={{ color: spec.color }} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
        <path
          d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
          opacity="0.55"
        />
        <path d="M14 3v5h5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" opacity="0.55" />
        {spec.label && (
          <text
            x="12"
            y="17.6"
            textAnchor="middle"
            fontSize={spec.label.length > 2 ? 5.4 : 6.4}
            fontWeight="800"
            fontFamily="ui-monospace, Consolas, monospace"
            fill="currentColor"
          >
            {spec.label}
          </text>
        )}
      </svg>
    </span>
  );
}

const EXT_TILE_COLORS = [
  "#2f81f7", "#7c6bd9", "#0e9bc4", "#3fb68b",
  "#d97706", "#d81b60", "#5b8db8", "#8b5cf6",
];

/**
 * Extension tile: professional monogram instead of emoji artwork.
 * Deterministic color from the extension name, initials inside.
 */
export function ExtIcon({ name, size = 42 }: { name: string; size?: number }) {
  const words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const initials = (words.slice(0, 2).map((w) => w[0]).join("") || "EX").toUpperCase();
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const bg = EXT_TILE_COLORS[hash % EXT_TILE_COLORS.length];
  return (
    <span
      className="ext-icon"
      aria-hidden="true"
      style={{
        width: size, height: size, background: bg, color: "#fff",
        fontSize: Math.round(size * 0.36), fontWeight: 800, letterSpacing: ".02em",
      }}
    >
      {initials}
    </span>
  );
}

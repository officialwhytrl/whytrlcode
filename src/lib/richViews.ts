/**
 * WHYTRL Code rich-view helpers (v3.0): CSV parsing, hex-color finding /
 * replacement, image detection, and a simple Markdown <-> plain-text
 * conversion for the rendered-edit toggle.
 *
 * Honest scope: the Markdown conversion is intentionally basic. Heading
 * (`# `) and list (`- `) markers are kept in the plain text so the
 * conversion round-trips; bold/code/link markup is stripped and does not
 * come back. It is for quick text edits, not a WYSIWYG editor.
 */

import { extensionOf } from "./types";

/** Parse CSV text: quoted fields, commas/newlines in quotes, CRLF, "" escapes. */
export function parseCsv(text: string): string[][] {
  if (text === "") return [];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && field === "") {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ",") {
      endField();
      i += 1;
      continue;
    }
    if (ch === "\r") {
      if (text[i + 1] === "\n") i += 1;
      endRow();
      i += 1;
      continue;
    }
    if (ch === "\n") {
      endRow();
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  // Final field/row unless the text ended exactly on a newline.
  if (field !== "" || row.length > 0) endRow();
  return rows;
}

export interface ColorHit {
  /** Normalized lowercase #rrggbb. */
  hex: string;
  /** 1-based line of the first occurrence. */
  line: number;
  count: number;
}

function normalizeHex(hex: string): string {
  const body = hex.replace(/^#/, "").toLowerCase();
  if (body.length === 3) {
    return "#" + body.split("").map((c) => c + c).join("");
  }
  return "#" + body;
}

/** Unique hex colors (#rgb / #rrggbb) in content, in first-seen order. */
export function findColors(content: string): ColorHit[] {
  const byHex = new Map<string, ColorHit>();
  const re = /(?<![\w#])#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-fA-F])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    const hex = normalizeHex(m[0]);
    const existing = byHex.get(hex);
    if (existing) {
      existing.count += 1;
    } else {
      const line = content.slice(0, m.index).split("\n").length;
      byHex.set(hex, { hex, line, count: 1 });
    }
  }
  return [...byHex.values()];
}

/**
 * Replace every occurrence of a hex color (case-insensitive; #rgb and
 * #rrggbb spellings of the same color both match). Invalid target hex
 * leaves the content unchanged.
 */
export function replaceColor(content: string, fromHex: string, toHex: string): string {
  if (!/^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(toHex.trim())) return content;
  if (!/^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(fromHex.trim())) return content;
  const target = normalizeHex(toHex.trim());
  const from = normalizeHex(fromHex.trim());
  const body = from.slice(1);
  const short =
    body[0] === body[1] && body[2] === body[3] && body[4] === body[5]
      ? `#${body[0]}${body[2]}${body[4]}`
      : null;
  const alternatives = short ? `${from}|${short}` : from;
  const re = new RegExp(`(?<![\\w#])(?:${alternatives})(?![0-9a-fA-F])`, "gi");
  return content.replace(re, target);
}

export function isImagePath(path: string): boolean {
  return ["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(extensionOf(path));
}

/**
 * Markdown -> editable plain text. Heading/list markers are kept so the
 * way back is lossless for structure; **bold**, `code` and [links](url)
 * are reduced to their text.
 */
export function markdownToPlain(md: string): string {
  return md
    .split("\n")
    .map((line) =>
      line
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"),
    )
    .join("\n");
}

/** Plain text (with `# ` / `- ` markers) -> Markdown, final newline ensured. */
export function plainToMarkdown(text: string): string {
  const trimmed = text.replace(/\n+$/, "");
  return trimmed === "" ? "" : trimmed + "\n";
}

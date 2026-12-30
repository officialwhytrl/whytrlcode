"use client";

import { useMemo, useState } from "react";
import {
  findColors,
  isImagePath,
  markdownToPlain,
  parseCsv,
  plainToMarkdown,
  replaceColor,
  type ColorHit,
} from "@/lib/richViews";
import { markdownToHtml } from "@/lib/run";
import { extensionOf, type WorkspaceNode } from "@/lib/types";

interface RichViewProps {
  node: WorkspaceNode;
  onChange: (content: string) => void;
  onClose: () => void;
}

const MAX_CSV_ROWS = 500;

function JsonTree({ value, label }: { value: unknown; label: string }) {
  if (Array.isArray(value)) {
    return (
      <details open>
        <summary>
          <code>{label}</code> <span className="muted">[{value.length}]</span>
        </summary>
        <div style={{ marginLeft: "1.1rem" }}>
          {value.map((item, i) => (
            <JsonTree key={i} value={item} label={String(i)} />
          ))}
        </div>
      </details>
    );
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>);
    return (
      <details open>
        <summary>
          <code>{label}</code> <span className="muted">{"{"}{entries.length}{"}"}</span>
        </summary>
        <div style={{ marginLeft: "1.1rem" }}>
          {entries.map(([key, item]) => (
            <JsonTree key={key} value={item} label={key} />
          ))}
        </div>
      </details>
    );
  }
  const className =
    typeof value === "string" ? "ok-t" : typeof value === "number" ? "warn-t" : "muted";
  return (
    <div>
      <code>{label}</code>:{" "}
      <code className={className}>
        {typeof value === "string" ? JSON.stringify(value) : String(value)}
      </code>
    </div>
  );
}

function ColorRow({
  color,
  content,
  onChange,
}: {
  color: ColorHit;
  content: string;
  onChange: (content: string) => void;
}) {
  const [hexText, setHexText] = useState(color.hex);
  const apply = (next: string) => {
    if (/^#[0-9a-fA-F]{6}$/.test(next.trim())) {
      onChange(replaceColor(content, color.hex, next.trim().toLowerCase()));
    }
  };
  return (
    <div className="row" style={{ alignItems: "center" }}>
      <span
        aria-hidden
        style={{
          display: "inline-block",
          width: "1.1rem",
          height: "1.1rem",
          borderRadius: ".25rem",
          border: "1px solid var(--border, #8886)",
          background: color.hex,
          flexShrink: 0,
        }}
      />
      <code>{color.hex}</code>
      <span className="muted">
        line {color.line} · {color.count}×
      </span>
      <input
        type="color"
        aria-label={`Pick a replacement for ${color.hex}`}
        value={color.hex}
        onChange={(e) => apply(e.target.value)}
      />
      <input
        className="field"
        aria-label={`Hex value replacing ${color.hex}`}
        value={hexText}
        style={{ width: "6.5rem" }}
        onChange={(e) => setHexText(e.target.value)}
        onBlur={() => apply(hexText)}
        onKeyDown={(e) => {
          if (e.key === "Enter") apply(hexText);
        }}
      />
    </div>
  );
}

/**
 * Rich file view: JSON tree, CSV table, image, rendered Markdown with a
 * plain-text edit toggle, and a hex-color editor for CSS/HTML/JS.
 * Honest scope: Markdown "rendered edit" keeps # / - markers and strips
 * bold/code/link markup; binary images only display from data: URLs
 * (SVG text is rendered from its markup).
 */
export default function RichView({ node, onChange, onClose }: RichViewProps) {
  const content = node.content ?? "";
  const ext = extensionOf(node.path);
  const [editingMarkdown, setEditingMarkdown] = useState(false);
  const [plainText, setPlainText] = useState("");

  const json = useMemo(() => {
    if (ext !== "json") return null;
    try {
      return { value: JSON.parse(content) as unknown, error: null as string | null };
    } catch (err) {
      return {
        value: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [ext, content]);

  const csvRows = useMemo(
    () => (ext === "csv" ? parseCsv(content) : []),
    [ext, content],
  );
  const colors = useMemo(
    () =>
      ["css", "scss", "html", "htm", "js", "mjs", "ts", "tsx"].includes(ext)
        ? findColors(content)
        : [],
    [ext, content],
  );

  let body: React.ReactNode;
  if (ext === "json" && json) {
    body = json.error ? (
      <p className="err">Invalid JSON: {json.error}</p>
    ) : (
      <div className="scroll" style={{ maxHeight: "70vh" }}>
        <JsonTree value={json.value} label={node.path} />
      </div>
    );
  } else if (ext === "csv") {
    const [header, ...rows] = csvRows;
    body =
      csvRows.length === 0 ? (
        <p className="muted">This CSV file is empty.</p>
      ) : (
        <div className="scroll" style={{ maxHeight: "70vh", overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse" }}>
            <thead>
              <tr>
                {header.map((cell, i) => (
                  <th
                    key={i}
                    style={{
                      textAlign: "left",
                      padding: ".3rem .6rem",
                      borderBottom: "2px solid var(--border, #8886)",
                    }}
                  >
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, MAX_CSV_ROWS).map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td
                      key={c}
                      style={{
                        padding: ".3rem .6rem",
                        borderBottom: "1px solid var(--border, #8883)",
                      }}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > MAX_CSV_ROWS && (
            <p className="muted">
              Showing first {MAX_CSV_ROWS} of {rows.length} rows.
            </p>
          )}
        </div>
      );
  } else if (isImagePath(node.path)) {
    const src = content.trimStart().startsWith("data:image/")
      ? content.trim()
      : ext === "svg" && content.includes("<svg")
        ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`
        : null;
    body = src ? (
      // User's own workspace image (data URL / SVG text); next/image cannot
      // optimize arbitrary data URLs, so a plain img is correct here.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={node.path}
        style={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain" }}
      />
    ) : (
      <p className="muted">
        No image data to show. WHYTRL Code stores files as text, so binary
        images display only when the file content is a data: URL
        (SVG markup is rendered directly).
      </p>
    );
  } else if (ext === "md" || ext === "markdown") {
    body = editingMarkdown ? (
      <div style={{ display: "flex", flexDirection: "column", gap: ".5rem" }}>
        <p className="muted" style={{ margin: 0, fontSize: ".85em" }}>
          Editing rendered text: keep <code># </code> heading and{" "}
          <code>- </code> list markers. Bold/code/link markup was stripped
          and will not come back on save.
        </p>
        <textarea
          className="field"
          aria-label="Markdown plain-text editor"
          value={plainText}
          onChange={(e) => setPlainText(e.target.value)}
          rows={18}
          style={{ fontFamily: "inherit", resize: "vertical" }}
        />
        <div className="row">
          <button
            className="btn primary small"
            onClick={() => {
              onChange(plainToMarkdown(plainText));
              setEditingMarkdown(false);
            }}
          >
            Save
          </button>
          <button className="btn small" onClick={() => setEditingMarkdown(false)}>
            Cancel
          </button>
        </div>
      </div>
    ) : (
      <div style={{ display: "flex", flexDirection: "column", gap: ".5rem" }}>
        <div className="row">
          <button
            className="btn small"
            onClick={() => {
              setPlainText(markdownToPlain(content));
              setEditingMarkdown(true);
            }}
          >
            Edit rendered text
          </button>
        </div>
        <iframe
          title={`Preview of ${node.path}`}
          srcDoc={markdownToHtml(content)}
          sandbox="allow-popups"
          style={{
            width: "100%",
            height: "60vh",
            border: "1px solid var(--border, #8884)",
            borderRadius: ".4rem",
            background: "#fff",
          }}
        />
      </div>
    );
  } else if (colors.length > 0) {
    body = (
      <div style={{ display: "flex", flexDirection: "column", gap: ".5rem" }}>
        <p className="muted" style={{ margin: 0, fontSize: ".85em" }}>
          Changing a color replaces every occurrence in this file.
        </p>
        {colors.map((color) => (
          <ColorRow
            key={`${color.hex}-${color.line}`}
            color={color}
            content={content}
            onChange={onChange}
          />
        ))}
      </div>
    );
  } else {
    body = (
      <p className="muted">
        No rich view for this file
        {["css", "scss", "html", "htm", "js", "mjs", "ts", "tsx"].includes(ext)
          ? " — no hex colors found in it."
          : ". Rich views cover JSON, CSV, images, Markdown, and hex colors in CSS/HTML/JS."}
      </p>
    );
  }

  return (
    <div className="pad" style={{ display: "flex", flexDirection: "column", gap: ".6rem" }}>
      <div className="toolbar" style={{ display: "flex", alignItems: "center", gap: ".5rem" }}>
        <strong style={{ flex: 1, wordBreak: "break-all" }}>{node.path}</strong>
        <button className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
      {body}
    </div>
  );
}

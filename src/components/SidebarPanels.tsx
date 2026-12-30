"use client";

import { useMemo, useState } from "react";
import { outlineOf } from "@/lib/outline";
import type { Problem } from "@/lib/problems";
import { searchWorkspace, type SearchMatch } from "@/lib/search";
import {
  THEMES,
  type EditorSettings,
  type Snapshot,
  type ThemeId,
  type WorkspaceNode,
} from "@/lib/types";

/* ---------------- Search & replace ---------------- */

interface SearchProps {
  nodes: WorkspaceNode[];
  onOpenMatch: (match: SearchMatch) => void;
  onReplaceAll: (query: string, replacement: string, opts: { caseSensitive: boolean; regex: boolean }) => void;
}

export function SearchPanel({ nodes, onOpenMatch, onReplaceAll }: SearchProps) {
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [regex, setRegex] = useState(false);
  const result = useMemo(
    () => searchWorkspace(nodes, query, { caseSensitive, regex }),
    [nodes, query, caseSensitive, regex],
  );

  return (
    <>
      <h3>Search</h3>
      <div className="pad" style={{ display: "flex", flexDirection: "column", gap: ".5rem" }}>
        <input className="field" placeholder="Search in workspace" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="row">
          <input className="field" placeholder="Replace with" value={replacement} onChange={(e) => setReplacement(e.target.value)} />
          <button
            className="btn small"
            disabled={!query || result.matches.length === 0}
            onClick={() => onReplaceAll(query, replacement, { caseSensitive, regex })}
          >
            Replace all
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} />
          Case sensitive
        </label>
        <label className="check">
          <input type="checkbox" checked={regex} onChange={(e) => setRegex(e.target.checked)} />
          Regular expression
        </label>
        {result.error && <p className="err" style={{ margin: 0 }}>{result.error}</p>}
        {query && !result.error && (
          <p className="muted" style={{ margin: 0 }}>
            {result.matches.length} result{result.matches.length === 1 ? "" : "s"}
          </p>
        )}
      </div>
      <div className="scroll">
        {result.matches.map((m, i) => (
          <button key={i} className="result-row" onClick={() => onOpenMatch(m)}>
            {m.path}:{m.line}
            <code>{m.lineText.trim()}</code>
          </button>
        ))}
      </div>
    </>
  );
}

/* ---------------- Outline ---------------- */

export function OutlinePanel({
  node,
  onJump,
}: {
  node: WorkspaceNode | null;
  onJump: (line: number) => void;
}) {
  const symbols = node ? outlineOf(node.path, node.content ?? "") : [];
  return (
    <>
      <h3>Outline</h3>
      <div className="scroll">
        {!node && <p className="muted pad">Open a file to see its outline.</p>}
        {node && symbols.length === 0 && <p className="muted pad">No symbols in {node.path}.</p>}
        {symbols.map((s, i) => (
          <button key={i} className="result-row" onClick={() => onJump(s.line)}>
            {s.kind === "function" ? "ƒ" : s.kind === "class" ? "◆" : s.kind === "heading" ? "H" : "#"} {s.name}
            <code>line {s.line}</code>
          </button>
        ))}
      </div>
    </>
  );
}

/* ---------------- Problems (sidebar summary) ---------------- */

export function ProblemsPanel({
  problems,
  onOpen,
}: {
  problems: Problem[];
  onOpen: (p: Problem) => void;
}) {
  return (
    <>
      <h3>Problems</h3>
      <div className="scroll">
        {problems.length === 0 && <p className="muted pad">✓ No problems detected.</p>}
        {problems.map((p, i) => (
          <button key={i} className="result-row" onClick={() => onOpen(p)}>
            <span className={p.severity === "error" ? "err" : p.severity === "warning" ? "warn-t" : "muted"}>
              {p.severity === "error" ? "✖" : p.severity === "warning" ? "⚠" : "ℹ"}
            </span>{" "}
            {p.path}:{p.line}
            <code>{p.message}</code>
          </button>
        ))}
      </div>
    </>
  );
}

/* ---------------- Version history ---------------- */

interface HistoryProps {
  snapshots: Snapshot[];
  onSnapshot: () => void;
  onRestore: (snapshot: Snapshot) => void;
  onDelete: (snapshot: Snapshot) => void;
  onDiff: (snapshot: Snapshot) => void;
}

export function HistoryPanel({ snapshots, onSnapshot, onRestore, onDelete, onDiff }: HistoryProps) {
  return (
    <>
      <h3>Version History</h3>
      <div className="toolbar">
        <button className="btn small primary" onClick={onSnapshot}>＋ Snapshot now</button>
      </div>
      <div className="scroll">
        {snapshots.length === 0 && (
          <p className="muted pad">No snapshots yet. Take one before a big change — you can restore or diff it later.</p>
        )}
        {snapshots.map((s) => (
          <div key={s.id} className="pad" style={{ borderBottom: "1px solid var(--border)" }}>
            <div style={{ fontSize: 13 }}>{s.label}</div>
            <div className="muted">{new Date(s.createdAt).toLocaleString()} · {s.nodes.filter((n) => n.type === "file").length} files</div>
            <div className="row" style={{ marginTop: ".35rem" }}>
              <button className="btn small" onClick={() => onRestore(s)}>Restore</button>
              <button className="btn small" onClick={() => onDiff(s)}>Diff</button>
              <button className="btn small" onClick={() => onDelete(s)}>Delete</button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------------- Settings ---------------- */

interface SettingsProps {
  settings: EditorSettings;
  theme: ThemeId;
  onSettings: (settings: EditorSettings) => void;
  onTheme: (theme: ThemeId) => void;
}

export function SettingsPanel({ settings, theme, onSettings, onTheme }: SettingsProps) {
  const set = (patch: Partial<EditorSettings>) => onSettings({ ...settings, ...patch });
  return (
    <>
      <h3>Settings</h3>
      <div className="pad" style={{ display: "flex", flexDirection: "column", gap: ".8rem" }}>
        <label className="muted">
          Theme
          <select
            className="field"
            style={{ marginTop: ".3rem" }}
            value={theme}
            onChange={(e) => onTheme(e.target.value as ThemeId)}
          >
            {THEMES.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </label>
        <label className="muted">
          Font size: {settings.fontSize}px
          <input
            type="range" min={11} max={22} value={settings.fontSize}
            onChange={(e) => set({ fontSize: Number(e.target.value) })}
            style={{ width: "100%" }}
          />
        </label>
        <label className="muted">
          Tab size
          <select
            className="field" style={{ marginTop: ".3rem" }} value={settings.tabSize}
            onChange={(e) => set({ tabSize: Number(e.target.value) })}
          >
            <option value={2}>2 spaces</option>
            <option value={4}>4 spaces</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.wordWrap} onChange={(e) => set({ wordWrap: e.target.checked })} />
          Word wrap
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.minimap} onChange={(e) => set({ minimap: e.target.checked })} />
          Minimap
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.lineNumbers} onChange={(e) => set({ lineNumbers: e.target.checked })} />
          Line numbers
        </label>
        <div>
          <p className="muted" style={{ marginBottom: ".3rem" }}>Keyboard</p>
          <p className="muted" style={{ lineHeight: 1.9, margin: 0 }}>
            <span className="kbd">Ctrl+K</span> command palette<br />
            <span className="kbd">Ctrl+`</span> terminal · <span className="kbd">Ctrl+B</span> sidebar<br />
            <span className="kbd">Alt+↑/↓</span> move line · <span className="kbd">Shift+Alt+↓</span> duplicate<br />
            <span className="kbd">Ctrl+Shift+K</span> delete line · <span className="kbd">Ctrl+S</span> snapshot
          </p>
        </div>
      </div>
    </>
  );
}

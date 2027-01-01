"use client";

import { useMemo, useState } from "react";
import { outlineOf } from "@/lib/outline";
import {
  findConflicts,
  normalizeCombo,
  type KeyAction,
} from "@/lib/keybindings";
import type { LineComment } from "@/lib/share";
import { t, type UiLang } from "@/lib/i18n";
import { Icon } from "./icons";
import { countProblems, type Problem } from "@/lib/problems";
import type { ReferenceGroup } from "@/lib/symbols";
import { searchWorkspace, type SearchMatch } from "@/lib/search";
import {
  THEMES,
  type EditorSettings,
  type Snapshot,
  type Theme,
  type WorkspaceNode,
} from "@/lib/types";

/* ---------------- Search & replace ---------------- */

interface SearchProps {
  lang?: UiLang;
  nodes: WorkspaceNode[];
  onOpenMatch: (match: SearchMatch) => void;
  onReplaceAll: (query: string, replacement: string, opts: { caseSensitive: boolean; regex: boolean }) => void;
}

export function SearchPanel({ lang = "en", nodes, onOpenMatch, onReplaceAll }: SearchProps) {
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
      <h3>{t(lang, "search")}</h3>
      <div className="pad" style={{ display: "flex", flexDirection: "column", gap: ".5rem" }}>
        <input className="field" placeholder={t(lang, "searchInWorkspace")} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="row">
          <input className="field" placeholder={t(lang, "replaceWith")} value={replacement} onChange={(e) => setReplacement(e.target.value)} />
          <button
            className="btn small"
            disabled={!query || result.matches.length === 0}
            onClick={() => onReplaceAll(query, replacement, { caseSensitive, regex })}
          >
            {t(lang, "replaceAll")}
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} />
          {t(lang, "caseSensitive")}
        </label>
        <label className="check">
          <input type="checkbox" checked={regex} onChange={(e) => setRegex(e.target.checked)} />
          {t(lang, "regularExpression")}
        </label>
        {result.error && <p className="err" style={{ margin: 0 }}>{result.error}</p>}
        {query && !result.error && (
          <p className="muted" style={{ margin: 0 }}>
            {result.matches.length} {t(lang, result.matches.length === 1 ? "result" : "results")}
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
  lang = "en",
  node,
  onJump,
}: {
  lang?: UiLang;
  node: WorkspaceNode | null;
  onJump: (line: number) => void;
}) {
  const symbols = node ? outlineOf(node.path, node.content ?? "") : [];
  return (
    <>
      <h3>{t(lang, "outline")}</h3>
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
  lang = "en",
  problems,
  onOpen,
}: {
  lang?: UiLang;
  problems: Problem[];
  onOpen: (p: Problem) => void;
}) {
  return (
    <>
      <h3>{t(lang, "problems")}</h3>
      <div className="scroll">
        {countProblems(problems).total === 0 && (
          <div className="empty-state">
            <Icon name="check" size={30} />
            <p>
              {t(lang, "noProblems")}
              {countProblems(problems).infos > 0
                ? ` ${countProblems(problems).infos} ${t(lang, "infoNotes")}.`
                : ""}
            </p>
          </div>
        )}
        {problems.map((p, i) => (
          <button key={i} className="result-row" onClick={() => onOpen(p)}>
            <span className={p.severity === "error" ? "err" : p.severity === "warning" ? "warn-t" : "muted"}>
              <span className="problem-sev"><Icon name={p.severity === "error" ? "error" : p.severity === "warning" ? "warning" : "info"} size={14} /></span>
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
  lang?: UiLang;
  snapshots: Snapshot[];
  onSnapshot: () => void;
  onRestore: (snapshot: Snapshot) => void;
  onDelete: (snapshot: Snapshot) => void;
  onDiff: (snapshot: Snapshot) => void;
}

export function HistoryPanel({ lang = "en", snapshots, onSnapshot, onRestore, onDelete, onDiff }: HistoryProps) {
  return (
    <>
      <h3>{t(lang, "versionHistory")}</h3>
      <div className="toolbar">
        <button className="btn small primary" onClick={onSnapshot}><Icon name="snapshot" size={14} /> {t(lang, "snapshotNow")}</button>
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
              <button className="btn small" onClick={() => onRestore(s)}>{t(lang, "restore")}</button>
              <button className="btn small" onClick={() => onDiff(s)}>{t(lang, "diff")}</button>
              <button className="btn small" onClick={() => onDelete(s)}>{t(lang, "delete")}</button>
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
  theme: string;
  /** Themes available (Themes+ pack adds Ocean/Rose). */
  themes?: Theme[];
  onSettings: (settings: EditorSettings) => void;
  onTheme: (theme: string) => void;
  keybindings?: Record<KeyAction, string>;
  onKeybindings?: (bindings: Record<KeyAction, string>) => void;
  uiLang?: UiLang;
  /** Effective UI language (Bangla only when the pack is enabled). */
  lang?: UiLang;
  onUiLang?: (lang: UiLang) => void;
  /** Settings sync file (v3.3): export/import JSON, no secrets/files. */
  onExportSettings?: () => void;
  onImportSettings?: () => void;
}

const KEY_ACTIONS: { id: KeyAction; label: string }[] = [
  { id: "palette", label: "Command palette" },
  { id: "inlineEdit", label: "Inline edit (selection)" },
  { id: "terminal", label: "Toggle terminal" },
  { id: "sidebar", label: "Toggle sidebar" },
  { id: "snapshot", label: "Take snapshot" },
  { id: "format", label: "Format document" },
  { id: "debug", label: "Open debugger" },
  { id: "extensions", label: "Open Extensions" },
  { id: "references", label: "Find all references" },
];

export function SettingsPanel({
  settings, theme, themes, onSettings, onTheme,
  keybindings, onKeybindings, uiLang, lang: langProp, onUiLang,
  onExportSettings, onImportSettings,
}: SettingsProps) {
  const lang: UiLang = langProp ?? (uiLang === "bn" ? "bn" : "en");
  const set = (patch: Partial<EditorSettings>) => onSettings({ ...settings, ...patch });
  const availableThemes = themes ?? THEMES;
  const conflicts = keybindings ? findConflicts(keybindings) : [];
  return (
    <>
      <h3>{t(lang, "settings")}</h3>
      <div className="pad" style={{ display: "flex", flexDirection: "column", gap: ".8rem" }}>
        <label className="muted">
          {t(lang, "theme")}
          <select
            className="field"
            style={{ marginTop: ".3rem" }}
            value={theme}
            onChange={(e) => onTheme(e.target.value)}
          >
            {availableThemes.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </label>
        {onUiLang && (
          <div>
            <p className="muted" style={{ margin: "0 0 .3rem" }}>{t(lang, "uiLanguage")}</p>
            <div className="seg" role="group" aria-label="UI language">
              <button className={uiLang !== "bn" ? "active" : ""} onClick={() => onUiLang("en")}>EN</button>
              <button className={uiLang === "bn" ? "active" : ""} onClick={() => onUiLang("bn")}>বাংলা</button>
            </div>
            <p className="muted">{t(lang, "banglaPackNote")}</p>
          </div>
        )}
        <label className="muted">
          {t(lang, "fontSize")}: {settings.fontSize}px
          <input
            type="range" min={11} max={22} value={settings.fontSize}
            onChange={(e) => set({ fontSize: Number(e.target.value) })}
            style={{ width: "100%" }}
          />
        </label>
        <label className="muted">
          {t(lang, "tabSize")}
          <select
            className="field" style={{ marginTop: ".3rem" }} value={settings.tabSize}
            onChange={(e) => set({ tabSize: Number(e.target.value) })}
          >
            <option value={2}>2 {t(lang, "spaces")}</option>
            <option value={4}>4 {t(lang, "spaces")}</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.wordWrap} onChange={(e) => set({ wordWrap: e.target.checked })} />
          {t(lang, "wordWrap")}
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.minimap} onChange={(e) => set({ minimap: e.target.checked })} />
          {t(lang, "minimap")}
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.lineNumbers} onChange={(e) => set({ lineNumbers: e.target.checked })} />
          {t(lang, "lineNumbers")}
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.nextEdit} onChange={(e) => set({ nextEdit: e.target.checked })} />
          {t(lang, "nextEdit")}
        </label>
        <p className="muted" style={{ margin: "-.4rem 0 0" }}>{t(lang, "nextEditNote")}</p>
        {(onExportSettings || onImportSettings) && (
          <div>
            <p className="muted" style={{ margin: "0 0 .3rem" }}>
              {t(lang, "settingsSync")}
            </p>
            <div className="row" style={{ gap: ".4rem", flexWrap: "wrap" }}>
              {onExportSettings && (
                <button className="btn small" onClick={onExportSettings}>
                  <Icon name="download" size={14} /> {t(lang, "exportSettings")}
                </button>
              )}
              {onImportSettings && (
                <button className="btn small" onClick={onImportSettings}>
                  <Icon name="upload" size={14} /> {t(lang, "importSettings")}
                </button>
              )}
            </div>
            <p className="muted" style={{ marginTop: ".35rem" }}>
              {t(lang, "settingsSyncNote")}
            </p>
          </div>
        )}
        {keybindings && onKeybindings && (
          <div>
            <p className="muted" style={{ marginBottom: ".3rem" }}>
              {t(lang, "keyboardShortcuts")}
            </p>
            {KEY_ACTIONS.map((a) => (
              <div key={a.id} className="row" style={{ marginBottom: ".3rem" }}>
                <span className="muted" style={{ flex: 1 }}>{a.label}</span>
                <input
                  className="field"
                  style={{ width: 130 }}
                  defaultValue={keybindings[a.id]}
                  key={keybindings[a.id]}
                  aria-label={`Shortcut for ${a.label}`}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    const combo = normalizeCombo((e.target as HTMLInputElement).value);
                    if (combo) onKeybindings({ ...keybindings, [a.id]: combo });
                    else (e.target as HTMLInputElement).value = keybindings[a.id];
                  }}
                />
              </div>
            ))}
            {conflicts.length > 0 && (
              <p className="err" style={{ margin: 0 }}>
                {t(lang, "conflictingShortcuts")}: {conflicts.join(", ")}
              </p>
            )}
            <p className="muted" style={{ lineHeight: 1.9 }}>
              <span className="kbd">Ctrl+D</span> multi-cursor ·{" "}
              <span className="kbd">Ctrl+Alt+[</span> fold ·{" "}
              <span className="kbd">Alt+↑/↓</span> move line ·{" "}
              <span className="kbd">Shift+Alt+↓</span> duplicate ·{" "}
              <span className="kbd">Ctrl+Shift+K</span> delete line
            </p>
          </div>
        )}
      </div>
    </>
  );
}

/* ---------------- Line comments ---------------- */

interface CommentsProps {
  lang?: UiLang;
  comments: LineComment[];
  activePath: string | null;
  cursorLine: number;
  onAdd: (text: string) => void;
  onDelete: (id: string) => void;
  onToggleResolved: (id: string) => void;
  onOpen: (path: string, line: number) => void;
}

export function CommentsPanel({
  lang = "en",
  comments, activePath, cursorLine, onAdd, onDelete, onToggleResolved, onOpen,
}: CommentsProps) {
  const [draft, setDraft] = useState("");
  const sorted = [...comments].sort((a, b) => b.createdAt - a.createdAt);
  return (
    <>
      <h3>{t(lang, "comments")}</h3>
      <div className="pad" style={{ display: "flex", flexDirection: "column", gap: ".5rem" }}>
        <p className="muted" style={{ margin: 0 }}>
          Line comments are stored in this workspace (share by link/file to
          collaborate — not real-time multiplayer).
        </p>
        {activePath ? (
          <>
            <input
              className="field"
              placeholder={`Comment on ${activePath}:${cursorLine}…`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && draft.trim()) { onAdd(draft.trim()); setDraft(""); }
              }}
            />
            <button
              className="btn small primary"
              disabled={!draft.trim()}
              onClick={() => { onAdd(draft.trim()); setDraft(""); }}
            >
              Add comment at line {cursorLine}
            </button>
          </>
        ) : (
          <p className="muted" style={{ margin: 0 }}>Open a file to comment on a line.</p>
        )}
      </div>
      <div className="scroll">
        {sorted.length === 0 && <p className="muted pad">No comments yet.</p>}
        {sorted.map((c) => (
          <div key={c.id} className="pad" style={{ borderBottom: "1px solid var(--border)", opacity: c.resolved ? 0.55 : 1 }}>
            <button className="result-row" onClick={() => onOpen(c.path, c.line)}>
              <Icon name="comments" size={13} /> {c.path}:{c.line}
              <code>{c.text}</code>
            </button>
            <div className="row">
              <span className="muted">{new Date(c.createdAt).toLocaleString()}</span>
              <span style={{ flex: 1 }} />
              <button className="btn small" onClick={() => onToggleResolved(c.id)}>
                {c.resolved ? "Reopen" : "Resolve"}
              </button>
              <button className="btn small" onClick={() => onDelete(c.id)}>{t(lang, "delete")}</button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------------- References (v3.4) ---------------- */

export interface ReferencesState {
  symbol: string;
  groups: ReferenceGroup[];
  /** "path:line" keys that are declaration sites. */
  definitionKeys: string[];
  total: number;
}

export function ReferencesPanel({
  lang = "en",
  state,
  onOpen,
}: {
  lang?: UiLang;
  state: ReferencesState | null;
  onOpen: (path: string, line: number) => void;
}) {
  const defs = new Set(state?.definitionKeys ?? []);
  return (
    <>
      <h3>{t(lang, "references")}</h3>
      <div className="scroll">
        {!state && (
          <p className="muted pad">
            {lang === "bn"
              ? "কার্সর একটি সিম্বলের উপর রেখে Shift+F12 চাপুন, অথবা কমান্ড প্যালেট থেকে সব রেফারেন্স খুঁজুন।"
              : "Place the cursor on a symbol and press Shift+F12, or run Find all references from the command palette."}
          </p>
        )}
        {state && (
          <p className="muted pad" style={{ margin: 0 }}>
            {state.total} {t(lang, state.total === 1 ? "referenceTo" : "referencesTo")}{" "}
            <b>{state.symbol}</b>
          </p>
        )}
        {state?.groups.map((group) => (
          <div key={group.path}>
            <div className="ref-group-head">
              {group.path} ({group.refs.length})
            </div>
            {group.refs.map((ref, i) => (
              <button
                key={`${ref.line}-${ref.column}-${i}`}
                className="result-row"
                onClick={() => onOpen(ref.path, ref.line)}
              >
                {ref.line}:{ref.column}
                {defs.has(`${ref.path}:${ref.line}`) && (
                  <span className="ref-badge">{t(lang, "definitionBadge")}</span>
                )}
                <code>{ref.lineText.trim()}</code>
              </button>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

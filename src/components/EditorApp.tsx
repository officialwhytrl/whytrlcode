"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { starterNodes } from "@/data/starter";
import {
  createFile,
  createFolder,
  deleteNode,
  findNode,
  renameNode,
  updateContent,
} from "@/lib/fileTree";
import { checkWorkspace, type Problem } from "@/lib/problems";
import { buildHtmlPreview, canPreview, canRun, markdownToHtml, runJavaScript } from "@/lib/run";
import { replaceInWorkspace, type SearchMatch } from "@/lib/search";
import { loadJson, saveJson } from "@/lib/storage";
import type { TerminalAction } from "@/lib/terminal";
import {
  baseName,
  DEFAULT_SETTINGS,
  extensionOf,
  languageOf,
  newId,
  THEMES,
  type EditorSettings,
  type Snapshot,
  type ThemeId,
  type WorkspaceNode,
} from "@/lib/types";
import { workspaceZip } from "@/lib/zip";
import AssistantPanel from "./AssistantPanel";
import BottomPanel, { type BottomTab } from "./BottomPanel";
import CodeEditor from "./CodeEditor";
import CommandPalette, { type PaletteCommand } from "./CommandPalette";
import { AboutDialog, DiffDialog } from "./Dialogs";
import Explorer from "./Explorer";
import {
  HistoryPanel,
  OutlinePanel,
  ProblemsPanel,
  SearchPanel,
  SettingsPanel,
} from "./SidebarPanels";

type SidebarView = "explorer" | "search" | "outline" | "problems" | "history" | "assistant" | "settings";

const ACTIVITY: { id: SidebarView; icon: string; label: string }[] = [
  { id: "explorer", icon: "🗂", label: "Explorer" },
  { id: "search", icon: "🔍", label: "Search" },
  { id: "outline", icon: "☰", label: "Outline" },
  { id: "problems", icon: "⚠", label: "Problems" },
  { id: "history", icon: "🕘", label: "Version history" },
  { id: "assistant", icon: "✨", label: "WHYTRL AI Assistant" },
  { id: "settings", icon: "⚙", label: "Settings" },
];

export default function EditorApp() {
  const [loaded, setLoaded] = useState(false);
  const [nodes, setNodes] = useState<WorkspaceNode[]>(() => starterNodes());
  const [openIds, setOpenIds] = useState<string[]>(["f-script"]);
  const [activeId, setActiveId] = useState<string | null>("f-script");
  const [theme, setTheme] = useState<ThemeId>("midnight");
  const [settings, setSettings] = useState<EditorSettings>(DEFAULT_SETTINGS);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [view, setView] = useState<SidebarView>("explorer");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(false);
  const [bottomTab, setBottomTab] = useState<BottomTab>("terminal");
  const [output, setOutput] = useState<string[]>([]);
  const [outputError, setOutputError] = useState<string | undefined>();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [zen, setZen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [diffSnapshot, setDiffSnapshot] = useState<Snapshot | null>(null);
  const [gotoOpen, setGotoOpen] = useState(false);
  const [gotoValue, setGotoValue] = useState("");
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [jumpTo, setJumpTo] = useState<{ line: number; nonce: number } | null>(null);
  const [notice, setNotice] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  /* ---------- persistence ---------- */
  useEffect(() => {
    const savedNodes = loadJson<WorkspaceNode[] | null>("nodes", null);
    if (savedNodes && savedNodes.length > 0) setNodes(savedNodes);
    const savedTabs = loadJson<{ openIds: string[]; activeId: string | null } | null>("tabs", null);
    if (savedTabs) {
      setOpenIds(savedTabs.openIds);
      setActiveId(savedTabs.activeId);
    }
    setTheme(loadJson<ThemeId>("theme", "midnight"));
    setSettings(loadJson<EditorSettings>("settings", DEFAULT_SETTINGS));
    setSnapshots(loadJson<Snapshot[]>("snapshots", []));
    setLoaded(true);
  }, []);

  useEffect(() => { if (loaded) saveJson("nodes", nodes); }, [loaded, nodes]);
  useEffect(() => { if (loaded) saveJson("tabs", { openIds, activeId }); }, [loaded, openIds, activeId]);
  useEffect(() => { if (loaded) saveJson("theme", theme); }, [loaded, theme]);
  useEffect(() => { if (loaded) saveJson("settings", settings); }, [loaded, settings]);
  useEffect(() => { if (loaded) saveJson("snapshots", snapshots); }, [loaded, snapshots]);

  const activeNode = useMemo(
    () => nodes.find((n) => n.id === activeId && n.type === "file") ?? null,
    [nodes, activeId],
  );
  const problems = useMemo(() => checkWorkspace(nodes), [nodes]);
  const errorCount = problems.filter((p) => p.severity === "error").length;

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3500);
  }, []);

  /* ---------- file operations ---------- */
  const openNode = useCallback((node: WorkspaceNode, line?: number) => {
    if (node.type !== "file") return;
    setOpenIds((prev) => (prev.includes(node.id) ? prev : [...prev, node.id]));
    setActiveId(node.id);
    if (line) setJumpTo({ line, nonce: Date.now() });
  }, []);

  const openPath = useCallback(
    (path: string, line?: number) => {
      const node = findNode(nodes, path);
      if (node) openNode(node, line);
    },
    [nodes, openNode],
  );

  const closeTab = (id: string) => {
    setOpenIds((prev) => {
      const next = prev.filter((x) => x !== id);
      if (activeId === id) setActiveId(next[next.length - 1] ?? null);
      return next;
    });
  };

  const handleCreate = (path: string, type: "file" | "folder") => {
    const r = type === "file" ? createFile(nodes, path) : createFolder(nodes, path);
    if (r.error) return flash(r.error);
    setNodes(r.nodes);
    if (r.created?.type === "file") {
      setOpenIds((prev) => [...prev, r.created!.id]);
      setActiveId(r.created.id);
    }
    flash(`Created ${path}`);
  };

  const handleRename = (node: WorkspaceNode, newName: string) => {
    const r = renameNode(nodes, node.id, newName);
    if (r.error) return flash(r.error);
    setNodes(r.nodes);
  };

  const handleDelete = (node: WorkspaceNode) => {
    const r = deleteNode(nodes, node.id);
    setNodes(r.nodes);
    setOpenIds((prev) => prev.filter((id) => !r.removedIds.includes(id)));
    if (activeId && r.removedIds.includes(activeId)) setActiveId(null);
  };

  const handleUpload = async (files: FileList) => {
    let current = nodes;
    let lastCreated: WorkspaceNode | undefined;
    for (const file of Array.from(files)) {
      const text = await file.text();
      let name = file.name;
      let attempt = 1;
      while (findNode(current, name)) {
        const ext = extensionOf(file.name);
        const stem = ext ? file.name.slice(0, -(ext.length + 1)) : file.name;
        name = ext ? `${stem}-${attempt}.${ext}` : `${stem}-${attempt}`;
        attempt += 1;
      }
      const r = createFile(current, name, text);
      if (!r.error) {
        current = r.nodes;
        lastCreated = r.created;
      }
    }
    setNodes(current);
    if (lastCreated) {
      setOpenIds((prev) => [...prev, lastCreated!.id]);
      setActiveId(lastCreated.id);
    }
    flash(`Uploaded ${files.length} file(s)`);
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownload = (node: WorkspaceNode) =>
    downloadBlob(new Blob([node.content ?? ""], { type: "text/plain" }), baseName(node.path));

  const handleExportZip = useCallback(() => {
    const zip = workspaceZip(nodes);
    downloadBlob(new Blob([zip as BlobPart], { type: "application/zip" }), "whytrl-workspace.zip");
    flash("Workspace exported as ZIP");
  }, [nodes, flash]);

  const handleReset = () => {
    const fresh = starterNodes();
    setNodes(fresh);
    setOpenIds(["f-script"]);
    setActiveId("f-script");
    flash("Workspace reset to the starter project");
  };

  /* ---------- run & preview ---------- */
  const runNode = useCallback(
    (node: WorkspaceNode) => {
      setBottomOpen(true);
      setBottomTab("output");
      if (canRun(node.path)) {
        const result = runJavaScript(node.content ?? "");
        setOutput([`▶ ${node.path}`, ...result.lines]);
        setOutputError(result.error);
      } else if (["py", "cpp", "cc"].includes(extensionOf(node.path))) {
        setOutput([
          `${node.path}: ${languageOf(node.path)} runs on your computer, not in the browser yet.`,
          "Download the file (⬇ in Explorer) and run it locally:",
          extensionOf(node.path) === "py"
            ? `  python ${baseName(node.path)}`
            : `  g++ ${baseName(node.path)} -o main && ./main`,
        ]);
        setOutputError(undefined);
      } else {
        setOutput([`${node.path}: only JavaScript can run in the browser. Use Preview for HTML/Markdown.`]);
        setOutputError(undefined);
      }
    },
    [],
  );

  const previewNode = useMemo(() => {
    if (activeNode && canPreview(activeNode.path)) return activeNode;
    return findNode(nodes, "index.html") ?? null;
  }, [activeNode, nodes]);

  const previewHtml = useMemo(() => {
    if (!previewNode) return "";
    return extensionOf(previewNode.path) === "md"
      ? markdownToHtml(previewNode.content ?? "")
      : buildHtmlPreview(previewNode, nodes);
  }, [previewNode, nodes]);

  /* ---------- snapshots ---------- */
  const takeSnapshot = useCallback(() => {
    const label = window.prompt("Snapshot label", `Snapshot ${snapshots.length + 1}`);
    if (label === null) return;
    setSnapshots((prev) => [
      { id: newId("s"), label: label || "Snapshot", createdAt: Date.now(), nodes },
      ...prev,
    ]);
    flash("Snapshot saved");
  }, [nodes, snapshots.length, flash]);

  const restoreSnapshot = (snapshot: Snapshot) => {
    if (!window.confirm(`Restore "${snapshot.label}"? Current files will be replaced (take a snapshot first if unsure).`)) return;
    setNodes(snapshot.nodes);
    setOpenIds((prev) => prev.filter((id) => snapshot.nodes.some((n) => n.id === id)));
    if (activeId && !snapshot.nodes.some((n) => n.id === activeId)) setActiveId(null);
    flash(`Restored ${snapshot.label}`);
  };

  /* ---------- assistant apply ---------- */
  const applyAssistantCode = (code: string, mode: "insert" | "append" | "replace") => {
    if (!activeNode) return;
    const current = activeNode.content ?? "";
    let next: string;
    if (mode === "replace") next = code;
    else if (mode === "append") next = current.replace(/\n*$/, "\n") + code;
    else {
      const ta = textareaRef.current;
      const pos = ta ? ta.selectionStart : current.length;
      next = current.slice(0, pos) + code + current.slice(pos);
    }
    setNodes((prev) => updateContent(prev, activeNode.id, next));
    flash(`Assistant code ${mode === "insert" ? "inserted" : mode === "append" ? "appended" : "applied"}`);
  };

  /* ---------- terminal actions ---------- */
  const handleTerminalAction = (action: TerminalAction) => {
    switch (action.type) {
      case "open":
        openPath(action.path);
        break;
      case "run": {
        const node = findNode(nodes, action.path);
        if (node) runNode(node);
        break;
      }
      case "theme":
        setTheme(action.theme);
        break;
      case "export":
        handleExportZip();
        break;
      case "nodes":
        setNodes(action.nodes);
        break;
      case "clear":
        break;
    }
  };

  /* ---------- search / problems ---------- */
  const openMatch = (m: SearchMatch) => openPath(m.path, m.line);
  const openProblem = (p: Problem) => openPath(p.path, p.line);
  const replaceAll = (
    query: string,
    replacement: string,
    opts: { caseSensitive: boolean; regex: boolean },
  ) => {
    const r = replaceInWorkspace(nodes, query, replacement, opts);
    if (r.error) return flash(r.error);
    setNodes(r.nodes);
    flash(`Replaced ${r.totalCount} occurrence(s) in ${r.filesChanged} file(s)`);
  };

  /* ---------- command palette ---------- */
  const commands: PaletteCommand[] = useMemo(() => {
    const fileCommands = nodes
      .filter((n) => n.type === "file")
      .map((n) => ({
        id: `open-${n.id}`,
        label: `Open ${n.path}`,
        hint: languageOf(n.path),
        run: () => openNode(n),
      }));
    return [
      { id: "run", label: "Run current file", hint: "JavaScript → Output", run: () => activeNode && runNode(activeNode) },
      { id: "preview", label: "Toggle split preview", run: () => setPreviewOpen((v) => !v) },
      { id: "terminal", label: "Toggle terminal", hint: "Ctrl+`", run: () => { setBottomOpen((v) => !v); setBottomTab("terminal"); } },
      { id: "goto", label: "Go to line…", run: () => setGotoOpen(true) },
      { id: "snapshot", label: "Take version snapshot", hint: "Ctrl+S", run: takeSnapshot },
      { id: "export", label: "Export workspace as ZIP", run: handleExportZip },
      { id: "zen", label: "Toggle zen mode", run: () => setZen((v) => !v) },
      { id: "assistant", label: "Open WHYTRL AI Assistant", run: () => { setView("assistant"); setSidebarOpen(true); } },
      { id: "about", label: "About WHYTRL Code", run: () => setAboutOpen(true) },
      ...THEMES.map((t) => ({
        id: `theme-${t.id}`,
        label: `Theme: ${t.name}`,
        run: () => setTheme(t.id),
      })),
      ...fileCommands,
    ];
  }, [nodes, activeNode, openNode, runNode, takeSnapshot, handleExportZip]);

  /* ---------- global shortcuts ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); setPaletteOpen(true); }
      if (mod && e.shiftKey && e.key.toLowerCase() === "p") { e.preventDefault(); setPaletteOpen(true); }
      if (mod && e.key === "`") { e.preventDefault(); setBottomOpen((v) => !v); setBottomTab("terminal"); }
      if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); setSidebarOpen((v) => !v); }
      if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); takeSnapshot(); }
      if (e.key === "Escape" && zen) setZen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [takeSnapshot, zen]);

  const openTabs = openIds
    .map((id) => nodes.find((n) => n.id === id))
    .filter((n): n is WorkspaceNode => !!n && n.type === "file");

  return (
    <div className="app" data-theme={theme}>
      {!zen && (
        <header className="header">
          <div className="logo">
            <span className="logo-mark">W</span>
            <span>
              WHYTRL Code
              <small>A WHYTRL product</small>
            </span>
          </div>
          <button className="btn primary" disabled={!activeNode} onClick={() => activeNode && runNode(activeNode)}>
            ▶ Run
          </button>
          <button className="btn" onClick={() => setPreviewOpen((v) => !v)}>
            {previewOpen ? "Hide preview" : "Preview"}
          </button>
          <button className="btn hide-mobile" onClick={() => setPaletteOpen(true)}>
            ⌘ Commands <span className="kbd">Ctrl+K</span>
          </button>
          <span className="spacer" />
          {notice && <span className="muted" role="status">{notice}</span>}
          <select
            className="btn"
            aria-label="Theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value as ThemeId)}
          >
            {THEMES.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          <button className="btn" onClick={() => setZen(true)}>Zen</button>
          <button className="btn" onClick={() => setAboutOpen(true)}>About</button>
        </header>
      )}

      <div className="main">
        {!zen && (
          <nav className="activity" aria-label="Views">
            {ACTIVITY.map((a) => (
              <button
                key={a.id}
                className={view === a.id && sidebarOpen ? "active" : ""}
                title={a.label}
                aria-label={a.label}
                onClick={() => {
                  if (view === a.id) setSidebarOpen((v) => !v);
                  else { setView(a.id); setSidebarOpen(true); }
                }}
              >
                {a.icon}
                {a.id === "problems" && errorCount > 0 && <span className="badge">{errorCount}</span>}
              </button>
            ))}
          </nav>
        )}

        {!zen && sidebarOpen && (
          <aside className="sidebar" style={view === "assistant" ? { width: 340 } : undefined}>
            {view === "explorer" && (
              <Explorer
                nodes={nodes}
                activeId={activeId}
                onOpen={(n) => openNode(n)}
                onCreate={handleCreate}
                onRename={handleRename}
                onDelete={handleDelete}
                onUpload={handleUpload}
                onDownload={handleDownload}
                onExportZip={handleExportZip}
                onReset={handleReset}
              />
            )}
            {view === "search" && (
              <SearchPanel nodes={nodes} onOpenMatch={openMatch} onReplaceAll={replaceAll} />
            )}
            {view === "outline" && (
              <OutlinePanel node={activeNode} onJump={(line) => setJumpTo({ line, nonce: Date.now() })} />
            )}
            {view === "problems" && <ProblemsPanel problems={problems} onOpen={openProblem} />}
            {view === "history" && (
              <HistoryPanel
                snapshots={snapshots}
                onSnapshot={takeSnapshot}
                onRestore={restoreSnapshot}
                onDelete={(s) => setSnapshots((prev) => prev.filter((x) => x.id !== s.id))}
                onDiff={setDiffSnapshot}
              />
            )}
            {view === "assistant" && (
              <AssistantPanel activeNode={activeNode} onApplyCode={applyAssistantCode} />
            )}
            {view === "settings" && (
              <SettingsPanel settings={settings} theme={theme} onSettings={setSettings} onTheme={setTheme} />
            )}
          </aside>
        )}

        <section className="editor-wrap">
          <div className="tabs" role="tablist">
            {openTabs.map((n) => (
              <button
                key={n.id}
                role="tab"
                aria-selected={n.id === activeId}
                className={`tab${n.id === activeId ? " active" : ""}`}
                onClick={() => setActiveId(n.id)}
                title={n.path}
              >
                {baseName(n.path)}
                <span
                  className="x"
                  aria-label={`Close ${n.path}`}
                  onClick={(e) => { e.stopPropagation(); closeTab(n.id); }}
                >
                  ✕
                </span>
              </button>
            ))}
            {openTabs.length === 0 && <span className="muted pad">No file open</span>}
          </div>

          <div className="editor-split">
            {activeNode ? (
              <CodeEditor
                node={activeNode}
                settings={settings}
                textareaRef={textareaRef}
                jumpTo={jumpTo}
                onChange={(content) =>
                  setNodes((prev) => updateContent(prev, activeNode.id, content))
                }
                onCursor={(line, col) => setCursor({ line, col })}
              />
            ) : (
              <div className="welcome">
                <div className="card">
                  <div className="logo-mark" style={{ width: 56, height: 56, fontSize: 28, margin: "0 auto" }}>W</div>
                  <h1>WHYTRL Code</h1>
                  <p className="muted">
                    A WHYTRL product. Open a file from the Explorer, or press{" "}
                    <span className="kbd">Ctrl+K</span> for commands.
                  </p>
                  <button className="btn primary" onClick={() => openPath("index.html")}>
                    Open starter project
                  </button>
                </div>
              </div>
            )}

            {previewOpen && (
              <div className="preview-pane">
                <div className="pane-head">
                  <span>Preview{previewNode ? ` — ${previewNode.path}` : ""}</span>
                  <span style={{ flex: 1 }} />
                  <button className="btn small" onClick={() => setPreviewOpen(false)}>✕</button>
                </div>
                {previewNode ? (
                  <iframe title="Preview" sandbox="allow-scripts" srcDoc={previewHtml} />
                ) : (
                  <p className="muted pad">Open an HTML or Markdown file to preview it.</p>
                )}
              </div>
            )}
          </div>

          {!zen && bottomOpen && (
            <BottomPanel
              tab={bottomTab}
              onTabChange={setBottomTab}
              nodes={nodes}
              output={output}
              outputError={outputError}
              problems={problems}
              onAction={handleTerminalAction}
              onOpenProblem={openProblem}
              onClose={() => setBottomOpen(false)}
            />
          )}
        </section>
      </div>

      {!zen && (
        <footer className="statusbar">
          <span>WHYTRL Code v2.0</span>
          <button onClick={() => { setBottomOpen(true); setBottomTab("problems"); }}>
            ✖ {errorCount} ⚠ {problems.filter((p) => p.severity === "warning").length}
          </button>
          <span className="hide-mobile">Auto-save on</span>
          <span className="spacer" />
          {activeNode && (
            <>
              <span>Ln {cursor.line}, Col {cursor.col}</span>
              <span>{languageOf(activeNode.path)}</span>
            </>
          )}
          <span>{THEMES.find((t) => t.id === theme)?.name}</span>
          <span className="hide-mobile">A WHYTRL product</span>
        </footer>
      )}
      {zen && (
        <button
          className="btn small"
          style={{ position: "fixed", bottom: 12, right: 12, zIndex: 50 }}
          onClick={() => setZen(false)}
        >
          Exit zen (Esc)
        </button>
      )}

      {paletteOpen && <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />}
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
      {diffSnapshot && (
        <DiffDialog snapshot={diffSnapshot} current={nodes} onClose={() => setDiffSnapshot(null)} />
      )}
      {gotoOpen && (
        <div className="overlay" onClick={() => setGotoOpen(false)}>
          <div className="palette" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              type="number"
              min={1}
              placeholder="Go to line number…"
              value={gotoValue}
              onChange={(e) => setGotoValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setGotoOpen(false);
                if (e.key === "Enter") {
                  const line = Number(gotoValue);
                  if (line > 0) setJumpTo({ line, nonce: Date.now() });
                  setGotoOpen(false);
                  setGotoValue("");
                }
              }}
              aria-label="Go to line"
            />
          </div>
        </div>
      )}
    </div>
  );
}

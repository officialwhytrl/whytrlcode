"use client";

import { diffLines } from "@/lib/diff";
import type { Snapshot, WorkspaceNode } from "@/lib/types";

export function AboutDialog({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="logo" style={{ marginBottom: ".6rem" }}>
          <span className="logo-mark">W</span>
          <span>
            WHYTRL Code
            <small>A WHYTRL product · v3.3</small>
          </span>
        </div>
        <p>
          WHYTRL Code is a code editor by <b>WHYTRL</b> (Why Technology And Research Labs) —
          built to ask <i>why</i> and <i>how</i>, in English and বাংলা.
        </p>
        <h3>What&apos;s new in v3.3</h3>
        <ul style={{ lineHeight: 1.7 }}>
          <li>Python runs in the browser — press Run on a .py file (Pyodide/WebAssembly in a worker; first run downloads the runtime once, standard library only, input() not supported yet, runaway loops time out safely)</li>
          <li>Installable app + offline — install WHYTRL Code from the header button when offered, and the editor shell opens offline after the first visit</li>
          <li>Settings sync file — export/import theme, editor settings, shortcuts, layout and your extension list as JSON (Settings panel or command palette); never includes files or secrets</li>
        </ul>
        <h3>What&apos;s new in v3.2</h3>
        <ul style={{ lineHeight: 1.7 }}>
          <li>Sidebar fixed on phones: a visible ✕ close button, tap-outside backdrop, opening a file auto-closes it, and it starts closed on small screens (your choice is remembered)</li>
          <li>Drag-resizable sidebar and bottom panel on desktop (double-click the sidebar edge to reset); sizes and open/closed state are remembered</li>
          <li>Mobile polish: header/status bar no longer overflow, file actions work by touch, FIDARAR AI panel never exceeds the screen width</li>
          <li>Shortcut fixes: command palette toggles, editor shortcuts no longer fire behind dialogs, plain-key extension bindings cannot eat typed text</li>
        </ul>
        <h3>What&apos;s new in v3.1</h3>
        <ul style={{ lineHeight: 1.7 }}>
          <li>VS Code-style extension system — WHYTRL Extension Gallery (Ctrl+Shift+X) with search, categories, details, install/enable/disable/uninstall/update</li>
          <li>Real contribution points: commands, menus, keybindings, themes, snippets, languages, sidebar views, settings</li>
          <li>Code extensions run sandboxed in a Web Worker host with lazy activation and a permissions prompt; install from .whyext file or URL, create + package your own</li>
          <li>Declarative VS Code import (.vsix themes/snippets/languages only — code extensions are not compatible)</li>
        </ul>
        <h3>What&apos;s new in v3.0</h3>
        <ul style={{ lineHeight: 1.7 }}>
          <li>FIDARAR AI Agent modes — Ask / Plan / Agent with @file and @codebase context, multi-file edit proposals with diff review</li>
          <li>Inline edit (Ctrl+K on a selection) with accept/reject diff</li>
          <li>Source Control panel — stage, commit, history, restore (local, in your browser) + Import from GitHub</li>
          <li>JavaScript debugger — breakpoints, step, watch expressions, variables</li>
          <li>Formatter, rename symbol, go-to-definition, references, folding, multi-cursor (Ctrl+D)</li>
          <li>Test runner, rich views (JSON tree, CSV table, images, Markdown, color picker), tasks &amp; automations</li>
          <li>Line comments, share workspace by link/file, keyboard shortcuts editor, বাংলা UI option</li>
        </ul>
        <h3>The WHYTRL family</h3>
        <div className="family">
          <div><b>Cyberlocked</b><span>Advanced security system platform</span></div>
          <div><b>FIDARAR AI</b><span>WHYTRL&apos;s AI — the assistant inside WHYTRL Code</span></div>
          <div><b>FIDARAR Business</b><span>Business communication platform</span></div>
          <div><b>URDHO</b><span>Partner team</span></div>
        </div>
        <p className="muted" style={{ marginTop: "1rem" }}>
          Honest notes: Python runs in the browser (standard library; first run
          downloads the runtime); C++ files are edit-only — download them to compile
          on your computer. Files, commits and comments auto-save in this browser — source control
          is local, not GitHub, and sharing is by link/file, not real-time multiplayer.
          FIDARAR AI uses a real provider only when an API key is configured on the
          server — otherwise it clearly runs in local mode with real, limited transforms.
        </p>
        <button className="btn primary" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

export function DiffDialog({
  snapshot,
  current,
  onClose,
}: {
  snapshot: Snapshot;
  current: WorkspaceNode[];
  onClose: () => void;
}) {
  const snapFiles = new Map(
    snapshot.nodes.filter((n) => n.type === "file").map((n) => [n.path, n.content ?? ""]),
  );
  const curFiles = new Map(
    current.filter((n) => n.type === "file").map((n) => [n.path, n.content ?? ""]),
  );
  const paths = [...new Set([...snapFiles.keys(), ...curFiles.keys()])].sort();
  const changed = paths.filter((p) => snapFiles.get(p) !== curFiles.get(p));

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h2>Diff — {snapshot.label}</h2>
        <p className="muted">
          Snapshot from {new Date(snapshot.createdAt).toLocaleString()} compared with the
          current workspace. <span className="diff-add">+ added</span>,{" "}
          <span className="diff-del">− removed</span> since the snapshot.
        </p>
        {changed.length === 0 && <p>✓ No differences.</p>}
        {changed.map((path) => (
          <div key={path}>
            <h3 style={{ marginBottom: ".3rem" }}>{path}</h3>
            <pre>
              {diffLines(snapFiles.get(path) ?? "", curFiles.get(path) ?? "")
                .filter((l) => l.type !== "same")
                .slice(0, 200)
                .map((l, i) => (
                  <div key={i} className={l.type === "added" ? "diff-add" : "diff-del"}>
                    {l.type === "added" ? "+ " : "− "}
                    {l.text || " "}
                  </div>
                ))}
            </pre>
          </div>
        ))}
        <button className="btn primary" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

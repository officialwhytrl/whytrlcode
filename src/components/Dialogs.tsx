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
            <small>A WHYTRL product · v2.0</small>
          </span>
        </div>
        <p>
          WHYTRL Code is a code editor by <b>WHYTRL</b> (Why Technology And Research Labs) —
          built to ask <i>why</i> and <i>how</i>, in English and বাংলা.
        </p>
        <h3>What&apos;s new in v2.0</h3>
        <ul style={{ lineHeight: 1.7 }}>
          <li>WHYTRL AI Assistant — বাংলা/English explain, fix, complete, document, generate</li>
          <li>Autocomplete + snippets, integrated terminal, Problems panel, Outline view</li>
          <li>Version history with snapshot / restore / diff, workspace ZIP export</li>
          <li>Split live preview, zen mode, regex search, 5 themes</li>
        </ul>
        <h3>The WHYTRL family</h3>
        <div className="family">
          <div><b>Cyberlocked</b><span>Advanced security system platform</span></div>
          <div><b>FIDARAR AI</b><span>Artificial intelligence project</span></div>
          <div><b>FIDARAR Business</b><span>Business communication platform</span></div>
          <div><b>URDHO</b><span>Partner team</span></div>
        </div>
        <p className="muted" style={{ marginTop: "1rem" }}>
          Honest notes: Python/C++ files can be edited here; download them to run on your
          computer. Files auto-save in this browser. The AI Assistant uses a real provider
          only when an API key is configured on the server — otherwise it clearly runs in
          local mode.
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

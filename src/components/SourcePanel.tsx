"use client";

import { useMemo, useState } from "react";
import { Icon } from "./icons";
import { diffLines } from "@/lib/diff";
import { importGitHubRepo } from "@/lib/githubImport";
import {
  computeChanges,
  type FileChange,
  type LocalCommit,
} from "@/lib/sourceControl";
import type { WorkspaceNode } from "@/lib/types";

export interface SourcePanelProps {
  nodes: WorkspaceNode[];
  base: Record<string, string>;
  commits: LocalCommit[];
  staged: string[];
  githubEnabled: boolean;
  onStage: (paths: string[]) => void;
  onUnstage: (paths: string[]) => void;
  onCommit: (message: string) => void;
  onDiscard: (path: string) => void;
  onRestoreFromCommit: (commit: LocalCommit, path: string) => void;
  onOpenFile: (path: string) => void;
  onImport: (nodes: WorkspaceNode[], repoLabel: string) => void;
}

const STATUS_LETTER: Record<FileChange["status"], string> = {
  added: "A",
  modified: "M",
  deleted: "D",
};

const STATUS_CLASS: Record<FileChange["status"], string> = {
  added: "ok-t",
  modified: "warn-t",
  deleted: "err",
};

const MAX_DIFF_LINES = 400;

function DiffView({ change }: { change: FileChange }) {
  const lines = useMemo(
    () => diffLines(change.before, change.after),
    [change.before, change.after],
  );
  const shown = lines.slice(0, MAX_DIFF_LINES);
  return (
    <div
      className="scroll"
      style={{
        fontFamily: "monospace",
        fontSize: ".78rem",
        maxHeight: "16rem",
        border: "1px solid var(--border, #8884)",
        borderRadius: ".4rem",
        padding: ".4rem .5rem",
        margin: ".35rem 0 .5rem",
        whiteSpace: "pre-wrap",
        wordBreak: "break-all",
      }}
    >
      {shown.map((line, i) => (
        <div
          key={i}
          className={
            line.type === "added" ? "diff-add" : line.type === "removed" ? "diff-del" : undefined
          }
        >
          {line.type === "added" ? "+ " : line.type === "removed" ? "- " : "  "}
          {line.text || " "}
        </div>
      ))}
      {lines.length > MAX_DIFF_LINES && (
        <div className="muted">… {lines.length - MAX_DIFF_LINES} more lines not shown</div>
      )}
    </div>
  );
}

export default function SourcePanel(props: SourcePanelProps) {
  const {
    nodes,
    base,
    commits,
    staged,
    githubEnabled,
    onStage,
    onUnstage,
    onCommit,
    onDiscard,
    onRestoreFromCommit,
    onOpenFile,
    onImport,
  } = props;

  const [message, setMessage] = useState("");
  const [expandedPath, setExpandedPath] = useState<string | null>(null);
  const [expandedCommit, setExpandedCommit] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState<string | null>(null);
  const [importInput, setImportInput] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importInfo, setImportInfo] = useState<string | null>(null);

  const changes = useMemo(() => computeChanges(nodes, base), [nodes, base]);
  const stagedSet = useMemo(() => new Set(staged), [staged]);
  const stagedChanges = changes.filter((c) => stagedSet.has(c.path));
  const unstagedChanges = changes.filter((c) => !stagedSet.has(c.path));
  const history = useMemo(() => [...commits].reverse(), [commits]);

  const canCommit = message.trim().length > 0 && stagedChanges.length > 0;

  async function handleImport() {
    const input = importInput.trim();
    if (!input || importing) return;
    setImporting(true);
    setImportError(null);
    setImportInfo(null);
    try {
      const result = await importGitHubRepo(input);
      const fileCount = result.nodes.filter((n) => n.type === "file").length;
      setImportInfo(
        `Fetched ${fileCount} file${fileCount === 1 ? "" : "s"} from ${result.owner}/${result.repo}@${result.branch}` +
          (result.skipped.length > 0
            ? ` (${result.skipped.length} skipped: binary, oversized, or over the import cap)`
            : "") +
          (result.truncated ? " — the repository is larger than the import cap, so it was truncated." : ".") +
          " Confirm in the dialog to replace the current workspace.",
      );
      onImport(result.nodes, `${result.owner}/${result.repo}@${result.branch}`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  }

  function renderChange(change: FileChange, isStaged: boolean) {
    const expanded = expandedPath === change.path;
    const confirming = confirmDiscard === change.path;
    return (
      <div key={change.path} style={{ marginBottom: ".3rem" }}>
        <div className="row" style={{ alignItems: "center", gap: ".4rem" }}>
          <input
            type="checkbox"
            checked={isStaged}
            title={isStaged ? "Unstage" : "Stage"}
            onChange={() => (isStaged ? onUnstage([change.path]) : onStage([change.path]))}
          />
          <span className={STATUS_CLASS[change.status]} style={{ fontWeight: 700, width: "1rem" }}>
            {STATUS_LETTER[change.status]}
          </span>
          <button
            className="btn small"
            style={{ flex: 1, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis" }}
            title={`${change.path} — click to ${expanded ? "hide" : "show"} diff`}
            onClick={() => setExpandedPath(expanded ? null : change.path)}
          >
            {change.path}
          </button>
          {change.status !== "deleted" && (
            <button className="btn small" onClick={() => onOpenFile(change.path)}>
              Open
            </button>
          )}
          {confirming ? (
            <>
              <button
                className="btn small"
                onClick={() => {
                  onDiscard(change.path);
                  setConfirmDiscard(null);
                }}
              >
                Confirm discard
              </button>
              <button className="btn small" onClick={() => setConfirmDiscard(null)}>
                Keep
              </button>
            </>
          ) : (
            <button
              className="btn small"
              title="Discard this change and revert to the last commit"
              onClick={() => setConfirmDiscard(change.path)}
            >
              Discard
            </button>
          )}
        </div>
        {expanded && <DiffView change={change} />}
      </div>
    );
  }

  return (
    <div className="pad scroll" style={{ display: "flex", flexDirection: "column", gap: ".8rem" }}>
      <div>
        <h3 style={{ margin: "0 0 .25rem" }}>Source Control</h3>
        <p className="muted" style={{ margin: 0, fontSize: ".82rem" }}>
          Local source control (browser storage) — not GitHub. Commits stay on this device;
          nothing is pushed anywhere.
        </p>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: ".45rem" }}>
        <input
          className="field"
          placeholder="Commit message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && canCommit) {
              onCommit(message.trim());
              setMessage("");
            }
          }}
        />
        <div className="row">
          <button
            className="btn primary small"
            disabled={!canCommit}
            onClick={() => {
              onCommit(message.trim());
              setMessage("");
            }}
          >
            Commit staged ({stagedChanges.length})
          </button>
          {unstagedChanges.length > 0 && (
            <button
              className="btn small"
              onClick={() => onStage(unstagedChanges.map((c) => c.path))}
            >
              Stage all
            </button>
          )}
          {stagedChanges.length > 0 && (
            <button
              className="btn small"
              onClick={() => onUnstage(stagedChanges.map((c) => c.path))}
            >
              Unstage all
            </button>
          )}
        </div>
        {stagedChanges.length === 0 && changes.length > 0 && (
          <p className="muted" style={{ margin: 0, fontSize: ".8rem" }}>
            Tick a change to stage it, then commit.
          </p>
        )}
      </div>

      {changes.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          No changes since the last commit.
        </p>
      ) : (
        <>
          {stagedChanges.length > 0 && (
            <div>
              <h4 style={{ margin: "0 0 .4rem" }}>Staged changes ({stagedChanges.length})</h4>
              {stagedChanges.map((c) => renderChange(c, true))}
            </div>
          )}
          {unstagedChanges.length > 0 && (
            <div>
              <h4 style={{ margin: "0 0 .4rem" }}>Changes ({unstagedChanges.length})</h4>
              {unstagedChanges.map((c) => renderChange(c, false))}
            </div>
          )}
        </>
      )}

      <div>
        <h4 style={{ margin: "0 0 .4rem" }}>History ({history.length})</h4>
        {history.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>
            No local commits yet.
          </p>
        ) : (
          history.map((commit) => {
            const expanded = expandedCommit === commit.id;
            const paths = Object.keys(commit.files).sort((a, b) => a.localeCompare(b));
            return (
              <div key={commit.id} style={{ marginBottom: ".45rem" }}>
                <button
                  className="btn small"
                  style={{ width: "100%", textAlign: "left" }}
                  onClick={() => setExpandedCommit(expanded ? null : commit.id)}
                >
                  <Icon name={expanded ? "chevron-down" : "chevron-right"} size={13} /> {commit.message || "(no message)"}
                  <span className="muted">
                    {" — "}
                    {new Date(commit.createdAt).toLocaleString()} · {paths.length} file
                    {paths.length === 1 ? "" : "s"}
                  </span>
                </button>
                {expanded && (
                  <div style={{ marginTop: ".35rem" }}>
                    {paths.length === 0 && (
                      <p className="muted" style={{ margin: 0, fontSize: ".82rem" }}>
                        This commit contains no files.
                      </p>
                    )}
                    {paths.map((path) => (
                      <div
                        key={path}
                        className="row"
                        style={{ alignItems: "center", gap: ".4rem", marginBottom: ".25rem" }}
                      >
                        <span
                          style={{
                            flex: 1,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            fontSize: ".85rem",
                          }}
                          title={path}
                        >
                          {path}
                        </span>
                        <button className="btn small" onClick={() => onOpenFile(path)}>
                          Open
                        </button>
                        <button
                          className="btn small"
                          title="Overwrite the current file with the version from this commit"
                          onClick={() => onRestoreFromCommit(commit, path)}
                        >
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {githubEnabled && (
        <div>
          <h4 style={{ margin: "0 0 .4rem" }}>Import from GitHub</h4>
          <p className="muted" style={{ margin: "0 0 .45rem", fontSize: ".82rem" }}>
            Public repositories only — no sign-in or token, so private repos cannot be
            imported. Importing replaces the whole workspace; you will be asked to confirm
            before anything is replaced. Binary and oversized files are skipped (max 200
            files, 512 KB each).
          </p>
          <div className="row" style={{ gap: ".4rem" }}>
            <input
              className="field"
              style={{ flex: 1 }}
              placeholder="owner/repo or https://github.com/owner/repo"
              value={importInput}
              onChange={(e) => setImportInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleImport();
              }}
            />
            <button
              className="btn primary small"
              disabled={importing || !importInput.trim()}
              onClick={() => void handleImport()}
            >
              {importing ? "Importing…" : "Import"}
            </button>
          </div>
          {importError && (
            <p className="err" style={{ margin: ".45rem 0 0", fontSize: ".85rem" }}>
              {importError}
            </p>
          )}
          {importInfo && (
            <p className="ok-t" style={{ margin: ".45rem 0 0", fontSize: ".85rem" }}>
              {importInfo}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

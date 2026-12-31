"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import {
  createDebugSession,
  formatDebugValue,
  type DebugSession,
  type PauseInfo,
} from "@/lib/debugger";
import { extensionOf, type WorkspaceNode } from "@/lib/types";

interface DebugPanelProps {
  node: WorkspaceNode | null;
  breakpoints: Set<number>;
  onToggleBreakpoint: (line: number) => void;
  onJumpToLine: (line: number) => void;
  /** Notified with the paused line (or null) so the gutter can highlight it. */
  onPauseLine?: (line: number | null) => void;
}

type Status = "idle" | "running" | "paused" | "done";

/**
 * JavaScript debugger panel. Honest scope (also shown in the UI): pauses
 * at breakpoints/step in plain JS; breakpoints inside class/object methods
 * and callbacks handed to other functions may not pause; a tight loop with
 * no instrumented line can still hang the tab — save first.
 */
export default function DebugPanel({
  node,
  breakpoints,
  onToggleBreakpoint,
  onJumpToLine,
  onPauseLine,
}: DebugPanelProps) {
  const [status, setStatus] = useState<Status>("idle");
  const [output, setOutput] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pause, setPause] = useState<PauseInfo | null>(null);
  const [watches, setWatches] = useState<string[]>([]);
  const [watchResults, setWatchResults] = useState<Record<string, string>>({});
  const [newWatch, setNewWatch] = useState("");
  const sessionRef = useRef<DebugSession | null>(null);
  const nodePath = node?.path ?? null;
  const isJavaScript =
    node !== null && node.type === "file" && ["js", "mjs"].includes(extensionOf(node.path));

  const stopSession = useCallback(() => {
    sessionRef.current?.stop();
    sessionRef.current = null;
  }, []);

  // Clean up on unmount and whenever the debugged file changes.
  useEffect(() => {
    return () => stopSession();
  }, [nodePath, stopSession]);

  useEffect(() => {
    setStatus("idle");
    setOutput([]);
    setError(null);
    setPause(null);
    onPauseLine?.(null);
    setWatchResults({});
  }, [nodePath, onPauseLine]);

  // Evaluate watch expressions whenever we pause (or watches change).
  useEffect(() => {
    if (!pause || watches.length === 0) return;
    const session = sessionRef.current;
    if (!session) return;
    let cancelled = false;
    void (async () => {
      const results: Record<string, string> = {};
      for (const watch of watches) {
        results[watch] = await session.evaluate(watch);
      }
      if (!cancelled) setWatchResults(results);
    })();
    return () => {
      cancelled = true;
    };
  }, [pause, watches]);

  const run = () => {
    if (!node || !isJavaScript) return;
    stopSession();
    setOutput([]);
    setError(null);
    setPause(null);
    onPauseLine?.(null);
    setWatchResults({});
    setStatus("running");
    const session = createDebugSession(node.content ?? "", new Set(breakpoints), {
      onPause: (info) => {
        setPause(info);
        onPauseLine?.(info.line);
        setStatus("paused");
        onJumpToLine(info.line);
      },
      onOutput: (line) => setOutput((prev) => [...prev, line]),
    });
    sessionRef.current = session;
    void session.start().then((result) => {
      if (sessionRef.current !== session) return;
      setOutput(result.output);
      setError(result.error ?? null);
      setPause(null);
      onPauseLine?.(null);
      setStatus("done");
      sessionRef.current = null;
    });
  };

  const resume = (mode: "continue" | "step") => {
    const session = sessionRef.current;
    if (!session) return;
    setPause(null);
    onPauseLine?.(null);
    setStatus("running");
    if (mode === "continue") session.continue_();
    else session.step();
  };

  const addWatch = () => {
    const expr = newWatch.trim();
    if (!expr || watches.includes(expr)) return;
    setWatches((prev) => [...prev, expr]);
    setNewWatch("");
  };

  const sortedBreakpoints = [...breakpoints].sort((a, b) => a - b);
  const active = status === "running" || status === "paused";

  return (
    <div className="pad" style={{ display: "flex", flexDirection: "column", gap: ".6rem" }}>
      <h3 style={{ margin: 0 }}>Debug</h3>
      <p className="muted" style={{ margin: 0, fontSize: ".85em" }}>
        JavaScript only. Pauses at breakpoints and on Step. Breakpoints inside
        class/object methods and callbacks passed to other functions (timers,
        array methods) may not pause. A tight loop on one line can still hang
        the tab — save first.
      </p>

      {!node && <p className="muted" style={{ margin: 0 }}>Open a JavaScript file to debug it.</p>}
      {node && !isJavaScript && (
        <p className="warn-t" style={{ margin: 0 }}>
          {node.path} is not JavaScript — the debugger runs .js/.mjs files only.
        </p>
      )}

      <div className="row" style={{ flexWrap: "wrap" }}>
        <button className="btn primary small" disabled={!isJavaScript || active} onClick={run}>
          <Icon name="play" size={14} /> Run
        </button>
        <button className="btn small" disabled={status !== "paused"} onClick={() => resume("continue")}>
          <Icon name="play" size={14} /> Continue
        </button>
        <button className="btn small" disabled={status !== "paused"} onClick={() => resume("step")}>
          <Icon name="step" size={14} /> Step
        </button>
        <button
          className="btn small"
          disabled={!active}
          onClick={() => sessionRef.current?.stop()}
        >
          <Icon name="stop" size={13} /> Stop
        </button>
        <span className="muted">{status}</span>
      </div>

      {pause && (
        <div className="row">
          <span className="warn-t"><Icon name="pause" size={14} /> Paused at line {pause.line}</span>
          <button className="btn small" onClick={() => onJumpToLine(pause.line)}>
            Jump to line
          </button>
        </div>
      )}
      {error && <p className="err" style={{ margin: 0 }}>{error}</p>}

      <div>
        <strong>Breakpoints{node ? ` — ${node.path}` : ""}</strong>
        {sortedBreakpoints.length === 0 && (
          <p className="muted" style={{ margin: ".25rem 0 0" }}>
            None set. Click a line number in the editor to add one.
          </p>
        )}
        {sortedBreakpoints.map((line) => (
          <div key={line} className="row">
            <button className="result-row" onClick={() => onJumpToLine(line)}>
              <span className="err"><Icon name="dot" size={11} /></span> Line {line}
            </button>
            <button
              className="btn small"
              aria-label={`Remove breakpoint on line ${line}`}
              onClick={() => onToggleBreakpoint(line)}
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      {pause && (
        <>
          <div>
            <strong>Variables</strong>
            {Object.keys(pause.locals).length === 0 ? (
              <p className="muted" style={{ margin: ".25rem 0 0" }}>No variables captured.</p>
            ) : (
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <tbody>
                  {Object.entries(pause.locals).map(([name, value]) => (
                    <tr key={name}>
                      <td style={{ padding: ".15rem .5rem .15rem 0", verticalAlign: "top" }}>
                        <code>{name}</code>
                      </td>
                      <td style={{ padding: ".15rem 0", wordBreak: "break-all" }}>
                        <code>{formatDebugValue(value)}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="muted" style={{ margin: ".25rem 0 0", fontSize: ".85em" }}>
              Names not in scope at this line show as undefined.
            </p>
          </div>

          <div>
            <strong>Call stack</strong>{" "}
            <span className="muted" style={{ fontSize: ".85em" }}>(approximate)</span>
            <ul style={{ margin: ".25rem 0 0", paddingLeft: "1.2rem" }}>
              {pause.stack.map((frame, i) => (
                <li key={i}><code>{frame}</code></li>
              ))}
            </ul>
          </div>
        </>
      )}

      <div>
        <strong>Watch</strong>
        <div className="row" style={{ marginTop: ".25rem" }}>
          <input
            className="field"
            placeholder="Expression, e.g. x + 1"
            value={newWatch}
            onChange={(e) => setNewWatch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") addWatch();
            }}
          />
          <button className="btn small" disabled={!newWatch.trim()} onClick={addWatch}>
            Add
          </button>
        </div>
        {watches.map((watch) => (
          <div key={watch} className="row">
            <code style={{ flex: 1, wordBreak: "break-all" }}>
              {watch}
              {pause && watchResults[watch] !== undefined ? ` = ${watchResults[watch]}` : ""}
            </code>
            <button
              className="btn small"
              aria-label={`Remove watch ${watch}`}
              onClick={() => setWatches((prev) => prev.filter((w) => w !== watch))}
            >
              Remove
            </button>
          </div>
        ))}
        {watches.length > 0 && !pause && (
          <p className="muted" style={{ margin: ".25rem 0 0", fontSize: ".85em" }}>
            Watches are evaluated while paused.
          </p>
        )}
      </div>

      <div>
        <strong>Debug console</strong>
        <div
          className="scroll"
          style={{
            maxHeight: "12rem",
            border: "1px solid var(--border, #8884)",
            borderRadius: ".4rem",
            padding: ".4rem .6rem",
            marginTop: ".25rem",
          }}
        >
          {output.length === 0 ? (
            <span className="muted">No output yet.</span>
          ) : (
            output.map((line, i) => (
              <div key={i}><code>{line}</code></div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { executeCommand, type TerminalAction } from "@/lib/terminal";
import type { Problem } from "@/lib/problems";
import type { WorkspaceNode } from "@/lib/types";
import { Icon, type IconName } from "./icons";

export type BottomTab = "terminal" | "output" | "problems";

interface Props {
  tab: BottomTab;
  onTabChange: (tab: BottomTab) => void;
  nodes: WorkspaceNode[];
  output: string[];
  outputError?: string;
  problems: Problem[];
  onAction: (action: TerminalAction) => void;
  onOpenProblem: (problem: Problem) => void;
  onClose: () => void;
  height: number;
  onHeightChange: (height: number) => void;
}

export default function BottomPanel(props: Props) {
  const [lines, setLines] = useState<string[]>([
    "WHYTRL Code terminal — type \"help\" for workspace commands.",
  ]);
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const outRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    outRef.current?.scrollTo({ top: outRef.current.scrollHeight });
  }, [lines, props.output, props.tab]);

  const submit = () => {
    const cmd = input;
    setInput("");
    if (cmd.trim()) {
      setHistory((h) => [cmd, ...h].slice(0, 50));
      setHistoryIdx(-1);
    }
    const result = executeCommand(cmd, props.nodes);
    if (result.actions.some((a) => a.type === "clear")) {
      setLines([]);
    } else {
      setLines((prev) => [...prev, `whytrl $ ${cmd}`, ...result.lines]);
    }
    for (const action of result.actions) {
      if (action.type !== "clear") props.onAction(action);
    }
  };

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = props.height;
    const move = (ev: PointerEvent) =>
      props.onHeightChange(startHeight + (startY - ev.clientY));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div className="bottom" style={{ height: props.height }}>
      <div
        className="bottom-resizer"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize panel"
        tabIndex={0}
        onPointerDown={startResize}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") { e.preventDefault(); props.onHeightChange(props.height + 24); }
          if (e.key === "ArrowDown") { e.preventDefault(); props.onHeightChange(props.height - 24); }
        }}
      />
      <div className="bottom-tabs">
        {(["terminal", "output", "problems"] as BottomTab[]).map((t) => (
          <button key={t} className={props.tab === t ? "active" : ""} onClick={() => props.onTabChange(t)}>
            <Icon name={t === "terminal" ? "terminal" : t === "output" ? "output" : "problems"} size={14} />
            {t}{t === "problems" && props.problems.length > 0 ? ` (${props.problems.length})` : ""}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        <button className="panel-close" onClick={props.onClose} aria-label="Close panel"><Icon name="close" size={15} /></button>
      </div>

      {props.tab === "terminal" && (
        <>
          <div className="term-out" ref={outRef}>{lines.join("\n")}</div>
          <div className="term-in">
            <span>whytrl $</span>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="ls, cat script.js, run script.js, help…"
              aria-label="Terminal input"
              onKeyDown={(e) => {
                if (e.key === "Enter") submit();
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  const next = Math.min(historyIdx + 1, history.length - 1);
                  if (history[next]) { setHistoryIdx(next); setInput(history[next]); }
                }
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  const next = historyIdx - 1;
                  setHistoryIdx(next);
                  setInput(next >= 0 ? history[next] : "");
                }
              }}
            />
          </div>
        </>
      )}

      {props.tab === "output" && (
        <div className="output-out" ref={outRef}>
          {props.output.length === 0 && !props.outputError ? (
            <span className="muted">Output will appear here. Open a JavaScript or Python file and press Run.</span>
          ) : (
            props.output.join("\n")
          )}
          {props.outputError && <div className="err">{props.outputError}</div>}
        </div>
      )}

      {props.tab === "problems" && (
        <div className="output-out" ref={outRef} style={{ fontFamily: "inherit" }}>
          {props.problems.length === 0
            ? "No problems detected in the workspace."
            : props.problems.map((p, i) => (
                <button
                  key={i}
                  className="result-row"
                  onClick={() => props.onOpenProblem(p)}
                >
                  <span className={`problem-sev ${p.severity === "error" ? "err" : p.severity === "warning" ? "warn-t" : "muted"}`}>
                    <Icon name={(p.severity === "error" ? "error" : p.severity === "warning" ? "warning" : "info") as IconName} size={14} />
                  </span>
                  {p.path}:{p.line} — {p.message} <span className="muted">({p.source})</span>
                </button>
              ))}
        </div>
      )}
    </div>
  );
}

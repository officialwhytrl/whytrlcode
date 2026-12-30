"use client";

import { useMemo, useState } from "react";
import {
  describeStep,
  parsePackageScripts,
  type Automation,
  type TaskStep,
} from "@/lib/tasks";
import { newId, type WorkspaceNode } from "@/lib/types";

interface TasksPanelProps {
  nodes: WorkspaceNode[];
  automations: Automation[];
  onAutomations: (automations: Automation[]) => void;
  onRunAutomation: (automation: Automation) => void;
  onRunScript: (name: string, command: string) => void;
}

type StepKind = TaskStep["kind"];

const STEP_OPTIONS: { kind: StepKind; label: string }[] = [
  { kind: "terminal", label: "Terminal command" },
  { kind: "run-active", label: "Run active file" },
  { kind: "format-all", label: "Format all files" },
  { kind: "snapshot", label: "Take snapshot" },
  { kind: "run-tests", label: "Run tests" },
];

/**
 * Tasks panel: package.json scripts + user automations.
 * Honest scope: scripts run as workspace terminal commands where the
 * terminal supports them (the parent executes); commands needing a real
 * shell/Node may not do anything in the browser terminal.
 */
export default function TasksPanel({
  nodes,
  automations,
  onAutomations,
  onRunAutomation,
  onRunScript,
}: TasksPanelProps) {
  const scripts = useMemo(() => parsePackageScripts(nodes), [nodes]);
  const [name, setName] = useState("");
  const [steps, setSteps] = useState<TaskStep[]>([]);
  const [stepKind, setStepKind] = useState<StepKind>("terminal");
  const [command, setCommand] = useState("");

  const addStep = () => {
    if (stepKind === "terminal") {
      const trimmed = command.trim();
      if (!trimmed) return;
      setSteps((prev) => [...prev, { kind: "terminal", command: trimmed }]);
      setCommand("");
    } else {
      setSteps((prev) => [...prev, { kind: stepKind } as TaskStep]);
    }
  };

  const saveAutomation = () => {
    const trimmed = name.trim();
    if (!trimmed || steps.length === 0) return;
    onAutomations([...automations, { id: newId("auto"), name: trimmed, steps }]);
    setName("");
    setSteps([]);
  };

  return (
    <div className="pad" style={{ display: "flex", flexDirection: "column", gap: ".8rem" }}>
      <div>
        <h3 style={{ margin: "0 0 .4rem" }}>Package scripts</h3>
        {scripts.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No package.json scripts found in this workspace.
          </p>
        ) : (
          <>
            <p className="muted" style={{ margin: "0 0 .4rem", fontSize: ".85em" }}>
              Scripts run as workspace terminal commands where supported —
              commands needing a real shell/Node may not run in the browser
              terminal.
            </p>
            {scripts.map((script) => (
              <div key={script.name} className="row" style={{ alignItems: "center" }}>
                <span style={{ flex: 1, wordBreak: "break-all" }}>
                  <strong>{script.name}</strong>{" "}
                  <code className="muted">{script.command}</code>
                </span>
                <button
                  className="btn small"
                  onClick={() => onRunScript(script.name, script.command)}
                >
                  Run
                </button>
              </div>
            ))}
          </>
        )}
      </div>

      <div>
        <h3 style={{ margin: "0 0 .4rem" }}>Automations</h3>
        {automations.length === 0 && (
          <p className="muted" style={{ margin: 0 }}>
            No automations yet. Create one below.
          </p>
        )}
        {automations.map((automation) => (
          <div
            key={automation.id}
            style={{
              border: "1px solid var(--border, #8884)",
              borderRadius: ".4rem",
              padding: ".5rem .6rem",
              marginBottom: ".4rem",
            }}
          >
            <div className="row" style={{ alignItems: "center" }}>
              <strong style={{ flex: 1 }}>{automation.name}</strong>
              <button className="btn primary small" onClick={() => onRunAutomation(automation)}>
                Run
              </button>
              <button
                className="btn small"
                aria-label={`Delete automation ${automation.name}`}
                onClick={() =>
                  onAutomations(automations.filter((a) => a.id !== automation.id))
                }
              >
                Delete
              </button>
            </div>
            <ol style={{ margin: ".3rem 0 0", paddingLeft: "1.4rem" }}>
              {automation.steps.map((step, i) => (
                <li key={i} className="muted">{describeStep(step)}</li>
              ))}
            </ol>
          </div>
        ))}
      </div>

      <div>
        <h3 style={{ margin: "0 0 .4rem" }}>Create automation</h3>
        <div style={{ display: "flex", flexDirection: "column", gap: ".4rem" }}>
          <input
            className="field"
            placeholder="Automation name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="row">
            <select
              className="field"
              aria-label="Step type"
              value={stepKind}
              onChange={(e) => setStepKind(e.target.value as StepKind)}
            >
              {STEP_OPTIONS.map((option) => (
                <option key={option.kind} value={option.kind}>
                  {option.label}
                </option>
              ))}
            </select>
            {stepKind === "terminal" && (
              <input
                className="field"
                placeholder="Terminal command"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addStep();
                }}
              />
            )}
            <button
              className="btn small"
              disabled={stepKind === "terminal" && !command.trim()}
              onClick={addStep}
            >
              Add step
            </button>
          </div>
          {steps.length > 0 && (
            <ol style={{ margin: 0, paddingLeft: "1.4rem" }}>
              {steps.map((step, i) => (
                <li key={i}>
                  {describeStep(step)}{" "}
                  <button
                    className="btn small"
                    aria-label={`Remove step ${i + 1}`}
                    onClick={() => setSteps((prev) => prev.filter((_, j) => j !== i))}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className="row">
            <button
              className="btn primary small"
              disabled={!name.trim() || steps.length === 0}
              onClick={saveAutomation}
            >
              Save automation
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

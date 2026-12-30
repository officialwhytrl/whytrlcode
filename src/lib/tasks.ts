/**
 * WHYTRL Code tasks & automations (v3.0).
 *
 * Honest scope: package.json scripts are read and handed to the workspace
 * terminal as commands. The in-browser terminal supports a limited command
 * set, so scripts needing a real shell/Node (e.g. `npm run build`) will
 * only do something where the parent environment supports them — the UI
 * says so instead of pretending they ran.
 */

import type { WorkspaceNode } from "./types";

export interface PackageScript {
  name: string;
  command: string;
}

/** Scripts from the workspace package.json (root preferred), [] if none/invalid. */
export function parsePackageScripts(nodes: WorkspaceNode[]): PackageScript[] {
  const candidates = nodes
    .filter((n) => n.type === "file" && n.content !== undefined)
    .filter((n) => n.path === "package.json" || n.path.endsWith("/package.json"))
    .sort((a, b) => a.path.length - b.path.length);
  for (const node of candidates) {
    try {
      const parsed: unknown = JSON.parse(node.content ?? "");
      if (typeof parsed !== "object" || parsed === null) continue;
      const scripts = (parsed as { scripts?: unknown }).scripts;
      if (typeof scripts !== "object" || scripts === null) return [];
      return Object.entries(scripts as Record<string, unknown>)
        .filter((entry): entry is [string, string] => typeof entry[1] === "string")
        .map(([name, command]) => ({ name, command }));
    } catch {
      return []; // invalid JSON: no scripts rather than a crash
    }
  }
  return [];
}

export type TaskStep =
  | { kind: "terminal"; command: string }
  | { kind: "run-active" }
  | { kind: "format-all" }
  | { kind: "snapshot" }
  | { kind: "run-tests" };

export interface Automation {
  id: string;
  name: string;
  steps: TaskStep[];
}

export function describeStep(step: TaskStep): string {
  switch (step.kind) {
    case "terminal":
      return `Terminal: ${step.command}`;
    case "run-active":
      return "Run active file";
    case "format-all":
      return "Format all files";
    case "snapshot":
      return "Take snapshot";
    case "run-tests":
      return "Run tests";
  }
}

/** Starter automations offered before the user creates their own. */
export function defaultAutomations(): Automation[] {
  return [
    {
      id: "auto-format-snapshot",
      name: "Format + snapshot",
      steps: [{ kind: "format-all" }, { kind: "snapshot" }],
    },
    {
      id: "auto-run-tests",
      name: "Run tests",
      steps: [{ kind: "run-tests" }],
    },
    {
      id: "auto-snapshot-run",
      name: "Snapshot + run active file",
      steps: [{ kind: "snapshot" }, { kind: "run-active" }],
    },
  ];
}

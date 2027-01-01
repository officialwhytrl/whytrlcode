import { createFile, createFolder, findNode, normalizePath } from "./fileTree";
import { decideRunAction } from "./run";
import { baseName, parentPath, THEMES, type ThemeId, type WorkspaceNode } from "./types";

export type TerminalAction =
  | { type: "open"; path: string }
  | { type: "run"; path: string }
  | { type: "theme"; theme: ThemeId }
  | { type: "export" }
  | { type: "clear" }
  | { type: "nodes"; nodes: WorkspaceNode[] };

export interface TerminalResult {
  lines: string[];
  actions: TerminalAction[];
}

export const TERMINAL_HELP = [
  "WHYTRL Code terminal — workspace commands:",
  "  ls [folder]        list files",
  "  cat <file>         print a file",
  "  open <file>        open a file in the editor",
  "  run <file>         run JS/Python (Output), open HTML/Markdown preview",
  "  python <file>      run a Python file (Pyodide, in-browser)",
  "  touch <file>       create an empty file",
  "  mkdir <folder>     create a folder",
  "  theme <name>       switch theme: " + THEMES.map((t) => t.id).join(", "),
  "  export             download the workspace as ZIP",
  "  clear              clear the terminal",
  "  help               show this help",
];

/**
 * Pure workspace terminal: no shell, no filesystem access — it only ever
 * touches the in-browser workspace nodes it is given.
 */
export function executeCommand(input: string, nodes: WorkspaceNode[]): TerminalResult {
  const trimmed = input.trim();
  if (!trimmed) return { lines: [], actions: [] };
  const [cmd, ...rest] = trimmed.split(/\s+/);
  const arg = rest.join(" ");
  const path = normalizePath(arg);

  switch (cmd.toLowerCase()) {
    case "help":
      return { lines: TERMINAL_HELP, actions: [] };
    case "clear":
      return { lines: [], actions: [{ type: "clear" }] };
    case "ls": {
      const dir = path;
      if (dir && !findNode(nodes, dir)) {
        return { lines: [`ls: ${dir}: no such folder`], actions: [] };
      }
      const children = nodes
        .filter((n) => parentPath(n.path) === dir)
        .sort((a, b) =>
          a.type === b.type
            ? baseName(a.path).localeCompare(baseName(b.path))
            : a.type === "folder"
              ? -1
              : 1,
        )
        .map((n) => (n.type === "folder" ? baseName(n.path) + "/" : baseName(n.path)));
      return { lines: children.length ? children : ["(empty)"], actions: [] };
    }
    case "cat": {
      const node = findNode(nodes, path);
      if (!node) return { lines: [`cat: ${path || "(no file)"}: not found`], actions: [] };
      if (node.type === "folder") return { lines: [`cat: ${path}: is a folder`], actions: [] };
      return { lines: (node.content ?? "").split("\n"), actions: [] };
    }
    case "open": {
      const node = findNode(nodes, path);
      if (!node || node.type !== "file") {
        return { lines: [`open: ${path || "(no file)"}: not found`], actions: [] };
      }
      return { lines: [`Opened ${path}`], actions: [{ type: "open", path }] };
    }
    case "run":
    case "python":
    case "python3": {
      const node = findNode(nodes, path);
      if (!node || node.type !== "file") {
        return { lines: [`run: ${path || "(no file)"}: not found`], actions: [] };
      }
      const action = decideRunAction(path);
      return {
        lines: [
          action.kind === "preview"
            ? `Opening live preview for ${path}…`
            : action.kind === "info"
              ? `${path} does not run in the browser — see Output for details.`
              : `Running ${path}…`,
        ],
        actions: [{ type: "run", path }],
      };
    }
    case "touch": {
      const r = createFile(nodes, path);
      if (r.error) return { lines: [`touch: ${r.error}`], actions: [] };
      return {
        lines: [`Created ${path}`],
        actions: [{ type: "nodes", nodes: r.nodes }, { type: "open", path }],
      };
    }
    case "mkdir": {
      const r = createFolder(nodes, path);
      if (r.error) return { lines: [`mkdir: ${r.error}`], actions: [] };
      return { lines: [`Created folder ${path}/`], actions: [{ type: "nodes", nodes: r.nodes }] };
    }
    case "theme": {
      const theme = THEMES.find((t) => t.id === arg.toLowerCase() || t.name.toLowerCase() === arg.toLowerCase());
      if (!theme) {
        return {
          lines: [`theme: unknown theme "${arg}". Available: ${THEMES.map((t) => t.id).join(", ")}`],
          actions: [],
        };
      }
      return { lines: [`Theme set to ${theme.name}`], actions: [{ type: "theme", theme: theme.id }] };
    }
    case "export":
      return { lines: ["Preparing workspace ZIP…"], actions: [{ type: "export" }] };
    case "echo":
      return { lines: [arg], actions: [] };
    default:
      return {
        lines: [`${cmd}: command not found. Type "help" for workspace commands.`],
        actions: [],
      };
  }
}

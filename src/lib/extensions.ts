/**
 * Built-in extension packs for WHYTRL Code.
 *
 * Honest scope: these are feature packs built into the editor, not a
 * marketplace and not third-party code. Toggling one simply turns the
 * matching built-in behavior on or off, immediately.
 */

export interface ExtensionDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  defaultEnabled: boolean;
}

export const EXTENSIONS: ExtensionDef[] = [
  {
    id: "formatter",
    name: "Formatter",
    description: "Format document command for JavaScript, CSS, HTML, and JSON files.",
    icon: "✨",
    defaultEnabled: true,
  },
  {
    id: "lint-plus",
    name: "Lint Plus",
    description: "Extra Problems rules beyond syntax errors, such as unused-looking code and risky patterns.",
    icon: "🔍",
    defaultEnabled: true,
  },
  {
    id: "snippets-react",
    name: "React Snippets",
    description: "Autocomplete snippets for React components and hooks in JS/TS files.",
    icon: "⚛️",
    defaultEnabled: true,
  },
  {
    id: "snippets-python",
    name: "Python Snippets",
    description: "Autocomplete snippets for common Python patterns.",
    icon: "🐍",
    defaultEnabled: true,
  },
  {
    id: "snippets-cpp",
    name: "C++ Snippets",
    description: "Autocomplete snippets for common C++ patterns.",
    icon: "🧩",
    defaultEnabled: true,
  },
  {
    id: "themes-plus",
    name: "Themes Plus",
    description: "Extra editor themes: Ocean and Rose.",
    icon: "🎨",
    defaultEnabled: true,
  },
  {
    id: "language-bn",
    name: "বাংলা UI",
    description: "Show the editor interface in বাংলা (Bangla).",
    icon: "🇧🇩",
    defaultEnabled: false,
  },
  {
    id: "github-import",
    name: "GitHub Import",
    description: "Import a public GitHub repository into the workspace (public repos only, no sign-in).",
    icon: "🐙",
    defaultEnabled: true,
  },
  {
    id: "test-runner",
    name: "Test Runner",
    description: "Run *.test.js files with the built-in test()/expect() runner.",
    icon: "🧪",
    defaultEnabled: true,
  },
];

export type ExtensionState = Record<string, boolean>;

export function defaultExtensionState(): ExtensionState {
  const state: ExtensionState = {};
  for (const def of EXTENSIONS) state[def.id] = def.defaultEnabled;
  return state;
}

/** Unknown ids are never enabled; a missing key falls back to the pack default. */
export function isEnabled(state: ExtensionState, id: string): boolean {
  const def = EXTENSIONS.find((e) => e.id === id);
  if (!def) return false;
  return state[id] ?? def.defaultEnabled;
}

/** Returns a new state with the pack flipped; unknown ids leave state unchanged. */
export function toggleExtension(state: ExtensionState, id: string): ExtensionState {
  if (!EXTENSIONS.some((e) => e.id === id)) return state;
  return { ...state, [id]: !isEnabled(state, id) };
}

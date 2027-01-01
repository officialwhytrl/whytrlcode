# WHYTRL Code — Architecture

WHYTRL Code is a browser-based code editor, a product of WHYTRL (Why
Technology And Research Labs). This document describes how the standalone
codebase in this repository is organized, how data flows through it, and
how to extend it.

Stack: **Next.js 15** (App Router) + **TypeScript** + **React 19**. There
are no other runtime dependencies — syntax highlighting, search, the
terminal, diffing, and even ZIP export are implemented in this repository.
That keeps the app small, auditable, and free of supply-chain surprises.

## Layers

```
┌─────────────────────────────────────────────────────────┐
│  src/app            Routes: editor page, /api/assistant │
├─────────────────────────────────────────────────────────┤
│  src/components     Editor UI (React client components) │
├─────────────────────────────────────────────────────────┤
│  src/lib            Pure logic modules (no React)       │
├─────────────────────────────────────────────────────────┤
│  src/data           Starter project content             │
│  src/styles         Global styles, theme variables      │
├─────────────────────────────────────────────────────────┤
│  Browser storage    localStorage (files, tabs, settings,│
│                     snapshots) — see Persistence        │
└─────────────────────────────────────────────────────────┘
```

The important rule: **`src/lib` modules are pure**. They take plain data
(workspace nodes, strings, options) and return plain data. They do not
import React, touch the DOM (except where noted), or read global state.
That is what makes them directly unit-testable with Vitest (`tests/`), and
it is why the same logic could later be reused by a desktop or mobile
shell without rewriting the editor's brain.

## App routes (`src/app`)

- The editor page is a client component tree rooted in the App Router. The
  page itself is a thin shell; the editor UI lives in `src/components`.
- `src/app/api/assistant/` is the only server route. It receives assistant
  requests from the browser, and — only when `FIDARAR_AI_API_KEY` is set in
  the server environment — forwards them to an OpenAI-compatible provider.
  See "Assistant route security" below.

## Components (`src/components`)

React components for the editor surface: file explorer, tab bar, code
editor (highlighted layer + input), minimap, search panel, command
palette, outline, problems panel, terminal, output panel, preview,
settings, version history, the FIDARAR AI panel, and `ExtensionsPanel`
(the Ctrl+Shift+X Extensions view: Gallery search/categories/filters,
extension details page, install/enable/disable/uninstall/update, and
install-from-file/URL). Components hold
*view* state (what is open, what is focused) and call `src/lib` functions
for every *domain* operation (creating files, searching, running,
exporting). If a component needs to know how something works rather than
how it looks, that logic belongs in `src/lib`.

## Pure lib modules (`src/lib`)

| Module            | Responsibility                                                                 |
| ----------------- | ------------------------------------------------------------------------------ |
| `types.ts`        | Shared types: `WorkspaceNode` (file/folder with POSIX-style path), `Snapshot`, `EditorSettings`, themes (`ThemeId`, `THEMES`), and path/language helpers (`extensionOf`, `languageOf`, `baseName`, `parentPath`, `newId`). |
| `fileTree.ts`     | Workspace file operations over a flat node list: path normalization, lookup, create file/folder (auto-creating ancestor folders), rename, delete. |
| `highlight.ts`    | Dependency-free syntax highlighter producing HTML with `tok-*` classes. Input is always escaped first (see "Highlighting safety"). |
| `completions.ts`  | Autocomplete data: per-language keywords, snippets, and symbols from the current file, matched against the word being typed. |
| `search.ts`       | Search & replace across the workspace, with case-sensitive and regex options. Invalid regexes return no matches instead of throwing. |
| `outline.ts`      | Extracts symbols (functions, classes, headings, element ids, variables) with 1-based line numbers for the Outline view. |
| `problems.ts`     | Lightweight, honest checks: TODO/FIXME markers, bracket balance, JavaScript syntax, trailing whitespace. It reports only what it actually checked. |
| `run.ts`          | Runs the user's own JavaScript in-page with a captured console, returning output lines and errors for the Output panel. Also builds the HTML/Markdown preview document with linked CSS/JS inlined. |
| `terminal.ts`     | Parses and executes workspace terminal commands (`ls`, `cat`, `open`, `run`, `touch`, `mkdir`, `theme`, `export`, `help`, `clear`) and returns output lines plus *actions* for the UI to perform. See "Terminal safety". |
| `diff.ts`         | Line diff (LCS) between two versions of a file, capped so very large files degrade gracefully instead of hanging. |
| `zip.ts`          | Minimal ZIP writer (STORE method, no compression) with its own CRC-32, so workspace export needs no third-party dependency. See "ZIP writer". |
| `storage.ts`      | localStorage persistence helpers (namespaced keys, JSON load/save with safe fallbacks). See "Persistence". |
| `assistant.ts`    | FIDARAR AI logic: action/language types, the local-mode analyzer (built-in heuristics in Bangla and English), and request/response shaping shared by the panel and the server route. |
| `agent.ts`        | Ask/Plan/Agent logic: @file/@codebase mention parsing, codebase context building, local plan generation, real local multi-file edit proposals + apply, and inline-edit transforms. |
| `sourceControl.ts`| Local source control: change computation vs a base snapshot, stage/commit, restore/discard per file. Browser-storage only — not Git. |
| `githubImport.ts` | Import a public GitHub repo (unauthenticated API + raw files, caps, binary skips, honest rate-limit errors). |
| `debugger.ts`     | JavaScript debugger core: line instrumentation with async pause points, breakpoints/step/continue, locals capture, watch evaluation, runaway guards. |
| `formatter.ts`    | Basic formatter for JS/TS/JSON/HTML/CSS/Markdown (reindent + cleanup, idempotent; Python indent preserved). |
| `symbols.ts`      | Word-at-cursor, go-to-definition, find-references, workspace rename symbol. |
| `testRunner.ts`   | Discovers `*.test.js` etc. and runs sync `test()`/`expect()`/`assert` tests in-page with per-test results. |
| `extensions.ts`   | Shared extension state helpers (the v3.0 built-in packs were migrated into the Gallery in v3.1). |
| `extManifest.ts`  | Extension manifest model: parsing/validation of the `package.json`-style manifest (`name`, `publisher`, `version`, `engines.whytrl` semver-range check, `activationEvents`, `capabilities`, `contributes`), activation-event matching, and the contribution registry shape. |
| `extGallery.ts`   | The built-in WHYTRL Extension Gallery: the 17 bundled extensions (9 migrated v3.0 packs + 6 from 3.1 + 2 VS Code API samples), search/categories/recommended, and installed/enabled state. |
| `extPackage.ts`   | `.whyext` package format (ZIP: `package.json` + `main.js` + `README.md`): reading/writing packages, single-JSON-manifest install, install-from-URL, Create Extension scaffold, Package Extension export, and declarative VS Code import (`.vsix`/theme/snippet JSON — themes/snippets/languages only). |
| `extHost.ts`      | Sandboxed extension host: Web Worker lifecycle, lazy activation, permissions consent, the async `whytrl` API over worker RPC, contribution wiring, and error isolation. See "Extension system". |
| `richViews.ts`    | CSV parsing, hex-color finding/replacing, image detection, Markdown plain-text round-trip for rendered editing. |
| `tasks.ts`        | `package.json` script parsing and saved automations (step sequences). |
| `share.ts`        | Workspace share encoding (URL hash / share file) and line comments. |
| `keybindings.ts`  | Rebindable shortcut definitions, matching, conflict detection. |
| `i18n.ts`         | English/Bangla UI strings for the main chrome, with language purity: EN strings contain no Bangla script (test-enforced). |
| `nextEdit.ts`     | Next-edit ghost-text heuristics (v3.4): block/call/import/tag/value completion and repeated numbered patterns. Local only, no model. |
| `mergeConflicts.ts` | Git merge-conflict marker parsing (incl. diff3) and Accept Current/Incoming/Both resolution (v3.4). |
| `fileIcons.ts`    | File-type icon mapping (v3.5): path → icon kind + accent color + label, rendered as inline SVG by `src/components/icons.tsx` (the single icon set for the whole chrome). |

`src/data/starter.ts` holds the starter project every new workspace begins
with (`index.html`, `style.css`, `script.js`, `script.test.js`,
`package.json`, `data.json`, `data.csv`, `src/main.py`,
`src/main.cpp`, `README.md`) as plain `WorkspaceNode` data.

## Data flow

The workspace is a **flat list of nodes**, not a nested tree:

```ts
interface WorkspaceNode {
  id: string;
  path: string;          // POSIX-style, e.g. "src/main.py"
  type: "file" | "folder";
  content?: string;      // files only
}
```

Folders are implied by paths and also exist as explicit nodes so empty
folders can be shown. Every operation (create, rename, delete, edit,
search, replace, snapshot, export) is a pure transformation from one node
list to the next, which keeps undo-like features (snapshots, diffs) and
testing simple.

Typical flow for an edit:

1. The user types in the editor component.
2. The component updates the open file's `content` in workspace state.
3. Derived views recompute from the node list: highlighting
   (`highlight.ts`), outline (`outline.ts`), problems (`problems.ts`),
   minimap, and split preview (`run.ts`).
4. State auto-saves through `storage.ts` to localStorage.
5. Open tabs are part of the saved state, so they restore on reload.

Actions that need the outside world are modeled as data first: the
terminal returns `TerminalAction`s (`open`, `run`, `theme`, `export`,
`clear`, `nodes`) that the UI then performs; the assistant returns text
plus optional code that the user explicitly inserts, appends, or uses to
replace — nothing is applied to files automatically.

## Persistence

Files, open tabs, settings, theme, snapshots, local commits, comments,
installed extensions (packages, enabled state, per-extension storage,
granted permissions), keybindings, automations, and breakpoints are
saved in the browser's **localStorage** under a `whytrl-code:` key
prefix (`storage.ts`). Saves are best-effort: if storage is full or unavailable,
editing continues in memory rather than crashing.

Consequences, stated plainly:

- Work persists on **one device, in one browser**. There is no account or
  cloud sync yet.
- Clearing browser site data deletes the workspace. ZIP export is the
  backup path.
- `storage.ts` is the single seam for persistence: a future account/cloud
  sync can replace this module without touching the UI or the other lib
  modules.

## Assistant route security

FIDARAR AI (WHYTRL's AI product, built into WHYTRL Code) has two modes, and the UI always labels which one
answered:

- **Local mode** (no key configured): `assistant.ts` analyzes the file with
  built-in heuristics (language, outline symbols, problems) and answers in
  বাংলা or English. Every answer carries a clear local-mode note. No AI
  call is made, and none is faked.
- **AI mode** (`FIDARAR_AI_API_KEY` set): the browser sends the request to
  the server route `POST /api/assistant`. The route reads the key from the
  server environment, calls the configured OpenAI-compatible provider
  (`FIDARAR_AI_BASE_URL`, `FIDARAR_AI_MODEL`), and returns the result.

Security properties:

- The API key exists **only** in the server environment (`.env.local` or
  the host's environment settings). It is never sent to, or readable by,
  the browser; no `NEXT_PUBLIC_` variable carries it.
- The browser never talks to the AI provider directly, so provider
  credentials and provider choice stay server-side.
- If the provider call fails, the route falls back to a local-mode answer
  labeled as such, rather than inventing an AI response.
- Assistant output is treated as text/code for the user to review.
  Insert/append/replace happens only on an explicit user click.

## Extension system

Since v3.1, WHYTRL Code has a real extension system. The developer-facing
guide is [extensions.md](extensions.md); this section is how it is built.
The design splits every extension into a **static** half the editor can
wire up without running any third-party code, and a **dynamic** half that
only ever runs inside a sandbox.

### Manifest: static vs code

An extension is described by a `package.json`-style manifest
(`extManifest.ts`): `name`, `publisher`, `version`, `displayName`,
`description`, `categories`, `icon`, `engines.whytrl`,
`activationEvents`, `main`, `capabilities` (permissions), and
`contributes`. Validation happens at install time, including the
`engines.whytrl` semver range — an incompatible extension is refused
with an explanation rather than installed broken.

- **Static contributions** (`contributes`) are read from the manifest and
  wired by the editor itself: commands → command palette + menus,
  keybindings, themes → theme picker, snippets → autocomplete,
  languages → file association, views → sidebar, configuration →
  settings on the extension's details page. A purely declarative
  extension (themes/snippets/languages, no `main`) is only this half: it
  runs no code and requests no permissions.
- **Dynamic code** (`main`, usually `main.js`) is the other half. It
  never runs in the page; see "Extension host" below.

### Gallery and packages

`extGallery.ts` holds the **built-in WHYTRL Extension Gallery**: 17
extensions bundled with the editor (the 9 v3.0 built-in packs migrated —
Formatter, Lint Plus, React/Python/C++ Snippets, Themes Plus, বাংলা UI,
GitHub Import, Test Runner — plus FIDARAR AI Prompt Pack, Bangla
Snippets, TODO Tools, JSON Tools, Markdown Tools, and Git Helper). The
Gallery is data inside the app, not a hosted marketplace; there are no
download counts or ratings. `ExtensionsPanel` renders search,
categories, Installed/Enabled/Disabled/Recommended filters, and the
details page (README, activation events, contributions, permissions,
Install/Enable/Disable/Uninstall/Update). Installed/enabled state
persists in browser storage via `storage.ts`.

`extPackage.ts` owns the **`.whyext` package format** — a ZIP containing
`package.json`, `main.js` (code extensions), and `README.md` — plus
single-JSON-manifest install, install-from-URL, the Create Extension
scaffold (into `extensions/<name>/` in the workspace), and Package
Extension export. It also handles **declarative VS Code import**: a
`.vsix`, theme JSON, or snippet JSON contributes only its
themes/snippets/languages. VS Code *code* extensions are not compatible
with WHYTRL Code's API/host and their code is never executed; the UI
labels imports accordingly. (Editor forks that cannot use Microsoft's
Marketplace under its terms use alternative registries such as Open VSX;
WHYTRL Code has its own Gallery and `.whyext` format instead. A hosted
Gallery with submission, signing/review, and auto-update checks is
planned — see [roadmap.md](roadmap.md).)

### Contribution registry

When an extension is installed and enabled, its static contributions are
entered into a **contribution registry** keyed by extension id
(`publisher.name`). The command palette, menus, keybinding matcher,
theme picker, autocomplete, language association, sidebar, and settings
UI all read from this registry alongside the built-ins, so contributed
items behave like native ones. Disabling or uninstalling removes the
extension's registry entries, so its commands/themes/snippets/views
disappear immediately and completely.

### Extension host (worker RPC)

`extHost.ts` runs code extensions in a **sandboxed Web Worker**:

- **Isolation.** The worker has no DOM and no Node.js: no page access,
  no filesystem, no processes, no native modules, no direct network.
  The only channel is message-passing RPC to the editor.
- **Lazy activation.** The worker starts on the first matching
  activation event — `onCommand:<id>`, `onLanguage:<id>`,
  `onView:<id>`, `onStartupFinished`, or `workspaceContains:<pattern>` —
  not at editor startup.
- **Consent.** Before first activation, the user is shown the
  permissions (`capabilities`) the manifest requests and must accept;
  declining means the code never runs. API calls outside the granted
  permissions are refused by the host.
- **The `whytrl` API** is async RPC over that channel:
  `commands.registerCommand`, `window.showInformationMessage` /
  `showErrorMessage` / `showInputBox`, `editor.getSelection` /
  `insertText` / `replaceSelection` / `getActiveFile` / `getText` /
  `replaceAll`, `workspace.listFiles` / `readFile` (the in-browser
  workspace only, never the user's disk), `views.setContent`,
  `statusBar.setItem`, output channels, per-extension `storage`
  get/set, and `configuration.get`. View content is rendered by the
  editor as text/markdown, never as raw HTML from the extension.
- **Lifecycle and errors.** Disable/uninstall terminates the worker and
  removes the extension's contributions, status-bar items, and views.
  Extension exceptions are caught at the RPC boundary, reported in the
  extension's output channel, and isolated — a broken extension cannot
  crash the editor or other extensions.

This mirrors the terminal/assistant trust model elsewhere in this
document: outside code gets a narrow, explicit, auditable surface —
here, a manifest the editor validates plus an async API the host
mediates — and nothing more.

## ZIP writer

`zip.ts` writes a valid ZIP archive using the STORE method (entries are
stored uncompressed) with a table-driven CRC-32 implementation. It exists
so workspace export needs no third-party dependency. Trade-off: exported
archives are larger than compressed ones, in exchange for a tiny,
auditable writer. Any standard unzip tool can read the result.

## Highlighting safety (XSS)

File contents are untrusted input — a user can open or paste anything. The
highlighter therefore **escapes the entire input first** (`&`, `<`, `>`,
`"`) and only then wraps tokens in `<span class="tok-…">` elements it
generates itself. Markup inside a file can never become markup in the
page. The same escaping is reused when building preview/output HTML in
`run.ts`. The HTML preview itself renders the user's own page (that is its
purpose) in a preview frame, separate from the editor chrome.

## Terminal safety

The integrated terminal is **not a shell**. `terminal.ts` parses a fixed
allow-list of workspace commands and operates only on the in-memory node
list:

- It cannot run programs, read the user's disk, or reach the network.
- `run <file>` runs JavaScript through the same in-page runner as the Run
  button, and Python through the Pyodide worker (`pythonRunner.ts`),
  in the user's own tab.
- Unknown commands return a helpful error listing `help`; there is no
  pass-through to any system command.
- File-creating commands (`touch`, `mkdir`) go through `fileTree.ts`, so
  paths are normalized the same way as everywhere else.

Similarly, JavaScript execution (`run.ts`) runs code the user wrote, in
their own browser tab, with a captured console — the same trust level as
opening the file locally. It has no server access. Python runs via
Pyodide (pinned CDN build, lazily loaded into a Web Worker with a 30s
timeout; standard library only, no `input()` yet). C++ files are
edit-only in the browser; running them requires downloading the file.
The PWA shell (`public/sw.js`, `src/lib/pwa.ts`) caches the app shell
for offline use and never caches `/api/*`; settings move between
devices via the whitelist-only sync file (`src/lib/settingsSync.ts`).

## How to extend

### Add a theme

1. Add the theme id to `ThemeId` and an entry to `THEMES` in
   `src/lib/types.ts` (id + display name).
2. Define its colors as CSS variables in `src/styles`, keyed by the theme
   id, covering editor background/foreground, chrome, and the `tok-*`
   syntax colors.
3. The settings picker and the terminal `theme` command read from
   `THEMES`, so they pick the new theme up automatically.

### Add a language

1. Map the file extension to a language name in `languageOf`
   (`src/lib/types.ts`).
2. Add keywords to `KEYWORDS` in `src/lib/highlight.ts` (or a dedicated
   tokenizer branch if the language needs more than keyword highlighting).
3. Optionally add snippets/keywords in `src/lib/completions.ts`, symbol
   extraction in `src/lib/outline.ts`, and checks in
   `src/lib/problems.ts`. Each is independent — a language can start with
   highlighting only.

### Add a terminal command

1. Add the command to the parser in `src/lib/terminal.ts` and document it
   in `TERMINAL_HELP`.
2. If the command only reads or transforms the node list, return output
   lines (and a `nodes` action when the workspace changes). If it needs
   the UI (open a file, switch theme, download), add a `TerminalAction`
   variant and handle it in the terminal component.
3. Keep the allow-list principle: workspace operations only, never a
   system pass-through.

### Add a command-palette command

Register the command (id, title, handler) in the palette's command list in
`src/components`, with the handler calling the same lib functions the UI
buttons use, so behavior stays identical across entry points.

### Build an extension

Most additions no longer need a fork: since v3.1, themes, snippets,
languages, commands, keybindings, sidebar views, and settings can ship
as an installable extension (`.whyext`), with code running sandboxed in
the extension host. See [extensions.md](extensions.md) for the manifest
reference and the `whytrl` API.

### Tests

Pure lib modules are covered by Vitest in `tests/`. When you add or change
lib logic, add a test beside the existing ones and run `npm test`,
`npm run typecheck`, and `npm run lint` before committing.

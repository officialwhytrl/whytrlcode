# WHYTRL Code — Extensions

WHYTRL Code is a product of WHYTRL (Why Technology And Research Labs).
Since **v3.1**, WHYTRL Code has a real extension system: a built-in
**WHYTRL Extension Gallery**, installable third-party extensions in the
`.whyext` package format, and a sandboxed extension host that runs
extension code in a Web Worker. This document is the developer guide:
how to find and install extensions, how to build your own, what the
manifest and the `whytrl` API look like, and — stated plainly — what
extensions cannot do today.

**Honest scope, up front:**

- The Gallery is **built into the editor**. There is no hosted
  marketplace yet, and this document invents no download counts,
  ratings, or prices — there are none to report.
- WHYTRL Code extensions use WHYTRL Code's own manifest and `whytrl`
  API. Since v3.6, a `vscode` API shim also runs *simple* VS Code-style
  code extensions, and `.vsix` import applies declarative contributions
  with a compatibility report (see "Importing from VS Code" below).
  **Not every VS Code extension can run here** — many need Node/desktop
  APIs, native binaries, language servers or debuggers — and Marketplace
  terms restrict Marketplace extensions in other editors, so WHYTRL Code
  never fetches from the Marketplace.
- Extension code runs in a browser Web Worker sandbox. There is no
  Node.js, no filesystem access to your computer, and no native
  modules. Installed extensions live in your browser's storage, on one
  device.

## Using extensions

### The Extensions view

Open the Extensions view with **Ctrl+Shift+X** (or from the sidebar).
It provides:

- **Search** over the Gallery by name, publisher, description, and
  category.
- **Categories** to browse by kind of extension.
- Filters for **Installed**, **Enabled**, **Disabled**, and
  **Recommended** extensions.
- A **details page** for each extension showing its README,
  activation events, contributions, and requested permissions, with
  **Install / Enable / Disable / Uninstall / Update** actions as
  applicable.

Installed and enabled state **persists in browser storage**, so your
extensions are still there when you reload the editor on the same
device and browser. Clearing browser site data removes them, just as
it removes your workspace — keep copies of any `.whyext` files you
care about.

### The built-in Gallery

The Gallery ships inside the editor with **17 extensions**:

Migrated from the v3.0 built-in packs (9):

- **Formatter** — format document for JS/TS/JSON/HTML/CSS/Markdown
- **Lint Plus** — extra Problems-panel rules (var, `==`, long lines,
  `eval`, `debugger`)
- **React Snippets**, **Python Snippets**, **C++ Snippets** —
  autocomplete snippet packs
- **Themes Plus** — the Ocean and Rose themes
- **বাংলা UI** — বাংলা interface language pack
- **GitHub Import** — import a public GitHub repository into the
  workspace
- **Test Runner** — run `*.test.js` tests in-page

New in v3.1 (6):

- **FIDARAR AI Prompt Pack** — ready-made prompts for FIDARAR AI,
  WHYTRL's AI assistant built into WHYTRL Code
- **Bangla Snippets** — snippets for writing বাংলা content and code
  comments
- **TODO Tools** — work with TODO/FIXME markers across the workspace
- **JSON Tools** — inspect and tidy JSON files
- **Markdown Tools** — helpers for Markdown writing
- **Git Helper** — helpers around the editor's local source control

New in v3.6 (2), written against the VS Code API and running on the
compatibility shim:

- **Word Counter (VS Code API)** — word/line/character counts via
  `vscode.window.activeTextEditor`, configuration and a status bar item
- **Line Tools (VS Code API)** — sort/dedupe lines and transform
  selection case via `editor.edit()` and `showQuickPick`

These are real, installable extensions in the same system described
below — enabling or disabling one really changes editor behavior.
They are not placeholders, and the Gallery shows no invented ratings
or download numbers for them.

### Installing from a file or URL

Beyond the Gallery, you can install an extension someone shared with
you:

- **From file:** a `.whyext` package (see "Packaging" below), or a
  single JSON manifest file for a declarative extension.
- **From URL:** point the installer at a URL that serves a `.whyext`
  package or a JSON manifest.

Before a *code* extension activates for the first time, WHYTRL Code
shows a **permissions consent prompt** listing what the extension
asks for. Nothing runs until you accept. Disabling or uninstalling an
extension terminates its host process and removes its contributions
(commands, themes, snippets, views, and so on) from the editor.

Only install extensions from sources you trust. The sandbox limits
what extension code can reach (see "Extension host"), but an extension
you grant editor and workspace permissions to can read and change the
code in your workspace — that is what those permissions are for.

## Quick start: build your first extension

1. Open the command palette (**Ctrl+Shift+P**) and run
   **Create Extension**. WHYTRL Code scaffolds a new extension into
   your workspace under `extensions/<name>/`, with a `package.json`
   manifest, a `main.js` entry point, and a `README.md`.
2. Edit the manifest: set `name`, `publisher`, `displayName`,
   `description`, and the command your extension contributes.
3. Edit `main.js` to register that command with the `whytrl` API
   (example below).
4. Run **Package Extension** from the command palette to export the
   folder as a `.whyext` file.
5. Install the `.whyext` from file (Extensions view) to try it exactly
   as a user would, or share the file with others.

A minimal working extension:

`package.json`:

```json
{
  "name": "hello-whytrl",
  "publisher": "your-name",
  "version": "0.1.0",
  "displayName": "Hello WHYTRL",
  "description": "Says hello from WHYTRL Code.",
  "categories": ["Other"],
  "engines": { "whytrl": "^3.1.0" },
  "activationEvents": ["onCommand:helloWhytrl.sayHello"],
  "main": "main.js",
  "capabilities": ["ui.message"],
  "contributes": {
    "commands": [
      { "command": "helloWhytrl.sayHello", "title": "Hello: Say Hello" }
    ]
  }
}
```

`main.js`:

```js
function activate(whytrl) {
  whytrl.commands.registerCommand("helloWhytrl.sayHello", async () => {
    const name = await whytrl.window.showInputBox({
      prompt: "What is your name?",
      placeHolder: "Your name",
    });
    if (name) {
      await whytrl.window.showInformationMessage(`Hello, ${name}!`);
    }
  });
}

function deactivate() {}

module.exports = { activate, deactivate };
```

The extension does not run at startup. It **activates lazily** the
first time its command is invoked (`onCommand:`), after you have
accepted its permissions.

## Manifest reference

Every extension is described by a `package.json`-style manifest. The
fields WHYTRL Code reads:

| Field              | Required | What it is |
| ------------------ | -------- | ---------- |
| `name`             | yes | Unique extension id within the publisher, lowercase with hyphens (e.g. `hello-whytrl`). Together with `publisher` it identifies the extension. |
| `publisher`        | yes | Publisher id (e.g. `whytrl` for Gallery extensions, your own name for yours). |
| `version`          | yes | Semantic version of the extension, e.g. `1.0.0`. Used by the Update action to tell whether a newer package is newer. |
| `displayName`      | yes | Human-readable name shown in the Extensions view. |
| `description`      | yes | One-line description shown in search results and on the details page. |
| `categories`       | no | List of category names used for browsing/filtering (e.g. `["Snippets", "Themes", "Linters", "Other"]`). |
| `icon`             | no | Icon for the extension, shown in the Extensions view and details page. |
| `engines.whytrl`   | yes | Semver range of WHYTRL Code versions the extension supports, e.g. `"^3.1.0"`. **An incompatible extension is refused at install time** with an explanation, rather than installed and broken. |
| `activationEvents` | for code extensions | When the extension's code should start. See "Activation events". Declarative-only extensions (themes/snippets/languages, no `main`) need none. |
| `main`             | for code extensions | Entry-point file inside the package, e.g. `"main.js"`. Omit it for a purely declarative extension. |
| `capabilities`     | for code extensions | Permissions the extension requests. Shown on the details page and in the consent prompt before first activation. See "Permissions". |
| `contributes`      | no | Static contributions the editor wires up without running extension code: commands, menus, keybindings, themes, snippets, languages, views, configuration. See "Contribution points". |

Example of a fuller manifest:

```json
{
  "name": "todo-tools",
  "publisher": "example",
  "version": "1.2.0",
  "displayName": "TODO Tools",
  "description": "Find and jump to TODO/FIXME markers.",
  "categories": ["Linters"],
  "engines": { "whytrl": "^3.1.0" },
  "activationEvents": ["onCommand:todoTools.list", "onView:todoTools.view"],
  "main": "main.js",
  "capabilities": ["editor.read", "workspace.read", "ui.message"],
  "contributes": {
    "commands": [
      { "command": "todoTools.list", "title": "TODO: List Markers" }
    ],
    "keybindings": [
      { "command": "todoTools.list", "key": "ctrl+alt+t" }
    ],
    "views": [
      { "id": "todoTools.view", "title": "TODOs" }
    ],
    "configuration": {
      "todoTools.includeFixme": {
        "type": "boolean",
        "default": true,
        "description": "Also list FIXME markers."
      }
    }
  }
}
```

## Contribution points

Contributions are **static**: the editor reads them from the manifest
and wires them up itself, so they work even before (or without) the
extension's code activating. Disabling or uninstalling the extension
removes them again.

| Contribution | Wired to | Notes |
| ------------ | -------- | ----- |
| `contributes.commands` | Command palette and menus | Each entry has a `command` id and a `title`. Running the command activates the extension (with `onCommand:<id>`) if it has code. |
| `contributes.menus` | Editor/context menus | Places contributed commands into menus. |
| `contributes.keybindings` | Keyboard shortcuts | Binds a key (e.g. `ctrl+alt+t`) to a contributed command. |
| `contributes.themes` | Theme picker | Theme definitions (colors for editor chrome and syntax tokens). Purely declarative — no code needed. |
| `contributes.snippets` | Autocomplete | Snippet definitions per language; they appear in autocomplete alongside built-in snippets. |
| `contributes.languages` | File association | Associates file extensions with a language id, so files open with the right language behavior. |
| `contributes.views` | Sidebar | A named sidebar view whose content the extension sets through `views.setContent`. |
| `contributes.configuration` | Settings on the details page | Typed settings with defaults and descriptions; the extension reads current values with `configuration.get`. |

### Examples

A theme contribution (declarative only — no `main`, no activation):

```json
{
  "name": "ocean-breeze-theme",
  "publisher": "example",
  "version": "1.0.0",
  "displayName": "Ocean Breeze Theme",
  "description": "A calm blue theme.",
  "categories": ["Themes"],
  "engines": { "whytrl": "^3.1.0" },
  "contributes": {
    "themes": [
      {
        "id": "ocean-breeze",
        "label": "Ocean Breeze",
        "colors": {
          "editor.background": "#0b2239",
          "editor.foreground": "#d6eaf8"
        }
      }
    ]
  }
}
```

A snippet contribution:

```json
"contributes": {
  "snippets": [
    {
      "language": "javascript",
      "snippets": {
        "Log with label": {
          "prefix": "logl",
          "body": ["console.log('$1:', $1);"],
          "description": "console.log with a label"
        }
      }
    }
  ]
}
```

A language (file association) contribution:

```json
"contributes": {
  "languages": [
    { "id": "mylang", "extensions": [".mylang", ".mlg"] }
  ]
}
```

## Activation events

Code extensions start **lazily** — only when something they care about
happens. Declare the events in `activationEvents`:

| Event | Fires when |
| ----- | ---------- |
| `onCommand:<commandId>` | The named contributed command is run (from the palette, a menu, or a keybinding). |
| `onLanguage:<languageId>` | A file of the named language is opened. |
| `onView:<viewId>` | The named contributed sidebar view is opened. |
| `onStartupFinished` | The editor has finished starting up. Use sparingly — it costs every user startup time. |
| `workspaceContains:<pattern>` | The workspace contains a file matching the pattern (e.g. `workspaceContains:**/package.json`). |

On first activation of a code extension, the **permissions consent
prompt** appears before any extension code runs. If the user declines,
the extension does not activate.

## The `whytrl` API

Extension code receives the `whytrl` API object in its `activate`
function. All API calls are **asynchronous** (they cross from the
extension's Web Worker to the editor and back), so `await` them.

```js
function activate(whytrl) {
  // register commands, views, status bar items, ...
}

function deactivate() {
  // optional cleanup; the host is terminated on disable/uninstall
}

module.exports = { activate, deactivate };
```

### `commands`

```ts
whytrl.commands.registerCommand(id: string, handler: () => unknown): void
```

Registers the handler for a command declared in
`contributes.commands`. The handler may be `async`.

### `window`

```ts
whytrl.window.showInformationMessage(message: string): Promise<void>
whytrl.window.showErrorMessage(message: string): Promise<void>
whytrl.window.showInputBox(options?: {
  prompt?: string;
  placeHolder?: string;
  value?: string;
}): Promise<string | undefined>   // undefined if the user cancels
```

### `editor`

```ts
whytrl.editor.getSelection(): Promise<string>
whytrl.editor.insertText(text: string): Promise<void>
whytrl.editor.replaceSelection(text: string): Promise<void>
whytrl.editor.getActiveFile(): Promise<string | undefined>  // workspace path
whytrl.editor.getText(): Promise<string>                    // active file text
whytrl.editor.replaceAll(text: string): Promise<void>       // replace active file text
```

### `workspace`

```ts
whytrl.workspace.listFiles(): Promise<string[]>             // workspace paths
whytrl.workspace.readFile(path: string): Promise<string | undefined>
```

Workspace access is to the editor's in-browser workspace only — never
to files on the user's computer.

### `views`

```ts
whytrl.views.setContent(viewId: string, content: string): Promise<void>
```

Sets the content of a sidebar view declared in `contributes.views`.
Content is rendered as text/markdown by the editor, not as raw HTML
from the extension.

### `statusBar`

```ts
whytrl.statusBar.setItem(id: string, text: string): Promise<void>
```

Shows or updates a status-bar item owned by the extension. Items are
removed when the extension is disabled or uninstalled.

### `output`

```ts
const channel = whytrl.output.createChannel(name: string);
channel.appendLine(text: string): void
channel.show(): void
```

Output channels appear in the Output panel. Extension errors are also
reported here (see "Extension host").

### `storage`

```ts
whytrl.storage.get(key: string): Promise<unknown>
whytrl.storage.set(key: string, value: unknown): Promise<void>
```

Per-extension key/value storage, persisted in browser storage with
the extension's installed state. It is for small settings/state, not
for large data.

### `configuration`

```ts
whytrl.configuration.get(key: string): Promise<unknown>
```

Reads a setting declared in `contributes.configuration`, returning
the user's value from the details page or the declared default.

### A fuller example

An extension that wraps the current selection in a comment and counts
TODOs in the workspace:

```js
function activate(whytrl) {
  const output = whytrl.output.createChannel("TODO Tools");

  whytrl.commands.registerCommand("todoTools.list", async () => {
    const files = await whytrl.workspace.listFiles();
    let count = 0;
    for (const path of files) {
      const text = await whytrl.workspace.readFile(path);
      if (text) count += (text.match(/TODO|FIXME/g) || []).length;
    }
    output.appendLine(`Found ${count} TODO/FIXME marker(s).`);
    output.show();
    await whytrl.statusBar.setItem("todoTools.count", `TODOs: ${count}`);
  });

  whytrl.commands.registerCommand("todoTools.commentSelection", async () => {
    const selection = await whytrl.editor.getSelection();
    if (!selection) {
      await whytrl.window.showErrorMessage("Select some text first.");
      return;
    }
    await whytrl.editor.replaceSelection(`/* TODO: ${selection} */`);
  });
}

module.exports = { activate };
```

## Permissions

A code extension declares the permissions it needs in the manifest's
`capabilities` list. They are shown on the details page and in the
consent prompt before first activation. Request only what you use —
users can see the list, and a shorter list earns more trust.

| Permission | Grants access to |
| ---------- | ---------------- |
| `ui.message` | `window.showInformationMessage`, `window.showErrorMessage`, `window.showInputBox` |
| `editor.read` | `editor.getSelection`, `editor.getActiveFile`, `editor.getText` |
| `editor.write` | `editor.insertText`, `editor.replaceSelection`, `editor.replaceAll` |
| `workspace.read` | `workspace.listFiles`, `workspace.readFile` |
| `ui.message` | also covers `views.setContent`, `statusBar.setItem`, and output channels |
| `storage` | Per-extension `storage.get` / `storage.set` |

Declarative extensions (themes, snippets, languages — no `main`)
request no permissions and run no code.

## Extension host

Code extensions run in a **sandboxed Web Worker**:

- **No DOM access** — extension code cannot touch the editor page.
- **No Node.js** — no `fs`, no processes, no native modules, no
  direct network access from extension code. The only way in or out
  is the async `whytrl` API above.
- **Lazy activation** — the worker starts on the first matching
  activation event, not at editor startup (unless the extension
  declares `onStartupFinished`).
- **Consent first** — the permissions prompt appears before the first
  activation of a code extension.
- **Clean shutdown** — disabling or uninstalling terminates the host
  and removes all of the extension's contributions.
- **Error isolation** — if extension code throws, the error is caught,
  shown in the extension's output, and does not crash the editor or
  other extensions.

## Packaging: the `.whyext` format

A `.whyext` file is a **ZIP archive** containing:

```
my-extension.whyext
├── package.json    the manifest
├── main.js         entry point (code extensions only)
└── README.md       shown on the details page
```

- **Package Extension** (command palette) exports a scaffolded
  extension folder from your workspace as a `.whyext` file.
- A **single JSON manifest** can also be installed directly — handy
  for declarative extensions (a theme or snippet pack with no code).
- **Install from URL** fetches a `.whyext` or JSON manifest from a URL
  you provide.

At install time the manifest is validated, including the
`engines.whytrl` semver range: an extension built for an incompatible
WHYTRL Code version is **refused**, with the reason shown, instead of
being installed broken. Installing a newer `version` of an extension
you already have is an update; the details page's **Update** action
covers the same flow.

## Importing from VS Code — what works and what does not

Can every VS Code extension be added to WHYTRL Code? **No** — and this
section states plainly what does work, what partially works, and what
cannot work in a browser editor.

Import a `.vsix` file you supply (Install from file/URL). WHYTRL Code
unzips it, reads `extension/package.json`, statically analyzes the entry
code, and shows a **compatibility report** before installing: what will
be applied, what will be skipped, and why. The report is stored with the
extension and shown on its details page with a compatibility badge
(Fully compatible / Partially compatible / Declarative only / Not
compatible).

### Compatibility matrix

| Area | Status | Notes |
| --- | --- | --- |
| Themes | Works | Workbench + token colors mapped to WHYTRL Code colors |
| Snippets | Works | `{language, path}` snippet files resolved |
| Languages | Works | id/aliases/extensions + basic language configuration (comments, brackets) |
| Grammars | Partial | Language association recorded; TextMate highlighting does not run (WHYTRL Code has its own highlighter) |
| Keybindings | Works | `cmd`/`win` map to `ctrl`; `when` clauses are kept but not evaluated |
| Commands / menus / views declarations | Works when code runs | `editor/title` and `commandPalette` menus render; other menus are reported skipped; custom view containers become sidebar views |
| Configuration | Works | string/number/boolean properties with defaults; array/object types are reported skipped |
| Simple code extensions (`require("vscode")`) | Works via shim | See API list below; runs sandboxed with permission consent |
| Relative `require()` / bundled JS+JSON files | Works | Resolved from package files (size-capped) |
| Node.js modules (`fs`, `child_process`, …) | Cannot work | No Node/desktop APIs in a browser Web Worker |
| Native binaries (`.node`, `.dll`, …) | Cannot work | Nothing native runs in the browser |
| Language servers / LSP | Cannot work | No server processes; provider registration is logged and ignored |
| Debugger / tasks / SCM / authentication APIs | Cannot work | Reported in the compatibility report; calls fail clearly |
| Webviews / custom editors / notebooks / tree views | Cannot work | Views show text content only |
| Network (`fetch`, WebSocket) | Blocked by default | Only with a declared `network` capability + user consent (a `.vsix` cannot declare WHYTRL capabilities, so its network calls fail) |
| VS Code Marketplace | No access | Marketplace terms restrict Marketplace extensions in other editors; WHYTRL Code never fetches from it |

### The `vscode` API shim

Simple extensions whose entry point only uses these APIs run in the
sandboxed host: `window.showInformationMessage/showWarningMessage/
showErrorMessage/showInputBox/showQuickPick`, `window.activeTextEditor`
(`document` with `getText/lineAt/offsetAt/positionAt`, `selection`,
`edit()` insert/replace/delete), `window.visibleTextEditors`,
`window.onDidChangeActiveTextEditor`, `window.createOutputChannel`,
`window.createStatusBarItem`, `window.showTextDocument`,
`window.withProgress`, `commands.registerCommand/
registerTextEditorCommand/executeCommand/getCommands`,
`workspace.getConfiguration` (synchronous get from cached values,
`update` persists), `workspace.workspaceFolders`, `workspace.textDocuments`,
`workspace.findFiles`, read-only `workspace.fs.readFile/stat`,
`workspace.openTextDocument`, `env.language/appName/appHost/uriScheme/
clipboard/openExternal`, `extensions.getExtension/all`, and the value
classes `Uri`, `Position`, `Range`, `Selection`, `Disposable`,
`EventEmitter`, `CancellationTokenSource`, `MarkdownString`,
`SnippetString`, `ThemeIcon`, `ThemeColor`, `RelativePattern`.
`context.subscriptions`, `globalState`/`workspaceState`, `secrets`
(stored in browser storage, not encrypted), `extensionUri` and
`asAbsolutePath` are provided. Unsupported APIs throw a clear error (or
log and return a disposable for provider registration) — they never
crash the editor, and the failure appears in the Output panel.

Activation events `onCommand:`, `onLanguage:`, `onView:`,
`workspaceContains:`, `*` and `onStartupFinished` fire; implicit
activation for contributed commands/views/languages is derived like VS
Code. Other events (`onDebug`, `onWebviewPanel:`, `onTaskType:`, …) are
reported as skipped.

If you maintain a VS Code theme or snippet pack, it will generally
import as-is. If you maintain a simple VS Code code extension, it may
run unchanged on the shim; check the compatibility report. Porting to
the native `whytrl` API remains the way to use WHYTRL-specific features
(views with content, storage, status items) with full fidelity.

## Publishing: today and planned

**Today (v3.1):** the Gallery is built into the editor, and sharing an
extension means sharing its `.whyext` file (or a URL to one) for
install-from-file/URL. There is no submission portal yet.

**Planned** (see also the [roadmap](roadmap.md)):

- A **hosted WHYTRL Gallery** where publishers can submit `.whyext`
  packages for others to browse and install from inside the editor.
- **Signing and review** of submitted extensions.
- **Auto-update checks** against the hosted Gallery.
- A **richer API**: diagnostics, hover, and formatting providers.
- **Extension packs and dependencies** (installing a bundle, or an
  extension that requires another).
- **Workspace trust** controls for when extension code may activate.

All of the above is planned, not available. Until the hosted Gallery
exists, treat any claim of WHYTRL Code extension download counts,
ratings, or prices with suspicion — there is no such marketplace yet.

## Honest limitations

- **Browser storage only.** Installed extensions, their state, and
  their `storage` data live in your browser on one device. There is
  no account or cloud sync yet; clearing browser data removes them.
- **Worker sandbox.** Extension code has no DOM, no Node.js, no
  filesystem, and no native modules. Anything an extension does goes
  through the async `whytrl` API or the `vscode` shim on top of it.
  Network is blocked unless the extension declares the `network`
  capability and the user consents.
- **The API is intentionally small.** There are no diagnostics, hover,
  or formatting providers yet (planned, above), and no debugger or
  terminal APIs for extensions.
- **Partial VS Code compatibility, no Marketplace access.** Simple
  VS Code-style extensions run on the `vscode` API shim and declarative
  contributions import with a compatibility report, as described above;
  Node/native/language-server/debugger extensions cannot run in a
  browser editor.
- **Python runs in the editor (Pyodide, standard library only); C++ is
  still edit-only.** Extensions do not change that; running C++ still
  means downloading the file and compiling it on your own machine.
  JavaScript runs in-page.
- **No hosted Gallery yet.** Publishing is file/URL sharing until the
  hosted Gallery ships.

Questions or suggestions:
[officialwhytrl@gmail.com](mailto:officialwhytrl@gmail.com)

See also: [architecture.md](architecture.md) for how the extension
system is built, and the [roadmap](roadmap.md) for what is planned
next.

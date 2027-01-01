# WHYTRL Code — Roadmap

WHYTRL Code is a product of WHYTRL (Why Technology And Research Labs).
Version 3.5 is the current web editor described in the
[README](../README.md). v3.0 added Ask/Plan/Agent assistant modes with
@file/@codebase context and diff-reviewed multi-file edits, inline edit,
local source control with GitHub import, a JavaScript debugger,
formatter/rename/references/folding/multi-cursor, a test runner, rich
file views, tasks/automations, line comments, share-by-link, a shortcuts
editor, and a Bangla UI option. v3.1 turned the v3.0 built-in extension
packs into a real extension system: the built-in WHYTRL Extension
Gallery (17 extensions), third-party `.whyext` packages installable from
file/URL, a `package.json`-style manifest with contribution points and
lazy activation events, and a sandboxed Web Worker extension host with a
permissions consent prompt — see the
[extension developer guide](extensions.md). v3.2 fixed the mobile
sidebar and made panels resizable; v3.3 added Python run in the
browser, PWA/offline install and a settings sync file; v3.4 added
language purity (fully English EN mode, Bangla BN mode), a local
next-edit ghost-text suggestion, a merge-conflict resolver and a
references panel; v3.5 is a professional design polish (consistent
SVG icon set, file-type icons, refined themes/contrast, redesigned
Welcome screen). This roadmap lists where the
product is planned to go next.

**How to read this document:** everything below is *planned*, not
available. There are no dates here, because we would rather ship something
real than promise a schedule. An item moves out of this document only when
it actually exists in the product. Until then, the honest status of every
item is "not yet available".

## Planned phases

### 1. Public deployment

Deploy the web editor to a public URL so anyone can open WHYTRL Code in a
browser without running it locally. The codebase is already Vercel-ready;
what remains is choosing the production home and publishing it.

*Status: planned, not yet available. There is no public link today.*

### 2. Accounts and cloud sync

Optional accounts so a workspace follows the user across devices instead
of living only in one browser's localStorage. The persistence layer
(`src/lib/storage.ts`) is deliberately a single seam so sync can be added
without rewriting the editor. Local-only use, with no account, should keep
working.

*Status: planned, not yet available. Today, files persist on one device
only.*

### 3. Run C++ (and richer Python) via a sandbox

Since v3.3, Python runs in the browser via Pyodide (WebAssembly,
standard library only). C++ files are still edit-only; running them
means downloading the file. The remaining plan is a sandbox (WASM
toolchain or server-side) that compiles/runs C++ — and later Python
with packages — in isolation and streams output back to the Output
panel, with strict limits (time, memory, no network, no access to other
users' work).

*Status: Python in-browser shipped in v3.3; C++ planned, not yet
available.*

### 4. Desktop app

A native desktop version of WHYTRL Code with real filesystem access:
open local folders, save to disk, and use a real system terminal. The pure
logic in `src/lib` is designed to be reused by such a shell.

*Status: planned, not yet available. There is no desktop download today.*

### 5. Android app

An Android version bringing the editor — files, highlighting, preview,
assistant — to phones and tablets, with workspaces shared with the web
editor once cloud sync exists.

*Status: planned, not yet available. There is no Android app today.*

### 6. Hosted extension gallery and richer extension API

The extension system itself shipped in v3.1: the built-in WHYTRL
Extension Gallery (17 extensions, including the 9 former v3.0 packs and 2 VS Code API samples),
third-party `.whyext` packages installable from file or URL, declarative
VS Code theme/snippet/language import (VS Code *code* extensions are not
compatible — different API and host), and a sandboxed Web Worker host
with lazy activation and a permissions consent prompt. See
[extensions.md](extensions.md).

What remains planned:

- A **hosted WHYTRL Gallery** where publishers can submit `.whyext`
  packages for others to browse and install from inside the editor —
  today the Gallery is built in and sharing is by file/URL.
- **Signing and review** of submitted extensions.
- **Auto-update checks** against the hosted Gallery.
- A **richer API**: diagnostics, hover, and formatting providers.
- **Extension packs and dependencies.**
- **Workspace trust** controls for when extension code may activate.

*Status: built-in Gallery, third-party `.whyext` install, and the worker
host are available in v3.1; the hosted Gallery and the items above are
planned, not yet available. There is no hosted marketplace, and no
download/rating numbers exist to report.*

### 7. Full Git integration

Since v3.0, WHYTRL Code ships honest local source control
(stage/commit/history in browser storage) and import from public GitHub
repositories. Full Git — clone, branch, push, pull with credentials —
depends on account and credential handling being done properly first.

*Status: local source control + GitHub import available since v3.0; full
Git planned.*

## Ongoing, alongside the phases

- More languages: highlighting, snippets, outline, and checks for
  additional file types.
- More themes. (User-defined themes arrived with the v3.1 extension
  system: any extension can contribute a theme, and declarative VS Code
  themes can be imported.)
- Assistant improvements in বাংলা and English, keeping the honest
  local-mode/AI-mode labeling.
- Accessibility and performance work as the editor grows.

## What will not change

- **Honesty in the product.** Local mode stays labeled as local mode;
  planned features stay labeled as planned until they ship.
- **Your code stays yours.** Export (ZIP today, more formats as needed)
  remains available; no lock-in.
- **A WHYTRL identity.** WHYTRL Code grows as its own product within the
  WHYTRL family — alongside Cyberlocked, FIDARAR AI, FIDARAR Business,
  and partner URDHO — rather than as a copy of another editor.

Questions or suggestions: [officialwhytrl@gmail.com](mailto:officialwhytrl@gmail.com)

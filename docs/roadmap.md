# WHYTRL Code — Roadmap

WHYTRL Code is a product of WHYTRL (Why Technology And Research Labs).
Version 2.0 is the current web editor described in the
[README](../README.md). This roadmap lists where the product is planned to
go next.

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

### 3. Run Python and C++ via a server sandbox

Today Python and C++ files are edit-only in the browser; running them
means downloading the file. The plan is a server-side sandbox that
compiles/runs code in isolation and streams output back to the Output
panel, with strict limits (time, memory, no network, no access to other
users' work).

*Status: planned, not yet available.*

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

### 6. Extensions

An extension system so the community can add languages, themes, snippets,
and tools without forking the editor. This needs a stable, sandboxed
extension API designed up front, so it comes after the core platforms.

*Status: planned, not yet available.*

### 7. Git integration

Clone, commit, push, and pull from inside the editor, so a workspace can
connect directly to a repository (including this one). Depends on account
and credential handling being done properly first.

*Status: planned, not yet available.*

## Ongoing, alongside the phases

- More languages: highlighting, snippets, outline, and checks for
  additional file types.
- More themes, and eventually user-defined themes.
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

# WHYTRL Code

**A WHYTRL product** — a code editor that runs in your browser, built by
WHYTRL (Why Technology And Research Labs).

WHYTRL Code brings the familiar editor experience — file explorer, tabs,
syntax highlighting, search, terminal, live preview — to a lightweight web
app. Open it, start writing code, and keep your work saved on your device.
No installation is required to use the editor itself; this repository holds
its standalone codebase (Next.js 15 + TypeScript + React 19, with no other
runtime dependencies).

Current version: **3.6.0**

**Live:** https://whytrl-code.vercel.app — open it in your browser, no install needed.

## What's new in v3.6

- **VS Code extension compatibility, honestly scoped** — can every VS Code
  extension be added here? No: many need Node/desktop APIs, native
  binaries, language servers or debuggers, and Marketplace terms restrict
  Marketplace extensions in other editors, so WHYTRL Code never fetches
  from the Marketplace. What genuinely works now does:
  - **`.vsix` import with a compatibility report** — themes, snippets,
    languages (+ basic language configuration), grammars (association
    only; TextMate highlighting does not run), keybindings,
    commands/menus/views declarations and configuration defaults are
    applied; everything skipped is listed with its reason before you
    install, and the report stays on the extension's details page.
  - **`vscode` API shim** — simple VS Code-style code extensions
    (`require("vscode")`) run sandboxed in the Web Worker host:
    `window.showInformationMessage/showWarningMessage/showErrorMessage/
    showInputBox/showQuickPick`, `window.activeTextEditor` with
    `document`/`selection`/`edit()`, `commands.registerCommand/
    executeCommand`, `workspace.getConfiguration`, `workspaceFolders`,
    `textDocuments`, `findFiles`, read-only `workspace.fs`, output
    channels, status bar items, `env` basics, and `Uri`/`Position`/
    `Range`/`Selection` value classes. Relative `require()` resolves
    from package files. Unsupported APIs (debugger, tasks, webviews,
    language providers, Node modules…) fail with a clear message in the
    Output panel, never a crash. Permission consent is unchanged, and
    network stays blocked unless an extension declares the `network`
    capability and you consent.
  - **Gallery grows to 17** with two VS Code API samples — **Word
    Counter (VS Code API)** and **Line Tools (VS Code API)** — written
    exactly like VS Code extensions, proving the shim end to end.
  - The Extensions view is now fully English in EN mode and fully Bangla
    in Bangla mode, with a compatibility badge and report per extension.

## Fixed in v3.5.1

- **Run opens the preview** — pressing **Run** on an HTML or Markdown
  file now opens the live preview directly, instead of showing a
  dead-end message telling you to use Preview. JavaScript and Python
  still run to the Output panel; CSS, JSON, C++ and other types show a
  friendly explanation there — information, never an error. Every Run
  entry point (header button, command palette, terminal `run`,
  automations) shares one decision, so they always agree.
- **Problem counts agree** — informational notes (console.log, TODO,
  trailing whitespace) are still listed in Problems but no longer
  inflate the PROBLEMS badge, so it can no longer show (2) next to a
  status bar reading 0 errors / 0 warnings. The badge, status bar and
  activity indicator all count errors + warnings only.

## What's new in v3.5

- **Professional design polish** — the whole chrome was redesigned to a
  VS Code-standard design system while keeping WHYTRL's identity:
  every emoji/text icon replaced by one consistent inline-SVG icon set
  (activity bar, toolbar, tabs, status bar, panel tabs, extension
  cards) plus file-type icons by extension with calm accent colors;
  refined dark/light/ocean/rose theme palettes with contrast-checked
  text, a calm professional status bar (no more solid banner), active
  tab/activity indicators, hover/active/selected/focus-visible states
  everywhere, subtle elevation and micro-interactions that respect
  `prefers-reduced-motion`, and proper empty states.
- **Welcome screen** — redesigned like VS Code: product wordmark and
  tagline in the current language only, quick-action cards (New file,
  Upload, Ask FIDARAR AI, Extensions, Settings, starter project), a
  recent-files list, keyboard-shortcut hints and a version footer.
  English mode stays fully English, Bangla mode fully Bangla, and the
  assistant is FIDARAR AI in both.

## What's new in v3.4

- **Language purity** — English mode is now fully English everywhere
  (welcome, menus, panels, dialogs, status bar, assistant, About) with
  no mixed Bangla text; Bangla mode is in Bangla except product names
  (WHYTRL Code, FIDARAR AI) and technical terms. The only Bangla in
  English UI is the language-toggle label itself and the Bangla
  language/snippet extension packs' own content. A test guards this.
- **Next-edit suggestion** — ghost text predicts the likely next edit
  while you type: completing blocks (`if (…)`, `function …`, Python
  `def …:`), calls (`console.` → `log();`), imports, HTML closing
  tags, CSS values, and repeated numbered patterns. It is local
  heuristics only — no AI model, no network — and honestly smaller
  than Cursor Tab. **Tab** accepts, **Esc** dismisses, the
  autocomplete popup always wins, and it can be toggled in Settings
  or the command palette.
- **Merge conflict resolver** — files containing Git conflict markers
  (`<<<<<<<` / `=======` / `>>>>>>>`, diff3 `|||||||` supported) show
  a bar above the editor with **Accept Current / Accept Incoming /
  Accept Both** per conflict, and each conflict is counted as an
  error in Problems until resolved.
- **References panel** — **Shift+F12** (rebindable) or the command
  palette lists every reference to the symbol at the cursor, grouped
  by file with line previews and a definition badge; click to jump.

## What's new in v3.3

- **Python runs in the browser** — press **Run** on a `.py` file (or
  `python src/main.py` in the terminal). Real CPython via
  [Pyodide](https://pyodide.org) (WebAssembly, pinned CDN build) in a
  Web Worker: `print` and tracebacks land in the Output panel, a
  runaway loop times out after 30s without freezing the editor, and
  the first run downloads the runtime once (several MB, needs internet
  that once; later runs reuse it). Standard library only — no pip
  packages yet, and `input()` is not supported (it raises a clear
  error instead of hanging). C++ remains edit-only.
- **Installable + offline (PWA)** — when the browser offers it, an
  **Install app** button appears in the header; after the first visit
  the editor shell opens offline (your files already live in browser
  storage). Navigations are network-first, so updates arrive
  immediately when online; FIDARAR AI API responses are never cached.
- **Settings sync file** — export your theme, editor settings,
  keyboard shortcuts, layout and installed/enabled extension list to
  `whytrl-code-settings.json` (Settings panel or command palette) and
  import it on another device. The file is whitelist-built: it never
  contains workspace files, secrets or API keys, and import validates
  every field and reports what was applied/skipped.

## What's new in v3.2

- **Sidebar fixed on phones** — visible ✕ close button in every view,
  tap-outside backdrop, opening a file auto-closes the sidebar, and it
  starts closed on small screens (your open/closed choice is remembered).
  The FIDARAR AI panel no longer overflows narrow screens.
- **Resizable layout** — drag the sidebar's right edge or the bottom
  panel's top edge (keyboard arrows work too; double-click resets the
  sidebar). Sizes persist in localStorage.
- **Mobile polish** — header/status bar no longer overflow, file
  rename/delete actions are reachable by touch, the active tab scrolls
  into view.
- **Shortcut fixes** — Ctrl+Shift+P toggles the palette, editor
  shortcuts no longer fire behind open dialogs, and plain-key extension
  bindings cannot swallow typed text.

## Features

### Editing

- Syntax highlighting with line numbers and a minimap
- Auto-indent and bracket auto-close
- Autocomplete with built-in snippets (for example `clg`, `fn`, `for`,
  `html5`, `flex`, `def`)
- Command palette (**Ctrl+Shift+P**), inline edit (**Ctrl+K** on a selection), and go to line
- Line operations: move, duplicate, and delete lines
- Editor settings (font size, tab size, word wrap, minimap, line numbers)
- Zen mode for distraction-free writing
- Outline view, breadcrumbs with the symbol at the cursor, and sticky
  context in the breadcrumb bar
- Problems panel with lightweight checks (TODO/FIXME markers, bracket
  balance, JavaScript syntax, trailing whitespace) plus optional Lint+
  rules (var, ==, long lines, eval, debugger)
- Code folding (gutter ▸/▾ or Ctrl+Alt+[), bracket-pair colorization,
  multi-cursor editing (Ctrl+D adds the next occurrence; type to edit all)
- Format document (JS/TS/JSON/HTML/CSS/Markdown), rename symbol across the
  workspace, go-to-definition, and find-all-references
- Rich views: JSON tree, CSV table, image preview, Markdown rendered
  editing, and a color picker for hex colors in your files
- Rebindable keyboard shortcuts (Settings), line comments on any line

### Files and workspace

- File explorer: create, rename, delete, upload, and download files
- Tabs, restored automatically when you come back
- Search & replace across all files, with regex and case-sensitive options
- Auto-save to browser localStorage
- Version history: take snapshots, restore them, and view line diffs
- **Source Control panel:** see added/modified/deleted files with diffs,
  stage/unstage, commit with a message, browse commit history, restore or
  discard per file. This is honest *local* source control in your browser —
  it is not Git/GitHub and does not push anywhere.
- **Import from GitHub:** load a public repository (`owner/repo`, optional
  `@branch`, or a github.com URL) into the workspace. Unauthenticated and
  public-only; GitHub rate limits apply, binary/oversized files are skipped
  and reported.
- Share a workspace by link (encoded in the URL) or as a share file for
  larger workspaces; import shared workspaces from the command palette.
  Sharing is by link/file — not real-time multiplayer.
- Export the whole workspace as a ZIP file
- A starter project to begin with: `index.html`, `style.css`, `script.js`,
  `script.test.js`, `package.json`, `data.json`, `data.csv`,
  `src/main.py`, `src/main.cpp`, and `README.md`

### Run, debug, and test

- Run JavaScript in-page, with output in the Output panel
- Run Python in-browser via Pyodide (worker-isolated, 30s timeout,
  standard library only; first run downloads the runtime once)
- **JavaScript debugger:** click the gutter to set breakpoints, run with
  pause/step/continue, inspect variables, evaluate watch expressions, and
  see an approximate call stack. Honest scope: plain scripts and functions
  pause reliably; breakpoints inside class/object methods and callbacks
  handed to other functions may not pause, and a tight loop on one line can
  still hang the tab — your work auto-saves first.
- **Test runner:** discovers `*.test.js` / `*.spec.js` / `test_*.js` /
  `tests/*.js`, runs `test()`/`it()` with `expect()`/`assert`, and shows
  pass/fail per test. Synchronous tests only; no imports/hooks yet.
- **Tasks & automations:** run `package.json` scripts as workspace
  commands, and save one-click automations (terminal command, run active
  file, format all, snapshot, run tests).
- HTML and Markdown preview, with linked CSS/JS applied
- Split live preview beside the editor

### Terminal

An integrated terminal with workspace commands:

```
ls [folder]      list files
cat <file>       print a file
open <file>      open a file in the editor
run <file>       run a JavaScript or Python file (Output panel)
python <file>    run a Python file (Pyodide, in-browser)
touch <file>     create an empty file
mkdir <folder>   create a folder
theme <name>     switch theme
export           download the workspace as ZIP
clear            clear the terminal
help             show help
```

### Themes

Five built-in themes: **Midnight**, **Nebula**, **Solarized**, **Ember**,
and **Daylight** — plus **Ocean** and **Rose** in the Themes Plus
extension in the Gallery, and any theme an installed extension
contributes.

### Extensions

A real extension system, new in v3.1:

- **WHYTRL Extension Gallery** built into the editor (**Ctrl+Shift+X**):
  17 extensions — the 9 former built-in packs (Formatter, Lint Plus,
  React/Python/C++ Snippets, Themes Plus with Ocean/Rose, বাংলা UI,
  GitHub Import, Test Runner) plus FIDARAR AI Prompt Pack, Bangla
  Snippets, TODO Tools, JSON Tools, Markdown Tools, Git Helper, and two
  VS Code API samples (Word Counter, Line Tools) running on the
  `vscode` API shim.
  Search, browse categories, filter Installed/Enabled/Disabled/
  Recommended, and open a details page (README, activation events,
  contributions, permissions) with Install/Enable/Disable/Uninstall/
  Update. Installed state persists in browser storage.
- **Third-party extensions:** install a `.whyext` package (or a single
  JSON manifest) from file or URL. Extensions declare a
  `package.json`-style manifest with an `engines.whytrl` version range
  (incompatible extensions are refused), lazy activation events, and
  contribution points — commands, menus, keybindings, themes, snippets,
  languages, sidebar views, and configuration — all wired into the
  editor.
- **Sandboxed extension host:** code extensions run in a Web Worker
  (no DOM, no Node) behind a permissions consent prompt, using an async
  `whytrl` API for commands, messages, editor/workspace access, views,
  status bar, output, storage, and configuration. Errors are isolated;
  disabling or uninstalling terminates the host and removes its
  contributions.
- **Build your own:** Create Extension scaffolds an extension into your
  workspace (`extensions/<name>/`); Package Extension exports it as a
  `.whyext` file to share.
- **VS Code import, honestly scoped:** importing a `.vsix` you supply
  applies declarative contributions (themes, snippets, languages,
  grammars, keybindings, commands/menus/views, configuration) and runs
  simple code extensions on the `vscode` API shim, with a compatibility
  report before install. Not every VS Code extension can run in a
  browser editor (Node/native/language-server/debugger extensions
  cannot), and there is no VS Code Marketplace access — Marketplace
  terms restrict Marketplace extensions in other editors. A hosted
  WHYTRL Gallery for publishing is planned, not available yet — today
  the Gallery is built in and sharing is by file/URL.

See the [extension developer guide](docs/extensions.md) for the
manifest reference, contribution points, activation events, the full
`whytrl` API, permissions, and packaging.

### FIDARAR AI

FIDARAR AI is WHYTRL's AI product, built into WHYTRL Code as an
assistant panel that works in বাংলা and English, with three modes
inspired by modern AI editors:

- **Ask** — explain, fix, complete, document, generate, and free questions
  about the current file.
- **Plan** — a numbered implementation plan referencing your real files
  and problems, before any edit happens.
- **Agent** — multi-file edit proposals with per-file diff preview;
  apply/reject each file or all at once. Nothing is applied without review.

Mention context with **@file** (pick a workspace file) or **@codebase**
(relevant files/snippets from the workspace index). **Inline edit**
(Ctrl+K with a selection) proposes a replacement with an accept/reject
diff.

The assistant is honest about how it answers:

- **Local mode (default):** if no AI provider key is configured, the
  assistant uses WHYTRL Code's built-in analysis and clearly labels every
  answer as local mode. Agent proposals are real, limited transformations
  (document headers, workspace rename, create file, format/clean, add
  tests); unsupported requests say so honestly. No AI call is made or
  faked.
- **AI mode:** set `FIDARAR_AI_API_KEY` in `.env.local` (see below) to
  connect an OpenAI-compatible provider. Requests go through the server
  route `/api/assistant`; the key stays on the server and is never exposed
  to the browser.

## Quick start

Requires Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open <http://localhost:3000> in your browser.

## Scripts

| Script              | What it does                          |
| ------------------- | ------------------------------------- |
| `npm run dev`       | Start the development server          |
| `npm run build`     | Build for production                  |
| `npm run start`     | Start the production server           |
| `npm run lint`      | Run ESLint                            |
| `npm run typecheck` | Type-check with TypeScript (`tsc`)    |
| `npm test`          | Run the test suite (Vitest)           |

## Environment variables

All environment variables are optional. Copy `.env.example` to `.env.local`
and fill in only what you need. Never commit real keys.

| Variable              | Purpose                                                       |
| --------------------- | ------------------------------------------------------------- |
| `FIDARAR_AI_API_KEY`   | API key for the FIDARAR AI (OpenAI-compatible). Without it, the assistant runs in local mode. |
| `FIDARAR_AI_BASE_URL`  | Provider base URL. Defaults to `https://api.openai.com/v1`.  |
| `FIDARAR_AI_MODEL`     | Model name. Defaults to `gpt-4o-mini`.                        |

## Deployment

WHYTRL Code is a standard Next.js app, deployed on Vercel at
<https://whytrl-code.vercel.app> (import the repository, set the
environment variables above if you want AI mode, and deploy — any host
that runs Next.js works).

## Project structure

```
whytrl-code/
├── docs/               Architecture and roadmap documentation
├── src/
│   ├── app/            Next.js App Router pages and API routes
│   │   └── api/
│   │       └── assistant/   Server route for FIDARAR AI
│   ├── components/     Editor UI components
│   ├── data/           Starter project content
│   ├── lib/            Pure logic modules (see docs/architecture.md)
│   └── styles/         Global styles and themes
├── tests/              Vitest test suite
├── .env.example        Optional environment variables
└── package.json
```

See [docs/architecture.md](docs/architecture.md) for how the code is
organized, [docs/extensions.md](docs/extensions.md) for building and
installing extensions, and [docs/roadmap.md](docs/roadmap.md) for what
is planned next.

## Honest limitations

- **Python runs in the browser; C++ is edit-only.** Python uses Pyodide
  (standard library only, no pip, no `input()` yet; the first run
  downloads several MB from a CDN and needs internet that once). C++
  files can be written and saved, but to run them, download the file and
  compile it on your own machine. JavaScript runs in-page.
- **Files live in your browser.** Work (including local commits, comments,
  and settings) is saved in localStorage on one device. There is no
  account or cloud sync yet, so clearing browser data removes your
  workspace — export a ZIP to keep a copy, and use the settings sync
  file to carry settings between devices.
- **Source control is local.** Commits live in browser storage; they are
  not Git commits and nothing is pushed to GitHub. Import from GitHub is
  public-repositories-only, unauthenticated, and rate-limited.
- **Collaboration is share-by-link/file**, not real-time multiplayer.
  Line comments travel with the workspace when you share it.
- **The debugger and test runner are honest subsets** (see above):
  sync tests only, approximate call stack, some callback/method
  breakpoints may not pause.
- **The terminal is workspace-only.** It understands the commands listed
  above and works on your editor files; it is not a system shell and cannot
  run programs on your computer.
- **JavaScript runs in the page.** The Run button executes your own code in
  your own browser tab, with console output captured in the Output panel.
- **Extensions are browser-local and sandboxed.** Installed extensions
  live in browser storage on one device; code extensions run in a Web
  Worker with no DOM/Node access, behind a permissions prompt. VS Code
  code extensions are not compatible (declarative theme/snippet/language
  import only), and there is no hosted marketplace yet — the Gallery is
  built into the editor and sharing is by `.whyext` file/URL. See
  [docs/extensions.md](docs/extensions.md).

## The WHYTRL family

WHYTRL Code is one product of WHYTRL (Why Technology And Research Labs),
alongside:

- **Cyberlocked** — an advanced security platform
- **FIDARAR AI**
- **FIDARAR Business** — a business communication platform
- **URDHO** — partner

## Contact

Email: [officialwhytrl@gmail.com](mailto:officialwhytrl@gmail.com)

---

## বাংলা সারসংক্ষেপ

**WHYTRL Code** হলো WHYTRL (Why Technology And Research Labs)-এর একটি
প্রোডাক্ট — ব্রাউজারেই চলা একটি কোড এডিটর। এই রিপোজিটরিতে এর স্বতন্ত্র
কোডবেস আছে (Next.js 15 + TypeScript + React 19, অন্য কোনো runtime
dependency নেই)। বর্তমান সংস্করণ: **3.6.0**।

**v3.6-এ নতুন:** VS Code extension সামঞ্জস্য, সৎভাবে বলা — সব VS Code
extension কি এখানে যোগ করা যায়? না: অনেকের Node/desktop API, native
binary, language server বা debugger লাগে, আর Marketplace-এর শর্ত অন্য
editor-এ Marketplace extension ব্যবহার সীমিত করে, তাই WHYTRL Code কখনো
Marketplace থেকে কিছু আনে না। যা সত্যিই কাজ করে তা এখন করে: নিজের
দেওয়া `.vsix` file import করলে theme, snippet, language, grammar,
keybinding, command/menu/view ঘোষণা আর configuration default প্রযোজ্য
হয়; সহজ code extension `vscode` API shim-এ sandbox করা Web Worker-এ
চলে (message/input/quick-pick, active editor edit, command,
configuration, output channel, status bar ইত্যাদি); যা বাদ যায় তা
কারণসহ compatibility report-এ install-এর আগেই দেখা যায়। Gallery-তে
এখন ১৭টি extension, যার মধ্যে দুটি VS Code API sample (Word Counter,
Line Tools)। Extensions view EN মোডে পুরোপুরি English, বাংলা মোডে
বাংলায়।

**v3.5.1-এ ঠিক করা:** HTML/Markdown ফাইলে **Run** চাপলেই এখন live
প্রিভিউ খোলে, আর "Preview ব্যবহার করুন" বার্তা দেখে থামতে হয় না।
Problems-এর সংখ্যা সব জায়গায় এক — তথ্যমূলক নোট (console.log, TODO)
আর সমস্যা হিসেবে গণনা হয় না, তাই status bar-এ 0/0 থাকলে PROBLEMS-এ
আর (2) দেখাবে না। CSS/JSON/C++-এ Run চাপলে বন্ধুসুলভ ব্যাখ্যা আসে,
ভুল হিসেবে নয়।

**v3.5-এ নতুন:** পেশাদার ডিজাইন — সব emoji আইকন বদলে একই
স্টাইলের SVG আইকন সেট (activity bar, ফাইলের ধরন অনুযায়ী আইকন, ট্যাব,
স্ট্যাটাস বার, এক্সটেনশন কার্ড), পরিমার্জিত থিম ও কনট্রাস্ট, শান্ত
স্ট্যাটাস বার, সব জায়গায় hover/active/focus অবস্থা। Welcome স্ক্রিন
নতুন করে সাজানো — quick-action কার্ড, সাম্প্রতিক ফাইল, শর্টকাটের
তালিকা; ইংরেজি মোড পুরোপুরি ইংরেজি, বাংলা মোড বাংলায়, সহকারী
FIDARAR AI।

**v3.4-এ নতুন:** ভাষার বিশুদ্ধতা — ইংরেজি মোড পুরোপুরি ইংরেজি,
বাংলা মোড বাংলায়, মিশ্র লেখা নেই। পরের এডিটের পরামর্শ — লেখার সময়
ghost text সম্ভাব্য পরের এডিট আন্দাজ করে (শুধু local প্যাটার্ন, AI
model নয়); Tab গ্রহণ, Esc বাতিল। মার্জ কনফ্লিক্ট সমাধান — কনফ্লিক্ট
থাকলে এডিটরের উপরে বার: বর্তমানটি / আগতটি / দুটোই রাখুন, Problems-এও
গণনা হয়। রেফারেন্স প্যানেল — Shift+F12 দিলে সিম্বলের সব রেফারেন্স ফাইল
অনুযায়ী সাজানো থাকে, ক্লিকে সেই লাইনে যাওয়া যায়।

**v3.3-এ নতুন:** Python এখন ব্রাউজারেই চলে — `.py` ফাইলে **Run**
চাপলেই Pyodide (WebAssembly) দিয়ে আসল CPython চলবে, Output প্যানেলে
ফলাফল ও traceback দেখা যাবে; প্রথমবার runtime একবার ডাউনলোড হবে
(internet লাগবে সেই একবার), শুধু standard library, `input()` এখনো
নেই, অসীম loop ৩০ সেকেন্ডে নিজে থেকে থামবে। অ্যাপটি এখন install করা
যায় (PWA) আর প্রথমবারের পর offline-এও খোলে। Settings sync file দিয়ে
থিম/সেটিংস/শর্টকাট/লেআউট/এক্সটেনশনের তালিকা JSON ফাইলে অন্য
ডিভাইসে নেওয়া যায় — ফাইল বা গোপন তথ্য এতে থাকে না।

**v3.2-এ নতুন:** ফোনে সাইডবার ঠিক করা হয়েছে — ✕ বাটন, বাইরে ট্যাপ করলে
বন্ধ, ফাইল খুললে নিজে থেকে সরে যায়, ছোট স্ক্রিনে শুরুতে বন্ধ থাকে।
ডেস্কটপে সাইডবার ও নিচের প্যানেল টেনে ছোট-বড় করা যায়, সাইজ মনে থাকে।

### যা যা আছে

- ফাইল এক্সপ্লোরার (তৈরি, নাম বদল, মুছে ফেলা, আপলোড, ডাউনলোড) এবং
  অটো-রিস্টোরসহ ট্যাব
- সিনট্যাক্স হাইলাইটিং, লাইন নম্বর, মিনিম্যাপ, অটো-ইন্ডেন্ট, ব্র্যাকেট
  অটো-ক্লোজ, অটোকমপ্লিট ও স্নিপেট
- সব ফাইলে সার্চ ও রিপ্লেস (regex ও case-sensitive সহ), কমান্ড প্যালেট
  (**Ctrl+Shift+P**), inline edit (**Ctrl+K**), go to line, লাইন
  move/duplicate/delete, code folding, bracket-pair রং, multi-cursor
  (**Ctrl+D**)
- Format document, rename symbol, go-to-definition, find references,
  breadcrumbs
- ৫টি থিম + Themes Plus extension-এ Ocean/Rose; সেটিংস, zen mode, বদলানো যায়
  এমন keyboard shortcut, বাংলা UI option
- Outline ভিউ, Problems প্যানেল, split live preview
- ইন্টিগ্রেটেড টার্মিনাল (`ls`, `cat`, `open`, `run`, `touch`, `mkdir`,
  `theme`, `export`, `help`, `clear`)
- JavaScript ও Python চালিয়ে Output প্যানেলে ফলাফল; linked CSS/JS সহ HTML/Markdown
  প্রিভিউ
- ভার্সন হিস্ট্রি (snapshot, restore, diff), পুরো ওয়ার্কস্পেস ZIP এক্সপোর্ট,
  ব্রাউজার localStorage-এ অটো-সেভ
- স্টার্টার প্রজেক্ট: `index.html`, `style.css`, `script.js`,
  `src/main.py`, `src/main.cpp`, `README.md`
- **FIDARAR AI** — Ask / Plan / Agent তিনটি mode, @file ও
  @codebase context, multi-file edit proposal diff দেখে apply/reject,
  inline edit। কোনো AI key সেট না থাকলে এটি স্পষ্টভাবে লেবেল করা
  **local mode**-এ চলে (আসল কিন্তু সীমিত transformation — document,
  rename, create file, format, tests; ভুয়া AI উত্তর নয়)।
  `.env.local`-এ `FIDARAR_AI_API_KEY` দিলে OpenAI-compatible provider
  দিয়ে আসল AI চালু হয়; key কখনো ব্রাউজারে যায় না।
- **Source Control** — staged/unstaged পরিবর্তন, diff, commit, history,
  restore (সব local, ব্রাউজারে; GitHub-এ push হয় না); public repo
  থেকে **Import from GitHub**
- **JavaScript debugger** — breakpoint, step, watch, variables;
  **test runner** (`*.test.js`), tasks ও automations
- **Extensions (v3.1-এ নতুন)** — এডিটরের ভেতরেই **WHYTRL Extension
  Gallery** (**Ctrl+Shift+X**): মোট ১৭টি extension — আগের ৯টি built-in
  pack (Formatter, Lint Plus, React/Python/C++ Snippets, Themes Plus,
  বাংলা UI, GitHub Import, Test Runner) আর নতুন FIDARAR AI Prompt Pack,
  Bangla Snippets, TODO Tools, JSON Tools, Markdown Tools, Git Helper,
  আর দুটি VS Code API sample (Word Counter, Line Tools)।
  Search, category, Installed/Enabled/Disabled/Recommended filter,
  details page (README, activation event, contribution, permission) সহ
  Install/Enable/Disable/Uninstall/Update করা যায়; installed state
  ব্রাউজারেই সংরক্ষিত থাকে। তৃতীয় পক্ষের extension `.whyext` ফাইল বা
  URL থেকে install করা যায় — `package.json`-ধাঁচের manifest,
  `engines.whytrl` version check (অসামঞ্জস্যপূর্ণ হলে install হয় না),
  lazy activation, আর commands/menus/keybindings/themes/snippets/
  languages/views/configuration contribution point সহ। Code extension
  চলে sandboxed Web Worker-এ (DOM/Node নেই), permission consent prompt-এর
  পর, async `whytrl` API দিয়ে। নিজে extension বানাতে Create Extension
  scaffold আর Package Extension (`.whyext` export) আছে। নিজের দেওয়া
  `.vsix` import করলে declarative contribution প্রযোজ্য হয় আর সহজ code
  extension `vscode` API shim-এ চলে, compatibility report-সহ; সব VS Code
  extension browser editor-এ চলতে পারে না (Node/native/language-server/
  debugger-ওয়ালা গুলো পারে না), Marketplace access-ও নেই।
  Hosted Gallery এখনো পরিকল্পনায়; আপাতত Gallery built-in আর sharing
  ফাইল/URL দিয়ে। বিস্তারিত: [docs/extensions.md](docs/extensions.md)
- Rich view: JSON tree, CSV table, ছবি preview, Markdown rendered edit,
  color picker; line comment ও link/file দিয়ে workspace share

### শুরু করা

Node.js 20 বা তার বেশি লাগবে।

```bash
npm install
npm run dev
```

তারপর ব্রাউজারে <http://localhost:3000> খুলুন। অন্য স্ক্রিপ্ট:
`npm run build`, `npm run start`, `npm run lint`, `npm run typecheck`,
`npm test`।

### সীমাবদ্ধতা (সৎভাবে)

- Python ব্রাউজারেই চলে (Pyodide; শুধু standard library, pip নেই,
  `input()` এখনো নেই; প্রথমবার কয়েক MB ডাউনলোড হবে)। C++ শুধু লেখা
  যায়; চালাতে ফাইল ডাউনলোড করে নিজের কম্পিউটারে compile করতে হবে।
  JavaScript পেজের ভেতরেই চলে।
- ফাইল থাকে আপনার ব্রাউজারের localStorage-এ, একটি ডিভাইসে। এখনো কোনো
  অ্যাকাউন্ট বা cloud sync নেই — কপি রাখতে ZIP এক্সপোর্ট করুন।
- টার্মিনাল শুধু ওয়ার্কস্পেসের কমান্ড বোঝে; এটি সিস্টেম শেল নয়।
- Source control local (Git নয়), GitHub import শুধু public repo-র জন্য,
  collaboration link/file দিয়ে — real-time multiplayer নয়।
- Debugger/test runner সৎ সীমার মধ্যে: sync test শুধু, call stack
  আনুমানিক, কিছু callback/method breakpoint নাও থামতে পারে।
- অ্যাপটি Vercel-এ live আছে: <https://whytrl-code.vercel.app> — install
  করে offline-এও ব্যবহার করা যায় (প্রথমবার online-এ খুলতে হবে)।
- Extension থাকে ব্রাউজারের storage-এ, একটি ডিভাইসে; code extension
  sandboxed Web Worker-এ চলে (DOM/Node নেই)। VS Code code extension
  compatible নয় (শুধু declarative import), hosted marketplace এখনো
  নেই — Gallery built-in, sharing `.whyext` ফাইল/URL দিয়ে।

### WHYTRL পরিবার ও যোগাযোগ

WHYTRL-এর অন্য প্রোডাক্ট: **Cyberlocked** (advanced security platform),
**FIDARAR AI**, **FIDARAR Business** (business communication platform),
এবং পার্টনার **URDHO**।

ইমেইল: [officialwhytrl@gmail.com](mailto:officialwhytrl@gmail.com)

import { extId, type ExtManifest } from "./extManifest";

/**
 * The WHYTRL Extension Gallery: first-party extensions published by WHYTRL
 * and bundled with WHYTRL Code. This is not a marketplace — there are no
 * download counts, ratings or third-party listings, and nothing here is
 * fetched from the VS Code Marketplace (Marketplace terms restrict
 * Marketplace extensions in other editors).
 *
 * The nine `builtin` entries are the feature packs that shipped with
 * WHYTRL Code 3.0, now expressed as real extension manifests with real
 * contributions. Six `recommended` entries arrived in 3.1, and v3.6 adds
 * two samples written against the VS Code API (`require("vscode")`)
 * running on the compatibility shim — 17 gallery extensions in total.
 * Not every VS Code extension can run here (Node/native/language-server/
 * debugger extensions cannot); see extCompat.ts.
 */

export interface GalleryExtension {
  manifest: ExtManifest;
  readme: string;
  /** Extension-host entry code (CommonJS-ish; `require("whytrl")` or the
   *  global `whytrl` object, exporting `activate`). Absent for
   *  declarative / built-in packs. */
  main?: string;
  recommended?: boolean;
  builtin?: boolean;
}

const ENGINES = { whytrl: "^3.1.0" } as const;

function pack(
  manifest: Omit<ExtManifest, "publisher" | "version" | "engines">,
  readme: string,
): GalleryExtension {
  return {
    manifest: {
      publisher: "whytrl",
      version: "3.1.0",
      engines: { ...ENGINES },
      activationEvents: [],
      ...manifest,
    },
    readme,
    builtin: true,
  };
}

function recommended(
  manifest: Omit<ExtManifest, "publisher" | "version" | "engines">,
  readme: string,
  main?: string,
): GalleryExtension {
  return {
    manifest: {
      publisher: "whytrl",
      version: "1.0.0",
      engines: { ...ENGINES },
      ...manifest,
    },
    readme,
    main,
    recommended: true,
  };
}

/* ------------------------------------------------------------------ */
/* Built-in packs (WHYTRL Code 3.0 feature packs, as extensions)       */
/* ------------------------------------------------------------------ */

const formatter = pack(
  {
    name: "formatter",
    displayName: "Formatter",
    description:
      "Format Document command for JavaScript, TypeScript, CSS, HTML and JSON files.",
    categories: ["Formatters"],
    icon: "✨",
    contributes: {
      commands: [
        { command: "whytrl.formatDocument", title: "Format Document", category: "WHYTRL" },
      ],
      keybindings: [{ command: "whytrl.formatDocument", key: "shift+alt+f" }],
    },
  },
  [
    "# Formatter",
    "",
    "Built into WHYTRL Code. Adds the **Format Document** command",
    "(`Shift+Alt+F`) for JavaScript, TypeScript, CSS, HTML and JSON files.",
    "",
    "Disable this pack to turn the built-in formatter off.",
  ].join("\n"),
);

const lintPlus = pack(
  {
    name: "lint-plus",
    displayName: "Lint Plus",
    description:
      "Extra Problems rules beyond syntax errors, such as over-long lines and risky `var` usage.",
    categories: ["Linters"],
    icon: "🔍",
    contributes: {
      configuration: {
        title: "Lint Plus",
        properties: {
          "lintPlus.maxLineLength": {
            type: "number",
            default: 120,
            description: "Warn about lines longer than this many characters.",
          },
          "lintPlus.noVar": {
            type: "boolean",
            default: true,
            description: "Warn about `var` declarations; prefer `let`/`const`.",
          },
        },
      },
    },
  },
  [
    "# Lint Plus",
    "",
    "Built into WHYTRL Code. Adds extra rules to the Problems panel:",
    "",
    "- `lintPlus.maxLineLength` (default `120`) — over-long lines.",
    "- `lintPlus.noVar` (default `true`) — `var` declarations.",
    "",
    "Disable this pack to silence the extra rules.",
  ].join("\n"),
);

const reactSnippets = [
  {
    prefix: "rfc",
    description: "React function component",
    body: [
      "export default function ${1:Component}() {",
      "\treturn (",
      "\t\t<div>",
      "\t\t\t$0",
      "\t\t</div>",
      "\t);",
      "}",
    ],
  },
  {
    prefix: "usestate",
    description: "React useState hook",
    body: "const [${1:value}, set${1/(.*)/${1:/capitalize}/}] = useState($2);$0",
  },
  {
    prefix: "useeffect",
    description: "React useEffect hook",
    body: ["useEffect(() => {", "\t$0", "}, [$1]);"],
  },
];

const snippetsReact = pack(
  {
    name: "snippets-react",
    displayName: "React Snippets",
    description: "Autocomplete snippets for React components and hooks in JS/TS files.",
    categories: ["Snippets"],
    icon: "⚛️",
    contributes: {
      snippets: ["javascript", "typescript", "typescriptreact"].flatMap((language) =>
        reactSnippets.map((s) => ({ language, ...s })),
      ),
    },
  },
  [
    "# React Snippets",
    "",
    "Built into WHYTRL Code. Snippets for JavaScript/TypeScript React files:",
    "",
    "- `rfc` — function component",
    "- `usestate` — `useState` hook",
    "- `useeffect` — `useEffect` hook",
  ].join("\n"),
);

const snippetsPython = pack(
  {
    name: "snippets-python",
    displayName: "Python Snippets",
    description: "Autocomplete snippets for common Python patterns.",
    categories: ["Snippets"],
    icon: "🐍",
    contributes: {
      snippets: [
        {
          language: "python",
          prefix: "dataclass",
          description: "Dataclass definition",
          body: [
            "from dataclasses import dataclass",
            "",
            "",
            "@dataclass",
            "class ${1:Name}:",
            "    ${2:field}: ${3:str}$0",
          ],
        },
        {
          language: "python",
          prefix: "tryexcept",
          description: "try/except block",
          body: [
            "try:",
            "    $1",
            "except ${2:Exception} as ${3:error}:",
            "    print(${3:error})$0",
          ],
        },
        {
          language: "python",
          prefix: "listcomp",
          description: "List comprehension",
          body: "[${1:item} for ${1:item} in ${2:items}$0]",
        },
      ],
    },
  },
  [
    "# Python Snippets",
    "",
    "Built into WHYTRL Code. Snippets for Python files:",
    "",
    "- `dataclass` — dataclass definition",
    "- `tryexcept` — try/except block",
    "- `listcomp` — list comprehension",
  ].join("\n"),
);

const snippetsCpp = pack(
  {
    name: "snippets-cpp",
    displayName: "C++ Snippets",
    description: "Autocomplete snippets for common C++ patterns.",
    categories: ["Snippets"],
    icon: "🧩",
    contributes: {
      snippets: [
        {
          language: "cpp",
          prefix: "forrange",
          description: "Range-based for loop",
          body: ["for (const auto& ${1:item} : ${2:items}) {", "\t$0", "}"],
        },
        {
          language: "cpp",
          prefix: "classcpp",
          description: "Class definition",
          body: [
            "class ${1:Name} {",
            "public:",
            "\t${1:Name}();",
            "\t~${1:Name}();",
            "",
            "private:",
            "\t$0",
            "};",
          ],
        },
        {
          language: "cpp",
          prefix: "vec",
          description: "std::vector declaration",
          body: "std::vector<${1:int}> ${2:values};$0",
        },
      ],
    },
  },
  [
    "# C++ Snippets",
    "",
    "Built into WHYTRL Code. Snippets for C++ files:",
    "",
    "- `forrange` — range-based for loop",
    "- `classcpp` — class definition",
    "- `vec` — `std::vector` declaration",
  ].join("\n"),
);

const themesPlus = pack(
  {
    name: "themes-plus",
    displayName: "Themes Plus",
    description: "Extra editor themes: Ocean (dark) and Rose (light).",
    categories: ["Themes"],
    icon: "🎨",
    contributes: {
      themes: [
        {
          id: "ocean",
          label: "Ocean",
          uiTheme: "vs-dark",
          colors: {
            bg: "#04121f",
            bg2: "#071c30",
            bg3: "#0b2a44",
            panel: "#061829",
            border: "#123a5c",
            text: "#e0f2fe",
            muted: "#7fb3d5",
            accent: "#0891b2",
            accent2: "#22d3ee",
            sel: "#0e3a5c",
            keyword: "#22d3ee",
            string: "#6ee7b7",
            number: "#fbbf24",
            comment: "#4d7a99",
            function: "#7dd3fc",
            type: "#a5b4fc",
          },
        },
        {
          id: "rose",
          label: "Rose",
          uiTheme: "vs",
          colors: {
            bg: "#fff7f9",
            bg2: "#ffffff",
            bg3: "#ffe4ec",
            panel: "#ffffff",
            border: "#f3c6d4",
            text: "#3d1220",
            muted: "#8a5a6b",
            accent: "#e11d63",
            accent2: "#f43f5e",
            sel: "#ffd6e3",
            keyword: "#be185d",
            string: "#15803d",
            number: "#b45309",
            comment: "#b58a99",
            function: "#9d174d",
            type: "#7c3aed",
          },
        },
      ],
    },
  },
  [
    "# Themes Plus",
    "",
    "Built into WHYTRL Code. Adds two editor themes:",
    "",
    "- **Ocean** — deep-sea dark theme.",
    "- **Rose** — soft light theme.",
    "",
    "Pick a theme from Settings; disable this pack to hide both themes.",
  ].join("\n"),
);

const languageBn = pack(
  {
    name: "language-bn",
    displayName: "Bangla UI (Bangla Language Pack)",
    description: "Show the WHYTRL Code interface in Bangla.",
    categories: ["Language Packs"],
    icon: "🇧🇩",
  },
  [
    "# Bangla UI (Bangla Language Pack)",
    "",
    "Built into WHYTRL Code. Shows the editor interface in Bangla.",
    "",
    "WHYTRL Code-এর ইন্টারফেস বাংলায় দেখুন।",
  ].join("\n"),
);

const githubImport = pack(
  {
    name: "github-import",
    displayName: "GitHub Import",
    description:
      "Import a public GitHub repository into the workspace (public repos only, no sign-in).",
    categories: ["Other"],
    icon: "🐙",
    contributes: {
      commands: [
        { command: "whytrl.importGithub", title: "Import from GitHub…", category: "WHYTRL" },
      ],
    },
  },
  [
    "# GitHub Import",
    "",
    "Built into WHYTRL Code. Adds the **Import from GitHub…** command, which",
    "copies a public GitHub repository into your workspace. Public repos",
    "only — no sign-in, no tokens.",
  ].join("\n"),
);

const testRunner = pack(
  {
    name: "test-runner",
    displayName: "Test Runner",
    description: "Run *.test.js files with the built-in test()/expect() runner.",
    categories: ["Testing"],
    icon: "🧪",
    contributes: {
      commands: [
        { command: "whytrl.runTests", title: "Run All Tests", category: "WHYTRL" },
      ],
    },
  },
  [
    "# Test Runner",
    "",
    "Built into WHYTRL Code. Adds the **Run All Tests** command, which runs",
    "`*.test.js` files with the built-in `test()`/`expect()` runner.",
  ].join("\n"),
);

/* ------------------------------------------------------------------ */
/* New in 3.1 (recommended)                                            */
/* ------------------------------------------------------------------ */

/** Shared prologue for extension-host code: resolve the WHYTRL API. */
const HOST_PROLOGUE = String.raw`
let whytrl = null;
try { whytrl = require("whytrl"); } catch (e) { whytrl = null; }
if (!whytrl) whytrl = globalThis.whytrl;

function sub(context, disposable) {
  if (context && Array.isArray(context.subscriptions) && disposable) {
    context.subscriptions.push(disposable);
  }
}
`;

const fidararPromptPack = recommended(
  {
    name: "fidarar-prompt-pack",
    displayName: "FIDARAR AI Prompt Pack",
    description:
      "Insert FIDARAR AI prompts as comments and mark code selections for explanation by FIDARAR AI, WHYTRL's AI assistant.",
    categories: ["AI"],
    icon: "🤖",
    main: "./main.js",
    activationEvents: [
      "onCommand:fidarar.insertPrompt",
      "onCommand:fidarar.explainSelection",
    ],
    capabilities: ["editor.read", "editor.write", "ui.message", "storage"],
    contributes: {
      commands: [
        { command: "fidarar.insertPrompt", title: "Insert FIDARAR AI Prompt", category: "FIDARAR AI" },
        { command: "fidarar.explainSelection", title: "Ask FIDARAR AI to Explain Selection", category: "FIDARAR AI" },
      ],
      configuration: {
        title: "FIDARAR AI Prompt Pack",
        properties: {
          "fidararPrompts.language": {
            type: "string",
            default: "en",
            enum: ["en", "bn"],
            description: "Language for inserted FIDARAR AI prompt comments (en = English, bn = Bangla).",
          },
        },
      },
    },
  },
  [
    "# FIDARAR AI Prompt Pack",
    "",
    "Work with **FIDARAR AI**, WHYTRL's AI assistant, right inside your code:",
    "",
    "- **Insert FIDARAR AI Prompt** — type a prompt; it is inserted as a",
    "  comment in the active file's comment style.",
    "- **Ask FIDARAR AI to Explain Selection** — select code and a",
    "  FIDARAR AI explain-request comment block is added below it.",
    "",
    "Set `fidararPrompts.language` to `bn` for Bangla prompt comments.",
    "Runs in the sandboxed extension host; asks for editor read/write,",
    "message and storage permission.",
  ].join("\n"),
  HOST_PROLOGUE +
    String.raw`
function commentPrefix(language) {
  const lang = String(language || "").toLowerCase();
  if (["python", "ruby", "shell", "bash", "yaml", "yml", "perl", "r"].indexOf(lang) !== -1) return "#";
  if (lang === "html" || lang === "xml" || lang === "markdown") return "<!--";
  if (lang === "css" || lang === "scss" || lang === "less") return "/*";
  return "//";
}

function wrapComment(language, lines) {
  const prefix = commentPrefix(language);
  if (prefix === "<!--") return "<!--\n" + lines.join("\n") + "\n-->";
  if (prefix === "/*") return "/*\n" + lines.map(function (l) { return " * " + l; }).join("\n") + "\n */";
  return lines.map(function (l) { return prefix + " " + l; }).join("\n");
}

async function promptLanguage() {
  try {
    const value = await whytrl.configuration.get("fidararPrompts.language");
    return value === "bn" ? "bn" : "en";
  } catch (e) {
    return "en";
  }
}

async function activeLanguage() {
  try {
    const file = await whytrl.editor.getActiveFile();
    return file ? file.language : "";
  } catch (e) {
    return "";
  }
}

function activate(context) {
  sub(context, whytrl.commands.registerCommand("fidarar.insertPrompt", async function () {
    try {
      const lang = await promptLanguage();
      const input = await whytrl.window.showInputBox({
        prompt: lang === "bn" ? "FIDARAR AI-কে কী বলতে চান?" : "What do you want to ask FIDARAR AI?",
        placeHolder: lang === "bn" ? "যেমন: এই ফাংশনটা সহজ করে লেখো" : "e.g. Rewrite this function more simply",
      });
      if (!input) return;
      const language = await activeLanguage();
      const text = wrapComment(language, ["FIDARAR AI prompt: " + input]) + "\n";
      await whytrl.editor.insertText(text);
      try { await whytrl.storage.set("lastPrompt", input); } catch (e) { /* storage is optional */ }
    } catch (err) {
      await whytrl.window.showErrorMessage("FIDARAR AI Prompt Pack: " + (err && err.message ? err.message : String(err)));
    }
  }));

  sub(context, whytrl.commands.registerCommand("fidarar.explainSelection", async function () {
    try {
      const selection = await whytrl.editor.getSelection();
      const lang = await promptLanguage();
      if (!selection || !String(selection).trim()) {
        await whytrl.window.showInformationMessage(
          lang === "bn"
            ? "আগে কিছু কোড সিলেক্ট করুন, তারপর FIDARAR AI-কে ব্যাখ্যা করতে বলুন।"
            : "Select some code first, then ask FIDARAR AI to explain it."
        );
        return;
      }
      const language = await activeLanguage();
      const lines = lang === "bn"
        ? [
            "── FIDARAR AI: ব্যাখ্যার অনুরোধ ──",
            "উপরের সিলেক্ট করা কোডটি সহজ বাংলায় ব্যাখ্যা করুন:",
            "এটি কী করে, কীভাবে কাজ করে, এবং কোনো সমস্যা থাকলে তা জানান।",
          ]
        : [
            "── FIDARAR AI: explain request ──",
            "Please explain the selected code above:",
            "what it does, how it works, and any problems you spot.",
          ];
      const block = wrapComment(language, lines);
      await whytrl.editor.replaceSelection(String(selection) + "\n" + block + "\n");
      await whytrl.window.showInformationMessage(
        lang === "bn"
          ? "FIDARAR AI-এর জন্য ব্যাখ্যার অনুরোধ যোগ করা হয়েছে।"
          : "FIDARAR AI explain request added below the selection."
      );
    } catch (err) {
      await whytrl.window.showErrorMessage("FIDARAR AI Prompt Pack: " + (err && err.message ? err.message : String(err)));
    }
  }));
}

exports.activate = activate;
module.exports = { activate: activate };
`,
);

const banglaSnippets = recommended(
  {
    name: "bangla-snippets",
    displayName: "Bangla Snippets",
    description:
      "বাংলা বিবরণসহ স্নিপেট — JavaScript, Python ও HTML-এর জন্য সহজ বাংলা-বর্ণনার কোড স্নিপেট।",
    categories: ["Snippets"],
    icon: "📝",
    activationEvents: [],
    contributes: {
      snippets: [
        {
          language: "javascript",
          prefix: "bnlog",
          description: "কনসোলে লেখা ছাপানো (console.log)",
          body: "console.log($1);$0",
        },
        {
          language: "javascript",
          prefix: "bnfn",
          description: "নতুন ফাংশন তৈরি করা",
          body: ["function ${1:nam}(${2}) {", "\t$0", "}"],
        },
        {
          language: "python",
          prefix: "bnprint",
          description: "স্ক্রিনে লেখা ছাপানো (print)",
          body: "print($1)$0",
        },
        {
          language: "python",
          prefix: "bnfn",
          description: "নতুন ফাংশন তৈরি করা (def)",
          body: ["def ${1:nam}(${2}):", "    $0"],
        },
        {
          language: "html",
          prefix: "bnpage",
          description: "বাংলা HTML পেজের কাঠামো",
          body: [
            "<!DOCTYPE html>",
            '<html lang="bn">',
            "<head>",
            '\t<meta charset="UTF-8" />',
            "\t<title>${1:শিরোনাম}</title>",
            "</head>",
            "<body>",
            "\t<h1>${2:স্বাগতম}</h1>",
            "\t$0",
            "</body>",
            "</html>",
          ],
        },
      ],
    },
  },
  [
    "# Bangla Snippets",
    "",
    "বাংলা বিবরণসহ কোড স্নিপেট — যারা বাংলায় শিখছেন তাদের জন্য।",
    "",
    "- JavaScript: `bnlog` (কনসোলে ছাপানো), `bnfn` (ফাংশন)",
    "- Python: `bnprint` (ছাপানো), `bnfn` (ফাংশন)",
    "- HTML: `bnpage` (বাংলা পেজের কাঠামো)",
    "",
    "Declarative extension — no code runs, no permissions needed.",
  ].join("\n"),
);

const todoTools = recommended(
  {
    name: "todo-tools",
    displayName: "TODO Tools",
    description:
      "Scan the workspace for TODO and FIXME comments and list them in a TODOs view.",
    categories: ["Productivity"],
    icon: "📌",
    main: "./main.js",
    activationEvents: ["onCommand:todo.scan", "onView:todo.view"],
    capabilities: ["workspace.read", "ui.message"],
    contributes: {
      commands: [{ command: "todo.scan", title: "Scan Workspace for TODOs", category: "TODO" }],
      keybindings: [{ command: "todo.scan", key: "ctrl+alt+t" }],
      views: [{ id: "todo.view", name: "TODOs", icon: "📌" }],
    },
  },
  [
    "# TODO Tools",
    "",
    "Adds a **TODOs** view and the **Scan Workspace for TODOs** command",
    "(`Ctrl+Alt+T`). Scanning lists every `TODO` / `FIXME` comment with its",
    "file and line number in the view and the TODOs output channel.",
    "",
    "Runs in the sandboxed extension host; asks for workspace-read and",
    "message permission only.",
  ].join("\n"),
  HOST_PROLOGUE +
    String.raw`
async function scan() {
  const files = await whytrl.workspace.listFiles();
  const found = [];
  const pattern = /\b(TODO|FIXME)\b[:\s]*(.*)$/;
  for (const path of files) {
    let text = null;
    try { text = await whytrl.workspace.readFile(path); } catch (e) { text = null; }
    if (typeof text !== "string") continue;
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const match = lines[i].match(pattern);
      if (match) {
        found.push({ path: path, line: i + 1, kind: match[1], note: (match[2] || "").trim() });
      }
    }
  }
  return found;
}

function activate(context) {
  sub(context, whytrl.commands.registerCommand("todo.scan", async function () {
    try {
      const found = await scan();
      const lines = found.map(function (item) {
        return item.path + ":" + item.line + "  [" + item.kind + "]" + (item.note ? " " + item.note : "");
      });
      const summary = found.length === 0
        ? "No TODO or FIXME comments found in the workspace. 🎉"
        : found.length + " TODO/FIXME item(s) found:\n\n" + lines.join("\n");
      try {
        const channel = await whytrl.output.createChannel("TODOs");
        await channel.appendLine(summary);
      } catch (e) { /* output channel is best-effort */ }
      try { await whytrl.views.setContent("todo.view", summary); } catch (e) { /* view may be closed */ }
      await whytrl.window.showInformationMessage(
        found.length === 0
          ? "TODO Tools: no TODO/FIXME comments found."
          : "TODO Tools: found " + found.length + " TODO/FIXME item(s). See the TODOs view."
      );
    } catch (err) {
      await whytrl.window.showErrorMessage("TODO Tools: " + (err && err.message ? err.message : String(err)));
    }
  }));
}

exports.activate = activate;
module.exports = { activate: activate };
`,
);

const jsonTools = recommended(
  {
    name: "json-tools",
    displayName: "JSON Tools",
    description: "Sort keys, minify and pretty-print the JSON in the active editor.",
    categories: ["Formatters"],
    icon: "🗃️",
    main: "./main.js",
    activationEvents: [
      "onLanguage:json",
      "onCommand:json.sortKeys",
      "onCommand:json.minify",
      "onCommand:json.pretty",
    ],
    capabilities: ["editor.read", "editor.write", "ui.message"],
    contributes: {
      commands: [
        { command: "json.sortKeys", title: "Sort JSON Keys", category: "JSON" },
        { command: "json.minify", title: "Minify JSON", category: "JSON" },
        { command: "json.pretty", title: "Pretty-Print JSON", category: "JSON" },
      ],
    },
  },
  [
    "# JSON Tools",
    "",
    "Commands for the JSON in the active editor:",
    "",
    "- **Sort JSON Keys** — recursively sorts object keys, pretty-printed.",
    "- **Minify JSON** — removes all unnecessary whitespace.",
    "- **Pretty-Print JSON** — formats with two-space indentation.",
    "",
    "Invalid JSON is reported and left untouched. Runs in the sandboxed",
    "extension host; asks for editor read/write and message permission.",
  ].join("\n"),
  HOST_PROLOGUE +
    String.raw`
function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    const out = {};
    Object.keys(value).sort().forEach(function (key) { out[key] = sortValue(value[key]); });
    return out;
  }
  return value;
}

async function transform(label, fn) {
  try {
    const text = await whytrl.editor.getText();
    if (!text || !String(text).trim()) {
      await whytrl.window.showInformationMessage("JSON Tools: the active editor is empty.");
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (parseErr) {
      await whytrl.window.showErrorMessage("JSON Tools: invalid JSON — " + parseErr.message);
      return;
    }
    await whytrl.editor.replaceAll(fn(parsed));
    await whytrl.window.showInformationMessage("JSON Tools: " + label + " done.");
  } catch (err) {
    await whytrl.window.showErrorMessage("JSON Tools: " + (err && err.message ? err.message : String(err)));
  }
}

function activate(context) {
  sub(context, whytrl.commands.registerCommand("json.sortKeys", function () {
    return transform("sort keys", function (v) { return JSON.stringify(sortValue(v), null, 2) + "\n"; });
  }));
  sub(context, whytrl.commands.registerCommand("json.minify", function () {
    return transform("minify", function (v) { return JSON.stringify(v); });
  }));
  sub(context, whytrl.commands.registerCommand("json.pretty", function () {
    return transform("pretty-print", function (v) { return JSON.stringify(v, null, 2) + "\n"; });
  }));
}

exports.activate = activate;
module.exports = { activate: activate };
`,
);

const markdownTools = recommended(
  {
    name: "markdown-tools",
    displayName: "Markdown Tools",
    description: "Insert a table of contents or a table skeleton into Markdown files.",
    categories: ["Snippets", "Productivity"],
    icon: "📄",
    main: "./main.js",
    activationEvents: [
      "onLanguage:markdown",
      "onCommand:md.insertToc",
      "onCommand:md.insertTable",
    ],
    capabilities: ["editor.read", "editor.write", "ui.message"],
    contributes: {
      commands: [
        { command: "md.insertToc", title: "Insert Table of Contents", category: "Markdown" },
        { command: "md.insertTable", title: "Insert Table", category: "Markdown" },
      ],
    },
  },
  [
    "# Markdown Tools",
    "",
    "- **Insert Table of Contents** — builds a linked TOC from the headings",
    "  in the active Markdown file and inserts it at the cursor.",
    "- **Insert Table** — asks for column names and inserts a table skeleton.",
    "",
    "Runs in the sandboxed extension host; asks for editor read/write and",
    "message permission.",
  ].join("\n"),
  HOST_PROLOGUE +
    String.raw`
function anchor(title) {
  return title.toLowerCase().trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

function activate(context) {
  sub(context, whytrl.commands.registerCommand("md.insertToc", async function () {
    try {
      const text = await whytrl.editor.getText();
      const headings = [];
      let inFence = false;
      String(text || "").split(/\r?\n/).forEach(function (line) {
        if (/^\s*(\x60{3}|~{3})/.test(line)) { inFence = !inFence; return; }
        if (inFence) return;
        const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
        if (match) headings.push({ level: match[1].length, title: match[2].trim() });
      });
      if (headings.length === 0) {
        await whytrl.window.showInformationMessage("Markdown Tools: no headings found in this file.");
        return;
      }
      const minLevel = Math.min.apply(null, headings.map(function (h) { return h.level; }));
      const toc = headings.map(function (h) {
        const indent = "  ".repeat(h.level - minLevel);
        return indent + "- [" + h.title + "](#" + anchor(h.title) + ")";
      }).join("\n");
      await whytrl.editor.insertText(toc + "\n");
    } catch (err) {
      await whytrl.window.showErrorMessage("Markdown Tools: " + (err && err.message ? err.message : String(err)));
    }
  }));

  sub(context, whytrl.commands.registerCommand("md.insertTable", async function () {
    try {
      const input = await whytrl.window.showInputBox({
        prompt: "Column names, separated by commas",
        placeHolder: "Name, Role, City",
      });
      if (input === undefined || input === null) return;
      const columns = String(input).split(",").map(function (c) { return c.trim(); }).filter(Boolean);
      const cols = columns.length > 0 ? columns : ["Column 1", "Column 2"];
      const header = "| " + cols.join(" | ") + " |";
      const divider = "| " + cols.map(function () { return "---"; }).join(" | ") + " |";
      const row = "| " + cols.map(function () { return " "; }).join(" | ") + " |";
      await whytrl.editor.insertText(header + "\n" + divider + "\n" + row + "\n");
    } catch (err) {
      await whytrl.window.showErrorMessage("Markdown Tools: " + (err && err.message ? err.message : String(err)));
    }
  }));
}

exports.activate = activate;
module.exports = { activate: activate };
`,
);

const gitHelper = recommended(
  {
    name: "git-helper",
    displayName: "Git Helper",
    description:
      "Insert a conventional-commit message template and see workspace file statistics.",
    categories: ["Source Control"],
    icon: "🌿",
    main: "./main.js",
    activationEvents: ["onCommand:git.commitTemplate", "onCommand:git.workspaceStats"],
    capabilities: ["workspace.read", "editor.write", "ui.message"],
    contributes: {
      commands: [
        { command: "git.commitTemplate", title: "Insert Commit Message Template", category: "Git" },
        { command: "git.workspaceStats", title: "Show Workspace Statistics", category: "Git" },
      ],
    },
  },
  [
    "# Git Helper",
    "",
    "- **Insert Commit Message Template** — inserts a conventional-commit",
    "  template (`type(scope): subject`, body, footer) at the cursor.",
    "- **Show Workspace Statistics** — counts workspace files by extension.",
    "",
    "WHYTRL Code workspaces are local; this helper prepares commit text and",
    "summaries, it does not run git. Runs in the sandboxed extension host;",
    "asks for workspace-read, editor-write and message permission.",
  ].join("\n"),
  HOST_PROLOGUE +
    String.raw`
const TEMPLATE = [
  "feat(scope): short summary in the imperative mood",
  "",
  "Why this change is needed, and what it does.",
  "Keep lines under about 72 characters.",
  "",
  "Refs: #issue-number",
  "",
].join("\n");

function activate(context) {
  sub(context, whytrl.commands.registerCommand("git.commitTemplate", async function () {
    try {
      await whytrl.editor.insertText(TEMPLATE);
    } catch (err) {
      await whytrl.window.showErrorMessage("Git Helper: " + (err && err.message ? err.message : String(err)));
    }
  }));

  sub(context, whytrl.commands.registerCommand("git.workspaceStats", async function () {
    try {
      const files = await whytrl.workspace.listFiles();
      const byExt = {};
      files.forEach(function (path) {
        const name = String(path).split("/").pop() || "";
        const dot = name.lastIndexOf(".");
        const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "(no extension)";
        byExt[ext] = (byExt[ext] || 0) + 1;
      });
      const parts = Object.keys(byExt)
        .sort(function (a, b) { return byExt[b] - byExt[a]; })
        .slice(0, 8)
        .map(function (ext) { return ext + ": " + byExt[ext]; });
      await whytrl.window.showInformationMessage(
        "Workspace: " + files.length + " file(s)" + (parts.length ? " — " + parts.join(", ") : "") + "."
      );
    } catch (err) {
      await whytrl.window.showErrorMessage("Git Helper: " + (err && err.message ? err.message : String(err)));
    }
  }));
}

exports.activate = activate;
module.exports = { activate: activate };
`,
);


/* ------------------------------------------------------------------ */
/* VS Code API samples (v3.6): written against require("vscode"),      */
/* running on the compatibility shim in the sandboxed host.            */
/* ------------------------------------------------------------------ */

const wordCounterVscode = recommended(
  {
    name: "word-counter-vscode",
    displayName: "Word Counter (VS Code API)",
    description:
      "Counts words, lines and characters in the active editor. Written against the VS Code API (require(\"vscode\")) and running on WHYTRL Code's compatibility shim.",
    categories: ["Productivity"],
    icon: "🔢",
    main: "./main.js",
    activationEvents: ["onCommand:wordCounter.count"],
    capabilities: ["editor.read", "ui.message", "storage"],
    contributes: {
      commands: [
        { command: "wordCounter.count", title: "Count Words in File", category: "Word Counter" },
        { command: "wordCounter.selection", title: "Count Words in Selection", category: "Word Counter" },
      ],
      keybindings: [{ command: "wordCounter.count", key: "ctrl+alt+w" }],
      configuration: {
        title: "Word Counter",
        properties: {
          "wordCounter.showStatusBar": {
            type: "boolean",
            default: true,
            description: "Show the word count in the status bar after counting.",
          },
        },
      },
    },
  },
  [
    "# Word Counter (VS Code API)",
    "",
    "A sample extension written exactly like a VS Code extension:",
    "`const vscode = require(\"vscode\")`, `vscode.commands.registerCommand`,",
    "`vscode.window.activeTextEditor`, `vscode.workspace.getConfiguration`,",
    "`vscode.window.createStatusBarItem`.",
    "",
    "WHYTRL Code runs it on its **vscode API compatibility shim** in the",
    "sandboxed extension host — proof that simple VS Code-style extensions",
    "work here. Not every VS Code extension can: ones needing Node/desktop",
    "APIs, native binaries, language servers or debuggers cannot run in a",
    "browser editor, and Marketplace terms restrict Marketplace extensions",
    "in other editors.",
    "",
    "Commands: **Count Words in File** (`Ctrl+Alt+W`) and",
    "**Count Words in Selection**.",
  ].join("\n"),
  String.raw`
const vscode = require("vscode");

function countWords(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function activate(context) {
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  context.subscriptions.push(status);

  const report = async function (label, text) {
    const words = countWords(text);
    const lines = text ? String(text).split(/\r?\n/).length : 0;
    const chars = String(text || "").length;
    const summary = label + ": " + words + " word(s), " + lines + " line(s), " + chars + " character(s).";
    const show = vscode.workspace.getConfiguration("wordCounter").get("showStatusBar", true);
    if (show) {
      status.text = words + " words";
      status.tooltip = summary;
      await status.show();
    }
    const picked = await vscode.window.showInformationMessage(summary, "Copy summary");
    if (picked === "Copy summary") {
      await vscode.env.clipboard.writeText(summary);
    }
    return summary;
  };

  context.subscriptions.push(
    vscode.commands.registerCommand("wordCounter.count", async function () {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        await vscode.window.showWarningMessage("Word Counter: no active editor.");
        return;
      }
      await report(editor.document.fileName || "File", editor.document.getText());
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand("wordCounter.selection", async function () {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        await vscode.window.showWarningMessage("Word Counter: no active editor.");
        return;
      }
      await report("Selection", editor.document.getText(editor.selection));
    })
  );
}

exports.activate = activate;
module.exports = { activate: activate };
`,
);

const lineToolsVscode = recommended(
  {
    name: "line-tools-vscode",
    displayName: "Line Tools (VS Code API)",
    description:
      "Sort lines, remove duplicate lines and change case of the selection. Written against the VS Code API (require(\"vscode\")) and running on WHYTRL Code's compatibility shim.",
    categories: ["Formatters", "Productivity"],
    icon: "↕️",
    main: "./main.js",
    activationEvents: ["onCommand:lineTools.sort", "onCommand:lineTools.transform"],
    capabilities: ["editor.read", "editor.write", "ui.message"],
    contributes: {
      commands: [
        { command: "lineTools.sort", title: "Sort Lines in Selection", category: "Line Tools" },
        { command: "lineTools.dedupe", title: "Remove Duplicate Lines in Selection", category: "Line Tools" },
        { command: "lineTools.transform", title: "Transform Selection Case…", category: "Line Tools" },
      ],
      menus: {
        "editor/title": [{ command: "lineTools.sort" }],
      },
    },
  },
  [
    "# Line Tools (VS Code API)",
    "",
    "Another VS Code-style sample: `vscode.window.activeTextEditor`,",
    "`editor.edit(...)` with `vscode.Range`, `vscode.window.showQuickPick`,",
    "and an output channel — all through WHYTRL Code's **vscode API",
    "compatibility shim** in the sandboxed host.",
    "",
    "Select some lines, then run **Sort Lines in Selection**,",
    "**Remove Duplicate Lines in Selection**, or",
    "**Transform Selection Case…** from the command palette.",
  ].join("\n"),
  String.raw`
const vscode = require("vscode");

function selectionRange(editor) {
  const sel = editor.selection;
  if (sel && !sel.isEmpty) return sel;
  const doc = editor.document;
  return new vscode.Range(
    new vscode.Position(0, 0),
    doc.positionAt(doc.getText().length)
  );
}

async function replaceSelection(transform, label) {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    await vscode.window.showWarningMessage("Line Tools: no active editor.");
    return;
  }
  const range = selectionRange(editor);
  const before = editor.document.getText(range);
  const after = transform(before);
  if (after === before) {
    await vscode.window.showInformationMessage("Line Tools: nothing to change.");
    return;
  }
  const ok = await editor.edit(function (builder) {
    builder.replace(range, after);
  });
  if (ok) {
    const channel = vscode.window.createOutputChannel("Line Tools");
    await channel.appendLine(label + " applied to " + (editor.document.fileName || "file") + ".");
  }
}

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand("lineTools.sort", function () {
      return replaceSelection(function (text) {
        return text.split(/\r?\n/).sort(function (a, b) {
          return a.localeCompare(b);
        }).join("\n");
      }, "Sort lines");
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand("lineTools.dedupe", function () {
      return replaceSelection(function (text) {
        const seen = {};
        return text.split(/\r?\n/).filter(function (line) {
          if (seen[line]) return false;
          seen[line] = true;
          return true;
        }).join("\n");
      }, "Remove duplicate lines");
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand("lineTools.transform", async function () {
      const picked = await vscode.window.showQuickPick(
        [
          { label: "UPPERCASE", description: "Shout the selection" },
          { label: "lowercase", description: "Quiet the selection" },
          { label: "Title Case", description: "Capitalize Each Word" },
        ],
        { placeHolder: "Transform selection to…" }
      );
      if (!picked) return;
      const transforms = {
        "UPPERCASE": function (t) { return t.toUpperCase(); },
        "lowercase": function (t) { return t.toLowerCase(); },
        "Title Case": function (t) {
          return t.toLowerCase().replace(/\b\w/g, function (ch) { return ch.toUpperCase(); });
        },
      };
      await replaceSelection(transforms[picked.label], picked.label);
    })
  );
}

exports.activate = activate;
module.exports = { activate: activate };
`,
);

/** All gallery extensions: 9 built-in packs, 6 from 3.1, 2 VS Code API samples. */
export const GALLERY: GalleryExtension[] = [
  formatter,
  lintPlus,
  snippetsReact,
  snippetsPython,
  snippetsCpp,
  themesPlus,
  languageBn,
  githubImport,
  testRunner,
  fidararPromptPack,
  banglaSnippets,
  todoTools,
  jsonTools,
  markdownTools,
  gitHelper,
  wordCounterVscode,
  lineToolsVscode,
];

/**
 * Look up a gallery extension by full id (`whytrl.todo-tools`) or by bare
 * manifest name (`todo-tools`). Case-insensitive.
 */
export function galleryById(id: string): GalleryExtension | undefined {
  const wanted = id.trim().toLowerCase();
  return GALLERY.find(
    (ext) => extId(ext.manifest) === wanted || ext.manifest.name === wanted,
  );
}

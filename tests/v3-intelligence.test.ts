import { describe, expect, it } from "vitest";
import {
  createDebugSession,
  instrumentCode,
  type PauseInfo,
} from "@/lib/debugger";
import { formatCode } from "@/lib/formatter";
import { findDefinition, findReferences, renameSymbol, wordAt } from "@/lib/symbols";
import {
  findColors,
  isImagePath,
  markdownToPlain,
  parseCsv,
  plainToMarkdown,
  replaceColor,
} from "@/lib/richViews";
import {
  addComment,
  commentsForFile,
  decodeWorkspace,
  encodeWorkspace,
  shareLink,
} from "@/lib/share";
import {
  DEFAULT_KEYBINDINGS,
  findConflicts,
  matchKeybinding,
  normalizeCombo,
} from "@/lib/keybindings";
import { defaultAutomations, describeStep, parsePackageScripts } from "@/lib/tasks";
import { t } from "@/lib/i18n";
import type { WorkspaceNode } from "@/lib/types";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function file(path: string, content: string): WorkspaceNode {
  return { id: `f-${path}`, path, type: "file", content };
}

/* ---------------- formatter ---------------- */

describe("formatter", () => {
  it("formats JSON and is idempotent; invalid JSON is untouched", () => {
    const once = formatCode("data.json", '{"a":1,"b":[1,2]}');
    expect(once.content).toBe('{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}\n');
    expect(once.changed).toBe(true);
    expect(formatCode("data.json", once.content).content).toBe(once.content);
    const invalid = formatCode("data.json", "{oops");
    expect(invalid).toEqual({ content: "{oops", changed: false });
  });

  it("formats CSS one declaration per line, idempotently", () => {
    const once = formatCode("style.css", "body{margin:0;color:#fff}h1{font-size:2rem}");
    expect(once.content).toBe(
      "body {\n  margin: 0;\n  color: #fff;\n}\nh1 {\n  font-size: 2rem;\n}\n",
    );
    expect(formatCode("style.css", once.content).content).toBe(once.content);
  });

  it("reindents JS by bracket depth, idempotently", () => {
    const messy = "function add(a, b) {\nreturn a + b;\n}\nif (add(1, 2) > 2) {\nconsole.log('big');\n}\n";
    const once = formatCode("app.js", messy);
    expect(once.content).toBe(
      "function add(a, b) {\n  return a + b;\n}\nif (add(1, 2) > 2) {\n  console.log('big');\n}\n",
    );
    expect(formatCode("app.js", once.content).content).toBe(once.content);
  });

  it("preserves Python indentation (semantic) but trims trailing space", () => {
    const py = "def greet(name):\n    if name:\n        print(name)   \n\n\n\nprint('done')";
    const once = formatCode("main.py", py);
    expect(once.content).toBe(
      "def greet(name):\n    if name:\n        print(name)\n\nprint('done')\n",
    );
    expect(formatCode("main.py", once.content).content).toBe(once.content);
  });

  it("formats HTML with void elements and Markdown headings", () => {
    const html = formatCode("index.html", "<div><p>Hello</p><br><img src=\"a.png\"></div>");
    expect(html.content).toBe(
      '<div>\n  <p>\n    Hello\n  </p>\n  <br>\n  <img src="a.png">\n</div>\n',
    );
    expect(formatCode("index.html", html.content).content).toBe(html.content);

    const md = formatCode("README.md", "Intro text\n# Title\nBody   \n\n\n\nEnd");
    expect(md.content).toBe("Intro text\n\n# Title\nBody\n\nEnd\n");
    expect(formatCode("README.md", md.content).content).toBe(md.content);
  });
});

/* ---------------- symbols ---------------- */

describe("symbols", () => {
  const nodes: WorkspaceNode[] = [
    file("app.js", "function greet(name) {\n  return 'Hi ' + name;\n}\nconst message = greet('WHYTRL');\nconsole.log(message);\n"),
    file("util.js", "const greetCount = 1;\n// greet is defined in app.js\n"),
    file("main.py", "def greet(name):\n    print(name)\n"),
  ];

  it("wordAt finds the identifier at/after the cursor", () => {
    expect(wordAt("const message = 1;", 8)).toEqual({ word: "message", start: 6, end: 13 });
    expect(wordAt("const message = 1;", 13)).toEqual({ word: "message", start: 6, end: 13 });
    expect(wordAt("const message = 1;", 5)?.word).toBe("const"); // cursor right after word
    expect(wordAt("a + b", 2)).toBeNull();
    expect(wordAt("x = 42;", 5)).toBeNull();
  });

  it("findDefinition locates function/const/def declarations", () => {
    expect(findDefinition(nodes, "greet")).toEqual([
      { path: "app.js", line: 1 },
      { path: "main.py", line: 1 },
    ]);
    expect(findDefinition(nodes, "message")).toEqual([{ path: "app.js", line: 4 }]);
    expect(findDefinition(nodes, "missing")).toEqual([]);
  });

  it("findReferences matches whole words only", () => {
    const refs = findReferences(nodes, "greet");
    // app.js definition + call, util.js comment, main.py def;
    // greetCount must not match.
    expect(refs.map((r) => `${r.path}:${r.line}`)).toEqual([
      "app.js:1",
      "app.js:4",
      "util.js:2",
      "main.py:1",
    ]);
    expect(refs[1].column).toBe(17);
  });

  it("renameSymbol replaces whole words, scopes, and rejects invalid names", () => {
    const renamed = renameSymbol(nodes, "message", "greeting");
    expect(renamed.count).toBe(2);
    expect(renamed.filesChanged).toBe(1);
    expect(renamed.nodes[0].content).toContain("const greeting = greet('WHYTRL');");

    const scoped = renameSymbol(nodes, "greet", "welcome", "main.py");
    expect(scoped.count).toBe(1);
    expect(scoped.nodes[2].content).toContain("def welcome(name):");
    expect(scoped.nodes[0].content).toContain("function greet");

    for (const bad of ["2fast", "has space", "function", ""]) {
      const result = renameSymbol(nodes, "greet", bad);
      expect(result.count).toBe(0);
      expect(result.nodes).toBe(nodes);
    }
  });
});

/* ---------------- rich views ---------------- */

describe("richViews", () => {
  it("parseCsv handles quoted commas, escaped quotes and CRLF", () => {
    const csv = 'name,note\r\n"Bayojid","likes, commas"\r\n"Team ""WHYTRL""",ok\n';
    expect(parseCsv(csv)).toEqual([
      ["name", "note"],
      ["Bayojid", "likes, commas"],
      ['Team "WHYTRL"', "ok"],
    ]);
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("a,b\n1,")).toEqual([["a", "b"], ["1", ""]]);
  });

  it("findColors normalizes and counts; replaceColor swaps all spellings", () => {
    const css = "a { color: #FFF; background: #ffffff; }\nb { border-color: #123abc; }";
    expect(findColors(css)).toEqual([
      { hex: "#ffffff", line: 1, count: 2 },
      { hex: "#123abc", line: 2, count: 1 },
    ]);
    const replaced = replaceColor(css, "#ffffff", "#000000");
    expect(replaced).toBe("a { color: #000000; background: #000000; }\nb { border-color: #123abc; }");
    expect(replaceColor(css, "#ffffff", "not-a-color")).toBe(css);
  });

  it("isImagePath and Markdown plain roundtrip for headings/lists/paragraphs", () => {
    expect(isImagePath("logo.PNG")).toBe(true);
    expect(isImagePath("photo.jpeg")).toBe(true);
    expect(isImagePath("app.js")).toBe(false);

    const md = "# WHYTRL\n\nIntro paragraph.\n\n- First\n- Second\n\n## Next\n\nDone.\n";
    const plain = markdownToPlain(md);
    expect(plain).toBe(md);
    expect(plainToMarkdown(plain)).toBe(md);
    expect(markdownToPlain("A **bold** word and `code`.")).toBe("A bold word and code.");
  });
});

/* ---------------- share + comments ---------------- */

describe("share", () => {
  const nodes: WorkspaceNode[] = [
    { id: "d1", path: "src", type: "folder" },
    file("index.html", "<h1>WHYTRL — কেন?</h1>\n"),
    file("src/app.js", "console.log('hello');\n"),
  ];

  it("encode/decode round-trips files and rebuilds folders with new ids", () => {
    const encoded = encodeWorkspace(nodes);
    expect(encoded).not.toMatch(/[+/=]/);
    const decoded = decodeWorkspace(encoded);
    expect(decoded).not.toBeNull();
    const files = decoded!.filter((n) => n.type === "file");
    expect(files.map((f) => f.path).sort()).toEqual(["index.html", "src/app.js"]);
    expect(files.find((f) => f.path === "index.html")?.content).toContain("কেন?");
    expect(decoded!.some((n) => n.type === "folder" && n.path === "src")).toBe(true);
    expect(decoded!.every((n) => !nodes.some((o) => o.id === n.id))).toBe(true);
  });

  it("decodeWorkspace rejects invalid payloads", () => {
    expect(decodeWorkspace("!!!not-base64!!!")).toBeNull();
    expect(decodeWorkspace(encodeWorkspace([]))).toEqual([]);
    const notArray = btoa(JSON.stringify({ path: "x" }));
    expect(decodeWorkspace(notArray)).toBeNull();
    const traversal = btoa(JSON.stringify([{ path: "../evil.js", content: "" }]));
    expect(decodeWorkspace(traversal)).toBeNull();
  });

  it("shareLink builds a fragment URL and flags oversized workspaces", () => {
    const small = shareLink("https://example.com/code#old", nodes);
    expect(small.url.startsWith("https://example.com/code#w=")).toBe(true);
    expect(small.tooLarge).toBe(false);
    const big = shareLink("https://example.com/", [file("big.js", "x".repeat(20000))]);
    expect(big.tooLarge).toBe(true);
  });

  it("line comments add, filter and sort", () => {
    let comments = addComment([], "app.js", 5, "  check this  ");
    comments = addComment(comments, "app.js", 2, "first");
    comments = addComment(comments, "other.js", 1, "elsewhere");
    expect(addComment(comments, "app.js", 3, "   ")).toBe(comments);
    const forFile = commentsForFile(comments, "app.js");
    expect(forFile.map((c) => c.line)).toEqual([2, 5]);
    expect(forFile[1].text).toBe("check this");
  });
});

/* ---------------- keybindings + i18n ---------------- */

describe("keybindings", () => {
  it("matchKeybinding treats ctrl as ctrl-or-cmd and requires exact modifiers", () => {
    const base = { key: "p", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
    expect(matchKeybinding({ ...base, ctrlKey: true, shiftKey: true }, "ctrl+shift+p")).toBe(true);
    expect(matchKeybinding({ ...base, metaKey: true, shiftKey: true, key: "P" }, "ctrl+shift+p")).toBe(true);
    expect(matchKeybinding({ ...base, ctrlKey: true }, "ctrl+shift+p")).toBe(false);
    expect(matchKeybinding({ ...base, key: "F5", ctrlKey: true }, "f5")).toBe(false);
    expect(matchKeybinding({ ...base, key: "`", ctrlKey: true }, DEFAULT_KEYBINDINGS.terminal)).toBe(true);
  });

  it("normalizeCombo canonicalizes and validates", () => {
    expect(normalizeCombo("Shift + Alt + F")).toBe("shift+alt+f");
    expect(normalizeCombo("control+k")).toBe("ctrl+k");
    expect(normalizeCombo("ctrl+ctrl+k")).toBeNull();
    expect(normalizeCombo("ctrl+shift")).toBeNull();
    expect(normalizeCombo("ctrl+a+b")).toBeNull();
    expect(normalizeCombo("")).toBeNull();
    expect(normalizeCombo("banana")).toBeNull();
  });

  it("findConflicts reports colliding actions, ctrl/meta counting as one", () => {
    expect(findConflicts(DEFAULT_KEYBINDINGS)).toEqual([]);
    const conflicts = findConflicts({ ...DEFAULT_KEYBINDINGS, debug: "meta+k" });
    expect(conflicts.sort()).toEqual(["debug", "inlineEdit"]);
  });

  it("i18n translates with English/key fallback", () => {
    expect(t("en", "explorer")).toBe("Explorer");
    expect(t("bn", "explorer")).toBe("এক্সপ্লোরার");
    expect(t("bn", "no-such-key")).toBe("no-such-key");
  });
});

/* ---------------- tasks ---------------- */

describe("tasks", () => {
  it("parsePackageScripts reads scripts and tolerates invalid JSON", () => {
    const nodes = [
      file("package.json", JSON.stringify({ scripts: { dev: "next dev", build: "next build", bad: 3 } })),
    ];
    expect(parsePackageScripts(nodes)).toEqual([
      { name: "dev", command: "next dev" },
      { name: "build", command: "next build" },
    ]);
    expect(parsePackageScripts([file("package.json", "{nope")])).toEqual([]);
    expect(parsePackageScripts([])).toEqual([]);
  });

  it("defaultAutomations and describeStep", () => {
    const automations = defaultAutomations();
    expect(automations.length).toBeGreaterThanOrEqual(2);
    expect(automations[0].steps.map(describeStep)).toEqual([
      "Format all files",
      "Take snapshot",
    ]);
    expect(describeStep({ kind: "terminal", command: "ls" })).toBe("Terminal: ls");
  });
});

/* ---------------- debugger ---------------- */

describe("debugger instrumentation", () => {
  it("inserts breakpoints, async-transforms declared functions, awaits calls", () => {
    const code = [
      "function add(a, b) {",
      "  return a + b;",
      "}",
      "const double = (n) => {",
      "  return n * 2;",
      "};",
      "const total = double(add(1, 2));",
      "console.log(total);",
    ].join("\n");
    const instrumented = instrumentCode(code, new Set([7]));
    expect(instrumented).toContain("await __whytrl_bp(7,");
    expect(instrumented).toContain("async function add(a, b) {");
    expect(instrumented).toContain("const double = async (n) => {");
    expect(instrumented).toContain("await double(await add(1, 2))");
    expect(instrumented).not.toContain("await await");
  });

  it("does not instrument inside object literals, class bodies or comments", () => {
    const code = [
      "const config = {",
      "  name: 'WHYTRL',",
      "  level: 1,",
      "};",
      "/* a comment",
      "   still comment */",
      "console.log(config.name);",
    ].join("\n");
    const instrumented = instrumentCode(code, new Set());
    expect(instrumented).not.toContain("__whytrl_bp(2,");
    expect(instrumented).not.toContain("__whytrl_bp(3,");
    expect(instrumented).not.toContain("__whytrl_bp(6,");
    expect(instrumented).toContain("__whytrl_bp(7,");
  });
});

describe("debugger session", () => {
  it("pauses at a breakpoint with locals, evaluates, then completes", async () => {
    const code = "let x = 1;\nx = x + 1;\nconsole.log(x);";
    const pauses: PauseInfo[] = [];
    const session = createDebugSession(code, new Set([2]), {
      onPause: (info) => pauses.push(info),
      onOutput: () => {},
    });
    const done = session.start();
    await tick();
    expect(session.pausedLine).toBe(2);
    expect(pauses).toHaveLength(1);
    expect(pauses[0].locals.x).toBe(1);
    expect(pauses[0].stack).toEqual(["main"]);
    expect(await session.evaluate("x + 10")).toBe("11");
    session.continue_();
    const result = await done;
    expect(result.done).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.output).toEqual(["2"]);
    expect(session.pausedLine).toBeNull();
  });

  it("step pauses at the next instrumented line", async () => {
    const code = "let a = 1;\nlet b = 2;\nconsole.log(a + b);";
    const session = createDebugSession(code, new Set([1]), {
      onPause: () => {},
      onOutput: () => {},
    });
    const done = session.start();
    await tick();
    expect(session.pausedLine).toBe(1);
    session.step();
    await tick();
    expect(session.pausedLine).toBe(2);
    session.continue_();
    const result = await done;
    expect(result.output).toEqual(["3"]);
  });

  it("pauses inside a declared function and resumes the caller", async () => {
    const code = [
      "function add(a, b) {",
      "  const sum = a + b;",
      "  return sum;",
      "}",
      "const total = add(2, 3);",
      "console.log(total);",
    ].join("\n");
    const pauses: PauseInfo[] = [];
    const session = createDebugSession(code, new Set([3]), {
      onPause: (info) => pauses.push(info),
      onOutput: () => {},
    });
    const done = session.start();
    await tick();
    expect(session.pausedLine).toBe(3);
    expect(pauses[0].locals.a).toBe(2);
    expect(pauses[0].locals.sum).toBe(5);
    expect(pauses[0].stack).toEqual(["add()", "main"]);
    session.continue_();
    const result = await done;
    expect(result.output).toEqual(["5"]);
  });

  it("stop ends the session without running further lines", async () => {
    const code = "let x = 1;\nconsole.log('should not print');";
    const session = createDebugSession(code, new Set([1]), {
      onPause: () => {},
      onOutput: () => {},
    });
    const done = session.start();
    await tick();
    expect(session.pausedLine).toBe(1);
    session.stop();
    const result = await done;
    expect(result.done).toBe(true);
    expect(result.output.join("\n")).toContain("stopped");
    expect(result.output.join("\n")).not.toContain("should not print");
  });

  it("runs object/class code without changing its meaning", async () => {
    const code = [
      "const config = { name: 'WHYTRL', level: 1 };",
      "class Greeter {",
      "  greet() {",
      "    return 'hello ' + config.name;",
      "  }",
      "}",
      "console.log(new Greeter().greet());",
      "console.log([1, 2, 3].map((n) => n * 2).join(','));",
    ].join("\n");
    const session = createDebugSession(code, new Set(), {
      onPause: () => {},
      onOutput: () => {},
    });
    const result = await session.start();
    expect(result.error).toBeUndefined();
    expect(result.output).toEqual(["hello WHYTRL", "2,4,6"]);
  });

  it("reports runtime errors and evaluate-when-not-paused", async () => {
    const session = createDebugSession("throw new Error('boom');", new Set(), {
      onPause: () => {},
      onOutput: () => {},
    });
    expect(await session.evaluate("1 + 1")).toContain("Not paused");
    const result = await session.start();
    expect(result.done).toBe(true);
    expect(result.error).toContain("boom");
  });
});

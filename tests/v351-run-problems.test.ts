import { describe, expect, it } from "vitest";
import { decideRunAction } from "@/lib/run";
import { checkWorkspace, countProblems, type Problem } from "@/lib/problems";
import { executeCommand } from "@/lib/terminal";
import { STRINGS } from "@/lib/i18n";
import type { WorkspaceNode } from "@/lib/types";

const file = (path: string, content = ""): WorkspaceNode => ({
  id: path,
  path,
  type: "file",
  content,
});

describe("v3.5.1 decideRunAction — one decision for every Run entry point", () => {
  it("runs JavaScript and Python in the browser", () => {
    expect(decideRunAction("script.js")).toEqual({ kind: "javascript" });
    expect(decideRunAction("src/app.mjs")).toEqual({ kind: "javascript" });
    expect(decideRunAction("src/main.py")).toEqual({ kind: "python" });
  });

  it("opens the live preview for HTML/Markdown instead of a dead-end message", () => {
    expect(decideRunAction("index.html")).toEqual({ kind: "preview" });
    expect(decideRunAction("page.htm")).toEqual({ kind: "preview" });
    expect(decideRunAction("README.md")).toEqual({ kind: "preview" });
  });

  it("gives friendly info (never an error) for other starter types", () => {
    expect(decideRunAction("style.css")).toEqual({ kind: "info", reason: "css" });
    expect(decideRunAction("package.json")).toEqual({ kind: "info", reason: "json" });
    expect(decideRunAction("src/main.cpp")).toEqual({ kind: "info", reason: "cpp" });
    expect(decideRunAction("data.csv")).toEqual({ kind: "info", reason: "generic" });
    expect(decideRunAction("LICENSE")).toEqual({ kind: "info", reason: "generic" });
  });

  it("terminal run agrees: HTML opens preview, JS runs, CSS explains", () => {
    const nodes = [file("index.html"), file("script.js"), file("style.css")];
    const html = executeCommand("run index.html", nodes);
    expect(html.lines.join(" ")).toContain("preview");
    expect(html.actions).toEqual([{ type: "run", path: "index.html" }]);
    expect(executeCommand("run script.js", nodes).lines.join(" ")).toContain("Running");
    expect(executeCommand("run style.css", nodes).lines.join(" ")).toContain("does not run");
  });
});

describe("v3.5.1 countProblems — badge and status bar always agree", () => {
  const p = (severity: Problem["severity"]): Problem => ({
    nodeId: "x",
    path: "script.js",
    line: 1,
    severity,
    message: "m",
    source: "test",
  });

  it("info notes never inflate the total", () => {
    expect(countProblems([p("info"), p("info")])).toEqual({
      errors: 0,
      warnings: 0,
      infos: 2,
      total: 0,
    });
    expect(countProblems([p("error"), p("warning"), p("info")]).total).toBe(2);
    expect(countProblems([]).total).toBe(0);
  });

  it("regression: starter script.js console.log infos show PROBLEMS (0), matching 0/0 status", () => {
    const nodes = [
      file("index.html", "<h1>Hello</h1>\n"),
      file("script.js", 'console.log(greet("WHYTRL"));\nconsole.log("The answer is", 42);\n'),
    ];
    const problems = checkWorkspace(nodes);
    const counts = countProblems(problems);
    expect(counts.infos).toBe(2); // still listed as info notes
    expect(counts.errors).toBe(0);
    expect(counts.warnings).toBe(0);
    expect(counts.total).toBe(0); // badge hidden, status bar 0/0 — agree
  });
});

describe("v3.5.1 run strings — language purity", () => {
  const keys = [
    "previewOpened",
    "runInfoCss",
    "runInfoJson",
    "runInfoCpp",
    "runInfoGeneric",
    "noProblems",
    "outputHint",
  ] as const;

  it("EN strings contain no Bangla script; BN strings exist and are Bangla", () => {
    for (const key of keys) {
      expect(STRINGS.en[key]).not.toMatch(/[ঀ-৿]/);
      expect(STRINGS.bn[key]).toMatch(/[ঀ-৿]/);
    }
    expect(STRINGS.en.welcomeFoot).toContain("v3.5.1");
    expect(STRINGS.bn.welcomeFoot).toContain("v3.5.1");
  });
});

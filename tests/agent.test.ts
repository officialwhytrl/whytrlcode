import { describe, expect, it } from "vitest";
import {
  applyProposals,
  buildCodebaseContext,
  contextForFiles,
  inlineEditLocal,
  localAgentPlan,
  localAgentProposals,
  parseMentions,
} from "@/lib/agent";
import type { WorkspaceNode } from "@/lib/types";

const NODES: WorkspaceNode[] = [
  {
    id: "f-script",
    path: "script.js",
    type: "file",
    content:
      "function greet(name) {\n  return 'Hello ' + name;\n}\n\nconsole.log(greet('WHYTRL'));\n",
  },
  {
    id: "f-style",
    path: "style.css",
    type: "file",
    content: ".container   \n{\n  display: flex;\n}\n\n\n\n\n.box { color: red; }",
  },
  {
    id: "f-main",
    path: "src/main.py",
    type: "file",
    content: "def main():\n    print(greet)\n",
  },
  { id: "d-src", path: "src", type: "folder" },
];

describe("agent parseMentions", () => {
  it("parses @codebase and @path mentions and cleans the prompt", () => {
    const m = parseMentions("document @script.js and check @codebase please");
    expect(m.files).toEqual(["script.js"]);
    expect(m.codebase).toBe(true);
    expect(m.cleanPrompt).toBe("document and check please");
  });

  it("parses @file:path and nested paths, dedupes, strips punctuation", () => {
    const m = parseMentions("fix @file:src/main.py, then @src/main.py again.");
    expect(m.files).toEqual(["src/main.py"]);
    expect(m.codebase).toBe(false);
    expect(m.cleanPrompt).not.toContain("@");
  });

  it("returns empty mentions for a plain prompt", () => {
    const m = parseMentions("rename greet to hello");
    expect(m.files).toEqual([]);
    expect(m.codebase).toBe(false);
    expect(m.cleanPrompt).toBe("rename greet to hello");
  });
});

describe("agent buildCodebaseContext", () => {
  it("indexes files with symbols and puts the most relevant excerpt first", () => {
    const ctx = buildCodebaseContext(NODES, "how does greet work?");
    expect(ctx).toContain("Workspace index (3 files)");
    expect(ctx).toContain("script.js");
    expect(ctx).toContain("greet()");
    const excerptStart = ctx.indexOf("Most relevant excerpts:");
    const firstExcerpt = ctx.slice(excerptStart);
    expect(firstExcerpt.indexOf("### script.js")).toBeLessThan(
      firstExcerpt.indexOf("### style.css") === -1
        ? Number.MAX_SAFE_INTEGER
        : firstExcerpt.indexOf("### style.css"),
    );
    expect(ctx).toContain("Hello");
  });

  it("hard-caps the context at maxChars", () => {
    const big: WorkspaceNode[] = Array.from({ length: 30 }, (_, i) => ({
      id: `f-${i}`,
      path: `src/file${i}.js`,
      type: "file" as const,
      content: `// greet ${"x".repeat(500)}\nfunction fn${i}() {}\n`,
    }));
    const ctx = buildCodebaseContext(big, "greet", 1000);
    expect(ctx.length).toBeLessThanOrEqual(1000);
  });

  it("contextForFiles fences contents and notes missing files", () => {
    const ctx = contextForFiles(NODES, ["script.js", "nope.js"]);
    expect(ctx).toContain("### script.js");
    expect(ctx).toContain("```js");
    expect(ctx).toContain("function greet");
    expect(ctx).toContain("file not found");
  });
});

describe("agent localAgentPlan", () => {
  it("produces numbered steps referencing real files, honestly labeled local", () => {
    const plan = localAgentPlan("improve @script.js", NODES, "en");
    expect(plan).toContain("Local mode");
    expect(plan).toContain("1. ");
    expect(plan).toContain("script.js");
    expect(plan).toContain("greet()");
  });
});

describe("agent localAgentProposals", () => {
  it("document: adds a header to the mentioned file only", () => {
    const { text, proposals } = localAgentProposals(
      "document @script.js",
      NODES,
      null,
      "en",
    );
    expect(text).toContain("Local mode");
    expect(proposals).toHaveLength(1);
    expect(proposals[0].path).toBe("script.js");
    expect(proposals[0].kind).toBe("modify");
    expect(proposals[0].after.startsWith("/**")).toBe(true);
    expect(proposals[0].after).toContain("script.js — JavaScript");
    expect(proposals[0].after).toContain("function greet");
  });

  it("document with @codebase covers all code files", () => {
    const { proposals } = localAgentProposals("document @codebase", NODES, null, "bn");
    expect(proposals.map((p) => p.path).sort()).toEqual([
      "script.js",
      "src/main.py",
      "style.css",
    ]);
    const py = proposals.find((p) => p.path === "src/main.py")!;
    expect(py.after.startsWith('"""')).toBe(true);
  });

  it("rename: word-boundary rename across the workspace", () => {
    const { proposals } = localAgentProposals(
      "rename greet to hello",
      NODES,
      "script.js",
      "en",
    );
    const script = proposals.find((p) => p.path === "script.js")!;
    expect(script.after).toContain("function hello(name)");
    expect(script.after).toContain("console.log(hello('WHYTRL'))");
    expect(script.after).not.toContain("greet");
    // main.py references greet too, so it is proposed as well.
    expect(proposals.map((p) => p.path)).toContain("src/main.py");
    // style.css has no greet and must not be proposed.
    expect(proposals.map((p) => p.path)).not.toContain("style.css");
  });

  it("rename of a missing name proposes nothing and says so", () => {
    const { text, proposals } = localAgentProposals(
      "rename nosuchname to other",
      NODES,
      null,
      "en",
    );
    expect(proposals).toEqual([]);
    expect(text).toContain("not found");
  });

  it("create: proposes a new file with a template, refuses existing files", () => {
    const { proposals } = localAgentProposals(
      "create file src/util.js",
      NODES,
      null,
      "en",
    );
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({ path: "src/util.js", kind: "create", before: "" });
    expect(proposals[0].after).toContain("function main()");

    const existing = localAgentProposals("create file script.js", NODES, null, "en");
    expect(existing.proposals).toEqual([]);
    expect(existing.text).toContain("already exists");
  });

  it("format: trims trailing whitespace, collapses blank lines, final newline", () => {
    const { proposals } = localAgentProposals("format @style.css", NODES, null, "en");
    expect(proposals).toHaveLength(1);
    const after = proposals[0].after;
    expect(after).not.toMatch(/[ \t]+\n/);
    expect(after).not.toContain("\n\n\n\n");
    expect(after.endsWith("\n")).toBe(true);
    expect(after).toContain(".box { color: red; }");
  });

  it("add tests: creates <name>.test.js referencing found functions", () => {
    const { proposals } = localAgentProposals(
      "add tests for @script.js",
      NODES,
      null,
      "en",
    );
    expect(proposals).toHaveLength(1);
    expect(proposals[0].path).toBe("script.test.js");
    expect(proposals[0].kind).toBe("create");
    expect(proposals[0].after).toContain("node:assert/strict");
    expect(proposals[0].after).toContain("greet");
    expect(proposals[0].after).toContain("no AI");
  });

  it("unsupported request: no proposals, honest capability list", () => {
    const { text, proposals } = localAgentProposals(
      "rewrite the whole app with a database and payments",
      NODES,
      "script.js",
      "en",
    );
    expect(proposals).toEqual([]);
    expect(text).toContain("Local mode");
    expect(text).toContain("cannot do that in local mode");
    expect(text).toContain("FIDARAR_AI_API_KEY");
  });
});

describe("agent applyProposals", () => {
  it("applies only selected proposals and preserves ids", () => {
    const { proposals } = localAgentProposals("document @codebase", NODES, null, "en");
    const next = applyProposals(NODES, proposals, ["script.js"]);
    const script = next.find((n) => n.path === "script.js")!;
    expect(script.id).toBe("f-script");
    expect(script.content).toContain("script.js — JavaScript");
    const style = next.find((n) => n.path === "style.css")!;
    expect(style.content).toBe(NODES[1].content);
    // Original array untouched.
    expect(NODES[0].content).not.toContain("JavaScript");
  });

  it("creates ancestor folders for a created file", () => {
    const next = applyProposals(
      NODES,
      [{
        path: "lib/deep/util.js",
        kind: "create",
        before: "",
        after: "export const x = 1;\n",
        summary: "new",
      }],
      ["lib/deep/util.js"],
    );
    expect(next.find((n) => n.path === "lib")?.type).toBe("folder");
    expect(next.find((n) => n.path === "lib/deep")?.type).toBe("folder");
    expect(next.find((n) => n.path === "lib/deep/util.js")?.content).toContain("export const x");
  });

  it("unselected creates are not applied", () => {
    const next = applyProposals(
      NODES,
      [{ path: "new.js", kind: "create", before: "", after: "x", summary: "s" }],
      [],
    );
    expect(next.find((n) => n.path === "new.js")).toBeUndefined();
    expect(next).toHaveLength(NODES.length);
  });
});

describe("agent inlineEditLocal", () => {
  it("comment out and uncomment round-trip", () => {
    const sel = "const x = 1;\nconsole.log(x);";
    const commented = inlineEditLocal(sel, "comment out", "script.js", "en");
    expect(commented.code).toBe("// const x = 1;\n// console.log(x);");
    const back = inlineEditLocal(commented.code, "uncomment", "script.js", "en");
    expect(back.code).toBe(sel);
  });

  it("wraps JS in try/catch and converts var to const", () => {
    const wrapped = inlineEditLocal("doThing();", "wrap in try catch", "script.js", "en");
    expect(wrapped.code).toContain("try {");
    expect(wrapped.code).toContain("} catch (error) {");
    expect(wrapped.code).toContain("  doThing();");

    const converted = inlineEditLocal("var total = 0;", "convert var to const", "script.js", "en");
    expect(converted.code).toBe("const total = 0;");
  });

  it("adds comments above lines and a debug log", () => {
    const commented = inlineEditLocal(
      "function greet(name) {\n  return name;\n}",
      "add comments",
      "script.js",
      "en",
    );
    expect(commented.code).toContain("// Function: greet");
    expect(commented.code).toContain("// Return a value");

    const debug = inlineEditLocal("const total = 42;", "add console.log debugging", "script.js", "en");
    expect(debug.code).toContain('console.log("debug:", { total });');
  });

  it("renames an identifier in the selection only", () => {
    const res = inlineEditLocal("greet('a'); greet('b');", "rename greet to hello", "script.js", "bn");
    expect(res.code).toBe("hello('a'); hello('b');");
    expect(res.text).toContain("Local mode");
  });

  it("unsupported edit returns the selection unchanged with an honest note", () => {
    const sel = "const x = computeSomethingComplex();";
    const res = inlineEditLocal(sel, "make this 10x faster with memoization", "script.js", "en");
    expect(res.code).toBe(sel);
    expect(res.text).toContain("unchanged");
    expect(res.text).toContain("FIDARAR_AI_API_KEY");
  });
});

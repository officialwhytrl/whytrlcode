import { describe, expect, it } from "vitest";
import { completionsFor, expandSnippet } from "@/lib/completions";
import { diffLines } from "@/lib/diff";
import { escapeHtml, highlightCode } from "@/lib/highlight";
import { outlineOf } from "@/lib/outline";
import { checkFile } from "@/lib/problems";
import type { WorkspaceNode } from "@/lib/types";

function file(path: string, content: string): WorkspaceNode {
  return { id: `id-${path}`, path, type: "file", content };
}

describe("problems checkFile", () => {
  it("detects a TODO marker as info", () => {
    const problems = checkFile(
      file("script.js", "// TODO: wire up the button\nconst ready = true;\n"),
    );
    const todo = problems.find((p) => p.source === "whytrl-todo");
    expect(todo).toBeDefined();
    expect(todo?.severity).toBe("info");
    expect(todo?.line).toBe(1);
    expect(todo?.message).toContain("TODO");
    expect(todo?.message).toContain("wire up the button");
  });

  it("detects a FIXME marker as a warning", () => {
    const problems = checkFile(
      file("src/main.py", "# FIXME: handle empty input\nprint('hi')\n"),
    );
    const fixme = problems.find((p) => p.source === "whytrl-todo");
    expect(fixme).toBeDefined();
    expect(fixme?.severity).toBe("warning");
    expect(fixme?.line).toBe(1);
    expect(fixme?.message).toContain("FIXME");
  });

  it("reports an unmatched / unclosed bracket as an error", () => {
    const problems = checkFile(file("src/main.py", "print('Hello from Python'\n"));
    const bracket = problems.find((p) => p.severity === "error");
    expect(bracket).toBeDefined();
    expect(bracket?.message).toContain("Unclosed '('");
    expect(bracket?.line).toBe(1);
  });

  it("reports a JavaScript syntax error", () => {
    const problems = checkFile(file("script.js", "const total = ;\n"));
    const syntax = problems.find(
      (p) => p.severity === "error" && p.message.startsWith("Syntax error:"),
    );
    expect(syntax).toBeDefined();
    expect(syntax?.path).toBe("script.js");
  });

  it("reports no errors (and no problems at all) for a valid file", () => {
    const problems = checkFile(
      file(
        "script.js",
        "const greeting = 'Hello WHYTRL';\n\nfunction greet(name) {\n  return greeting + ', ' + name;\n}\n",
      ),
    );
    expect(problems.filter((p) => p.severity === "error")).toEqual([]);
    expect(problems).toEqual([]);
  });
});

describe("diff diffLines", () => {
  it("marks same, removed and added lines in a mixed edit", () => {
    const diff = diffLines(
      "line one\nline two\nline three",
      "line one\nline 2\nline three\nline four",
    );
    expect(diff).toEqual([
      { type: "same", text: "line one" },
      { type: "removed", text: "line two" },
      { type: "added", text: "line 2" },
      { type: "same", text: "line three" },
      { type: "added", text: "line four" },
    ]);
  });

  it("marks every line as same when the content is unchanged", () => {
    const diff = diffLines("alpha\nbeta", "alpha\nbeta");
    expect(diff).toEqual([
      { type: "same", text: "alpha" },
      { type: "same", text: "beta" },
    ]);
  });

  it("marks purely appended lines as added", () => {
    const diff = diffLines("alpha", "alpha\nbeta\ngamma");
    expect(diff).toEqual([
      { type: "same", text: "alpha" },
      { type: "added", text: "beta" },
      { type: "added", text: "gamma" },
    ]);
  });
});

describe("outline outlineOf", () => {
  it("finds JavaScript functions, classes and arrow functions", () => {
    const symbols = outlineOf(
      "script.js",
      [
        "function greet(name) {",
        "  return 'Hello ' + name;",
        "}",
        "",
        "class Greeter {",
        "}",
        "",
        "const add = (a, b) => a + b;",
        "",
      ].join("\n"),
    );
    expect(symbols.map((s) => s.name)).toEqual(["greet()", "Greeter", "add()"]);
    expect(symbols.map((s) => s.kind)).toEqual(["function", "class", "function"]);
    expect(symbols[0].line).toBe(1);
    expect(symbols[1].line).toBe(5);
  });

  it("finds Python def and class symbols", () => {
    const symbols = outlineOf(
      "src/main.py",
      [
        "def greet(name):",
        "    return 'Hello ' + name",
        "",
        "class Person:",
        "    pass",
        "",
        "def main():",
        "    print(greet('WHYTRL'))",
        "",
      ].join("\n"),
    );
    expect(symbols.map((s) => s.name)).toEqual(["greet()", "Person", "main()"]);
    expect(symbols.map((s) => s.kind)).toEqual(["function", "class", "function"]);
    expect(symbols[2].line).toBe(7);
  });

  it("finds Markdown headings", () => {
    const symbols = outlineOf(
      "README.md",
      "# WHYTRL Code\n\nSome intro text.\n\n## Getting Started\n\n### Install\n",
    );
    expect(symbols).toEqual([
      { name: "WHYTRL Code", kind: "heading", line: 1 },
      { name: "Getting Started", kind: "heading", line: 5 },
      { name: "Install", kind: "heading", line: 7 },
    ]);
  });

  it("finds HTML headings and element ids", () => {
    const symbols = outlineOf(
      "index.html",
      '<h1>Welcome to WHYTRL</h1>\n<section id="about"></section>\n',
    );
    expect(symbols).toEqual([
      { name: "Welcome to WHYTRL", kind: "heading", line: 1 },
      { name: "#about", kind: "id", line: 2 },
    ]);
  });
});

describe("completions", () => {
  it("suggests the clg snippet for the 'cl' prefix in JavaScript", () => {
    const completions = completionsFor("script.js", "", "cl");
    const snippet = completions.find((c) => c.label === "clg");
    expect(snippet).toBeDefined();
    expect(snippet?.kind).toBe("snippet");
    expect(snippet?.insert).toContain("console.log");
  });

  it("suggests keyword completions matching the prefix", () => {
    const completions = completionsFor("script.js", "", "ret");
    const keyword = completions.find((c) => c.label === "return");
    expect(keyword).toBeDefined();
    expect(keyword?.kind).toBe("keyword");
  });

  it("expandSnippet strips tab stops and reports the $1 cursor offset", () => {
    const expanded = expandSnippet("console.log($1);");
    expect(expanded.text).toBe("console.log();");
    expect(expanded.cursorOffset).toBe(12);
    // The cursor lands between the parentheses.
    expect(expanded.text[expanded.cursorOffset]).toBe(")");

    const fn = expandSnippet("function $1($2) {\n  $3\n}");
    expect(fn.text).toBe("function () {\n  \n}");
    expect(fn.cursorOffset).toBe(9);
  });

  it("expandSnippet puts the cursor at the end when there is no tab stop", () => {
    const expanded = expandSnippet("plain text");
    expect(expanded.text).toBe("plain text");
    expect(expanded.cursorOffset).toBe("plain text".length);
  });
});

describe("highlight", () => {
  it("escapes a <script> tag inside code so it cannot inject markup", () => {
    const html = highlightCode(
      "script.js",
      'const payload = "<script>alert(1)</script>";\n',
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("</script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;/script&gt;");
  });

  it("wraps keywords in tok-keyword spans", () => {
    const html = highlightCode(
      "script.js",
      "const answer = 42;\nfunction greet() {\n  return answer;\n}\n",
    );
    expect(html).toContain('<span class="tok-keyword">const</span>');
    expect(html).toContain('<span class="tok-keyword">function</span>');
    expect(html).toContain('<span class="tok-keyword">return</span>');
  });

  it("escapeHtml escapes angle brackets, ampersands and quotes", () => {
    expect(escapeHtml('<a href="x">&</a>')).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;",
    );
  });
});

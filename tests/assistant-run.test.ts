import { describe, expect, it } from "vitest";
import { localAssistant } from "@/lib/assistant";
import { buildHtmlPreview, markdownToHtml, runJavaScript } from "@/lib/run";
import type { WorkspaceNode } from "@/lib/types";

const SCRIPT_JS = [
  "function greet(name) {",
  "  return 'Hello ' + name;",
  "}",
  "",
  "console.log(greet('WHYTRL'));",
  "",
].join("\n");

describe("assistant localAssistant", () => {
  it("explain returns local mode, mentions local mode, and names the symbols", () => {
    const result = localAssistant({
      action: "explain",
      lang: "en",
      path: "script.js",
      code: SCRIPT_JS,
    });
    expect(result.mode).toBe("local");
    expect(result.text).toContain("Local mode");
    expect(result.text).toContain("JavaScript");
    expect(result.text).toContain("greet()");
  });

  it("explain in Bangla still returns local mode and mentions local mode", () => {
    const result = localAssistant({
      action: "explain",
      lang: "bn",
      path: "src/main.py",
      code: "def main():\n    print('Hello')\n",
    });
    expect(result.mode).toBe("local");
    expect(result.text).toContain("Local mode");
    expect(result.text).toContain("main()");
  });

  it("fix returns local mode, mentions local mode, and offers cleaned code", () => {
    const result = localAssistant({
      action: "fix",
      lang: "en",
      path: "script.js",
      code: "// TODO: finish this\nconst total = 42;   \n",
    });
    expect(result.mode).toBe("local");
    expect(result.text).toContain("Local mode");
    expect(result.text).toContain("TODO");
    // Trailing whitespace is cleaned in the offered copy.
    expect(result.code).toBe("// TODO: finish this\nconst total = 42;\n");
  });

  it("generate returns local mode and starter code from the prompt", () => {
    const result = localAssistant({
      action: "generate",
      lang: "en",
      path: "script.js",
      code: "",
      prompt: "a greeting app",
    });
    expect(result.mode).toBe("local");
    expect(result.text).toContain("Local mode");
    expect(result.code).toBeDefined();
    expect(result.code).toContain("a greeting app");
    expect(result.code).toContain("function main()");
    expect(result.code).toContain("console.log");
  });
});

describe("run runJavaScript", () => {
  it("captures console.log output", () => {
    const result = runJavaScript(
      "console.log('Hello', 42);\nconsole.log({ ok: true });\n",
    );
    expect(result.error).toBeUndefined();
    expect(result.lines).toEqual(["Hello 42", '{"ok":true}']);
  });

  it("reports a thrown error and keeps output printed before it", () => {
    const result = runJavaScript(
      "console.log('before');\nthrow new Error('boom');\nconsole.log('after');\n",
    );
    expect(result.lines).toEqual(["before"]);
    expect(result.error).toBe("Error: boom");
  });
});

describe("run buildHtmlPreview", () => {
  it("inlines a linked stylesheet into the preview document", () => {
    const nodes: WorkspaceNode[] = [
      {
        id: "f-index",
        path: "index.html",
        type: "file",
        content:
          '<!DOCTYPE html>\n<html>\n<head>\n<link rel="stylesheet" href="style.css" />\n</head>\n<body><h1>Hello WHYTRL</h1></body>\n</html>\n',
      },
      {
        id: "f-style",
        path: "style.css",
        type: "file",
        content: "body { background: #101828; color: #ffffff; }\n",
      },
    ];
    const preview = buildHtmlPreview(nodes[0], nodes);
    expect(preview).toContain("<style>");
    expect(preview).toContain("background: #101828");
    expect(preview).not.toContain('href="style.css"');
    expect(preview).toContain("<h1>Hello WHYTRL</h1>");
  });

  it("inlines a linked script into the preview document", () => {
    const nodes: WorkspaceNode[] = [
      {
        id: "f-index",
        path: "index.html",
        type: "file",
        content: '<h1>Hi</h1>\n<script src="script.js"></script>\n',
      },
      {
        id: "f-script",
        path: "script.js",
        type: "file",
        content: "console.log('Hello from WHYTRL Code');\n",
      },
    ];
    const preview = buildHtmlPreview(nodes[0], nodes);
    expect(preview).toContain("<script>");
    expect(preview).toContain("console.log('Hello from WHYTRL Code');");
    expect(preview).not.toContain('src="script.js"');
  });
});

describe("run markdownToHtml", () => {
  it("renders headings and bold text", () => {
    const html = markdownToHtml(
      "# WHYTRL Code\n\nThis is **bold** text.\n\n## Getting Started\n",
    );
    expect(html).toContain("<h1>WHYTRL Code</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<h2>Getting Started</h2>");
  });

  it("escapes raw HTML instead of emitting it", () => {
    const html = markdownToHtml(
      "# Notes\n\n<script>alert(1)</script>\n\nNormal **text**.\n",
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    // Markdown formatting still works around the escaped HTML.
    expect(html).toContain("<strong>text</strong>");
  });
});

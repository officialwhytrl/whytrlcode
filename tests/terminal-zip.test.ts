import { describe, expect, it } from "vitest";
import { executeCommand } from "@/lib/terminal";
import type { WorkspaceNode } from "@/lib/types";
import { crc32, createZip, workspaceZip } from "@/lib/zip";

/** Starter-project-like fixture, mirroring the app's default workspace. */
function starterNodes(): WorkspaceNode[] {
  return [
    { id: "d-src", path: "src", type: "folder" },
    {
      id: "f-index",
      path: "index.html",
      type: "file",
      content: "<h1>Hello WHYTRL</h1>\n",
    },
    { id: "f-style", path: "style.css", type: "file", content: "body { margin: 0; }\n" },
    {
      id: "f-script",
      path: "script.js",
      type: "file",
      content: "console.log('Hello from WHYTRL Code');\nconsole.log(42);\n",
    },
    { id: "f-py", path: "src/main.py", type: "file", content: 'print("Hello from Python")\n' },
    { id: "f-cpp", path: "src/main.cpp", type: "file", content: "int main() { return 0; }\n" },
  ];
}

describe("terminal executeCommand", () => {
  it("ls lists the workspace root with folders first and a trailing slash", () => {
    const result = executeCommand("ls", starterNodes());
    expect(result.actions).toEqual([]);
    expect(result.lines).toEqual(["src/", "index.html", "script.js", "style.css"]);
  });

  it("ls <folder> lists that folder's children", () => {
    const result = executeCommand("ls src", starterNodes());
    expect(result.lines).toEqual(["main.cpp", "main.py"]);
  });

  it("cat prints a file's contents line by line", () => {
    const result = executeCommand("cat script.js", starterNodes());
    expect(result.actions).toEqual([]);
    expect(result.lines).toEqual([
      "console.log('Hello from WHYTRL Code');",
      "console.log(42);",
      "",
    ]);
  });

  it("open emits an open action for an existing file", () => {
    const result = executeCommand("open src/main.py", starterNodes());
    expect(result.lines).toEqual(["Opened src/main.py"]);
    expect(result.actions).toEqual([{ type: "open", path: "src/main.py" }]);
  });

  it("touch creates the file (nodes action) and opens it (open action)", () => {
    const result = executeCommand("touch notes.md", starterNodes());
    expect(result.lines).toEqual(["Created notes.md"]);
    expect(result.actions.map((a) => a.type)).toEqual(["nodes", "open"]);
    expect(result.actions).toContainEqual({ type: "open", path: "notes.md" });

    const nodesAction = result.actions.find((a) => a.type === "nodes");
    if (!nodesAction || nodesAction.type !== "nodes") {
      throw new Error("expected a nodes action from touch");
    }
    const created = nodesAction.nodes.find((n) => n.path === "notes.md");
    expect(created).toMatchObject({ type: "file", content: "" });
  });

  it("mkdir creates a folder via a nodes action", () => {
    const result = executeCommand("mkdir docs", starterNodes());
    expect(result.lines).toEqual(["Created folder docs/"]);
    expect(result.actions.map((a) => a.type)).toEqual(["nodes"]);

    const nodesAction = result.actions.find((a) => a.type === "nodes");
    if (!nodesAction || nodesAction.type !== "nodes") {
      throw new Error("expected a nodes action from mkdir");
    }
    expect(nodesAction.nodes.find((n) => n.path === "docs")).toMatchObject({
      type: "folder",
    });
  });

  it("theme <valid> switches theme via a theme action", () => {
    const result = executeCommand("theme nebula", starterNodes());
    expect(result.lines).toEqual(["Theme set to Nebula"]);
    expect(result.actions).toEqual([{ type: "theme", theme: "nebula" }]);
  });

  it("theme <invalid> reports the unknown theme and emits no action", () => {
    const result = executeCommand("theme rainbow", starterNodes());
    expect(result.actions).toEqual([]);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toContain('unknown theme "rainbow"');
    expect(result.lines[0]).toContain("midnight");
  });

  it("reports unknown commands and points at help", () => {
    const result = executeCommand("frobnicate everything", starterNodes());
    expect(result.actions).toEqual([]);
    expect(result.lines).toEqual([
      'frobnicate: command not found. Type "help" for workspace commands.',
    ]);
  });

  it("help lists the workspace commands", () => {
    const result = executeCommand("help", starterNodes());
    expect(result.actions).toEqual([]);
    const text = result.lines.join("\n");
    expect(text).toContain("ls");
    expect(text).toContain("cat");
    expect(text).toContain("touch");
    expect(text).toContain("mkdir");
    expect(text).toContain("theme");
    expect(text).toContain("export");
    expect(text).toContain("help");
  });
});

describe("zip", () => {
  it("crc32 matches the known check value for '123456789'", () => {
    const data = new TextEncoder().encode("123456789");
    expect(crc32(data)).toBe(0xcbf43926);
  });

  it("crc32 of empty input is 0", () => {
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it("createZip starts with the PK\\x03\\x04 local-header signature and contains the filename", () => {
    const bytes = createZip([
      { path: "index.html", content: "<h1>Hello WHYTRL</h1>\n" },
      { path: "script.js", content: "console.log('hi');\n" },
    ]);
    // "PK\x03\x04" — ZIP local file header signature.
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);

    const decoded = new TextDecoder().decode(bytes);
    expect(decoded).toContain("index.html");
    expect(decoded).toContain("script.js");
    expect(decoded).toContain("<h1>Hello WHYTRL</h1>");
  });

  it("workspaceZip includes files but excludes folders", () => {
    const nodes: WorkspaceNode[] = [
      { id: "d-empty", path: "empty-folder-xyz", type: "folder" },
      { id: "d-src", path: "src", type: "folder" },
      { id: "f-index", path: "index.html", type: "file", content: "<h1>Hi</h1>\n" },
      { id: "f-py", path: "src/main.py", type: "file", content: "print('hi')\n" },
    ];
    const bytes = workspaceZip(nodes);
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);

    const decoded = new TextDecoder().decode(bytes);
    expect(decoded).toContain("index.html");
    expect(decoded).toContain("src/main.py");
    // The standalone empty folder has no file entry in the archive.
    expect(decoded).not.toContain("empty-folder-xyz");
  });
});

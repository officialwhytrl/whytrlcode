import { describe, expect, it } from "vitest";
import {
  createFile,
  createFolder,
  deleteNode,
  flattenTree,
  renameNode,
} from "@/lib/fileTree";
import {
  replaceInContent,
  replaceInWorkspace,
  searchWorkspace,
} from "@/lib/search";
import type { WorkspaceNode } from "@/lib/types";

/** Starter-project-like fixture, mirroring the app's default workspace. */
function starterNodes(): WorkspaceNode[] {
  return [
    { id: "d-src", path: "src", type: "folder" },
    {
      id: "f-index",
      path: "index.html",
      type: "file",
      content: '<link rel="stylesheet" href="style.css" />\n<h1>Hello WHYTRL</h1>\n',
    },
    { id: "f-style", path: "style.css", type: "file", content: "body { margin: 0; }\n" },
    {
      id: "f-script",
      path: "script.js",
      type: "file",
      content: "const hello = 'Hello';\nconsole.log(HELLO);\n",
    },
    { id: "f-py", path: "src/main.py", type: "file", content: 'print("Hello from Python")\n' },
    { id: "f-cpp", path: "src/main.cpp", type: "file", content: "int main() { return 0; }\n" },
  ];
}

describe("fileTree createFile / createFolder", () => {
  it("creates a file with content at the workspace root", () => {
    const result = createFile(starterNodes(), "README.md", "# WHYTRL Code\n");
    expect(result.error).toBeUndefined();
    expect(result.created).toMatchObject({
      path: "README.md",
      type: "file",
      content: "# WHYTRL Code\n",
    });
    expect(result.nodes.map((n) => n.path)).toContain("README.md");
  });

  it("creates ancestor folders automatically for a nested file", () => {
    const result = createFile(starterNodes(), "docs/guides/intro.md", "# Intro\n");
    expect(result.error).toBeUndefined();
    const paths = result.nodes.map((n) => n.path);
    expect(paths).toContain("docs");
    expect(paths).toContain("docs/guides");
    expect(paths).toContain("docs/guides/intro.md");
    expect(result.nodes.find((n) => n.path === "docs/guides")?.type).toBe("folder");
  });

  it("rejects creating a file that already exists", () => {
    const nodes = starterNodes();
    const result = createFile(nodes, "script.js", "overwrite attempt");
    expect(result.error).toBe("script.js already exists.");
    expect(result.created).toBeUndefined();
    expect(result.nodes).toHaveLength(nodes.length);
    // Original content is untouched.
    expect(result.nodes.find((n) => n.path === "script.js")?.content).toContain("const hello");
  });

  it("creates a folder and its missing ancestors", () => {
    const result = createFolder(starterNodes(), "assets/images/icons");
    expect(result.error).toBeUndefined();
    expect(result.created).toMatchObject({ path: "assets/images/icons", type: "folder" });
    const paths = result.nodes.map((n) => n.path);
    expect(paths).toContain("assets");
    expect(paths).toContain("assets/images");
    expect(paths).toContain("assets/images/icons");
  });

  it("rejects creating a folder that already exists", () => {
    const nodes = starterNodes();
    const result = createFolder(nodes, "src");
    expect(result.error).toBe("src already exists.");
    expect(result.created).toBeUndefined();
    expect(result.nodes).toHaveLength(nodes.length);
  });
});

describe("fileTree renameNode / deleteNode", () => {
  it("renames a file, keeping it in its parent folder", () => {
    const result = renameNode(starterNodes(), "f-py", "app.py");
    expect(result.error).toBeUndefined();
    expect(result.created?.path).toBe("src/app.py");
    const paths = result.nodes.map((n) => n.path);
    expect(paths).toContain("src/app.py");
    expect(paths).not.toContain("src/main.py");
    // Sibling file is unaffected.
    expect(paths).toContain("src/main.cpp");
  });

  it("renaming a folder rewrites the paths of all its children", () => {
    const result = renameNode(starterNodes(), "d-src", "source");
    expect(result.error).toBeUndefined();
    const paths = result.nodes.map((n) => n.path);
    expect(paths).toContain("source");
    expect(paths).toContain("source/main.py");
    expect(paths).toContain("source/main.cpp");
    expect(paths.some((p) => p === "src" || p.startsWith("src/"))).toBe(false);
  });

  it("deleting a folder removes the folder and everything under it", () => {
    const result = deleteNode(starterNodes(), "d-src");
    const paths = result.nodes.map((n) => n.path);
    expect(paths).not.toContain("src");
    expect(paths).not.toContain("src/main.py");
    expect(paths).not.toContain("src/main.cpp");
    expect(paths).toContain("index.html");
    expect(result.removedIds).toEqual(
      expect.arrayContaining(["d-src", "f-py", "f-cpp"]),
    );
    expect(result.removedIds).toHaveLength(3);
  });
});

describe("fileTree flattenTree", () => {
  it("orders folders first (alphabetical), then files, with children under parents", () => {
    const entries = flattenTree(starterNodes(), new Set());
    expect(entries.map((e) => e.node.path)).toEqual([
      "src",
      "src/main.cpp",
      "src/main.py",
      "index.html",
      "script.js",
      "style.css",
    ]);
    expect(entries.map((e) => e.depth)).toEqual([0, 1, 1, 0, 0, 0]);
  });

  it("hides children of a collapsed folder", () => {
    const entries = flattenTree(starterNodes(), new Set(["src"]));
    expect(entries.map((e) => e.node.path)).toEqual([
      "src",
      "index.html",
      "script.js",
      "style.css",
    ]);
  });
});

describe("search searchWorkspace", () => {
  it("finds plain-text matches case-insensitively by default", () => {
    const { matches, error } = searchWorkspace(starterNodes(), "hello", {
      caseSensitive: false,
      regex: false,
    });
    expect(error).toBeUndefined();
    // index.html, script.js (x3) and src/main.py all contain a "hello".
    expect(matches.map((m) => m.matchText)).toEqual([
      "Hello",
      "hello",
      "Hello",
      "HELLO",
      "Hello",
    ]);
    expect(matches[1]).toMatchObject({ path: "script.js", line: 1, column: 7 });
    expect(matches[3]).toMatchObject({ path: "script.js", line: 2 });
  });

  it("respects case-sensitive search", () => {
    const { matches } = searchWorkspace(starterNodes(), "Hello", {
      caseSensitive: true,
      regex: false,
    });
    // Exact-case "Hello" appears in index.html, script.js and src/main.py,
    // but not the lowercase `hello` variable or uppercase `HELLO`.
    expect(matches).toHaveLength(3);
    expect(matches.every((m) => m.matchText === "Hello")).toBe(true);
    expect(matches[0]).toMatchObject({ path: "index.html", line: 2 });
  });

  it("supports regular-expression search", () => {
    const nodes: WorkspaceNode[] = [
      { id: "f1", path: "data.txt", type: "file", content: "a1 b22\nc333\n" },
    ];
    const { matches, error } = searchWorkspace(nodes, "\\d+", {
      caseSensitive: false,
      regex: true,
    });
    expect(error).toBeUndefined();
    expect(matches.map((m) => m.matchText)).toEqual(["1", "22", "333"]);
    expect(matches[1]).toMatchObject({ line: 1, column: 5 });
    expect(matches[2]).toMatchObject({ line: 2, column: 2 });
  });

  it("treats the query literally in plain mode (regex chars are escaped)", () => {
    const nodes: WorkspaceNode[] = [
      { id: "f1", path: "data.txt", type: "file", content: "a.b axb a-b\n" },
    ];
    const { matches } = searchWorkspace(nodes, "a.b", {
      caseSensitive: false,
      regex: false,
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].matchText).toBe("a.b");
  });

  it("reports an error for an invalid regular expression", () => {
    const { matches, error } = searchWorkspace(starterNodes(), "(", {
      caseSensitive: false,
      regex: true,
    });
    expect(matches).toEqual([]);
    expect(error).toBe("Invalid regular expression.");
  });
});

describe("search replace", () => {
  it("replaceInContent replaces every occurrence and reports the count", () => {
    const result = replaceInContent("hello Hello HELLO world", "hello", "hi", {
      caseSensitive: false,
      regex: false,
    });
    expect(result.error).toBeUndefined();
    expect(result.count).toBe(3);
    expect(result.content).toBe("hi hi hi world");
  });

  it("replaceInWorkspace reports total replacements and files changed", () => {
    const nodes: WorkspaceNode[] = [
      { id: "d1", path: "src", type: "folder" },
      { id: "f1", path: "a.js", type: "file", content: "hello hello\n" },
      { id: "f2", path: "src/b.js", type: "file", content: "say hello\n" },
      { id: "f3", path: "c.js", type: "file", content: "nothing here\n" },
    ];
    const result = replaceInWorkspace(nodes, "hello", "hi", {
      caseSensitive: true,
      regex: false,
    });
    expect(result.error).toBeUndefined();
    expect(result.totalCount).toBe(3);
    expect(result.filesChanged).toBe(2);
    expect(result.nodes.find((n) => n.path === "a.js")?.content).toBe("hi hi\n");
    expect(result.nodes.find((n) => n.path === "src/b.js")?.content).toBe("say hi\n");
    expect(result.nodes.find((n) => n.path === "c.js")?.content).toBe("nothing here\n");
  });
});

import { describe, expect, it } from "vitest";
import {
  defaultExtensionState,
  EXTENSIONS,
  isEnabled,
  toggleExtension,
} from "@/lib/extensions";
import { importGitHubRepo, parseGitHubRepo } from "@/lib/githubImport";
import {
  commitStaged,
  computeChanges,
  discardChange,
  filesMap,
  restoreFromCommit,
  type LocalCommit,
} from "@/lib/sourceControl";
import { discoverTestFiles, runAllTests, runTestFile } from "@/lib/testRunner";
import type { WorkspaceNode } from "@/lib/types";

function file(path: string, content: string): WorkspaceNode {
  return { id: `id-${path}`, path, type: "file", content };
}

function folder(path: string): WorkspaceNode {
  return { id: `id-${path}`, path, type: "folder" };
}

/* ---------------- source control ---------------- */

describe("sourceControl", () => {
  const base = { "a.js": "one", "src/b.js": "two", "gone.js": "old" };
  const nodes: WorkspaceNode[] = [
    folder("src"),
    file("a.js", "one changed"),
    file("src/b.js", "two"),
    file("new.js", "fresh"),
  ];

  it("filesMap includes files only", () => {
    expect(filesMap(nodes)).toEqual({
      "a.js": "one changed",
      "src/b.js": "two",
      "new.js": "fresh",
    });
  });

  it("computeChanges reports added/modified/deleted sorted by path", () => {
    const changes = computeChanges(nodes, base);
    expect(changes.map((c) => [c.path, c.status])).toEqual([
      ["a.js", "modified"],
      ["gone.js", "deleted"],
      ["new.js", "added"],
    ]);
    expect(changes[0]).toMatchObject({ before: "one", after: "one changed" });
    expect(changes[1]).toMatchObject({ before: "old", after: "" });
    expect(changes[2]).toMatchObject({ before: "", after: "fresh" });
  });

  it("computeChanges is empty when workspace matches base", () => {
    expect(computeChanges([file("a.js", "one")], { "a.js": "one" })).toEqual([]);
  });

  it("commitStaged advances base only for staged paths and snapshots it", () => {
    const { commit, base: nextBase } = commitStaged(nodes, base, ["a.js", "gone.js"], "  work  ");
    expect(commit.message).toBe("work");
    expect(commit.id).toBeTruthy();
    expect(commit.createdAt).toBeGreaterThan(0);
    expect(nextBase).toEqual({ "a.js": "one changed", "src/b.js": "two" });
    expect(commit.files).toEqual(nextBase);
    // The unstaged addition is still a change against the new base.
    expect(computeChanges(nodes, nextBase).map((c) => c.path)).toEqual(["new.js"]);
    // Original base is not mutated.
    expect(base).toEqual({ "a.js": "one", "src/b.js": "two", "gone.js": "old" });
  });

  it("restoreFromCommit sets, creates, and deletes files", () => {
    const commit: LocalCommit = {
      id: "c1",
      message: "snap",
      createdAt: 1,
      files: { "a.js": "from commit", "deep/dir/c.js": "nested" },
    };
    const restored = restoreFromCommit(nodes, commit, "a.js");
    expect(filesMap(restored)["a.js"]).toBe("from commit");

    const created = restoreFromCommit(nodes, commit, "deep/dir/c.js");
    expect(filesMap(created)["deep/dir/c.js"]).toBe("nested");
    expect(created.some((n) => n.type === "folder" && n.path === "deep/dir")).toBe(true);

    const deleted = restoreFromCommit(nodes, commit, "new.js");
    expect(filesMap(deleted)).not.toHaveProperty("new.js");
  });

  it("discardChange reverts added, modified, and deleted paths", () => {
    expect(filesMap(discardChange(nodes, base, "new.js"))).not.toHaveProperty("new.js");
    expect(filesMap(discardChange(nodes, base, "a.js"))["a.js"]).toBe("one");
    expect(filesMap(discardChange(nodes, base, "gone.js"))["gone.js"]).toBe("old");
  });
});

/* ---------------- GitHub import parsing ---------------- */

describe("parseGitHubRepo", () => {
  it("accepts owner/repo and owner/repo@branch", () => {
    expect(parseGitHubRepo("whytrl/whytrlcode")).toEqual({
      owner: "whytrl",
      repo: "whytrlcode",
    });
    expect(parseGitHubRepo("whytrl/whytrlcode@dev")).toEqual({
      owner: "whytrl",
      repo: "whytrlcode",
      branch: "dev",
    });
    expect(parseGitHubRepo(" whytrl/whytrlcode@feature/new-ui ")).toEqual({
      owner: "whytrl",
      repo: "whytrlcode",
      branch: "feature/new-ui",
    });
  });

  it("accepts full GitHub URLs with .git and /tree/branch", () => {
    expect(parseGitHubRepo("https://github.com/whytrl/whytrlcode")).toEqual({
      owner: "whytrl",
      repo: "whytrlcode",
    });
    expect(parseGitHubRepo("https://github.com/whytrl/whytrlcode.git")).toEqual({
      owner: "whytrl",
      repo: "whytrlcode",
    });
    expect(parseGitHubRepo("https://github.com/whytrl/whytrlcode/tree/dev")).toEqual({
      owner: "whytrl",
      repo: "whytrlcode",
      branch: "dev",
    });
    expect(parseGitHubRepo("https://github.com/whytrl/whytrlcode/tree/feature/new-ui/")).toEqual({
      owner: "whytrl",
      repo: "whytrlcode",
      branch: "feature/new-ui",
    });
  });

  it("rejects garbage", () => {
    for (const bad of [
      "",
      "   ",
      "justone",
      "owner/repo/extra",
      "own er/repo",
      "owner/",
      "/repo",
      "https://github.com/owner",
      "https://github.com/owner/repo/issues/3",
      "https://example.com/owner/repo",
      "git@github.com:owner/repo.git",
      "owner/repo@",
      "-bad/repo",
    ]) {
      expect(parseGitHubRepo(bad), bad).toBeNull();
    }
  });
});

/* ---------------- GitHub import fetching ---------------- */

interface FakeResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
}

function fakeResponse(status: number, body: unknown): FakeResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(typeof body === "string" ? body : JSON.stringify(body)),
  };
}

describe("importGitHubRepo", () => {
  it("imports text files with folders and skips binary/vendored/oversized", async () => {
    const urls: string[] = [];
    const fetchFn = (async (url: string) => {
      urls.push(url);
      if (url === "https://api.github.com/repos/whytrl/demo") {
        return fakeResponse(200, { default_branch: "main" });
      }
      if (url.includes("/git/trees/main")) {
        return fakeResponse(200, {
          truncated: false,
          tree: [
            { path: "src", type: "tree" },
            { path: "src/index.js", type: "blob", size: 20 },
            { path: "README.md", type: "blob", size: 10 },
            { path: "logo.png", type: "blob", size: 100 },
            { path: "node_modules/pkg/index.js", type: "blob", size: 10 },
            { path: "big.txt", type: "blob", size: 600 * 1024 },
            { path: "my file.js", type: "blob", size: 5 },
          ],
        });
      }
      if (url.startsWith("https://raw.githubusercontent.com/whytrl/demo/main/")) {
        return fakeResponse(200, `content of ${decodeURIComponent(url.split("/main/")[1])}`);
      }
      return fakeResponse(404, {});
    }) as unknown as typeof fetch;

    const result = await importGitHubRepo("whytrl/demo", fetchFn);
    expect(result.owner).toBe("whytrl");
    expect(result.repo).toBe("demo");
    expect(result.branch).toBe("main");
    expect(result.truncated).toBe(false);
    expect(filesMap(result.nodes)).toEqual({
      "README.md": "content of README.md",
      "my file.js": "content of my file.js",
      "src/index.js": "content of src/index.js",
    });
    expect(result.nodes.some((n) => n.type === "folder" && n.path === "src")).toBe(true);
    expect(result.skipped).toEqual(["big.txt", "logo.png", "node_modules/pkg/index.js"]);
    // Raw path segments are URL-encoded.
    expect(urls).toContain(
      "https://raw.githubusercontent.com/whytrl/demo/main/my%20file.js",
    );
  });

  it("uses an explicit branch instead of the default", async () => {
    const urls: string[] = [];
    const fetchFn = (async (url: string) => {
      urls.push(url);
      if (url.includes("/git/trees/")) return fakeResponse(200, { tree: [] });
      return fakeResponse(200, { default_branch: "main" });
    }) as unknown as typeof fetch;

    const result = await importGitHubRepo("whytrl/demo@dev", fetchFn);
    expect(result.branch).toBe("dev");
    expect(urls.some((u) => u.includes("/git/trees/dev?recursive=1"))).toBe(true);
  });

  it("caps imports at 200 files and reports truncation", async () => {
    const tree = Array.from({ length: 205 }, (_, i) => ({
      path: `f${String(i).padStart(3, "0")}.js`,
      type: "blob",
      size: 1,
    }));
    const fetchFn = (async (url: string) => {
      if (url.includes("/git/trees/")) return fakeResponse(200, { tree, truncated: false });
      if (url.startsWith("https://raw.githubusercontent.com/")) return fakeResponse(200, "x");
      return fakeResponse(200, { default_branch: "main" });
    }) as unknown as typeof fetch;

    const result = await importGitHubRepo("whytrl/big", fetchFn);
    expect(result.nodes.filter((n) => n.type === "file")).toHaveLength(200);
    expect(result.truncated).toBe(true);
    expect(result.skipped).toHaveLength(5);
  });

  it("throws an honest error for a missing or private repo", async () => {
    const fetchFn = (async () => fakeResponse(404, {})) as unknown as typeof fetch;
    await expect(importGitHubRepo("whytrl/nope", fetchFn)).rejects.toThrow(/not found/i);
    await expect(importGitHubRepo("whytrl/nope", fetchFn)).rejects.toThrow(/private/i);
  });

  it("throws a rate-limit error on 403/429", async () => {
    const fetch403 = (async () => fakeResponse(403, {})) as unknown as typeof fetch;
    await expect(importGitHubRepo("whytrl/demo", fetch403)).rejects.toThrow(/rate limit/i);
    const fetch429 = (async () => fakeResponse(429, {})) as unknown as typeof fetch;
    await expect(importGitHubRepo("whytrl/demo", fetch429)).rejects.toThrow(/rate limit/i);
  });

  it("throws a network error message when fetch rejects", async () => {
    const fetchFn = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(importGitHubRepo("whytrl/demo", fetchFn)).rejects.toThrow(/network/i);
  });

  it("rejects unparseable input without fetching", async () => {
    let called = false;
    const fetchFn = (async () => {
      called = true;
      return fakeResponse(200, {});
    }) as unknown as typeof fetch;
    await expect(importGitHubRepo("not a repo", fetchFn)).rejects.toThrow(/owner\/repo/);
    expect(called).toBe(false);
  });
});

/* ---------------- test runner ---------------- */

describe("testRunner", () => {
  it("discovers *.test.js, *.spec.js, test_*.js, and tests/*.js only", () => {
    const nodes = [
      file("math.test.js", ""),
      file("util.spec.js", ""),
      file("test_login.js", ""),
      file("tests/helper.js", ""),
      file("src/tests/deep.js", ""),
      file("index.js", ""),
      file("math.test.ts", ""),
      file("tests/nested/deep.js", ""),
      folder("fake.test.js"),
    ];
    expect(discoverTestFiles(nodes).map((n) => n.path)).toEqual([
      "math.test.js",
      "src/tests/deep.js",
      "test_login.js",
      "tests/helper.js",
      "util.spec.js",
    ]);
  });

  it("runs passing and failing tests with describe names and console output", () => {
    const result = runTestFile(
      file(
        "math.test.js",
        [
          'console.log("starting");',
          'describe("math", () => {',
          '  test("adds", () => { expect(1 + 2).toBe(3); });',
          '  it("fails honestly", () => { expect(1).toBe(2); });',
          "});",
          'test("top level", () => { assert(true); });',
        ].join("\n"),
      ),
    );
    expect(result.error).toBeUndefined();
    expect(result.output).toEqual(["starting"]);
    expect(result.results.map((r) => [r.name, r.pass])).toEqual([
      ["math > adds", true],
      ["math > fails honestly", false],
      ["top level", true],
    ]);
    expect(result.results[1].error).toContain("to be");
    expect(result.results[0].durationMs).toBeGreaterThanOrEqual(0);
  });

  it("supports the expect matchers and not.*", () => {
    const result = runTestFile(
      file(
        "matchers.test.js",
        [
          'test("matchers", () => {',
          "  expect({ a: [1, 2] }).toEqual({ a: [1, 2] });",
          '  expect("whytrl").toContain("ytr");',
          "  expect([1, 2]).toContain(2);",
          "  expect(1).toBeTruthy();",
          "  expect(0).toBeFalsy();",
          "  expect(5).toBeGreaterThan(3);",
          "  expect(5).toBeLessThan(9);",
          '  expect(() => { throw new Error("boom"); }).toThrow("boo");',
          "  expect(1).not.toBe(2);",
          "  expect([1]).not.toEqual([2]);",
          "  assertEqual({ x: 1 }, { x: 1 });",
          "});",
          'test("toThrow fails when nothing throws", () => {',
          "  expect(() => 42).toThrow();",
          "});",
        ].join("\n"),
      ),
    );
    expect(result.results.map((r) => r.pass)).toEqual([true, false]);
  });

  it("marks async tests as failures instead of passing them", () => {
    const result = runTestFile(
      file("async.test.js", 'test("async one", async () => { expect(1).toBe(1); });'),
    );
    expect(result.results).toHaveLength(1);
    expect(result.results[0].pass).toBe(false);
    expect(result.results[0].error).toMatch(/async tests are not supported/i);
  });

  it("reports load-time syntax errors in the error field", () => {
    const result = runTestFile(file("broken.test.js", "test('x', () => {"));
    expect(result.results).toEqual([]);
    expect(result.error).toMatch(/SyntaxError/);
  });

  it("keeps results collected before a load-time runtime error", () => {
    const result = runTestFile(
      file(
        "partial.test.js",
        ['test("first", () => { expect(1).toBe(1); });', 'throw new Error("load blew up");'].join(
          "\n",
        ),
      ),
    );
    expect(result.results.map((r) => r.pass)).toEqual([true]);
    expect(result.error).toContain("load blew up");
  });

  it("runAllTests runs every discovered file", () => {
    const results = runAllTests([
      file("a.test.js", 'test("a", () => { expect(1).toBe(1); });'),
      file("b.js", "not a test"),
      file("tests/c.js", 'test("c", () => { expect(1).toBe(2); });'),
    ]);
    expect(results.map((r) => r.path)).toEqual(["a.test.js", "tests/c.js"]);
    expect(results[0].results[0].pass).toBe(true);
    expect(results[1].results[0].pass).toBe(false);
  });
});

/* ---------------- extensions ---------------- */

describe("extensions", () => {
  it("has the expected packs with sensible defaults", () => {
    expect(EXTENSIONS.map((e) => e.id)).toEqual([
      "formatter",
      "lint-plus",
      "snippets-react",
      "snippets-python",
      "snippets-cpp",
      "themes-plus",
      "language-bn",
      "github-import",
      "test-runner",
    ]);
    const state = defaultExtensionState();
    expect(state["language-bn"]).toBe(false);
    for (const def of EXTENSIONS) {
      if (def.id !== "language-bn") expect(state[def.id], def.id).toBe(true);
    }
  });

  it("isEnabled falls back to defaults and rejects unknown ids", () => {
    expect(isEnabled({}, "formatter")).toBe(true);
    expect(isEnabled({}, "language-bn")).toBe(false);
    expect(isEnabled({ formatter: false }, "formatter")).toBe(false);
    expect(isEnabled({ "nope": true }, "nope")).toBe(false);
  });

  it("toggleExtension flips without mutating the original state", () => {
    const state = defaultExtensionState();
    const off = toggleExtension(state, "formatter");
    expect(off.formatter).toBe(false);
    expect(state.formatter).toBe(true);
    expect(toggleExtension(off, "formatter").formatter).toBe(true);
    expect(toggleExtension({}, "language-bn")["language-bn"]).toBe(true);
    expect(toggleExtension(state, "unknown-pack")).toBe(state);
  });
});

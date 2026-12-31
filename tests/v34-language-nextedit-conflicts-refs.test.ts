import { describe, expect, it } from "vitest";
import { STRINGS, t } from "@/lib/i18n";
import {
  countConflicts,
  parseConflicts,
  resolveAllConflicts,
  resolveConflict,
} from "@/lib/mergeConflicts";
import { suggestNextEdit } from "@/lib/nextEdit";
import { checkFile } from "@/lib/problems";
import { findReferences, groupReferences } from "@/lib/symbols";
import { DEFAULT_KEYBINDINGS } from "@/lib/keybindings";
import { DEFAULT_SETTINGS, type WorkspaceNode } from "@/lib/types";

const BANGLA = /[ঀ-৿]/;

describe("language purity (v3.4)", () => {
  it("English UI strings contain no Bangla script or brand words", () => {
    for (const [key, value] of Object.entries(STRINGS.en)) {
      expect(value, `en.${key}`).not.toMatch(BANGLA);
      expect(value, `en.${key}`).not.toContain("কেন");
      expect(value, `en.${key}`).not.toContain("কীভাবে");
    }
  });

  it("Bangla UI strings exist for every English key", () => {
    for (const key of Object.keys(STRINGS.en)) {
      expect(STRINGS.bn, `bn.${key}`).toHaveProperty(key);
      expect(t("bn", key).length).toBeGreaterThan(0);
    }
  });

  it("welcome and next-edit copy are pure in both languages", () => {
    expect(t("en", "welcomeText")).not.toMatch(BANGLA);
    expect(t("bn", "welcomeText")).toMatch(BANGLA);
    expect(t("en", "nextEditNote")).toContain("Tab");
    expect(t("bn", "nextEditNote")).toMatch(BANGLA);
  });
});

const CONFLICTED = [
  "const a = 1;",
  "<<<<<<< HEAD",
  "const b = 2;",
  "=======",
  "const b = 3;",
  ">>>>>>> feature/login",
  "const c = 4;",
  "<<<<<<< HEAD",
  "x();",
  "=======",
  "y();",
  "z();",
  ">>>>>>> other",
  "",
].join("\n");

describe("merge conflicts (v3.4)", () => {
  it("parses labels, lines and both sides", () => {
    const conflicts = parseConflicts(CONFLICTED);
    expect(conflicts).toHaveLength(2);
    expect(conflicts[0]).toMatchObject({
      index: 0,
      startLine: 2,
      separatorLine: 4,
      endLine: 6,
      currentLabel: "HEAD",
      incomingLabel: "feature/login",
      current: ["const b = 2;"],
      incoming: ["const b = 3;"],
    });
    expect(countConflicts(CONFLICTED)).toBe(2);
    expect(countConflicts("no markers here\n=======\n")).toBe(0);
  });

  it("supports diff3 base sections", () => {
    const diff3 = [
      "<<<<<<< HEAD",
      "mine",
      "||||||| base",
      "original",
      "=======",
      "theirs",
      ">>>>>>> branch",
    ].join("\n");
    const [c] = parseConflicts(diff3);
    expect(c.base).toEqual(["original"]);
    expect(c.current).toEqual(["mine"]);
    expect(resolveConflict(diff3, 0, "incoming")).toBe("theirs");
  });

  it("resolves current / incoming / both and leaves other conflicts", () => {
    expect(resolveConflict(CONFLICTED, 0, "current")).toContain("const b = 2;");
    expect(resolveConflict(CONFLICTED, 0, "current")).not.toContain("const b = 3;");
    expect(resolveConflict(CONFLICTED, 0, "incoming")).toContain("const b = 3;");
    const both = resolveConflict(CONFLICTED, 0, "both");
    expect(both).toContain("const b = 2;\nconst b = 3;");
    expect(countConflicts(both)).toBe(1);
    expect(resolveConflict(CONFLICTED, 99, "both")).toBe(CONFLICTED);
  });

  it("resolves all conflicts at once", () => {
    const resolved = resolveAllConflicts(CONFLICTED, "incoming");
    expect(countConflicts(resolved)).toBe(0);
    expect(resolved).toContain("y();\nz();");
    expect(resolved).not.toContain("<<<<<<<");
  });

  it("ignores malformed blocks", () => {
    expect(parseConflicts("<<<<<<< HEAD\nno separator\n")).toHaveLength(0);
    expect(parseConflicts("<<<<<<< HEAD\na\n=======\nb\n")).toHaveLength(0);
  });

  it("reports conflicts as Problems errors", () => {
    const node: WorkspaceNode = {
      id: "f1",
      path: "script.js",
      type: "file",
      content: CONFLICTED,
    };
    const merge = checkFile(node).filter((p) => p.source === "whytrl-merge");
    expect(merge).toHaveLength(2);
    expect(merge[0].severity).toBe("error");
    expect(merge[0].line).toBe(2);
  });
});

describe("references panel data (v3.4)", () => {
  const nodes: WorkspaceNode[] = [
    { id: "1", path: "a.js", type: "file", content: "function greet() {}\ngreet();\n" },
    { id: "2", path: "src/b.js", type: "file", content: "greet();\nconst greet2 = greet;\n" },
    { id: "3", path: "src", type: "folder" },
  ];

  it("groups references by file in first-seen order", () => {
    const groups = groupReferences(findReferences(nodes, "greet"));
    expect(groups.map((g) => g.path)).toEqual(["a.js", "src/b.js"]);
    expect(groups[0].refs).toHaveLength(2);
    expect(groups[1].refs).toHaveLength(2);
    expect(groups[1].refs[0]).toMatchObject({ line: 1, column: 1 });
  });

  it("has a rebindable Shift+F12 shortcut by default", () => {
    expect(DEFAULT_KEYBINDINGS.references).toBe("shift+f12");
  });
});

describe("next-edit suggestion (v3.4)", () => {
  const at = (path: string, content: string) =>
    suggestNextEdit(path, content, content.length, 2);

  it("completes JS blocks, calls, imports and returns", () => {
    expect(at("a.js", "if (ready)")?.insert).toContain("{");
    expect(at("a.js", "function greet()")?.reasonKey).toBe("nextEditBlock");
    expect(at("a.js", "console.")?.insert).toBe("log();");
    expect(at("a.js", "import fs from")?.insert).toBe(' "";');
    expect(at("a.js", "const f = () =>")?.insert).toBe(" {};");
    expect(at("a.js", "  return")?.insert).toBe(" ;");
  });

  it("completes Python blocks and calls", () => {
    const def = at("a.py", "def greet():");
    expect(def?.insert).toBe("\n  pass");
    expect(at("a.py", "print")?.insert).toBe("()");
    expect(at("a.py", "if ready:")?.reasonKey).toBe("nextEditBlock");
  });

  it("closes HTML tags and completes CSS values", () => {
    expect(at("a.html", "<main>")?.insert).toBe("</main>");
    expect(at("a.html", "<br>")).toBeNull();
    expect(at("a.css", "  color:")?.insert).toBe(" ;");
  });

  it("repeats numbered patterns with the next number", () => {
    const content = "const item1 = make(1);\nconst item2 = make(2);\n";
    expect(at("a.js", content)?.insert).toBe("const item3 = make(3);");
    const noPattern = "const a = 1;\nconst b = 2;\n";
    expect(at("a.js", noPattern)).toBeNull();
  });

  it("stays silent mid-line and on plain text", () => {
    const content = "if (ready) { go(); }";
    expect(suggestNextEdit("a.js", content, 5)).toBeNull();
    expect(at("notes.txt", "hello world")).toBeNull();
    expect(at("a.js", "const total = price + tax;")).toBeNull();
  });

  it("is on by default in settings", () => {
    expect(DEFAULT_SETTINGS.nextEdit).toBe(true);
  });
});

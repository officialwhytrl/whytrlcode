import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fileIconSpec, folderIconSpec } from "@/lib/fileIcons";
import { STRINGS } from "@/lib/i18n";

describe("v3.5 file-type icons", () => {
  it("maps common extensions to kinds and labels", () => {
    expect(fileIconSpec("index.html")).toMatchObject({ kind: "html" });
    expect(fileIconSpec("style.css")).toMatchObject({ kind: "css" });
    expect(fileIconSpec("script.js")).toMatchObject({ kind: "js", label: "JS" });
    expect(fileIconSpec("app.tsx")).toMatchObject({ kind: "ts", label: "TSX" });
    expect(fileIconSpec("src/main.py")).toMatchObject({ kind: "python" });
    expect(fileIconSpec("src/main.cpp")).toMatchObject({ kind: "cpp", label: "C++" });
    expect(fileIconSpec("README.md")).toMatchObject({ kind: "markdown" });
    expect(fileIconSpec("data.json")).toMatchObject({ kind: "json" });
    expect(fileIconSpec("logo.png")).toMatchObject({ kind: "image" });
    expect(fileIconSpec("pack.whyext")).toMatchObject({ kind: "archive" });
  });

  it("special filenames win over extensions", () => {
    expect(fileIconSpec("package.json").color).toBe("#b04a4a");
    expect(fileIconSpec(".env")).toMatchObject({ kind: "lock" });
    expect(fileIconSpec(".gitignore")).toMatchObject({ kind: "git" });
    expect(fileIconSpec("tsconfig.json")).toMatchObject({ kind: "ts" });
  });

  it("test files, unknown and extensionless files are safe", () => {
    expect(fileIconSpec("script.test.js")).toMatchObject({ kind: "test" });
    expect(fileIconSpec("util.spec.ts")).toMatchObject({ kind: "test" });
    expect(fileIconSpec("notes.xyz")).toMatchObject({ kind: "file" });
    expect(fileIconSpec("Makefile")).toMatchObject({ kind: "file" });
    expect(fileIconSpec("")).toMatchObject({ kind: "file" });
  });

  it("every spec has a hex accent color; folders differ open/closed", () => {
    for (const p of ["a.js", "b.py", "c.md", "d", "e.png", ".env"]) {
      expect(fileIconSpec(p).color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(folderIconSpec(false).kind).toBe("folder");
    expect(folderIconSpec(true).kind).toBe("folder-open");
  });
});

describe("v3.5 professional chrome", () => {
  it("no emoji icons remain in components", () => {
    const dir = join(process.cwd(), "src/components");
    const emoji =
      /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{2B00}-\u{2BFF}]/u;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".tsx")) continue;
      const src = readFileSync(join(dir, file), "utf8");
      // Extension-contributed icons are user content, rendered as-is;
      // our own chrome must not contain emoji glyphs.
      expect(emoji.test(src), `${file} still contains an emoji icon`).toBe(false);
    }
  });

  it("welcome strings exist in both languages and EN stays pure", () => {
    for (const key of ["newFile", "askAssistant", "start", "recent", "welcomeFoot"] as const) {
      expect(STRINGS.en[key].length).toBeGreaterThan(0);
      expect(STRINGS.bn[key].length).toBeGreaterThan(0);
      expect(/[\u0980-\u09FF]/.test(STRINGS.en[key])).toBe(false);
    }
    expect(STRINGS.en.welcomeFoot).toContain("v3.6.0");
    expect(STRINGS.en.askAssistant).toContain("FIDARAR AI");
    expect(JSON.stringify(STRINGS)).not.toContain("WHYTRL AI");
  });
});

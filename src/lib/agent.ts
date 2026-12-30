import {
  baseName,
  extensionOf,
  languageOf,
  newId,
  parentPath,
  type WorkspaceNode,
} from "./types";
import { checkFile, checkWorkspace } from "./problems";
import { outlineOf } from "./outline";

/**
 * WHYTRL Code v3.0 agent logic (pure, no React, no network).
 *
 * Honesty contract: everything in this file is deterministic local
 * analysis/transformation. It never pretends an AI model ran. Free-form
 * agent edits require a configured AI provider key on the server route;
 * without one, only the real transformations below are offered, and the
 * text returned to the user says so plainly.
 */

export type AgentMode = "ask" | "plan" | "agent";
export type AgentLang = "bn" | "en";

export interface FileProposal {
  path: string;
  kind: "modify" | "create";
  before: string;
  after: string;
  summary: string;
}

export interface Mentions {
  files: string[];
  codebase: boolean;
  cleanPrompt: string;
}

const LOCAL_NOTE: Record<AgentLang, string> = {
  bn: "ℹ️ Local mode: কোনো AI provider key সেট করা নেই, তাই এটি WHYTRL Code-এর built-in বিশ্লেষণ/রূপান্তর — আসল AI উত্তর নয়। .env.local-এ FIDARAR_AI_API_KEY দিলে আসল AI চালু হবে।",
  en: "ℹ️ Local mode: no AI provider key is configured, so this is WHYTRL Code's built-in analysis/transformation — not a real AI answer. Set FIDARAR_AI_API_KEY in .env.local to enable real AI.",
};

const CODE_EXTS = new Set([
  "js", "mjs", "jsx", "ts", "tsx", "py", "cpp", "cc", "cxx", "c", "h", "hpp",
  "css", "html", "htm",
]);

function filesOf(nodes: WorkspaceNode[]): WorkspaceNode[] {
  return nodes.filter((n) => n.type === "file");
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* ------------------------------------------------------------------ */
/* Mentions                                                            */
/* ------------------------------------------------------------------ */

/**
 * Parse @codebase and @path/to/file.ext mentions (also @file:path).
 * Mentions are removed from cleanPrompt; surrounding whitespace is tidied.
 */
export function parseMentions(prompt: string): Mentions {
  const files: string[] = [];
  let codebase = false;
  const mentionRe = /@(?:file:)?([A-Za-z0-9_\-./]+)/g;
  const cleanPrompt = prompt
    .replace(mentionRe, (_match, raw: string) => {
      // Strip sentence punctuation that clung to the path, e.g. "@a.js."
      const token = raw.replace(/[.,;:!?]+$/, "");
      if (!token) return "";
      if (token.toLowerCase() === "codebase") {
        codebase = true;
      } else if (!files.includes(token)) {
        files.push(token);
      }
      return "";
    })
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
  return { files, codebase, cleanPrompt };
}

/* ------------------------------------------------------------------ */
/* Context building                                                    */
/* ------------------------------------------------------------------ */

function keywordsOf(query: string): string[] {
  const stop = new Set([
    "the", "and", "for", "with", "this", "that", "from", "into", "what",
    "how", "why", "can", "you", "please", "file", "files", "code",
  ]);
  return Array.from(
    new Set(
      query
        .toLowerCase()
        .split(/[^a-z0-9_$]+/)
        .filter((w) => w.length >= 3 && !stop.has(w)),
    ),
  );
}

function scoreFile(node: WorkspaceNode, keywords: string[]): number {
  if (!keywords.length) return 0;
  const content = (node.content ?? "").toLowerCase();
  const path = node.path.toLowerCase();
  const symbols = outlineOf(node.path, node.content ?? "")
    .map((s) => s.name.toLowerCase())
    .join(" ");
  let score = 0;
  for (const kw of keywords) {
    if (path.includes(kw)) score += 5;
    if (symbols.includes(kw)) score += 4;
    // Content hits, capped per keyword so one huge file cannot dominate.
    let idx = content.indexOf(kw);
    let hits = 0;
    while (idx !== -1 && hits < 5) {
      hits += 1;
      idx = content.indexOf(kw, idx + kw.length);
    }
    score += hits;
  }
  return score;
}

function excerptOf(node: WorkspaceNode, keywords: string[], maxLines = 40): string {
  const lines = (node.content ?? "").split("\n");
  if (!keywords.length) return lines.slice(0, maxLines).join("\n");
  const picked = new Set<number>();
  lines.forEach((line, i) => {
    const lower = line.toLowerCase();
    if (keywords.some((kw) => lower.includes(kw))) {
      for (let j = Math.max(0, i - 2); j <= Math.min(lines.length - 1, i + 2); j++) {
        picked.add(j);
      }
    }
  });
  if (!picked.size) return lines.slice(0, maxLines).join("\n");
  const sorted = Array.from(picked).sort((a, b) => a - b).slice(0, maxLines);
  const out: string[] = [];
  let prev = -2;
  for (const i of sorted) {
    if (i > prev + 1 && out.length) out.push("…");
    out.push(lines[i]);
    prev = i;
  }
  return out.join("\n");
}

/**
 * Workspace index (every file + its outline symbols) followed by excerpts
 * of the files most relevant to the query (keyword scoring). The result
 * is hard-capped at maxChars characters.
 */
export function buildCodebaseContext(
  nodes: WorkspaceNode[],
  query: string,
  maxChars = 12000,
): string {
  const files = filesOf(nodes);
  const keywords = keywordsOf(parseMentions(query).cleanPrompt || query);
  const indexLines = files.map((f) => {
    const lineCount = (f.content ?? "").split("\n").length;
    const symbols = outlineOf(f.path, f.content ?? "")
      .map((s) => s.name)
      .slice(0, 12);
    const symbolText = symbols.length ? ` — ${symbols.join(", ")}` : "";
    return `- ${f.path} (${languageOf(f.path)}, ${lineCount} lines)${symbolText}`;
  });
  const ranked = files
    .map((f) => ({ node: f, score: scoreFile(f, keywords) }))
    .sort((a, b) => b.score - a.score || a.node.path.localeCompare(b.node.path));

  let out = `Workspace index (${files.length} files):\n${indexLines.join("\n")}`;
  if (ranked.length) {
    out += "\n\nMost relevant excerpts:";
    for (const { node } of ranked.slice(0, 6)) {
      const block = `\n\n### ${node.path}\n\`\`\`${extensionOf(node.path)}\n${excerptOf(node, keywords)}\n\`\`\``;
      if (out.length + block.length > maxChars) break;
      out += block;
    }
  }
  if (out.length > maxChars) {
    const marker = "\n…(context truncated)";
    out = out.slice(0, Math.max(0, maxChars - marker.length)) + marker;
  }
  return out;
}

/** Fenced contents of the mentioned files, capped per file. */
export function contextForFiles(
  nodes: WorkspaceNode[],
  paths: string[],
  maxCharsPerFile = 8000,
): string {
  const byPath = new Map(filesOf(nodes).map((f) => [f.path, f]));
  const blocks = paths.map((path) => {
    const node = byPath.get(path);
    if (!node) return `### ${path}\n(file not found in workspace)`;
    let content = node.content ?? "";
    if (content.length > maxCharsPerFile) {
      content = content.slice(0, maxCharsPerFile) + "\n…(truncated)";
    }
    return `### ${path}\n\`\`\`${extensionOf(path)}\n${content}\n\`\`\``;
  });
  return blocks.join("\n\n");
}

/* ------------------------------------------------------------------ */
/* Plan mode (local)                                                   */
/* ------------------------------------------------------------------ */

export function localAgentPlan(
  prompt: string,
  nodes: WorkspaceNode[],
  lang: AgentLang,
): string {
  const bn = lang === "bn";
  const mentions = parseMentions(prompt);
  const files = filesOf(nodes);
  const byPath = new Map(files.map((f) => [f.path, f]));
  const mentioned = mentions.files.filter((p) => byPath.has(p));
  const targets = mentioned.length
    ? mentioned.map((p) => byPath.get(p)!)
    : mentions.codebase
      ? files
      : files.slice(0, 5);
  const problems = mentions.codebase || !mentioned.length
    ? checkWorkspace(nodes)
    : targets.flatMap((t) => checkFile(t));
  const goal = mentions.cleanPrompt || prompt.trim();

  const steps: string[] = [];
  steps.push(
    bn
      ? `লক্ষ্য পরিষ্কার করো: “${goal}” — কোন ফাইলগুলো বদলাবে তা ঠিক করো (${targets.map((t) => t.path).join(", ") || "কোনো ফাইল নেই"})।`
      : `Clarify the goal: “${goal}” — decide which files change (${targets.map((t) => t.path).join(", ") || "no files yet"}).`,
  );
  const symbolSummary = targets
    .map((t) => {
      const symbols = outlineOf(t.path, t.content ?? "").map((s) => s.name);
      return symbols.length ? `${t.path}: ${symbols.slice(0, 6).join(", ")}` : null;
    })
    .filter(Boolean);
  steps.push(
    bn
      ? `বর্তমান কোড পড়ো${symbolSummary.length ? ` — ${symbolSummary.join("; ")}` : ""}।`
      : `Read the current code${symbolSummary.length ? ` — ${symbolSummary.join("; ")}` : ""}.`,
  );
  steps.push(
    bn
      ? "ছোট ছোট ধাপে পরিবর্তন করো: একবারে একটি ফাইল, প্রতিবার diff দেখে নিশ্চিত হও।"
      : "Make the change in small steps: one file at a time, reviewing the diff each time.",
  );
  if (problems.length) {
    const list = problems
      .slice(0, 5)
      .map((p) => `${p.path}:${p.line} [${p.severity}] ${p.message}`)
      .join("; ");
    steps.push(
      bn
        ? `আগে থেকে থাকা ${problems.length}টি সমস্যা খেয়াল করো: ${list}${problems.length > 5 ? " …" : ""}`
        : `Note the ${problems.length} existing problem(s): ${list}${problems.length > 5 ? " …" : ""}`,
    );
  } else {
    steps.push(
      bn
        ? "Problems panel-এ কোনো সমস্যা নেই — পরিবর্তনের পর আবার পরীক্ষা করো।"
        : "No problems in the Problems panel — re-check after the change.",
    );
  }
  steps.push(
    bn
      ? "যাচাই করো: JS হলে Run দিয়ে চালাও, HTML হলে preview দেখো, তারপর snapshot নাও যাতে ফিরে যাওয়া যায়।"
      : "Verify: run JS with Run, preview HTML, then take a snapshot so you can roll back.",
  );

  const head = bn
    ? "পরিকল্পনা (local বিশ্লেষণ থেকে তৈরি):"
    : "Plan (built from local analysis):";
  return [LOCAL_NOTE[lang], "", head, ...steps.map((s, i) => `${i + 1}. ${s}`)].join("\n");
}

/* ------------------------------------------------------------------ */
/* Agent mode (local proposals)                                        */
/* ------------------------------------------------------------------ */

function resolveTargets(
  nodes: WorkspaceNode[],
  mentions: Mentions,
  activePath: string | null,
  codeOnly: boolean,
): WorkspaceNode[] {
  const files = filesOf(nodes);
  const byPath = new Map(files.map((f) => [f.path, f]));
  const mentioned = mentions.files
    .map((p) => byPath.get(p))
    .filter((n): n is WorkspaceNode => Boolean(n));
  if (mentioned.length) return mentioned;
  if (mentions.codebase) {
    return codeOnly ? files.filter((f) => CODE_EXTS.has(extensionOf(f.path))) : files;
  }
  if (activePath && byPath.has(activePath)) return [byPath.get(activePath)!];
  return [];
}

function docHeader(node: WorkspaceNode): string | null {
  const ext = extensionOf(node.path);
  const lang = languageOf(node.path);
  const symbols = outlineOf(node.path, node.content ?? "");
  const symbolLines = symbols.map((s) => `- ${s.name} (line ${s.line})`);
  if (ext === "py") {
    return `"""\n${node.path} — ${lang}\n${symbolLines.join("\n")}\n"""\n\n`;
  }
  if (ext === "html" || ext === "htm") {
    return `<!--\n  ${node.path} — ${lang}\n${symbolLines.map((l) => `  ${l}`).join("\n")}\n-->\n`;
  }
  if (ext === "css") {
    return `/*\n * ${node.path} — ${lang}\n${symbolLines.map((l) => ` * ${l}`).join("\n")}\n */\n\n`;
  }
  if (CODE_EXTS.has(ext)) {
    return `/**\n * ${node.path} — ${lang}\n${symbolLines.map((l) => ` * ${l}`).join("\n")}\n */\n\n`;
  }
  return null; // e.g. JSON/Markdown: no safe comment syntax to prepend here.
}

export function formatContent(content: string): string {
  return content
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{4,}/g, "\n\n\n") // at most two consecutive blank lines
    .replace(/\n*$/, "\n");
}

function templateFor(path: string, description: string): string {
  const ext = extensionOf(path);
  const name = baseName(path);
  const note = description ? ` ${description}` : "";
  switch (ext) {
    case "py":
      return `# ${name} —${note}\n\n\ndef main():\n    print("Hello from WHYTRL Code")\n\n\nif __name__ == "__main__":\n    main()\n`;
    case "cpp":
    case "cc":
    case "cxx":
      return `// ${name} —${note}\n#include <iostream>\n\nint main() {\n    std::cout << "Hello from WHYTRL Code" << std::endl;\n    return 0;\n}\n`;
    case "html":
    case "htm":
      return `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>${name}</title>\n</head>\n<body>\n  <!--${note} -->\n  <h1>Heading</h1>\n</body>\n</html>\n`;
    case "css":
      return `/* ${name} —${note} */\n.container {\n  display: flex;\n  gap: 1rem;\n}\n`;
    case "md":
      return `# ${name.replace(/\.md$/i, "")}\n\n${description || "TODO: write documentation."}\n`;
    case "json":
      return "{\n}\n";
    case "ts":
    case "tsx":
      return `// ${name} —${note}\nfunction main(): void {\n  console.log("Hello from WHYTRL Code");\n}\n\nmain();\n`;
    case "js":
    case "mjs":
    case "jsx":
      return `// ${name} —${note}\nfunction main() {\n  console.log("Hello from WHYTRL Code");\n}\n\nmain();\n`;
    default:
      return `${description || name}\n`;
  }
}

function parseRename(text: string): { from: string; to: string } | null {
  const patterns = [
    /\brename\s+([A-Za-z_$][\w$]*)\s+(?:to|as)\s+([A-Za-z_$][\w$]*)/i,
    /([A-Za-z_$][\w$]*)\s*কে\s+([A-Za-z_$][\w$]*)\s*(?:নাম\s*দাও|নামে\s*বদলাও|করো)/,
    /([A-Za-z_$][\w$]*)\s*এর\s*নাম\s+([A-Za-z_$][\w$]*)\s*(?:করো|দাও)/,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m && m[1] !== m[2]) return { from: m[1], to: m[2] };
  }
  return null;
}

function parseCreatePath(text: string): string | null {
  const patterns = [
    /\bcreate\s+(?:a\s+)?(?:new\s+)?file\s+([\w\-./]+)/i,
    /\bnew\s+file\s+([\w\-./]+)/i,
    /\bcreate\s+([\w\-./]+\.[A-Za-z0-9]+)\b/i,
    /নতুন\s*ফাইল\s+([\w\-./]+)/,
    /([\w\-./]+\.[A-Za-z0-9]+)\s*ফাইল\s*(?:তৈরি|বানাও)/,
    /ফাইল\s+([\w\-./]+)\s*(?:তৈরি|বানাও)/,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) return m[1].replace(/^[./]+/, "").replace(/[.,;:!?]+$/, "");
  }
  return null;
}

const SUPPORTED_LOCAL: Record<AgentLang, string> = {
  bn: [
    "Local agent যা করতে পারে:",
    "• ডকুমেন্টেশন/মন্তব্য যোগ — যেমন “@script.js-এ document যোগ করো” বা “@codebase document করো”",
    "• Rename — “rename oldName to newName” (সব ফাইলে)",
    "• নতুন ফাইল — “create file src/util.js”",
    "• Format/clean — “@style.css format করো” (trailing space, অতিরিক্ত ফাঁকা লাইন ঠিক করে)",
    "• Test তৈরি — “@script.js-এর জন্য add tests”",
    "এর বাইরে মুক্তভাবে কোড বদলাতে AI provider key লাগবে (.env.local-এ FIDARAR_AI_API_KEY)।",
  ].join("\n"),
  en: [
    "The local agent can:",
    "• Add documentation/comments — e.g. “document @script.js” or “document @codebase”",
    "• Rename — “rename oldName to newName” (across all files)",
    "• Create a file — “create file src/util.js”",
    "• Format/clean — “format @style.css” (trailing whitespace, excess blank lines)",
    "• Add tests — “add tests for @script.js”",
    "Free-form code edits beyond this need an AI provider key (FIDARAR_AI_API_KEY in .env.local).",
  ].join("\n"),
};

/**
 * Real local transformations only. Unsupported requests return no
 * proposals and an honest explanation — never a pretend AI edit.
 */
export function localAgentProposals(
  prompt: string,
  nodes: WorkspaceNode[],
  activePath: string | null,
  lang: AgentLang,
): { text: string; proposals: FileProposal[] } {
  const bn = lang === "bn";
  const mentions = parseMentions(prompt);
  const text = mentions.cleanPrompt || prompt.trim();
  const lower = text.toLowerCase();
  const files = filesOf(nodes);
  const byPath = new Map(files.map((f) => [f.path, f]));
  const done = (body: string, proposals: FileProposal[]) => ({
    text: [LOCAL_NOTE[lang], "", body].join("\n"),
    proposals: proposals.filter((p) => p.kind === "create" || p.before !== p.after),
  });
  const noTarget = () =>
    done(
      bn
        ? "কোন ফাইলে কাজ করব বুঝতে পারিনি — @ফাইলের-নাম দিয়ে উল্লেখ করো, @codebase লেখো, অথবা একটি ফাইল খুলে রাখো।"
        : "I could not tell which file to work on — mention one with @path, write @codebase, or open a file first.",
      [],
    );

  // 1) Rename (workspace-wide, word-boundary).
  const rename = parseRename(text);
  if (rename) {
    const re = new RegExp(`\\b${escapeRegExp(rename.from)}\\b`, "g");
    const proposals: FileProposal[] = [];
    let total = 0;
    for (const f of files) {
      const before = f.content ?? "";
      const count = (before.match(re) ?? []).length;
      if (!count) continue;
      total += count;
      proposals.push({
        path: f.path,
        kind: "modify",
        before,
        after: before.replace(re, rename.to),
        summary: bn
          ? `${rename.from} → ${rename.to}: ${count}টি জায়গায় বদল`
          : `${rename.from} → ${rename.to}: ${count} occurrence(s)`,
      });
    }
    if (!proposals.length) {
      return done(
        bn
          ? `“${rename.from}” নামটি কোনো ফাইলে পাওয়া যায়নি, তাই কোনো পরিবর্তন প্রস্তাব করছি না।`
          : `“${rename.from}” was not found in any file, so I am not proposing any change.`,
        [],
      );
    }
    return done(
      bn
        ? `${proposals.length}টি ফাইলে মোট ${total}টি জায়গায় ${rename.from} → ${rename.to} rename-এর প্রস্তাব দিলাম। Diff দেখে Apply করো।`
        : `Proposed renaming ${rename.from} → ${rename.to} in ${total} place(s) across ${proposals.length} file(s). Review the diff, then Apply.`,
      proposals,
    );
  }

  // 2) Add tests.
  if (/\b(add|create|write|generate)\s+(unit\s+)?tests?\b/i.test(text) || /টেস্ট/.test(text)) {
    const targets = resolveTargets(nodes, mentions, activePath, true);
    const target =
      targets.find((t) => ["js", "mjs", "ts"].includes(extensionOf(t.path))) ?? targets[0];
    if (!target) return noTarget();
    const dir = parentPath(target.path);
    const base = baseName(target.path).replace(/\.[^.]+$/, "");
    const testPath = dir ? `${dir}/${base}.test.js` : `${base}.test.js`;
    if (byPath.has(testPath)) {
      return done(
        bn
          ? `${testPath} আগে থেকেই আছে, তাই নতুন করে তৈরি করছি না।`
          : `${testPath} already exists, so I am not creating it again.`,
        [],
      );
    }
    const fnNames = outlineOf(target.path, target.content ?? "")
      .filter((s) => s.kind === "function")
      .map((s) => s.name.replace(/\(\)$/, ""));
    const lines = [
      `// Tests for ${target.path} — generated locally by WHYTRL Code (no AI).`,
      `// Note: ${target.path} must export these functions (module.exports / export) for the require below to work.`,
      `const assert = require("node:assert/strict");`,
    ];
    if (fnNames.length) {
      lines.push(`const { ${fnNames.join(", ")} } = require("./${baseName(target.path)}");`, "");
      for (const fn of fnNames) {
        lines.push(
          `assert.equal(typeof ${fn}, "function", "${fn} should be a function");`,
          `// TODO: add a real case, e.g. assert.equal(${fn}(/* args */), /* expected */);`,
        );
      }
    } else {
      lines.push("", `assert.equal(1 + 1, 2);`, `// TODO: no functions found in ${target.path}; add real cases here.`);
    }
    lines.push("", `console.log("All tests passed: ${testPath}");`, "");
    return done(
      bn
        ? `${target.path}-এর জন্য ${testPath} তৈরির প্রস্তাব দিলাম${fnNames.length ? ` (${fnNames.join(", ")} পাওয়া গেছে)` : ""}।`
        : `Proposed creating ${testPath} for ${target.path}${fnNames.length ? ` (found: ${fnNames.join(", ")})` : ""}.`,
      [{
        path: testPath,
        kind: "create",
        before: "",
        after: lines.join("\n"),
        summary: bn ? `${target.path}-এর জন্য test ফাইল` : `Test file for ${target.path}`,
      }],
    );
  }

  // 3) Create file.
  const createPath = parseCreatePath(text);
  if (createPath) {
    if (byPath.has(createPath)) {
      return done(
        bn
          ? `${createPath} আগে থেকেই আছে, তাই নতুন করে তৈরি করছি না।`
          : `${createPath} already exists, so I am not creating it again.`,
        [],
      );
    }
    return done(
      bn
        ? `${createPath} তৈরির প্রস্তাব দিলাম (${languageOf(createPath)} template দিয়ে)।`
        : `Proposed creating ${createPath} (with a ${languageOf(createPath)} template).`,
      [{
        path: createPath,
        kind: "create",
        before: "",
        after: templateFor(createPath, ""),
        summary: bn ? `নতুন ${languageOf(createPath)} ফাইল` : `New ${languageOf(createPath)} file`,
      }],
    );
  }

  // 4) Document / comments.
  if (/\b(document|documentation|comment|comments|docstring)\b/i.test(text) || /ডকুমেন্ট|মন্তব্য|কমেন্ট/.test(text)) {
    const targets = resolveTargets(nodes, mentions, activePath, true);
    if (!targets.length) return noTarget();
    const proposals: FileProposal[] = [];
    for (const t of targets) {
      const header = docHeader(t);
      if (!header) continue;
      const before = t.content ?? "";
      if (before.startsWith(header) || before.slice(0, 300).includes(`${t.path} —`)) continue;
      proposals.push({
        path: t.path,
        kind: "modify",
        before,
        after: header + before,
        summary: bn ? "ডকুমেন্টেশন header যোগ" : "Add documentation header",
      });
    }
    if (!proposals.length) {
      return done(
        bn
          ? "লক্ষ্য ফাইলগুলোতে ইতিমধ্যে header আছে, অথবা সেগুলোতে comment বসানো যায় না — কোনো পরিবর্তন প্রস্তাব করছি না।"
          : "The target files already have a header, or cannot take a comment header — no change proposed.",
        [],
      );
    }
    return done(
      bn
        ? `${proposals.length}টি ফাইলে ডকুমেন্টেশন header যোগের প্রস্তাব দিলাম।`
        : `Proposed adding a documentation header to ${proposals.length} file(s).`,
      proposals,
    );
  }

  // 5) Format / clean.
  if (/\b(format|clean|tidy|prettify)\b/i.test(lower) || /ফরম্যাট|পরিষ্কার/.test(text)) {
    const targets = resolveTargets(nodes, mentions, activePath, false);
    if (!targets.length) return noTarget();
    const proposals = targets
      .map((t) => ({
        path: t.path,
        kind: "modify" as const,
        before: t.content ?? "",
        after: formatContent(t.content ?? ""),
        summary: bn
          ? "Trailing space ও অতিরিক্ত ফাঁকা লাইন ঠিক করা, শেষে newline"
          : "Trim trailing whitespace, collapse excess blank lines, final newline",
      }))
      .filter((p) => p.before !== p.after);
    if (!proposals.length) {
      return done(
        bn
          ? "লক্ষ্য ফাইলগুলো ইতিমধ্যে পরিষ্কার — কোনো পরিবর্তন দরকার নেই।"
          : "The target files are already clean — no change needed.",
        [],
      );
    }
    return done(
      bn
        ? `${proposals.length}টি ফাইল format/clean করার প্রস্তাব দিলাম।`
        : `Proposed formatting/cleaning ${proposals.length} file(s).`,
      proposals,
    );
  }

  // Unsupported: honest list, no pretend edit.
  return done(
    (bn
      ? "এই কাজটি local mode-এ করতে পারছি না, তাই কোনো পরিবর্তন প্রস্তাব করছি না।\n\n"
      : "I cannot do that in local mode, so I am not proposing any change.\n\n") +
      SUPPORTED_LOCAL[lang],
    [],
  );
}

/**
 * Apply only the selected proposals. Creates ancestor folders as needed
 * and preserves existing node ids.
 */
export function applyProposals(
  nodes: WorkspaceNode[],
  proposals: FileProposal[],
  selectedPaths: string[],
): WorkspaceNode[] {
  const selected = new Set(selectedPaths);
  const out = nodes.map((n) => ({ ...n }));
  const byPath = new Map(out.map((n) => [n.path, n]));

  for (const proposal of proposals) {
    if (!selected.has(proposal.path)) continue;
    // Ensure ancestor folders exist for creates (and stray modifies).
    const parts = proposal.path.split("/").slice(0, -1);
    let prefix = "";
    for (const part of parts) {
      prefix = prefix ? `${prefix}/${part}` : part;
      if (!byPath.has(prefix)) {
        const folder: WorkspaceNode = { id: newId("folder"), path: prefix, type: "folder" };
        out.push(folder);
        byPath.set(prefix, folder);
      }
    }
    const existing = byPath.get(proposal.path);
    if (existing) {
      existing.type = "file";
      existing.content = proposal.after;
    } else {
      const file: WorkspaceNode = {
        id: newId("file"),
        path: proposal.path,
        type: "file",
        content: proposal.after,
      };
      out.push(file);
      byPath.set(proposal.path, file);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Inline edit (local)                                                 */
/* ------------------------------------------------------------------ */

function commentPrefix(ext: string): string {
  return ext === "py" ? "# " : "// ";
}

function describeLine(line: string, bn: boolean): string {
  const trimmed = line.trim();
  let m: RegExpExecArray | null;
  if ((m = /\bfunction\s+(\w+)/.exec(trimmed)) || (m = /^\s*def\s+(\w+)/.exec(trimmed))) {
    return bn ? `Function: ${m[1]}` : `Function: ${m[1]}`;
  }
  if ((m = /\bclass\s+(\w+)/.exec(trimmed))) return `Class: ${m[1]}`;
  if (/^return\b/.test(trimmed)) return bn ? "মান ফেরত দাও" : "Return a value";
  if ((m = /\b(?:const|let|var)\s+(\w+)/.exec(trimmed))) {
    return bn ? `${m[1]} ঘোষণা` : `Declare ${m[1]}`;
  }
  if (/^\s*(if|elif)\b/.test(trimmed)) return bn ? "শর্ত পরীক্ষা" : "Condition check";
  if (/^\s*(for|while)\b/.test(trimmed)) return bn ? "Loop" : "Loop";
  if (/console\.log|print\s*\(/.test(trimmed)) return bn ? "Output দেখাও" : "Print output";
  return trimmed.length > 60 ? `${trimmed.slice(0, 57)}…` : trimmed;
}

const INLINE_SUPPORTED: Record<AgentLang, string> = {
  bn: "Local inline edit যা পারে: comment out, uncomment, উপরে comment যোগ, try/catch-এ wrap (JS), var → const/let, console.log debug যোগ, rename X to Y, format/clean, uppercase/lowercase। এর বাইরে AI provider key লাগবে (.env.local-এ FIDARAR_AI_API_KEY)।",
  en: "Local inline edit can: comment out, uncomment, add comments above lines, wrap in try/catch (JS), var → const/let, add console.log debugging, rename X to Y, format/clean, uppercase/lowercase. Anything beyond this needs an AI provider key (FIDARAR_AI_API_KEY in .env.local).",
};

/**
 * Real local inline transforms only. On an unsupported request the
 * selection is returned unchanged with an honest explanation.
 */
export function inlineEditLocal(
  selection: string,
  prompt: string,
  path: string,
  lang: AgentLang,
): { text: string; code: string } {
  const bn = lang === "bn";
  const ext = extensionOf(path);
  const lower = prompt.toLowerCase();
  const done = (body: string, code: string) => ({
    text: [LOCAL_NOTE[lang], "", body].join("\n"),
    code,
  });

  const rename = parseRename(prompt);
  if (rename) {
    const re = new RegExp(`\\b${escapeRegExp(rename.from)}\\b`, "g");
    if (!re.test(selection)) {
      return done(
        bn
          ? `“${rename.from}” selection-এ নেই — কোনো পরিবর্তন করিনি।`
          : `“${rename.from}” is not in the selection — no change made.`,
        selection,
      );
    }
    return done(
      bn ? `Selection-এ ${rename.from} → ${rename.to} rename করলাম।` : `Renamed ${rename.from} → ${rename.to} in the selection.`,
      selection.replace(re, rename.to),
    );
  }

  if (/\buncomment\b/.test(lower) || /আনকমেন্ট/.test(prompt)) {
    const code = selection
      .split("\n")
      .map((l) => l.replace(/^(\s*)(?:\/\/|#)\s?/, "$1"))
      .join("\n");
    return done(bn ? "Comment সরিয়ে দিলাম।" : "Removed the comment markers.", code);
  }

  if (/comment\s*out|কমেন্ট\s*আউট/.test(lower) || /কমেন্ট আউট/.test(prompt)) {
    const prefix = commentPrefix(ext);
    const code = selection
      .split("\n")
      .map((l) => (l.trim() ? prefix + l : l))
      .join("\n");
    return done(bn ? "Selection comment out করলাম।" : "Commented out the selection.", code);
  }

  if (/try\s*\/?\s*catch|try\/except|error handling|এরর হ্যান্ডলিং/.test(lower) || /এরর/.test(prompt)) {
    const indented = selection
      .split("\n")
      .map((l) => (l.trim() ? `  ${l}` : l))
      .join("\n");
    const code =
      ext === "py"
        ? `try:\n${selection.split("\n").map((l) => (l.trim() ? `    ${l}` : l)).join("\n")}\nexcept Exception as error:\n    print(error)`
        : `try {\n${indented}\n} catch (error) {\n  console.error(error);\n}`;
    return done(
      bn ? "Selection try/catch-এ wrap করলাম।" : "Wrapped the selection in try/catch.",
      code,
    );
  }

  if (/\bvar\b/.test(lower) && /(const|let|modern|convert|বদল)/.test(lower)) {
    const replacement = /\blet\b/.test(lower) && !/\bconst\b/.test(lower) ? "let" : "const";
    const code = selection.replace(/\bvar\b/g, replacement);
    return done(
      code === selection
        ? bn
          ? "Selection-এ কোনো var নেই — কোনো পরিবর্তন করিনি।"
          : "No var in the selection — no change made."
        : bn
          ? `var → ${replacement} বদলে দিলাম।`
          : `Converted var → ${replacement}.`,
      code,
    );
  }

  if (/console\.log|debug|ডিবাগ/.test(lower) || /ডিবাগ/.test(prompt)) {
    const vars = Array.from(
      new Set(
        Array.from(selection.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)).map(
          (m) => m[1],
        ),
      ),
    );
    const logLine =
      ext === "py"
        ? vars.length
          ? `print("debug:", ${vars.join(", ")})`
          : `print("debug")`
        : vars.length
          ? `console.log("debug:", { ${vars.join(", ")} });`
          : `console.log("debug");`;
    return done(
      bn ? "Debug log যোগ করলাম।" : "Added a debug log line.",
      `${selection.replace(/\n*$/, "")}\n${logLine}`,
    );
  }

  if (/\b(comment|comments|document)\b/.test(lower) || /মন্তব্য|কমেন্ট|ডকুমেন্ট/.test(prompt)) {
    const prefix = commentPrefix(ext);
    const code = selection
      .split("\n")
      .map((l) => {
        if (!l.trim() || l.trim().startsWith("//") || l.trim().startsWith("#")) return l;
        const indent = /^\s*/.exec(l)?.[0] ?? "";
        return `${indent}${prefix}${describeLine(l, bn)}\n${l}`;
      })
      .join("\n");
    return done(
      bn ? "প্রতিটি লাইনের উপরে comment যোগ করলাম।" : "Added a comment above each line.",
      code,
    );
  }

  if (/\b(format|clean|tidy)\b/.test(lower) || /ফরম্যাট|পরিষ্কার/.test(prompt)) {
    const code = selection
      .split("\n")
      .map((l) => l.replace(/[ \t]+$/, ""))
      .join("\n")
      .replace(/\n{4,}/g, "\n\n\n");
    return done(bn ? "Selection format/clean করলাম।" : "Formatted/cleaned the selection.", code);
  }

  if (/\buppercase\b/.test(lower) || /বড় হাতের/.test(prompt)) {
    return done(bn ? "সব বড় হাতের অক্ষর করলাম।" : "Converted to uppercase.", selection.toUpperCase());
  }
  if (/\blowercase\b/.test(lower) || /ছোট হাতের/.test(prompt)) {
    return done(bn ? "সব ছোট হাতের অক্ষর করলাম।" : "Converted to lowercase.", selection.toLowerCase());
  }

  return done(
    (bn
      ? "এই inline edit local mode-এ করতে পারছি না — selection অপরিবর্তিত রাখলাম।\n"
      : "I cannot do that inline edit in local mode — the selection is unchanged.\n") +
      INLINE_SUPPORTED[lang],
    selection,
  );
}

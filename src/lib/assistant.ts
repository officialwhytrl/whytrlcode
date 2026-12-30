import { extensionOf, languageOf } from "./types";
import { checkFile } from "./problems";
import { outlineOf } from "./outline";

export type AssistantAction = "explain" | "fix" | "complete" | "document" | "generate";
export type AssistantLang = "bn" | "en";

export interface AssistantRequest {
  action: AssistantAction;
  lang: AssistantLang;
  path: string;
  code: string;
  prompt?: string;
}

export interface AssistantResult {
  /** "ai" only when a real provider answered; "local" for built-in heuristics. */
  mode: "ai" | "local";
  text: string;
  /** Code the user can insert/append/replace with, when relevant. */
  code?: string;
}

const T = {
  bn: {
    localNote:
      "ℹ️ Local mode: কোনো AI provider key সেট করা নেই, তাই এটি WHYTRL Code-এর built-in বিশ্লেষণ — আসল AI উত্তর নয়। .env.local-এ FIDARAR_AI_API_KEY দিলে আসল AI চালু হবে।",
    explainHead: (lang: string, lines: number) =>
      `এটি একটি ${lang} ফাইল, মোট ${lines} লাইন।`,
    symbols: "ভেতরে যা যা আছে:",
    noSymbols: "কোনো function/class পাওয়া যায়নি।",
    problems: "সমস্যা পাওয়া গেছে:",
    noProblems: "কোনো সমস্যা পাওয়া যায়নি।",
    fixHead: "পরীক্ষা করে যা পেলাম:",
    completeHead: "পরের অংশ হিসেবে এই কোডটি যোগ করতে পারো (local suggestion):",
    documentHead: "ডকুমেন্টেশন হিসেবে এই মন্তব্যটি ফাইলের উপরে বসাতে পারো:",
    generateHead: "তোমার বর্ণনা থেকে একটি শুরু করার মতো কাঠামো বানালাম (local template):",
  },
  en: {
    localNote:
      "ℹ️ Local mode: no AI provider key is configured, so this is WHYTRL Code's built-in analysis — not a real AI answer. Set FIDARAR_AI_API_KEY in .env.local to enable real AI.",
    explainHead: (lang: string, lines: number) =>
      `This is a ${lang} file with ${lines} lines.`,
    symbols: "It contains:",
    noSymbols: "No functions or classes found.",
    problems: "Problems found:",
    noProblems: "No problems found.",
    fixHead: "Checks found:",
    completeHead: "You can append this continuation (local suggestion):",
    documentHead: "You can place this documentation comment at the top of the file:",
    generateHead: "Here is a starter structure from your description (local template):",
  },
} as const;

/**
 * Honest local assistant: static analysis + templates, clearly labeled.
 * It never pretends to be an AI model. A real provider is used only via
 * the /api/assistant server route when FIDARAR_AI_API_KEY is configured.
 */
export function localAssistant(req: AssistantRequest): AssistantResult {
  const t = T[req.lang];
  const lang = languageOf(req.path);
  const ext = extensionOf(req.path);
  const lines = req.code.split("\n").length;
  const symbols = outlineOf(req.path, req.code);
  const problems = checkFile({ id: "tmp", path: req.path, type: "file", content: req.code });

  switch (req.action) {
    case "explain": {
      const symbolText = symbols.length
        ? `${t.symbols}\n${symbols.map((s) => `• ${s.name} (line ${s.line})`).join("\n")}`
        : t.noSymbols;
      const imports = req.code
        .split("\n")
        .filter((l) => /^\s*(import|from|#include|using)\b/.test(l))
        .slice(0, 8);
      return {
        mode: "local",
        text: [t.localNote, "", t.explainHead(lang, lines), symbolText, ...(imports.length ? ["", imports.join("\n")] : [])].join("\n"),
      };
    }
    case "fix": {
      const body = problems.length
        ? `${t.problems}\n${problems.map((p) => `• Line ${p.line}: [${p.severity}] ${p.message}`).join("\n")}`
        : t.noProblems;
      // Offer a cleaned copy: trailing whitespace removed, final newline ensured.
      const cleaned = req.code
        .split("\n")
        .map((l) => l.replace(/[ \t]+$/, ""))
        .join("\n")
        .replace(/\n*$/, "\n");
      return {
        mode: "local",
        text: [t.localNote, "", t.fixHead, body].join("\n"),
        code: cleaned !== req.code ? cleaned : undefined,
      };
    }
    case "complete": {
      const code = completionTemplate(ext);
      return { mode: "local", text: [t.localNote, "", t.completeHead].join("\n"), code };
    }
    case "document": {
      const symbolList = symbols.map((s) => ` * - ${s.name} (line ${s.line})`).join("\n");
      const code =
        ext === "py"
          ? `"""\n${req.path} — ${lang}\n${symbols.map((s) => `- ${s.name} (line ${s.line})`).join("\n")}\n"""\n`
          : `/**\n * ${req.path} — ${lang}\n${symbolList}\n */\n`;
      return { mode: "local", text: [t.localNote, "", t.documentHead].join("\n"), code };
    }
    case "generate": {
      const code = generateTemplate(ext, req.prompt ?? "");
      return { mode: "local", text: [t.localNote, "", t.generateHead].join("\n"), code };
    }
  }
}

function completionTemplate(ext: string): string {
  switch (ext) {
    case "py":
      return "\n\ndef main():\n    pass\n\n\nif __name__ == \"__main__\":\n    main()\n";
    case "cpp":
    case "cc":
      return "\n// TODO: continue here\n";
    case "html":
      return "\n<!-- TODO: continue here -->\n";
    case "css":
      return "\n/* TODO: continue here */\n";
    default:
      return "\n// TODO: continue here\n";
  }
}

function generateTemplate(ext: string, prompt: string): string {
  const note = prompt ? ` ${prompt}` : "";
  switch (ext) {
    case "py":
      return `# Generated starter:${note}\n\n\ndef main():\n    print("Hello from WHYTRL Code")\n\n\nif __name__ == "__main__":\n    main()\n`;
    case "cpp":
    case "cc":
      return `// Generated starter:${note}\n#include <iostream>\n\nint main() {\n    std::cout << "Hello from WHYTRL Code" << std::endl;\n    return 0;\n}\n`;
    case "html":
      return `<!-- Generated starter:${note} -->\n<section>\n  <h2>Heading</h2>\n  <p>Content</p>\n</section>\n`;
    case "css":
      return `/* Generated starter:${note} */\n.container {\n  display: flex;\n  gap: 1rem;\n}\n`;
    default:
      return `// Generated starter:${note}\nfunction main() {\n  console.log("Hello from WHYTRL Code");\n}\n\nmain();\n`;
  }
}

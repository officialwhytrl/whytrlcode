"use client";

import { useMemo, useState } from "react";
import { Icon } from "./icons";
import {
  localAssistant,
  type AssistantAction,
  type AssistantLang,
} from "@/lib/assistant";
import {
  buildCodebaseContext,
  contextForFiles,
  inlineEditLocal,
  localAgentPlan,
  localAgentProposals,
  parseMentions,
  type AgentMode,
  type FileProposal,
} from "@/lib/agent";
import { diffLines } from "@/lib/diff";
import { outlineOf } from "@/lib/outline";
import type { WorkspaceNode } from "@/lib/types";

interface Props {
  nodes: WorkspaceNode[];
  activeNode: WorkspaceNode | null;
  onApplyCode: (code: string, mode: "insert" | "append" | "replace") => void;
  onApplyProposals: (proposals: FileProposal[]) => void;
}

interface AssistantResponse {
  mode: "ai" | "local";
  text: string;
  code?: string;
  proposals?: FileProposal[];
}

const ACTIONS: { id: AssistantAction; en: string; bn: string }[] = [
  { id: "explain", en: "Explain", bn: "ব্যাখ্যা" },
  { id: "fix", en: "Fix", bn: "ঠিক করো" },
  { id: "complete", en: "Complete", bn: "সম্পূর্ণ করো" },
  { id: "document", en: "Document", bn: "ডকুমেন্ট" },
  { id: "generate", en: "Generate", bn: "তৈরি করো" },
];

const MODES: { id: AgentMode; en: string; bn: string }[] = [
  { id: "ask", en: "Ask", bn: "জিজ্ঞাসা" },
  { id: "plan", en: "Plan", bn: "পরিকল্পনা" },
  { id: "agent", en: "Agent", bn: "এজেন্ট" },
];

function modeBadge(mode: "ai" | "local", lang: AssistantLang): string {
  if (mode === "ai") return "AI provider";
  return lang === "bn"
    ? "Local mode (AI key সেট করা নেই — আসল AI নয়)"
    : "Local mode (no AI key configured — not a real AI)";
}

function DiffView({ before, after }: { before: string; after: string }) {
  const lines = diffLines(before, after);
  const shown = lines.slice(0, 200);
  return (
    <div
      className="scroll"
      style={{
        background: "var(--bg)", border: "1px solid var(--border)",
        borderRadius: 10, padding: ".6rem .7rem", maxHeight: 260,
        fontFamily: "monospace", fontSize: 12, lineHeight: 1.5,
        whiteSpace: "pre-wrap", wordBreak: "break-word",
      }}
    >
      {shown.map((line, i) => (
        <div
          key={i}
          className={line.type === "added" ? "diff-add" : line.type === "removed" ? "diff-del" : "muted"}
        >
          {line.type === "added" ? "+ " : line.type === "removed" ? "- " : "  "}
          {line.text || " "}
        </div>
      ))}
      {lines.length > shown.length && (
        <div className="muted">…({lines.length - shown.length} more lines)</div>
      )}
    </div>
  );
}

export default function AssistantPanel({ nodes, activeNode, onApplyCode, onApplyProposals }: Props) {
  const [lang, setLang] = useState<AssistantLang>("bn");
  const [mode, setMode] = useState<AgentMode>("ask");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AssistantResponse | null>(null);
  const [proposals, setProposals] = useState<FileProposal[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const bn = lang === "bn";

  const files = useMemo(() => nodes.filter((n) => n.type === "file"), [nodes]);

  // @ mention picker: a trailing "@partial" token at the end of the prompt.
  const mentionPartial = /(?:^|\s)@([\w\-./:]*)$/.exec(prompt)?.[1] ?? null;
  const mentionOptions = useMemo(() => {
    if (mentionPartial === null) return [];
    const q = mentionPartial.toLowerCase().replace(/^file:/, "");
    const options = ["codebase", ...files.map((f) => f.path)];
    return options.filter((o) => o.toLowerCase().includes(q)).slice(0, 8);
  }, [mentionPartial, files]);

  const insertMention = (option: string) => {
    setPrompt((prev) => prev.replace(/@[\w\-./:]*$/, `@${option} `));
  };

  const setResultWithProposals = (res: AssistantResponse) => {
    setResult(res);
    const props = res.proposals ?? [];
    setProposals(props);
    setSelected(Object.fromEntries(props.map((p) => [p.path, true])));
  };

  /** Honest local fallback for a free-form Ask question. */
  const localAsk = (question: string): AssistantResponse => {
    const mentions = parseMentions(question);
    const note = bn
      ? "Local mode: কোনো AI provider key সেট করা নেই, তাই এটি built-in বিশ্লেষণ — আসল AI উত্তর নয়। .env.local-এ FIDARAR_AI_API_KEY দিলে আসল AI চালু হবে।"
      : "Local mode: no AI provider key is configured, so this is built-in analysis — not a real AI answer. Set FIDARAR_AI_API_KEY in .env.local to enable real AI.";
    if (mentions.codebase || mentions.files.length) {
      const targets = mentions.codebase
        ? files
        : files.filter((f) => mentions.files.includes(f.path));
      const summary = targets.map((f) => {
        const symbols = outlineOf(f.path, f.content ?? "").map((s) => s.name);
        return `• ${f.path}${symbols.length ? ` — ${symbols.join(", ")}` : ""}`;
      });
      return {
        mode: "local",
        text: [
          note, "",
          bn
            ? "Local mode-এ মুক্ত প্রশ্নের AI উত্তর দিতে পারি না, তবে workspace-এর এই তথ্য দিতে পারি:"
            : "Local mode cannot answer free-form questions like an AI, but here is what the workspace contains:",
          ...summary,
        ].join("\n"),
      };
    }
    if (activeNode) {
      const res = localAssistant({
        action: "explain", lang, path: activeNode.path,
        code: activeNode.content ?? "", prompt: question,
      });
      return { mode: "local", text: res.text, code: res.code };
    }
    return {
      mode: "local",
      text: [note, "", bn ? "আগে একটি ফাইল খোলো, অথবা @codebase / @ফাইলের-নাম উল্লেখ করো।" : "Open a file first, or mention @codebase / @path."].join("\n"),
    };
  };

  const run = async (action: AssistantAction | "ask" | "plan" | "agent") => {
    const mentions = parseMentions(prompt);
    const cleanPrompt = mentions.cleanPrompt;
    const context = mentions.codebase
      ? buildCodebaseContext(nodes, prompt)
      : mentions.files.length
        ? contextForFiles(nodes, mentions.files)
        : "";
    const contextFiles = mentions.codebase
      ? files.map((f) => ({ path: f.path, content: (f.content ?? "").slice(0, 8000) }))
      : mentions.files.length
        ? files
            .filter((f) => mentions.files.includes(f.path))
            .map((f) => ({ path: f.path, content: (f.content ?? "").slice(0, 8000) }))
        : activeNode
          ? [{ path: activeNode.path, content: (activeNode.content ?? "").slice(0, 8000) }]
          : [];
    const body = {
      action,
      lang,
      path: activeNode?.path ?? "",
      code: activeNode?.content ?? "",
      prompt: cleanPrompt || prompt.trim() || undefined,
      context,
      files: contextFiles,
    };
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setResultWithProposals((await res.json()) as AssistantResponse);
    } catch {
      // Offline / static hosting / no server route: local logic, honestly labeled.
      if (action === "plan") {
        setResultWithProposals({ mode: "local", text: localAgentPlan(prompt, nodes, lang) });
      } else if (action === "agent") {
        const local = localAgentProposals(prompt, nodes, activeNode?.path ?? null, lang);
        setResultWithProposals({ mode: "local", text: local.text, proposals: local.proposals });
      } else if (action === "ask") {
        setResultWithProposals(localAsk(prompt));
      } else if (activeNode) {
        const local = localAssistant({
          action, lang, path: activeNode.path,
          code: activeNode.content ?? "", prompt: cleanPrompt || undefined,
        });
        setResultWithProposals({ mode: "local", text: local.text, code: local.code });
      } else {
        setResultWithProposals(localAsk(prompt));
      }
    } finally {
      setBusy(false);
    }
  };

  const applySelected = (all: boolean) => {
    const chosen = proposals.filter((p) => all || selected[p.path]);
    if (!chosen.length) return;
    onApplyProposals(chosen);
    const appliedPaths = new Set(chosen.map((p) => p.path));
    setProposals((prev) => prev.filter((p) => !appliedPaths.has(p.path)));
  };

  const promptPlaceholder =
    mode === "agent"
      ? bn
        ? "কী বদলাতে চাও? যেমন: rename greet to hello / @script.js document করো / create file src/util.js"
        : "What should change? e.g. rename greet to hello / document @script.js / create file src/util.js"
      : mode === "plan"
        ? bn
          ? "কীসের পরিকল্পনা চাও? @codebase বা @ফাইলের-নাম ব্যবহার করতে পারো"
          : "What should I plan? You can use @codebase or @path"
        : bn
          ? "প্রশ্ন লেখো, অথবা @codebase / @ফাইলের-নাম উল্লেখ করো"
          : "Ask a question, or mention @codebase / @path";

  return (
    <>
      <h3><span style={{ color: "var(--accent2)", marginRight: ".45rem" }}><Icon name="sparkle" size={15} /></span>FIDARAR AI</h3>
      <div className="pad" style={{ display: "flex", flexDirection: "column", gap: ".6rem" }}>
        <div className="seg" role="group" aria-label="Assistant mode">
          {MODES.map((m) => (
            <button
              key={m.id}
              className={mode === m.id ? "active" : ""}
              onClick={() => setMode(m.id)}
            >
              {bn ? m.bn : m.en}
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label="Assistant language">
          <button className={lang === "en" ? "active" : ""} onClick={() => setLang("en")}>EN</button>
          <button className={lang === "bn" ? "active" : ""} onClick={() => setLang("bn")}>বাংলা</button>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          {activeNode
            ? `${bn ? "বর্তমান ফাইল" : "Current file"}: ${activeNode.path}`
            : bn
              ? "কোনো ফাইল খোলা নেই — @codebase বা @ফাইলের-নাম ব্যবহার করো।"
              : "No file open — use @codebase or @path."}
        </p>
        <textarea
          className="field"
          rows={3}
          placeholder={promptPlaceholder}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
        {mentionOptions.length > 0 && (
          <div
            style={{
              border: "1px solid var(--border)", borderRadius: 10,
              overflow: "hidden", display: "flex", flexDirection: "column",
            }}
          >
            {mentionOptions.map((option) => (
              <button
                key={option}
                className="result-row"
                style={{ textAlign: "left", background: "transparent", border: 0, cursor: "pointer", color: "inherit" }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertMention(option);
                }}
              >
                @{option}
                {option === "codebase" && (
                  <code>{bn ? "পুরো workspace" : "the whole workspace"}</code>
                )}
              </button>
            ))}
          </div>
        )}
        {mode === "ask" && (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", gap: ".35rem" }}>
              {ACTIONS.map((a) => (
                <button
                  key={a.id}
                  className="btn small"
                  disabled={!activeNode || busy}
                  onClick={() => run(a.id)}
                >
                  {bn ? a.bn : a.en}
                </button>
              ))}
              <button
                className="btn small primary"
                disabled={busy || !prompt.trim()}
                onClick={() => run("ask")}
              >
                {bn ? "জিজ্ঞাসা করো" : "Ask"}
              </button>
            </div>
          </>
        )}
        {mode === "plan" && (
          <div className="row">
            <button
              className="btn small primary"
              disabled={busy || !prompt.trim()}
              onClick={() => run("plan")}
            >
              {bn ? "পরিকল্পনা বানাও" : "Make a plan"}
            </button>
          </div>
        )}
        {mode === "agent" && (
          <div className="row">
            <button
              className="btn small primary"
              disabled={busy || !prompt.trim()}
              onClick={() => run("agent")}
            >
              {bn ? "পরিবর্তন প্রস্তাব করো" : "Propose changes"}
            </button>
          </div>
        )}
        {busy && (<p className="muted"><Icon name="spinner" size={14} className="spinner-icon" /> {bn ? "ভাবছি…" : "Thinking…"}</p>)}
        {result && (
          <div style={{ display: "flex", flexDirection: "column", gap: ".5rem" }}>
            <p style={{ margin: 0 }}><span className="badge-pill"><Icon name={result.mode === "ai" ? "sparkle" : "info"} size={12} /> {modeBadge(result.mode, lang)}</span></p>
            <div className="assistant-out">{result.text}</div>
            {result.code && (
              <>
                <pre
                  style={{
                    background: "var(--bg)", border: "1px solid var(--border)",
                    borderRadius: 10, padding: ".7rem", overflow: "auto",
                    fontSize: 12.5, whiteSpace: "pre-wrap", margin: 0,
                  }}
                >
                  {result.code}
                </pre>
                <div className="row" style={{ flexWrap: "wrap" }}>
                  <button className="btn small" onClick={() => onApplyCode(result.code!, "insert")}>Insert</button>
                  <button className="btn small" onClick={() => onApplyCode(result.code!, "append")}>Append</button>
                  <button className="btn small" onClick={() => onApplyCode(result.code!, "replace")}>Replace file</button>
                </div>
              </>
            )}
            {proposals.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: ".6rem" }}>
                <p className="muted" style={{ margin: 0 }}>
                  {bn
                    ? `${proposals.length}টি ফাইলে পরিবর্তনের প্রস্তাব — diff দেখে বেছে Apply করো:`
                    : `${proposals.length} proposed file change(s) — review the diff, choose, then Apply:`}
                </p>
                {proposals.map((p) => (
                  <div
                    key={p.path}
                    style={{
                      border: "1px solid var(--border)", borderRadius: 10,
                      padding: ".6rem .7rem", display: "flex",
                      flexDirection: "column", gap: ".45rem",
                    }}
                  >
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={Boolean(selected[p.path])}
                        onChange={(e) =>
                          setSelected((prev) => ({ ...prev, [p.path]: e.target.checked }))
                        }
                      />
                      <span>
                        <strong>{p.path}</strong>{" "}
                        <span className={p.kind === "create" ? "ok-t" : "warn-t"}>
                          {p.kind === "create" ? (bn ? "(নতুন ফাইল)" : "(new file)") : (bn ? "(পরিবর্তন)" : "(modify)")}
                        </span>
                      </span>
                    </label>
                    <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>{p.summary}</p>
                    <DiffView before={p.before} after={p.after} />
                  </div>
                ))}
                <div className="row" style={{ flexWrap: "wrap" }}>
                  <button className="btn small primary" onClick={() => applySelected(false)}>
                    {bn ? "বাছাই করা Apply করো" : "Apply selected"}
                  </button>
                  <button className="btn small" onClick={() => applySelected(true)}>
                    {bn ? "সব Apply করো" : "Apply all"}
                  </button>
                  <button className="btn small" onClick={() => setProposals([])}>
                    {bn ? "সব বাতিল" : "Reject all"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export function InlineEditDialog({
  selection,
  path,
  lang,
  onAccept,
  onClose,
}: {
  selection: string;
  path: string;
  lang: "bn" | "en";
  onAccept: (code: string) => void;
  onClose: () => void;
}) {
  const bn = lang === "bn";
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AssistantResponse | null>(null);

  const proposed = result?.code ?? null;
  const unchanged = proposed !== null && proposed === selection;

  const run = async () => {
    if (!prompt.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "inline",
          lang,
          path,
          code: selection,
          prompt: prompt.trim(),
          context: "",
          files: [{ path, content: selection }],
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setResult((await res.json()) as AssistantResponse);
    } catch {
      const local = inlineEditLocal(selection, prompt, path, lang);
      setResult({ mode: "local", text: local.text, code: local.code });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Inline edit">
      <div className="dialog" style={{ display: "flex", flexDirection: "column", gap: ".6rem" }}>
        <h2 style={{ margin: 0 }}>{bn ? "Inline Edit" : "Inline Edit"}</h2>
        <p className="muted" style={{ margin: 0 }}>
          {path} · {selection.split("\n").length} {bn ? "লাইন বাছাই করা" : "line(s) selected"}
        </p>
        <pre>{selection}</pre>
        <input
          className="field"
          autoFocus
          placeholder={
            bn
              ? "কী বদলাতে চাও? যেমন: comment out / try catch-এ wrap / rename greet to hello"
              : "What should change? e.g. comment out / wrap in try catch / rename greet to hello"
          }
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void run();
            if (e.key === "Escape") onClose();
          }}
        />
        <div className="row" style={{ flexWrap: "wrap" }}>
          <button className="btn small primary" disabled={busy || !prompt.trim()} onClick={() => void run()}>
            {busy ? (bn ? "ভাবছি…" : "Thinking…") : bn ? "প্রস্তাব দেখাও" : "Show proposal"}
          </button>
          <button className="btn small" onClick={onClose}>
            {bn ? "বন্ধ করো" : "Close"} <span className="kbd">Esc</span>
          </button>
        </div>
        {result && (
          <div style={{ display: "flex", flexDirection: "column", gap: ".5rem" }}>
            <p style={{ margin: 0 }}><span className="badge-pill"><Icon name={result.mode === "ai" ? "sparkle" : "info"} size={12} /> {modeBadge(result.mode, lang)}</span></p>
            <div className="assistant-out">{result.text}</div>
            {proposed !== null && !unchanged && (
              <DiffView before={selection} after={proposed} />
            )}
            {unchanged && (
              <p className="warn-t" style={{ margin: 0 }}>
                {bn
                  ? "কোনো পরিবর্তন প্রস্তাব করা হয়নি — কোড আগের মতোই আছে।"
                  : "No change was proposed — the code is unchanged."}
              </p>
            )}
            <div className="row" style={{ flexWrap: "wrap" }}>
              <button
                className="btn small primary"
                disabled={proposed === null || unchanged}
                onClick={() => {
                  if (proposed !== null) {
                    onAccept(proposed);
                    onClose();
                  }
                }}
              >
                {bn ? "Accept করো" : "Accept"}
              </button>
              <button className="btn small" onClick={onClose}>
                {bn ? "Reject" : "Reject"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

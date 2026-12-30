"use client";

import { useState } from "react";
import {
  localAssistant,
  type AssistantAction,
  type AssistantLang,
  type AssistantResult,
} from "@/lib/assistant";
import type { WorkspaceNode } from "@/lib/types";

interface Props {
  activeNode: WorkspaceNode | null;
  onApplyCode: (code: string, mode: "insert" | "append" | "replace") => void;
}

const ACTIONS: { id: AssistantAction; en: string; bn: string }[] = [
  { id: "explain", en: "Explain", bn: "ব্যাখ্যা" },
  { id: "fix", en: "Fix", bn: "ঠিক করো" },
  { id: "complete", en: "Complete", bn: "সম্পূর্ণ করো" },
  { id: "document", en: "Document", bn: "ডকুমেন্ট" },
  { id: "generate", en: "Generate", bn: "তৈরি করো" },
];

export default function AssistantPanel({ activeNode, onApplyCode }: Props) {
  const [lang, setLang] = useState<AssistantLang>("bn");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AssistantResult | null>(null);

  const run = async (action: AssistantAction) => {
    if (!activeNode) return;
    setBusy(true);
    const req = {
      action,
      lang,
      path: activeNode.path,
      code: activeNode.content ?? "",
      prompt: prompt.trim() || undefined,
    };
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setResult((await res.json()) as AssistantResult);
    } catch {
      // Offline / static hosting: local heuristics, still honestly labeled.
      setResult(localAssistant(req));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h3>WHYTRL AI Assistant</h3>
      <div className="pad" style={{ display: "flex", flexDirection: "column", gap: ".6rem" }}>
        <div className="seg" role="group" aria-label="Assistant language">
          <button className={lang === "en" ? "active" : ""} onClick={() => setLang("en")}>EN</button>
          <button className={lang === "bn" ? "active" : ""} onClick={() => setLang("bn")}>বাংলা</button>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          {activeNode
            ? `${lang === "bn" ? "বর্তমান ফাইল" : "Current file"}: ${activeNode.path}`
            : lang === "bn"
              ? "আগে একটি ফাইল খোলো।"
              : "Open a file first."}
        </p>
        <input
          className="field"
          placeholder={lang === "bn" ? "কী তৈরি করতে চাও? (Generate-এর জন্য)" : "What should I generate? (for Generate)"}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
        <div style={{ display: "flex", flexWrap: "wrap", gap: ".35rem" }}>
          {ACTIONS.map((a) => (
            <button
              key={a.id}
              className="btn small"
              disabled={!activeNode || busy}
              onClick={() => run(a.id)}
            >
              {lang === "bn" ? a.bn : a.en}
            </button>
          ))}
        </div>
        {busy && <p className="muted">{lang === "bn" ? "ভাবছি…" : "Thinking…"}</p>}
        {result && (
          <div>
            <p className="muted" style={{ margin: "0 0 .4rem" }}>
              {result.mode === "ai"
                ? "🤖 AI provider"
                : lang === "bn"
                  ? "🛠 Local mode (AI key সেট করা নেই)"
                  : "🛠 Local mode (no AI key configured)"}
            </p>
            <div className="assistant-out">{result.text}</div>
            {result.code && (
              <>
                <pre
                  style={{
                    background: "var(--bg)", border: "1px solid var(--border)",
                    borderRadius: 10, padding: ".7rem", overflow: "auto",
                    fontSize: 12.5, whiteSpace: "pre-wrap",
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
          </div>
        )}
      </div>
    </>
  );
}

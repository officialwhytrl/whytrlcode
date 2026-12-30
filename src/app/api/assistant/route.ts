import { NextResponse } from "next/server";
import { localAssistant, type AssistantRequest } from "@/lib/assistant";
import {
  inlineEditLocal,
  localAgentPlan,
  localAgentProposals,
  type FileProposal,
} from "@/lib/agent";
import type { WorkspaceNode } from "@/lib/types";

/**
 * FIDARAR AI endpoint (v3.0: Ask / Plan / Agent / inline edit).
 * FIDARAR AI is WHYTRL's AI product; WHYTRL is the company behind it.
 *
 * Honesty contract:
 * - If FIDARAR_AI_API_KEY is configured (server env only, never exposed to
 *   the browser), requests go to that OpenAI-compatible provider and the
 *   response is labeled mode:"ai".
 * - Otherwise built-in local analysis/transformations answer, labeled
 *   mode:"local". No AI call is made or faked, and agent proposals are
 *   only the real local transformations from lib/agent.ts.
 */

const ACTIONS = [
  "explain", "fix", "complete", "document", "generate",
  "ask", "plan", "agent", "inline",
] as const;
type Action = (typeof ACTIONS)[number];

interface AssistantBody {
  action: Action;
  lang: "bn" | "en";
  path: string;
  code: string;
  prompt?: string;
  /** Extra context text (@codebase / @file excerpts built client-side). */
  context?: string;
  /** Workspace files for plan/agent local transforms + proposal "before". */
  files?: { path: string; content: string }[];
}

function isValid(body: unknown): body is AssistantBody {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Record<string, unknown>;
  const filesOk =
    b.files === undefined ||
    (Array.isArray(b.files) &&
      b.files.length <= 300 &&
      b.files.every(
        (f) =>
          typeof f === "object" && f !== null &&
          typeof (f as Record<string, unknown>).path === "string" &&
          typeof (f as Record<string, unknown>).content === "string" &&
          ((f as Record<string, unknown>).content as string).length <= 200_000,
      ));
  return (
    typeof b.action === "string" &&
    (ACTIONS as readonly string[]).includes(b.action) &&
    (b.lang === "bn" || b.lang === "en") &&
    typeof b.path === "string" &&
    typeof b.code === "string" &&
    b.code.length <= 100_000 &&
    (b.prompt === undefined || (typeof b.prompt === "string" && b.prompt.length <= 4_000)) &&
    (b.context === undefined || (typeof b.context === "string" && b.context.length <= 60_000)) &&
    filesOk
  );
}

function nodesFromFiles(body: AssistantBody): WorkspaceNode[] {
  return (body.files ?? []).map((f, i) => ({
    id: `req-${i}`,
    path: f.path,
    type: "file" as const,
    content: f.content,
  }));
}

function localResponse(body: AssistantBody) {
  const prompt = body.prompt ?? "";
  switch (body.action) {
    case "plan":
      return { mode: "local" as const, text: localAgentPlan(prompt, nodesFromFiles(body), body.lang) };
    case "agent": {
      const r = localAgentProposals(prompt, nodesFromFiles(body), body.path || null, body.lang);
      return { mode: "local" as const, text: r.text, proposals: r.proposals };
    }
    case "inline": {
      const r = inlineEditLocal(body.code, prompt, body.path, body.lang);
      return { mode: "local" as const, text: r.text, code: r.code };
    }
    case "ask":
      return localAssistant({
        action: "explain", lang: body.lang, path: body.path, code: body.code, prompt,
      } satisfies AssistantRequest);
    default:
      return localAssistant({
        action: body.action, lang: body.lang, path: body.path, code: body.code, prompt: body.prompt,
      } satisfies AssistantRequest);
  }
}

function systemPrompt(body: AssistantBody): string {
  const langName = body.lang === "bn" ? "Bangla (বাংলা)" : "English";
  const base = [
    "You are FIDARAR AI, the AI assistant inside WHYTRL Code, a code editor by WHYTRL (Why Technology And Research Labs). FIDARAR AI is WHYTRL's AI product.",
    `Answer in ${langName}. Be concise and practical.`,
  ];
  switch (body.action) {
    case "plan":
      return [...base, "Produce a numbered implementation plan only. Do not write full code."].join(" ");
    case "agent":
      return [
        ...base,
        "You are in Agent mode. Respond with ONLY a JSON object:",
        '{"text":"short summary","proposals":[{"path":"relative/path.ext","kind":"modify"|"create","after":"full new file content","summary":"what changed"}]}',
        "Include full file contents in \"after\" for every file you change or create. No markdown fences.",
      ].join(" ");
    case "inline":
      return [
        ...base,
        "Rewrite the selected code according to the instruction.",
        "Return only the replacement code in a single fenced code block, plus one short sentence before it.",
      ].join(" ");
    case "ask":
      return [...base, "Answer the question about the code/context provided."].join(" ");
    default:
      return [
        ...base,
        `The user asked you to "${body.action}" the file ${body.path}.`,
        "If you provide code the user can insert, put it in a single fenced code block.",
      ].join(" ");
  }
}

function parseAgentJson(text: string, body: AssistantBody): FileProposal[] {
  const beforeByPath = new Map((body.files ?? []).map((f) => [f.path, f.content]));
  try {
    const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const data = JSON.parse(cleaned) as {
      proposals?: { path?: unknown; kind?: unknown; after?: unknown; summary?: unknown }[];
    };
    if (!Array.isArray(data.proposals)) return [];
    return data.proposals
      .filter(
        (p) =>
          typeof p.path === "string" && p.path.length > 0 && !p.path.includes("..") &&
          typeof p.after === "string",
      )
      .slice(0, 20)
      .map((p) => ({
        path: p.path as string,
        kind: p.kind === "create" || !beforeByPath.has(p.path as string) ? "create" as const : "modify" as const,
        before: beforeByPath.get(p.path as string) ?? "",
        after: p.after as string,
        summary: typeof p.summary === "string" ? p.summary : "AI edit",
      }));
  } catch {
    return [];
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!isValid(body)) {
    return NextResponse.json({ error: "Invalid assistant request." }, { status: 400 });
  }

  // Legacy WHYTRL_AI_* names are still read as a fallback so existing
  // deployments keep working; FIDARAR_AI_* is the documented name.
  const apiKey = process.env.FIDARAR_AI_API_KEY || process.env.WHYTRL_AI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(localResponse(body));
  }

  const baseUrl = (process.env.FIDARAR_AI_BASE_URL || process.env.WHYTRL_AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.FIDARAR_AI_MODEL || process.env.WHYTRL_AI_MODEL || "gpt-4o-mini";
  const userContent = [
    body.prompt ? `Instruction: ${body.prompt}` : "",
    body.context ? `Context:\n${body.context}` : "",
    body.code ? `File: ${body.path}\n\n\`\`\`\n${body.code}\n\`\`\`` : "",
  ].filter(Boolean).join("\n\n");

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt(body) },
          { role: "user", content: userContent },
        ],
      }),
    });
    if (!res.ok) {
      const fallback = localResponse(body);
      return NextResponse.json({
        ...fallback,
        text: `AI provider error (HTTP ${res.status}). Showing local result instead.\n\n${fallback.text}`,
      });
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content ?? "";
    if (body.action === "agent") {
      const proposals = parseAgentJson(text, body);
      let summary = text;
      try {
        const parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")) as { text?: unknown };
        if (typeof parsed.text === "string") summary = parsed.text;
      } catch { /* keep raw text */ }
      return NextResponse.json({
        mode: "ai",
        text: proposals.length
          ? summary
          : `${summary}\n\n(No file proposals could be parsed from the AI response.)`,
        proposals,
      });
    }
    const codeMatch = /```[\w-]*\n([\s\S]*?)```/.exec(text);
    return NextResponse.json({
      mode: "ai",
      text,
      code: codeMatch ? codeMatch[1] : undefined,
    });
  } catch {
    const fallback = localResponse(body);
    return NextResponse.json({
      ...fallback,
      text: `AI provider unreachable. Showing local result instead.\n\n${fallback.text}`,
    });
  }
}

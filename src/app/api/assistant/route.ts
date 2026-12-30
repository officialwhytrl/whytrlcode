import { NextResponse } from "next/server";
import { localAssistant, type AssistantRequest } from "@/lib/assistant";

/**
 * WHYTRL AI Assistant endpoint.
 *
 * Honesty contract:
 * - If WHYTRL_AI_API_KEY is configured (server env only, never exposed to
 *   the browser), requests go to that OpenAI-compatible provider and the
 *   response is labeled mode:"ai".
 * - Otherwise the built-in local analysis answers, labeled mode:"local".
 *   No AI call is made or faked.
 */

const ACTIONS = ["explain", "fix", "complete", "document", "generate"] as const;

function isValid(body: unknown): body is AssistantRequest {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Record<string, unknown>;
  return (
    typeof b.action === "string" &&
    (ACTIONS as readonly string[]).includes(b.action) &&
    (b.lang === "bn" || b.lang === "en") &&
    typeof b.path === "string" &&
    typeof b.code === "string" &&
    b.code.length <= 100_000 &&
    (b.prompt === undefined || (typeof b.prompt === "string" && b.prompt.length <= 2_000))
  );
}

function systemPrompt(req: AssistantRequest): string {
  const langName = req.lang === "bn" ? "Bangla (বাংলা)" : "English";
  return [
    "You are the WHYTRL AI Assistant inside WHYTRL Code, a code editor by WHYTRL.",
    `Answer in ${langName}. Be concise and practical.`,
    `The user asked you to "${req.action}" the file ${req.path}.`,
    "If you provide code the user can insert, put it in a single fenced code block.",
  ].join(" ");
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
  const req = body;

  const apiKey = process.env.WHYTRL_AI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(localAssistant(req));
  }

  const baseUrl = (process.env.WHYTRL_AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.WHYTRL_AI_MODEL || "gpt-4o-mini";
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
          { role: "system", content: systemPrompt(req) },
          {
            role: "user",
            content: `${req.prompt ? req.prompt + "\n\n" : ""}File: ${req.path}\n\n\`\`\`\n${req.code}\n\`\`\``,
          },
        ],
      }),
    });
    if (!res.ok) {
      const fallback = localAssistant(req);
      return NextResponse.json({
        ...fallback,
        text: `AI provider error (HTTP ${res.status}). Showing local analysis instead.\n\n${fallback.text}`,
      });
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content ?? "";
    const codeMatch = /```[\w-]*\n([\s\S]*?)```/.exec(text);
    return NextResponse.json({
      mode: "ai",
      text,
      code: codeMatch ? codeMatch[1] : undefined,
    });
  } catch {
    const fallback = localAssistant(req);
    return NextResponse.json({
      ...fallback,
      text: `AI provider unreachable. Showing local analysis instead.\n\n${fallback.text}`,
    });
  }
}

"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { completionsFor, expandSnippet, type Completion } from "@/lib/completions";
import { highlightCode } from "@/lib/highlight";
import type { EditorSettings, WorkspaceNode } from "@/lib/types";

interface Props {
  node: WorkspaceNode;
  settings: EditorSettings;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  jumpTo: { line: number; nonce: number } | null;
  onChange: (content: string) => void;
  onCursor: (line: number, col: number) => void;
}

const PAIRS: Record<string, string> = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'", "`": "`" };

export default function CodeEditor({ node, settings, textareaRef, jumpTo, onChange, onCursor }: Props) {
  const preRef = useRef<HTMLPreElement>(null);
  const numbersRef = useRef<HTMLDivElement>(null);
  const [suggestions, setSuggestions] = useState<Completion[]>([]);
  const [selIdx, setSelIdx] = useState(0);
  const content = node.content ?? "";
  const highlighted = useMemo(() => highlightCode(node.path, content) + "\n", [node.path, content]);
  const lineCount = content.split("\n").length;

  useEffect(() => {
    if (!jumpTo) return;
    const ta = textareaRef.current;
    if (!ta) return;
    const lines = content.split("\n");
    const target = Math.min(Math.max(jumpTo.line, 1), lines.length);
    const offset = lines.slice(0, target - 1).reduce((s, l) => s + l.length + 1, 0);
    ta.focus();
    ta.setSelectionRange(offset, offset);
    const lineHeight = settings.fontSize * 1.55;
    ta.scrollTop = Math.max(0, (target - 3) * lineHeight);
    syncScroll();
    reportCursor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo?.nonce]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (numbersRef.current) numbersRef.current.scrollTop = ta.scrollTop;
  };

  const reportCursor = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    const before = ta.value.slice(0, ta.selectionStart);
    const lines = before.split("\n");
    onCursor(lines.length, lines[lines.length - 1].length + 1);
  };

  const applyEdit = (next: string, selStart: number, selEnd = selStart) => {
    onChange(next);
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(selStart, selEnd);
      syncScroll();
      reportCursor();
    });
  };

  const updateSuggestions = (value: string, cursor: number) => {
    const before = value.slice(0, cursor);
    const m = /[A-Za-z_$][\w$]*$/.exec(before);
    if (!m || m[0].length < 2) return setSuggestions([]);
    const list = completionsFor(node.path, value, m[0]);
    setSuggestions(list);
    setSelIdx(0);
  };

  const acceptSuggestion = (c: Completion) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const cursor = ta.selectionStart;
    const before = content.slice(0, cursor);
    const m = /[A-Za-z_$][\w$]*$/.exec(before);
    const start = m ? cursor - m[0].length : cursor;
    const { text, cursorOffset } = expandSnippet(c.insert);
    const next = content.slice(0, start) + text + content.slice(cursor);
    setSuggestions([]);
    applyEdit(next, start + cursorOffset);
  };

  const lineRange = (value: string, pos: number) => {
    const start = value.lastIndexOf("\n", pos - 1) + 1;
    let end = value.indexOf("\n", pos);
    if (end === -1) end = value.length;
    return { start, end };
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;
    const { selectionStart: s, selectionEnd: en, value } = ta;
    const tab = " ".repeat(settings.tabSize);

    if (suggestions.length > 0) {
      if (e.key === "ArrowDown") { e.preventDefault(); setSelIdx((i) => (i + 1) % suggestions.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setSelIdx((i) => (i - 1 + suggestions.length) % suggestions.length); return; }
      if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); acceptSuggestion(suggestions[selIdx]); return; }
      if (e.key === "Escape") { setSuggestions([]); return; }
    }

    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) {
        const { start } = lineRange(value, s);
        const indent = /^ {1,4}|^\t/.exec(value.slice(start));
        if (indent) applyEdit(value.slice(0, start) + value.slice(start + indent[0].length), Math.max(start, s - indent[0].length));
      } else if (s !== en && value.slice(s, en).includes("\n")) {
        const block = value.slice(s, en).split("\n").map((l) => tab + l).join("\n");
        applyEdit(value.slice(0, s) + block + value.slice(en), s, s + block.length);
      } else {
        applyEdit(value.slice(0, s) + tab + value.slice(en), s + tab.length);
      }
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const { start } = lineRange(value, s);
      const indent = /^[ \t]*/.exec(value.slice(start, s))?.[0] ?? "";
      const beforeChar = value[s - 1];
      const afterChar = value[s];
      if (beforeChar === "{" && afterChar === "}") {
        const insert = `\n${indent}${tab}\n${indent}`;
        applyEdit(value.slice(0, s) + insert + value.slice(en), s + 1 + indent.length + tab.length);
      } else {
        const extra = beforeChar === "{" || beforeChar === "(" || beforeChar === "[" || value.slice(start, s).trimEnd().endsWith(":") ? tab : "";
        const insert = `\n${indent}${extra}`;
        applyEdit(value.slice(0, s) + insert + value.slice(en), s + insert.length);
      }
      return;
    }

    if (PAIRS[e.key] && !e.ctrlKey && !e.metaKey) {
      const close = PAIRS[e.key];
      if (s !== en) {
        e.preventDefault();
        const wrapped = e.key + value.slice(s, en) + close;
        applyEdit(value.slice(0, s) + wrapped + value.slice(en), s + 1, s + wrapped.length - 1);
        return;
      }
      if (e.key === close && value[s] === close) {
        e.preventDefault();
        ta.setSelectionRange(s + 1, s + 1);
        return;
      }
      e.preventDefault();
      applyEdit(value.slice(0, s) + e.key + close + value.slice(en), s + 1);
      return;
    }

    if (e.key === "Backspace" && s === en && PAIRS[value[s - 1]] === value[s]) {
      e.preventDefault();
      applyEdit(value.slice(0, s - 1) + value.slice(s + 1), s - 1);
      return;
    }

    // Line operations: Alt+↑/↓ move, Shift+Alt+↓ duplicate, Ctrl+Shift+K delete
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const { start, end } = lineRange(value, s);
      const line = value.slice(start, end);
      if (e.shiftKey && e.key === "ArrowDown") {
        applyEdit(value.slice(0, end) + "\n" + line + value.slice(end), s + line.length + 1);
      } else if (e.key === "ArrowUp" && start > 0) {
        const prev = lineRange(value, start - 2);
        const prevLine = value.slice(prev.start, prev.end);
        const next = value.slice(0, prev.start) + line + "\n" + prevLine + value.slice(end);
        applyEdit(next, s - prevLine.length - 1);
      } else if (e.key === "ArrowDown" && end < value.length) {
        const nxt = lineRange(value, end + 1);
        const nextLine = value.slice(nxt.start, nxt.end);
        const next = value.slice(0, start) + nextLine + "\n" + line + value.slice(nxt.end);
        applyEdit(next, s + nextLine.length + 1);
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      const { start, end } = lineRange(value, s);
      const delEnd = end < value.length ? end + 1 : end;
      const delStart = end === value.length && start > 0 ? start - 1 : start;
      applyEdit(value.slice(0, delStart) + value.slice(delEnd), delStart);
    }
  };

  const fontStyle = { fontSize: settings.fontSize, tabSize: settings.tabSize };

  return (
    <div className="code-area">
      {settings.lineNumbers && (
        <div className="line-numbers" ref={numbersRef} style={fontStyle} aria-hidden>
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i} style={{ lineHeight: 1.55 }}>{i + 1}</div>
          ))}
        </div>
      )}
      <div className={`code-scroll${settings.wordWrap ? " wrap-on" : ""}`}>
        <pre ref={preRef} style={fontStyle} aria-hidden dangerouslySetInnerHTML={{ __html: highlighted }} />
        <textarea
          ref={textareaRef}
          style={fontStyle}
          value={content}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label={`Editor for ${node.path}`}
          onChange={(e) => {
            onChange(e.target.value);
            updateSuggestions(e.target.value, e.target.selectionStart);
            reportCursor();
          }}
          onKeyDown={onKeyDown}
          onScroll={syncScroll}
          onClick={reportCursor}
          onKeyUp={reportCursor}
          onBlur={() => setTimeout(() => setSuggestions([]), 150)}
        />
        {suggestions.length > 0 && (
          <div className="completions" style={{ top: 44, left: 18 }}>
            {suggestions.map((c, i) => (
              <button
                key={c.label + c.kind}
                className={i === selIdx ? "sel" : ""}
                onMouseDown={(e) => { e.preventDefault(); acceptSuggestion(c); }}
              >
                <span className="kind">{c.kind}</span>
                <span>{c.label}</span>
                <span className="detail">{c.detail}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {settings.minimap && (
        <div
          className="minimap"
          aria-hidden
          onClick={(e) => {
            const ta = textareaRef.current;
            if (!ta) return;
            const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
            const ratio = (e.clientY - rect.top) / rect.height;
            ta.scrollTop = ratio * ta.scrollHeight;
            syncScroll();
          }}
        >
          <pre dangerouslySetInnerHTML={{ __html: highlighted }} />
        </div>
      )}
    </div>
  );
}

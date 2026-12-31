"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Icon } from "./icons";
import { completionsFor, expandSnippet, type Completion, type ContributedSnippet } from "@/lib/completions";
import { highlightCode } from "@/lib/highlight";
import { t, type UiLang } from "@/lib/i18n";
import { suggestNextEdit } from "@/lib/nextEdit";
import { extensionOf, type EditorSettings, type WorkspaceNode } from "@/lib/types";

interface Props {
  node: WorkspaceNode;
  settings: EditorSettings;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  jumpTo: { line: number; nonce: number } | null;
  onChange: (content: string) => void;
  onCursor: (line: number, col: number) => void;
  breakpoints?: Set<number>;
  onToggleBreakpoint?: (line: number) => void;
  debugLine?: number | null;
  commentLines?: Set<number>;
  snippetPacks?: string[];
  extraSnippets?: ContributedSnippet[];
  lang?: UiLang;
}

const PAIRS: Record<string, string> = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'", "`": "`" };

export interface FoldRange { start: number; end: number }

/** Brace-based fold ranges (also Python def/class indent blocks). */
export function foldRangesOf(path: string, content: string): FoldRange[] {
  const lines = content.split("\n");
  const ranges: FoldRange[] = [];
  if (extensionOf(path) === "py") {
    lines.forEach((line, i) => {
      const m = /^(\s*)(?:def|class)\s/.exec(line);
      if (!m) return;
      const indent = m[1].length;
      let end = i;
      for (let j = i + 1; j < lines.length; j++) {
        if (!lines[j].trim()) continue;
        const ind = (/^\s*/.exec(lines[j])?.[0] ?? "").length;
        if (ind <= indent) break;
        end = j;
      }
      if (end > i) ranges.push({ start: i + 1, end: end + 1 });
    });
    return ranges;
  }
  const stack: number[] = [];
  lines.forEach((line, i) => {
    for (const ch of line) {
      if (ch === "{") stack.push(i + 1);
      else if (ch === "}") {
        const start = stack.pop();
        if (start !== undefined && i + 1 > start) ranges.push({ start, end: i + 1 });
      }
    }
  });
  return ranges;
}

interface Piece {
  dStart: number; dEnd: number; oStart: number; oEnd: number;
  folded?: FoldRange;
}

/**
 * Display text with folded ranges collapsed to " ⋯", plus a piece map so
 * edits in display coordinates map back to the original content. Editing a
 * fold placeholder unfolds it instead of corrupting hidden lines.
 */
function buildDisplay(content: string, folded: Set<number>, ranges: FoldRange[]) {
  const lines = content.split("\n");
  const lineStart: number[] = [];
  let acc = 0;
  for (const line of lines) { lineStart.push(acc); acc += line.length + 1; }
  const active = ranges
    .filter((r) => folded.has(r.start))
    .sort((a, b) => a.start - b.start)
    .filter((r, i, arr) => i === 0 || r.start > arr[i - 1].end);
  if (active.length === 0) {
    return {
      display: content,
      pieces: [{ dStart: 0, dEnd: content.length, oStart: 0, oEnd: content.length }] as Piece[],
      displayLineOrig: lines.map((_, i) => i + 1),
    };
  }
  let display = "";
  const pieces: Piece[] = [];
  const displayLineOrig: number[] = [];
  let cursorLine = 1;
  const pushText = (text: string, oStart: number) => {
    pieces.push({ dStart: display.length, dEnd: display.length + text.length, oStart, oEnd: oStart + text.length });
    display += text;
  };
  for (const range of active) {
    for (let ln = cursorLine; ln <= range.start; ln++) {
      pushText(lines[ln - 1] + (ln < lines.length ? "\n" : ""), lineStart[ln - 1]);
      displayLineOrig.push(ln);
    }
    const placeholder = " ⋯";
    pieces.push({
      dStart: display.length,
      dEnd: display.length + placeholder.length,
      oStart: lineStart[range.start - 1] + lines[range.start - 1].length,
      oEnd: lineStart[range.end - 1] + lines[range.end - 1].length,
      folded: range,
    });
    display += placeholder;
    cursorLine = range.end + 1;
    if (cursorLine <= lines.length) {
      pushText("\n", lineStart[range.end - 1] + lines[range.end - 1].length);
    }
  }
  for (let ln = cursorLine; ln <= lines.length; ln++) {
    pushText(lines[ln - 1] + (ln < lines.length ? "\n" : ""), lineStart[ln - 1]);
    displayLineOrig.push(ln);
  }
  return { display, pieces, displayLineOrig };
}

function displayToOrig(pieces: Piece[], dOffset: number): number {
  for (const piece of pieces) {
    if (dOffset >= piece.dStart && dOffset <= piece.dEnd) {
      if (piece.folded) return piece.oStart;
      return piece.oStart + (dOffset - piece.dStart);
    }
  }
  const last = pieces[pieces.length - 1];
  return last ? last.oEnd : 0;
}

export default function CodeEditor({
  node, settings, textareaRef, jumpTo, onChange, onCursor,
  breakpoints, onToggleBreakpoint, debugLine, commentLines, snippetPacks, extraSnippets, lang = "en",
}: Props) {
  const preRef = useRef<HTMLPreElement>(null);
  const ghostRef = useRef<HTMLPreElement>(null);
  const [cursorPos, setCursorPos] = useState(0);
  const [dismissedFor, setDismissedFor] = useState("");
  const numbersRef = useRef<HTMLDivElement>(null);
  const [suggestions, setSuggestions] = useState<Completion[]>([]);
  const [selIdx, setSelIdx] = useState(0);
  const [folded, setFolded] = useState<Set<number>>(new Set());
  const [extraSelections, setExtraSelections] = useState<{ start: number; end: number }[]>([]);
  const content = node.content ?? "";
  const ext = extensionOf(node.path);
  const isJs = ext === "js" || ext === "mjs";

  useEffect(() => { setFolded(new Set()); setExtraSelections([]); setDismissedFor(""); }, [node.id]);

  const ranges = useMemo(() => foldRangesOf(node.path, content), [node.path, content]);
  const foldStarts = useMemo(() => new Map(ranges.map((r) => [r.start, r])), [ranges]);
  const { display, pieces, displayLineOrig } = useMemo(
    () => buildDisplay(content, folded, ranges),
    [content, folded, ranges],
  );
  const highlighted = useMemo(() => highlightCode(node.path, display) + "\n", [node.path, display]);
  // Next-edit ghost text (v3.4): local heuristics, only when the
  // autocomplete popup is closed (popup takes precedence), nothing is
  // folded (display coordinates), and no multi-cursor is active.
  const ghost = useMemo(() => {
    if (!settings.nextEdit || suggestions.length > 0 || folded.size > 0) return null;
    if (extraSelections.length > 0) return null;
    if (dismissedFor === `${cursorPos}:${display.length}`) return null;
    return suggestNextEdit(node.path, display, cursorPos, settings.tabSize);
  }, [settings.nextEdit, settings.tabSize, suggestions.length, folded.size, extraSelections.length, dismissedFor, cursorPos, display, node.path]);
  const ghostText = ghost
    ? display.slice(0, cursorPos).replace(/[^\n]/g, " ") + ghost.insert
    : "";
  const displayLineCount = display.split("\n").length;

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (ghostRef.current) {
      ghostRef.current.scrollTop = ta.scrollTop;
      ghostRef.current.scrollLeft = ta.scrollLeft;
    }
    if (numbersRef.current) numbersRef.current.scrollTop = ta.scrollTop;
  };

  const reportCursor = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    setCursorPos(ta.selectionStart);
    const before = ta.value.slice(0, ta.selectionStart);
    const lines = before.split("\n");
    onCursor(displayLineOrig[lines.length - 1] ?? lines.length, lines[lines.length - 1].length + 1);
  };

  useEffect(() => {
    if (!jumpTo) return;
    const ta = textareaRef.current;
    if (!ta) return;
    setFolded((prev) => {
      const next = new Set(prev);
      for (const r of ranges) {
        if (jumpTo.line > r.start && jumpTo.line <= r.end) next.delete(r.start);
      }
      return next;
    });
    const lines = content.split("\n");
    const target = Math.min(Math.max(jumpTo.line, 1), lines.length);
    const offset = lines.slice(0, target - 1).reduce((s, l) => s + l.length + 1, 0);
    ta.focus();
    ta.setSelectionRange(offset, offset);
    ta.scrollTop = Math.max(0, (target - 3) * settings.fontSize * 1.55);
    syncScroll();
    reportCursor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo?.nonce]);

  /** Apply an edit in display coordinates, mapping back to original content. */
  const applyDisplayEdit = (nextDisplay: string, selStart: number, selEnd = selStart) => {
    if (folded.size === 0) {
      onChange(nextDisplay);
    } else {
      let prefix = 0;
      while (prefix < display.length && prefix < nextDisplay.length && display[prefix] === nextDisplay[prefix]) prefix += 1;
      let suffix = 0;
      while (
        suffix < display.length - prefix && suffix < nextDisplay.length - prefix &&
        display[display.length - 1 - suffix] === nextDisplay[nextDisplay.length - 1 - suffix]
      ) suffix += 1;
      const editStart = prefix;
      const editEnd = display.length - suffix;
      const touchedFold = pieces.find((p) => p.folded && editStart < p.dEnd && editEnd > p.dStart);
      if (touchedFold?.folded) {
        setFolded((prev) => {
          const next = new Set(prev);
          next.delete(touchedFold.folded!.start);
          return next;
        });
        return;
      }
      const inserted = nextDisplay.slice(prefix, nextDisplay.length - suffix);
      const oStart = displayToOrig(pieces, editStart);
      const oEnd = displayToOrig(pieces, editEnd);
      onChange(content.slice(0, oStart) + inserted + content.slice(oEnd));
    }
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
    setSuggestions(completionsFor(node.path, value, m[0], { snippetPacks, extraSnippets }));
    setSelIdx(0);
  };

  const acceptSuggestion = (c: Completion) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const cursor = ta.selectionStart;
    const m = /[A-Za-z_$][\w$]*$/.exec(display.slice(0, cursor));
    const start = m ? cursor - m[0].length : cursor;
    const { text, cursorOffset } = expandSnippet(c.insert);
    setSuggestions([]);
    applyDisplayEdit(display.slice(0, start) + text + display.slice(cursor), start + cursorOffset);
  };

  const lineRange = (value: string, pos: number) => {
    const start = value.lastIndexOf("\n", pos - 1) + 1;
    let end = value.indexOf("\n", pos);
    if (end === -1) end = value.length;
    return { start, end };
  };

  /** Ctrl+D: add next occurrence of the selection/word as an extra cursor. */
  const addNextOccurrence = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    let { selectionStart: s, selectionEnd: en } = ta;
    if (s === en) {
      const left = /[\w$]*$/.exec(display.slice(0, s))?.[0] ?? "";
      const right = /^[\w$]*/.exec(display.slice(s))?.[0] ?? "";
      if (!left && !right) return;
      s -= left.length;
      en += right.length;
      ta.setSelectionRange(s, en);
    }
    const needle = display.slice(s, en);
    if (!needle) return;
    const taken = new Set(extraSelections.map((x) => x.start));
    taken.add(s);
    let idx = display.indexOf(needle, en);
    while (idx !== -1 && taken.has(idx)) idx = display.indexOf(needle, idx + 1);
    if (idx === -1) idx = display.indexOf(needle);
    if (idx === -1 || taken.has(idx)) return;
    setExtraSelections((prev) => [...prev, { start: idx, end: idx + needle.length }]);
  };

  /** Type/backspace/delete simultaneously at primary + extra selections. */
  const multiEdit = (insert: string, deleteBefore: boolean) => {
    const ta = textareaRef.current;
    if (!ta || extraSelections.length === 0) return;
    const all = [{ start: ta.selectionStart, end: ta.selectionEnd }, ...extraSelections]
      .sort((a, b) => b.start - a.start);
    let next = display;
    for (const sel of all) {
      const start = deleteBefore && sel.start === sel.end ? Math.max(0, sel.start - 1) : sel.start;
      next = next.slice(0, start) + insert + next.slice(sel.end);
    }
    setExtraSelections([]);
    applyDisplayEdit(next, Math.max(0, ta.selectionStart + insert.length - (deleteBefore ? 1 : 0)));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;
    const { selectionStart: s, selectionEnd: en } = ta;
    const value = display;
    const tab = " ".repeat(settings.tabSize);
    const mod = e.ctrlKey || e.metaKey;

    if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); addNextOccurrence(); return; }
    if (e.key === "Escape" && extraSelections.length > 0) { setExtraSelections([]); return; }
    if (extraSelections.length > 0 && !mod && !e.altKey) {
      if (e.key === "Backspace") { e.preventDefault(); multiEdit("", true); return; }
      if (e.key === "Delete") { e.preventDefault(); multiEdit("", false); return; }
      if (e.key.length === 1) { e.preventDefault(); multiEdit(e.key, false); return; }
      if (e.key === "Enter") { e.preventDefault(); multiEdit("\n", false); return; }
    }

    if (mod && e.altKey && e.key === "[") {
      e.preventDefault();
      const line = displayLineOrig[value.slice(0, s).split("\n").length - 1] ?? 1;
      const range = ranges.find((r) => line >= r.start && line <= r.end);
      if (range) {
        setFolded((prev) => {
          const next = new Set(prev);
          if (next.has(range.start)) next.delete(range.start);
          else next.add(range.start);
          return next;
        });
      }
      return;
    }
    if (mod && e.altKey && e.key === "]") { e.preventDefault(); setFolded(new Set()); return; }

    if (suggestions.length > 0) {
      if (e.key === "ArrowDown") { e.preventDefault(); setSelIdx((i) => (i + 1) % suggestions.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setSelIdx((i) => (i - 1 + suggestions.length) % suggestions.length); return; }
      if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); acceptSuggestion(suggestions[selIdx]); return; }
      if (e.key === "Escape") { setSuggestions([]); return; }
    }

    if (ghost && e.key === "Tab" && !e.shiftKey && s === en) {
      e.preventDefault();
      const insertAt = s;
      setDismissedFor("");
      applyDisplayEdit(
        value.slice(0, insertAt) + ghost.insert + value.slice(en),
        insertAt + ghost.cursorOffset,
      );
      return;
    }
    if (ghost && e.key === "Escape") {
      setDismissedFor(`${s}:${value.length}`);
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) {
        const { start } = lineRange(value, s);
        const indent = /^ {1,4}|^\t/.exec(value.slice(start));
        if (indent) applyDisplayEdit(value.slice(0, start) + value.slice(start + indent[0].length), Math.max(start, s - indent[0].length));
      } else if (s !== en && value.slice(s, en).includes("\n")) {
        const block = value.slice(s, en).split("\n").map((l) => tab + l).join("\n");
        applyDisplayEdit(value.slice(0, s) + block + value.slice(en), s, s + block.length);
      } else {
        applyDisplayEdit(value.slice(0, s) + tab + value.slice(en), s + tab.length);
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
        applyDisplayEdit(value.slice(0, s) + insert + value.slice(en), s + 1 + indent.length + tab.length);
      } else {
        const extra = beforeChar === "{" || beforeChar === "(" || beforeChar === "[" || value.slice(start, s).trimEnd().endsWith(":") ? tab : "";
        const insert = `\n${indent}${extra}`;
        applyDisplayEdit(value.slice(0, s) + insert + value.slice(en), s + insert.length);
      }
      return;
    }

    if (PAIRS[e.key] && !mod) {
      const close = PAIRS[e.key];
      if (s !== en) {
        e.preventDefault();
        const wrapped = e.key + value.slice(s, en) + close;
        applyDisplayEdit(value.slice(0, s) + wrapped + value.slice(en), s + 1, s + wrapped.length - 1);
        return;
      }
      if (e.key === close && value[s] === close) {
        e.preventDefault();
        ta.setSelectionRange(s + 1, s + 1);
        return;
      }
      e.preventDefault();
      applyDisplayEdit(value.slice(0, s) + e.key + close + value.slice(en), s + 1);
      return;
    }

    if (e.key === "Backspace" && s === en && PAIRS[value[s - 1]] === value[s]) {
      e.preventDefault();
      applyDisplayEdit(value.slice(0, s - 1) + value.slice(s + 1), s - 1);
      return;
    }

    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const { start, end } = lineRange(value, s);
      const line = value.slice(start, end);
      if (e.shiftKey && e.key === "ArrowDown") {
        applyDisplayEdit(value.slice(0, end) + "\n" + line + value.slice(end), s + line.length + 1);
      } else if (e.key === "ArrowUp" && start > 0) {
        const prev = lineRange(value, start - 2);
        const prevLine = value.slice(prev.start, prev.end);
        applyDisplayEdit(value.slice(0, prev.start) + line + "\n" + prevLine + value.slice(end), s - prevLine.length - 1);
      } else if (e.key === "ArrowDown" && end < value.length) {
        const nxt = lineRange(value, end + 1);
        const nextLine = value.slice(nxt.start, nxt.end);
        applyDisplayEdit(value.slice(0, start) + nextLine + "\n" + line + value.slice(nxt.end), s + nextLine.length + 1);
      }
      return;
    }
    if (mod && e.shiftKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      const { start, end } = lineRange(value, s);
      const delEnd = end < value.length ? end + 1 : end;
      const delStart = end === value.length && start > 0 ? start - 1 : start;
      applyDisplayEdit(value.slice(0, delStart) + value.slice(delEnd), delStart);
    }
  };

  const fontStyle = { fontSize: settings.fontSize, tabSize: settings.tabSize };

  return (
    <div className="code-area">
      {settings.lineNumbers && (
        <div className="line-numbers" ref={numbersRef} style={fontStyle}>
          {Array.from({ length: displayLineCount }, (_, i) => {
            const origLine = displayLineOrig[i] ?? i + 1;
            const range = foldStarts.get(origLine);
            const isFolded = folded.has(origLine);
            return (
              <div key={i} className={`gutter-row${debugLine === origLine ? " debug-line" : ""}`} style={{ lineHeight: 1.55 }}>
                {commentLines?.has(origLine) && <span className="cmt" title="Has comments"><Icon name="comments" size={11} /></span>}
                {isJs && onToggleBreakpoint && (
                  <button
                    className={`bp${breakpoints?.has(origLine) ? " on" : ""}`}
                    title={breakpoints?.has(origLine) ? "Remove breakpoint" : "Add breakpoint"}
                    aria-label={`Toggle breakpoint on line ${origLine}`}
                    onClick={() => onToggleBreakpoint(origLine)}
                  />
                )}
                {range ? (
                  <button
                    className="fold"
                    title={isFolded ? "Unfold" : "Fold"}
                    aria-label={`${isFolded ? "Unfold" : "Fold"} lines ${range.start}–${range.end}`}
                    onClick={() => setFolded((prev) => {
                      const next = new Set(prev);
                      if (next.has(origLine)) next.delete(origLine);
                      else next.add(origLine);
                      return next;
                    })}
                  >
                    <Icon name={isFolded ? "chevron-right" : "chevron-down"} size={12} />
                  </button>
                ) : (
                  <span className="fold" />
                )}
                <span>{origLine}</span>
              </div>
            );
          })}
        </div>
      )}
      <div className={`code-scroll${settings.wordWrap ? " wrap-on" : ""}`}>
        <pre ref={preRef} style={fontStyle} aria-hidden dangerouslySetInnerHTML={{ __html: highlighted }} />
        {ghost && (
          <pre ref={ghostRef} className="ghost-text" style={fontStyle} aria-hidden>
            {ghostText}
          </pre>
        )}
        <textarea
          ref={textareaRef}
          style={fontStyle}
          value={display}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label={`Editor for ${node.path}`}
          onChange={(e) => {
            applyDisplayEdit(e.target.value, e.target.selectionStart);
            updateSuggestions(e.target.value, e.target.selectionStart);
            reportCursor();
          }}
          onKeyDown={onKeyDown}
          onScroll={syncScroll}
          onClick={reportCursor}
          onKeyUp={reportCursor}
          onBlur={() => setTimeout(() => setSuggestions([]), 150)}
        />
        {ghost && (
          <div className="ghost-hint" role="status">
            <Icon name="sparkle" size={13} /> {t(lang, ghost.reasonKey)} · {t(lang, "nextEditHint")}
          </div>
        )}
        {extraSelections.length > 0 && (
          <div className="mc-badge">
            {extraSelections.length + 1} cursors · type to edit all · Esc to clear
          </div>
        )}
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

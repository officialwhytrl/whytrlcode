"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./icons";

export interface PaletteCommand {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

interface Props {
  commands: PaletteCommand[];
  onClose: () => void;
}

export default function CommandPalette({ commands, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return commands.filter((c) => c.label.toLowerCase().includes(q)).slice(0, 30);
  }, [commands, query]);

  const safeIdx = Math.min(idx, Math.max(0, filtered.length - 1));

  const choose = (c?: PaletteCommand) => {
    if (!c) return;
    onClose();
    c.run();
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          placeholder="Type a command or file name…"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setIdx(0); }}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(i + 1, filtered.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
            if (e.key === "Enter") choose(filtered[safeIdx]);
          }}
          aria-label="Command palette"
        />
        <div className="items">
          {filtered.length === 0 && (<div className="empty-state"><Icon name="search" size={28} /><p>No matching commands.</p></div>)}
          {filtered.map((c, i) => (
            <button key={c.id} className={i === safeIdx ? "sel" : ""} onClick={() => choose(c)}>
              <Icon name="chevron-right" size={14} />
              <span>{c.label}</span>
              {c.hint && <span className="hint">{c.hint}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

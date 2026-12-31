/**
 * WHYTRL Code merge-conflict resolver (v3.4).
 *
 * Parses standard Git conflict markers, including diff3 style
 * (||||||| base), and resolves one conflict at a time by keeping the
 * current side, the incoming side, or both. Pure functions — the UI
 * (CodeLens-like bar above the editor + Problems entries) lives in
 * EditorApp / problems.ts.
 *
 * Honest scope: marker-based, like VS Code's basic conflict actions.
 * Malformed blocks (missing separator or end marker) are not reported
 * as conflicts, so ordinary text with "=======" lines is left alone
 * unless a full <<<<<<< … ======= … >>>>>>> block is present.
 */

export type ConflictChoice = "current" | "incoming" | "both";

export interface MergeConflict {
  /** 0-based index among conflicts in the file. */
  index: number;
  /** 1-based line of the <<<<<<< marker. */
  startLine: number;
  /** 1-based line of the ||||||| base marker (diff3), if present. */
  baseLine?: number;
  /** 1-based line of the ======= separator. */
  separatorLine: number;
  /** 1-based line of the >>>>>>> marker. */
  endLine: number;
  /** Label after <<<<<<< (usually "HEAD" or a branch name). */
  currentLabel: string;
  /** Label after >>>>>>> (usually the incoming branch/commit). */
  incomingLabel: string;
  current: string[];
  base?: string[];
  incoming: string[];
}

const START_RE = /^<{7}(?:\s+(.*))?$/;
const BASE_RE = /^\|{7}(?:\s+.*)?$/;
const SEP_RE = /^={7}$/;
const END_RE = /^>{7}(?:\s+(.*))?$/;

/** All well-formed conflict blocks in `content`, in file order. */
export function parseConflicts(content: string): MergeConflict[] {
  const lines = content.split("\n");
  const conflicts: MergeConflict[] = [];
  let i = 0;
  while (i < lines.length) {
    const start = START_RE.exec(lines[i]);
    if (!start) {
      i += 1;
      continue;
    }
    let j = i + 1;
    const current: string[] = [];
    let base: string[] | undefined;
    let baseLine: number | undefined;
    let separator = -1;
    // Collect the current side (and optional diff3 base) up to =======.
    while (j < lines.length) {
      if (SEP_RE.test(lines[j])) {
        separator = j;
        break;
      }
      if (START_RE.test(lines[j])) break; // malformed: nested start
      if (base === undefined && BASE_RE.test(lines[j])) {
        base = [];
        baseLine = j + 1;
        j += 1;
        continue;
      }
      (base ?? current).push(lines[j]);
      j += 1;
    }
    if (separator === -1) {
      i += 1; // not a well-formed conflict; keep scanning after it
      continue;
    }
    const incoming: string[] = [];
    let end = -1;
    let incomingLabel = "";
    for (let k = separator + 1; k < lines.length; k++) {
      const endMatch = END_RE.exec(lines[k]);
      if (endMatch) {
        end = k;
        incomingLabel = (endMatch[1] ?? "").trim();
        break;
      }
      if (START_RE.test(lines[k])) break; // malformed
      incoming.push(lines[k]);
    }
    if (end === -1) {
      i += 1;
      continue;
    }
    conflicts.push({
      index: conflicts.length,
      startLine: i + 1,
      baseLine,
      separatorLine: separator + 1,
      endLine: end + 1,
      currentLabel: (start[1] ?? "").trim(),
      incomingLabel,
      current,
      base,
      incoming,
    });
    i = end + 1;
  }
  return conflicts;
}

export function countConflicts(content: string): number {
  return parseConflicts(content).length;
}

/**
 * Resolve the conflict at `index` (0-based, as returned by
 * parseConflicts). Returns the new content, or the original content
 * unchanged when the index does not exist.
 */
export function resolveConflict(
  content: string,
  index: number,
  choice: ConflictChoice,
): string {
  const conflict = parseConflicts(content)[index];
  if (!conflict) return content;
  const lines = content.split("\n");
  const kept =
    choice === "current"
      ? conflict.current
      : choice === "incoming"
        ? conflict.incoming
        : [...conflict.current, ...conflict.incoming];
  return [
    ...lines.slice(0, conflict.startLine - 1),
    ...kept,
    ...lines.slice(conflict.endLine),
  ].join("\n");
}

/** Resolve every conflict in the file with the same choice. */
export function resolveAllConflicts(
  content: string,
  choice: ConflictChoice,
): string {
  let next = content;
  // Always resolve the first remaining conflict; indexes shift after
  // each resolution, and the loop ends when none are left.
  while (parseConflicts(next).length > 0) {
    next = resolveConflict(next, 0, choice);
  }
  return next;
}

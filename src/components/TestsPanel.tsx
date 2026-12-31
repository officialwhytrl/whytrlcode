"use client";

import { useMemo, useState } from "react";
import { Icon } from "./icons";
import {
  discoverTestFiles,
  runTestFile,
  type TestFileResult,
} from "@/lib/testRunner";
import type { WorkspaceNode } from "@/lib/types";

export interface TestsPanelProps {
  nodes: WorkspaceNode[];
  onOpenFile: (path: string) => void;
}

const EXAMPLE = `// math.test.js
describe("math", () => {
  test("adds numbers", () => {
    expect(1 + 2).toBe(3);
  });
  test("arrays", () => {
    expect([1, 2]).toContain(2);
  });
});`;

export default function TestsPanel({ nodes, onOpenFile }: TestsPanelProps) {
  const testFiles = useMemo(() => discoverTestFiles(nodes), [nodes]);
  const [results, setResults] = useState<Record<string, TestFileResult>>({});

  const totals = useMemo(() => {
    let passed = 0;
    let failed = 0;
    for (const file of testFiles) {
      const result = results[file.path];
      if (!result) continue;
      for (const r of result.results) {
        if (r.pass) passed += 1;
        else failed += 1;
      }
      if (result.error) failed += 1;
    }
    return { passed, failed };
  }, [testFiles, results]);

  const hasRun = testFiles.some((f) => results[f.path]);

  function runOne(node: WorkspaceNode) {
    setResults((prev) => ({ ...prev, [node.path]: runTestFile(node) }));
  }

  function runAll() {
    const next: Record<string, TestFileResult> = {};
    for (const file of testFiles) next[file.path] = runTestFile(file);
    setResults(next);
  }

  return (
    <div className="pad scroll" style={{ display: "flex", flexDirection: "column", gap: ".8rem" }}>
      <div>
        <h3 style={{ margin: "0 0 .25rem" }}>Tests</h3>
        <p className="muted" style={{ margin: 0, fontSize: ".82rem" }}>
          Built-in runner for *.test.js, *.spec.js, test_*.js, and tests/*.js files.
          Synchronous tests only — async tests are reported as failures, and test files
          cannot import other workspace files yet.
        </p>
      </div>

      {testFiles.length === 0 ? (
        <div>
          <p className="muted" style={{ margin: "0 0 .5rem", fontSize: ".88rem" }}>
            No test files found. Create a file ending in .test.js and use test() with
            expect(), like this:
          </p>
          <pre
            className="scroll"
            style={{
              fontFamily: "monospace",
              fontSize: ".8rem",
              border: "1px solid var(--border, #8884)",
              borderRadius: ".4rem",
              padding: ".6rem .7rem",
              margin: 0,
              whiteSpace: "pre-wrap",
            }}
          >
            {EXAMPLE}
          </pre>
        </div>
      ) : (
        <>
          <div className="row" style={{ alignItems: "center", gap: ".6rem" }}>
            <button className="btn primary small" onClick={runAll}>
              Run all ({testFiles.length} file{testFiles.length === 1 ? "" : "s"})
            </button>
            {hasRun && (
              <span style={{ fontSize: ".88rem" }}>
                <span className="ok-t">{totals.passed} passed</span>
                {" · "}
                <span className={totals.failed > 0 ? "err" : "muted"}>
                  {totals.failed} failed
                </span>
              </span>
            )}
          </div>

          {testFiles.map((file) => {
            const result = results[file.path];
            const passed = result?.results.filter((r) => r.pass).length ?? 0;
            const failed = (result?.results.filter((r) => !r.pass).length ?? 0) + (result?.error ? 1 : 0);
            return (
              <div key={file.path}>
                <div className="row" style={{ alignItems: "center", gap: ".4rem" }}>
                  <button
                    className="btn small"
                    style={{ flex: 1, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis" }}
                    title={`Open ${file.path}`}
                    onClick={() => onOpenFile(file.path)}
                  >
                    {file.path}
                  </button>
                  {result && (
                    <span style={{ fontSize: ".82rem" }}>
                      <span className="ok-t">{passed} <Icon name="check" size={13} /></span>{" "}
                      <span className={failed > 0 ? "err" : "muted"}>{failed} <Icon name="close" size={12} /></span>
                    </span>
                  )}
                  <button className="btn small" onClick={() => runOne(file)}>
                    <Icon name="play" size={13} /> Run
                  </button>
                </div>

                {result && (
                  <div style={{ marginTop: ".4rem" }}>
                    {result.results.length === 0 && !result.error && (
                      <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>
                        No tests ran in this file.
                      </p>
                    )}
                    {result.results.map((r, i) => (
                      <div key={i} className="result-row" style={{ fontSize: ".86rem" }}>
                        <span className={r.pass ? "ok-t" : "err"}><Icon name={r.pass ? "check" : "close"} size={13} /></span>{" "}
                        {r.name}
                        <span className="muted"> ({r.durationMs.toFixed(1)} ms)</span>
                        {!r.pass && r.error && (
                          <div className="err" style={{ marginLeft: "1.2rem", fontSize: ".82rem" }}>
                            {r.error}
                          </div>
                        )}
                      </div>
                    ))}
                    {result.error && (
                      <p className="err" style={{ margin: ".35rem 0 0", fontSize: ".85rem" }}>
                        File error: {result.error}
                      </p>
                    )}
                    {result.output.length > 0 && (
                      <pre
                        className="scroll"
                        style={{
                          fontFamily: "monospace",
                          fontSize: ".78rem",
                          border: "1px solid var(--border, #8884)",
                          borderRadius: ".4rem",
                          padding: ".45rem .6rem",
                          margin: ".45rem 0 0",
                          maxHeight: "10rem",
                          whiteSpace: "pre-wrap",
                          wordBreak: "break-all",
                        }}
                      >
                        {result.output.join("\n")}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

import { baseName, type WorkspaceNode } from "./types";

/**
 * A tiny built-in test runner for workspace JavaScript files.
 *
 * Honest scope: synchronous tests only, run in-page with test/it/describe/
 * expect/assert provided (the same trust level as running your own file).
 * There is no module system (no import/require of other workspace files),
 * no beforeEach/afterEach, and async tests are reported as failures rather
 * than silently passing.
 */

export interface TestCaseResult {
  name: string;
  pass: boolean;
  error?: string;
  durationMs: number;
}

export interface TestFileResult {
  path: string;
  results: TestCaseResult[];
  output: string[];
  /** Load-time syntax/runtime error, if the file could not finish loading. */
  error?: string;
}

/** Files named *.test.js, *.spec.js, test_*.js, or direct children of a tests/ folder. */
export function discoverTestFiles(nodes: WorkspaceNode[]): WorkspaceNode[] {
  return nodes
    .filter((node) => {
      if (node.type !== "file") return false;
      const name = baseName(node.path);
      return (
        /\.test\.js$/.test(name) ||
        /\.spec\.js$/.test(name) ||
        /^test_.+\.js$/.test(name) ||
        /(^|\/)tests\/[^/]+\.js$/.test(node.path)
      );
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const aKeys = Object.keys(aObj);
  const bKeys = Object.keys(bObj);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every(
    (key) => Object.prototype.hasOwnProperty.call(bObj, key) && deepEqual(aObj[key], bObj[key]),
  );
}

function format(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

interface Matchers {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toContain(expected: unknown): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
  toThrow(expected?: string | RegExp): void;
  toBeGreaterThan(expected: number): void;
  toBeLessThan(expected: number): void;
  not: Omit<Matchers, "not">;
}

function makeExpect(actual: unknown): Matchers {
  const build = (negated: boolean): Omit<Matchers, "not"> => {
    const check = (pass: boolean, message: string) => {
      if (negated ? pass : !pass) {
        throw new Error(negated ? `Expected not ${message}` : `Expected ${message}`);
      }
    };
    return {
      toBe: (expected) =>
        check(Object.is(actual, expected), `${format(actual)} to be ${format(expected)}`),
      toEqual: (expected) =>
        check(deepEqual(actual, expected), `${format(actual)} to equal ${format(expected)}`),
      toContain: (expected) => {
        const pass =
          (typeof actual === "string" && typeof expected === "string" && actual.includes(expected)) ||
          (Array.isArray(actual) && actual.some((item) => deepEqual(item, expected)));
        check(pass, `${format(actual)} to contain ${format(expected)}`);
      },
      toBeTruthy: () => check(Boolean(actual), `${format(actual)} to be truthy`),
      toBeFalsy: () => check(!actual, `${format(actual)} to be falsy`),
      toThrow: (expected) => {
        if (typeof actual !== "function") {
          throw new Error("expect(...).toThrow needs a function, e.g. expect(() => run()).toThrow()");
        }
        let thrown: unknown;
        let didThrow = false;
        try {
          (actual as () => unknown)();
        } catch (err) {
          didThrow = true;
          thrown = err;
        }
        if (!didThrow) {
          check(false, "the function to throw, but it did not throw");
          return;
        }
        if (expected !== undefined) {
          const message = thrown instanceof Error ? thrown.message : String(thrown);
          const matches =
            typeof expected === "string" ? message.includes(expected) : expected.test(message);
          check(matches, `thrown error ${format(message)} to match ${format(String(expected))}`);
        } else {
          check(true, "the function to throw");
        }
      },
      toBeGreaterThan: (expected) =>
        check(
          typeof actual === "number" && actual > expected,
          `${format(actual)} to be greater than ${format(expected)}`,
        ),
      toBeLessThan: (expected) =>
        check(
          typeof actual === "number" && actual < expected,
          `${format(actual)} to be less than ${format(expected)}`,
        ),
    };
  };
  return { ...build(false), not: build(true) };
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

/** Run one test file synchronously and collect per-test results. */
export function runTestFile(node: WorkspaceNode): TestFileResult {
  const results: TestCaseResult[] = [];
  const output: string[] = [];
  const suiteStack: string[] = [];

  const test = (name: string, fn: () => unknown) => {
    const fullName = [...suiteStack, String(name)].join(" > ");
    const start = now();
    try {
      const returned = fn();
      const durationMs = Math.max(0, now() - start);
      if (isThenable(returned)) {
        // Avoid an unhandled rejection from the abandoned promise.
        Promise.resolve(returned).catch(() => undefined);
        results.push({
          name: fullName,
          pass: false,
          error: "Async tests are not supported yet — this runner is synchronous only.",
          durationMs,
        });
      } else {
        results.push({ name: fullName, pass: true, durationMs });
      }
    } catch (err) {
      results.push({
        name: fullName,
        pass: false,
        error: err instanceof Error ? err.message : String(err),
        durationMs: Math.max(0, now() - start),
      });
    }
  };

  const describe = (name: string, fn: () => void) => {
    suiteStack.push(String(name));
    try {
      fn();
    } catch (err) {
      results.push({
        name: suiteStack.join(" > "),
        pass: false,
        error: `Describe block failed: ${err instanceof Error ? err.message : String(err)}`,
        durationMs: 0,
      });
    } finally {
      suiteStack.pop();
    }
  };

  const assert = (condition: unknown, message?: string) => {
    if (!condition) throw new Error(message ?? "Assertion failed");
  };
  const assertEqual = (actual: unknown, expected: unknown, message?: string) => {
    if (!deepEqual(actual, expected)) {
      throw new Error(message ?? `Expected ${format(actual)} to equal ${format(expected)}`);
    }
  };

  const fakeConsole = {
    log: (...args: unknown[]) => output.push(args.map((a) => (typeof a === "string" ? a : format(a))).join(" ")),
    info: (...args: unknown[]) => output.push(args.map((a) => (typeof a === "string" ? a : format(a))).join(" ")),
    warn: (...args: unknown[]) => output.push("⚠ " + args.map((a) => (typeof a === "string" ? a : format(a))).join(" ")),
    error: (...args: unknown[]) => output.push("✖ " + args.map((a) => (typeof a === "string" ? a : format(a))).join(" ")),
  };

  let error: string | undefined;
  try {
    const fn = new Function(
      "test",
      "it",
      "describe",
      "expect",
      "assert",
      "assertEqual",
      "console",
      `"use strict";\n${node.content ?? ""}`,
    );
    fn(test, test, describe, makeExpect, assert, assertEqual, fakeConsole);
  } catch (err) {
    error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  }

  return error === undefined
    ? { path: node.path, results, output }
    : { path: node.path, results, output, error };
}

/** Discover and run every test file in the workspace. */
export function runAllTests(nodes: WorkspaceNode[]): TestFileResult[] {
  return discoverTestFiles(nodes).map(runTestFile);
}

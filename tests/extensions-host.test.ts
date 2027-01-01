import { afterEach, describe, expect, it } from "vitest";
import {
  ExtensionHost,
  buildWorkerSource,
  isRpcMessage,
  makeRpcRequest,
  type ExtApiHandler,
} from "@/lib/extHost";

describe("buildWorkerSource", () => {
  const source = buildWorkerSource();

  it("contains the whytrl API surface", () => {
    for (const name of [
      "registerCommand",
      "showInformationMessage",
      "showErrorMessage",
      "showInputBox",
      "getSelection",
      "insertText",
      "replaceSelection",
      "getActiveFile",
      "getText",
      "replaceAll",
      "listFiles",
      "readFile",
      "setContent",
      "setItem",
      "removeItem",
      "createChannel",
      "appendLine",
      "storage",
      "activate",
      "deactivate",
    ]) {
      expect(source).toContain(name);
    }
  });

  it("has no DOM access", () => {
    // editor.document is the vscode shim's document object, not the DOM.
    expect(source).not.toContain("window.document");
    expect(source).not.toContain("document.createElement");
    expect(source).not.toContain("document.querySelector");
    expect(source).not.toContain("document.body");
  });

  it("allows require('whytrl') and require('vscode'), blocks Node modules", () => {
    expect(source).toContain("name === 'whytrl'");
    expect(source).toContain("name === 'vscode'");
    expect(source).toContain("Cannot find module");
    expect(source).toContain("Node.js module");
  });
});

describe("RPC message shaping", () => {
  it("makeRpcRequest builds a typed request", () => {
    expect(makeRpcRequest(1, "editor.getSelection", {})).toEqual({
      type: "rpc",
      id: 1,
      method: "editor.getSelection",
      params: {},
    });
    expect(makeRpcRequest(2, "storage.get", { key: "k" })).toEqual({
      type: "rpc",
      id: 2,
      method: "storage.get",
      params: { key: "k" },
    });
    expect(makeRpcRequest(3, "workspace.listFiles", undefined)).toEqual({
      type: "rpc",
      id: 3,
      method: "workspace.listFiles",
      params: null,
    });
  });

  it("isRpcMessage accepts only well-formed RPC requests", () => {
    expect(isRpcMessage(makeRpcRequest(1, "a.b", {}))).toBe(true);
    expect(isRpcMessage({ type: "rpc", id: 0, method: "x", params: null })).toBe(true);

    expect(isRpcMessage(null)).toBe(false);
    expect(isRpcMessage(undefined)).toBe(false);
    expect(isRpcMessage("rpc")).toBe(false);
    expect(isRpcMessage({})).toBe(false);
    expect(isRpcMessage({ type: "log", line: "hi" })).toBe(false);
    expect(isRpcMessage({ type: "rpc", method: "x", params: {} })).toBe(false);
    expect(isRpcMessage({ type: "rpc", id: "1", method: "x", params: {} })).toBe(false);
    expect(isRpcMessage({ type: "rpc", id: 1, params: {} })).toBe(false);
    expect(isRpcMessage({ type: "rpc", id: 1, method: "x" })).toBe(false);
  });
});

describe("ExtensionHost without Web Workers (node/SSR)", () => {
  it("fails gracefully instead of throwing", async () => {
    // Node test env has no global Worker.
    expect(typeof (globalThis as Record<string, unknown>).Worker).toBe(
      "undefined",
    );
    const logs: string[] = [];
    const host = new ExtensionHost(
      async () => null,
      (_extId, line) => logs.push(line),
    );

    const result = await host.activate({ id: "pub.ext", main: "" });
    expect(result.ok).toBe(false);
    expect(result.error).toContain(
      "Web Workers are not available in this environment",
    );
    expect(host.isActive("pub.ext")).toBe(false);
    expect(host.activeIds()).toEqual([]);

    const exec = await host.executeCommand("pub.ext", "ext.hello");
    expect(exec.ok).toBe(false);
    expect(exec.error).toContain("not active");

    expect(() => host.deactivate("pub.ext")).not.toThrow();
    expect(() => host.disposeAll()).not.toThrow();
  });
});

/**
 * Minimal fake Worker: captures the bootstrap source from the Blob URL and
 * evaluates it against a `self` shim, with microtask message delivery.
 * This simulates the real worker closely enough to test the full
 * activate / RPC / execute round-trip deterministically.
 */
class FakeBlob {
  readonly source: string;
  constructor(parts: string[]) {
    this.source = parts.join("");
  }
}

interface FakeSelf {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage: (message: unknown) => void;
  addEventListener: () => void;
  whytrl?: unknown;
}

class FakeWorker {
  static instances: FakeWorker[] = [];
  static blobSources = new Map<string, string>();

  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  terminated = false;
  private readonly selfShim: FakeSelf;

  constructor(url: string) {
    FakeWorker.instances.push(this);
    const source = FakeWorker.blobSources.get(url);
    if (source === undefined) throw new Error(`Unknown blob URL: ${url}`);
    const selfShim: FakeSelf = {
      onmessage: null,
      postMessage: (message) => {
        queueMicrotask(() => this.onmessage?.({ data: message }));
      },
      addEventListener: () => {},
    };
    this.selfShim = selfShim;
    const run = new Function("self", "console", source);
    run(selfShim, console);
  }

  postMessage(message: unknown): void {
    queueMicrotask(() => this.selfShim.onmessage?.({ data: message }));
  }

  terminate(): void {
    this.terminated = true;
  }
}

let restoreEnv: (() => void) | null = null;

function installFakeWorkerEnv(): void {
  FakeWorker.instances = [];
  FakeWorker.blobSources = new Map();
  const globals = globalThis as Record<string, unknown>;
  const urlStatics = URL as unknown as Record<string, unknown>;
  const original = {
    Worker: globals.Worker,
    Blob: globals.Blob,
    createObjectURL: urlStatics.createObjectURL,
    revokeObjectURL: urlStatics.revokeObjectURL,
  };
  let seq = 0;
  globals.Worker = FakeWorker;
  globals.Blob = FakeBlob;
  urlStatics.createObjectURL = (blob: FakeBlob) => {
    const url = `blob:fake-${++seq}`;
    FakeWorker.blobSources.set(url, blob.source);
    return url;
  };
  urlStatics.revokeObjectURL = (url: string) => {
    FakeWorker.blobSources.delete(url);
  };
  restoreEnv = () => {
    globals.Worker = original.Worker;
    globals.Blob = original.Blob;
    urlStatics.createObjectURL = original.createObjectURL;
    urlStatics.revokeObjectURL = original.revokeObjectURL;
  };
}

afterEach(() => {
  restoreEnv?.();
  restoreEnv = null;
  // The bootstrap sets the worker-global `whytrl`; in the fake worker that
  // lands on Node's globalThis, so clean it up between tests.
  delete (globalThis as Record<string, unknown>).whytrl;
});

/** Flush pending microtasks (fake worker message delivery). */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

describe("ExtensionHost with a fake Worker", () => {
  it("activates, round-trips RPC, executes commands, deactivates", async () => {
    installFakeWorkerEnv();
    const calls: Array<{ extId: string; method: string; params: unknown }> =
      [];
    const logs: Array<{ extId: string; line: string }> = [];
    const handler: ExtApiHandler = async (extId, method, params) => {
      calls.push({ extId, method, params });
      if (method === "storage.get") return "stored-value";
      if (method === "editor.getSelection") return { text: "selected!" };
      return null;
    };
    const host = new ExtensionHost(handler, (extId, line) =>
      logs.push({ extId, line }),
    );

    const code = [
      "const whytrl = require('whytrl');",
      "exports.activate = async (context) => {",
      "  const value = await context.storage.get('greeting');",
      "  console.log('activated with', value, 'for', context.extensionId);",
      "  context.subscriptions.push(",
      "    whytrl.commands.registerCommand('test.hello', async (args) => {",
      "      const selection = await whytrl.editor.getSelection();",
      "      await whytrl.window.showInformationMessage(",
      "        'Hello ' + args.name + ': ' + selection.text",
      "      );",
      "      await whytrl.storage.set('lastRun', args.name);",
      "    })",
      "  );",
      "};",
      "exports.deactivate = () => { console.log('deactivate called'); };",
    ].join("\n");

    const result = await host.activate({ id: "pub.test", main: code });
    expect(result).toEqual({ ok: true });
    expect(host.isActive("pub.test")).toBe(true);
    expect(host.activeIds()).toEqual(["pub.test"]);
    expect(calls).toContainEqual({
      extId: "pub.test",
      method: "storage.get",
      params: { key: "greeting" },
    });
    expect(logs.map((l) => l.line)).toContain(
      "activated with stored-value for pub.test",
    );

    // Idempotent: no second worker.
    const again = await host.activate({ id: "pub.test", main: code });
    expect(again.ok).toBe(true);
    expect(FakeWorker.instances).toHaveLength(1);

    const exec = await host.executeCommand("pub.test", "test.hello", {
      name: "WHYTRL",
    });
    expect(exec).toEqual({ ok: true });
    expect(calls).toContainEqual({
      extId: "pub.test",
      method: "window.showInformationMessage",
      params: { message: "Hello WHYTRL: selected!" },
    });
    expect(calls).toContainEqual({
      extId: "pub.test",
      method: "storage.set",
      params: { key: "lastRun", value: "WHYTRL" },
    });

    const missing = await host.executeCommand("pub.test", "test.nope");
    expect(missing.ok).toBe(false);
    expect(missing.error).toContain("test.nope");

    host.deactivate("pub.test");
    expect(host.isActive("pub.test")).toBe(false);
    expect(host.activeIds()).toEqual([]);
    await flush();
    expect(logs.map((l) => l.line)).toContain("deactivate called");
    expect(FakeWorker.instances[0].terminated).toBe(true);

    const after = await host.executeCommand("pub.test", "test.hello");
    expect(after.ok).toBe(false);
    expect(after.error).toContain("not active");
  });

  it("reports activate() throws and syntax errors without crashing", async () => {
    installFakeWorkerEnv();
    const logs: string[] = [];
    const host = new ExtensionHost(
      async () => null,
      (_extId, line) => logs.push(line),
    );

    const thrown = await host.activate({
      id: "pub.boom",
      main: "exports.activate = () => { throw new Error('kaboom'); };",
    });
    expect(thrown.ok).toBe(false);
    expect(thrown.error).toContain("kaboom");
    expect(host.isActive("pub.boom")).toBe(false);
    expect(logs.some((line) => line.includes("kaboom"))).toBe(true);

    const syntax = await host.activate({
      id: "pub.syntax",
      main: "exports.activate = ( => {",
    });
    expect(syntax.ok).toBe(false);
    expect(syntax.error).toBeTruthy();
    expect(host.isActive("pub.syntax")).toBe(false);

    const badRequire = await host.activate({
      id: "pub.node",
      main: "const fs = require('fs'); exports.activate = () => {};",
    });
    expect(badRequire.ok).toBe(false);
    expect(badRequire.error).toContain("Node.js module");
    expect(badRequire.error).toContain("not available in WHYTRL Code");
    expect(host.activeIds()).toEqual([]);
  });

  it("turns host handler errors into rejected promises in the worker", async () => {
    installFakeWorkerEnv();
    const host = new ExtensionHost(
      async (_extId, method) => {
        if (method === "editor.getSelection") {
          throw new Error("no editor open");
        }
        return null;
      },
      () => {},
    );
    const code = [
      "exports.activate = (context) => {",
      "  whytrl.commands.registerCommand('test.read', async () => {",
      "    await whytrl.editor.getSelection();",
      "  });",
      "};",
    ].join("\n");
    expect((await host.activate({ id: "pub.err", main: code })).ok).toBe(
      true,
    );
    const exec = await host.executeCommand("pub.err", "test.read");
    expect(exec.ok).toBe(false);
    expect(exec.error).toContain("no editor open");
    // The extension itself survives a failed command.
    expect(host.isActive("pub.err")).toBe(true);
    host.disposeAll();
    await flush();
    expect(host.activeIds()).toEqual([]);
  });

  it("times out a hung command but keeps the worker", async () => {
    installFakeWorkerEnv();
    const host = new ExtensionHost(async () => null, () => {}, {
      commandTimeoutMs: 50,
    });
    const code = [
      "exports.activate = () => {",
      "  whytrl.commands.registerCommand('test.hang', () => new Promise(() => {}));",
      "};",
    ].join("\n");
    expect((await host.activate({ id: "pub.hang", main: code })).ok).toBe(
      true,
    );
    const exec = await host.executeCommand("pub.hang", "test.hang");
    expect(exec.ok).toBe(false);
    expect(exec.error).toContain("did not finish within 50ms");
    expect(host.isActive("pub.hang")).toBe(true);
    host.disposeAll();
  });

  it("times out a hung activate() and terminates the worker", async () => {
    installFakeWorkerEnv();
    const host = new ExtensionHost(async () => null, () => {}, {
      activateTimeoutMs: 50,
    });
    const result = await host.activate({
      id: "pub.slow",
      main: "exports.activate = () => new Promise(() => {});",
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("did not finish activating within 50ms");
    expect(host.isActive("pub.slow")).toBe(false);
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });

  it("disposeAll deactivates every extension", async () => {
    installFakeWorkerEnv();
    const host = new ExtensionHost(async () => null, () => {});
    const code = "exports.activate = () => {};";
    await host.activate({ id: "pub.one", main: code });
    await host.activate({ id: "pub.two", main: code });
    expect(host.activeIds().sort()).toEqual(["pub.one", "pub.two"]);
    host.disposeAll();
    expect(host.activeIds()).toEqual([]);
    await flush();
    expect(FakeWorker.instances.every((w) => w.terminated)).toBe(true);
  });
});

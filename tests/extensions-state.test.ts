import { describe, expect, it } from "vitest";
import { GALLERY } from "@/lib/extGallery";
import {
  configValue,
  defaultInstalled,
  installExtension,
  isPackEnabled,
  setExtensionConfig,
  setExtensionEnabled,
  uninstallExtension,
  updateAvailable,
} from "@/lib/extState";

describe("installed extension state", () => {
  it("pre-installs the 9 built-in packs, বাংলা UI disabled by default", () => {
    const installed = defaultInstalled();
    expect(installed).toHaveLength(9);
    expect(isPackEnabled(installed, "formatter")).toBe(true);
    expect(isPackEnabled(installed, "language-bn")).toBe(false);
    expect(isPackEnabled(installed, "todo-tools")).toBe(false);
  });

  it("migrates v3.0 toggle choices", () => {
    const installed = defaultInstalled({ formatter: false, "language-bn": true });
    expect(isPackEnabled(installed, "formatter")).toBe(false);
    expect(isPackEnabled(installed, "language-bn")).toBe(true);
  });

  it("installs a gallery extension enabled, then updates preserving state", () => {
    const todo = GALLERY.find((g) => g.manifest.name === "todo-tools")!;
    const first = installExtension(defaultInstalled(), {
      manifest: todo.manifest,
      main: todo.main,
      readme: todo.readme,
      source: "gallery",
    });
    expect(first.action).toBe("installed");
    expect(isPackEnabled(first.list, "todo-tools")).toBe(true);

    let list = setExtensionEnabled(first.list, first.id, false);
    list = setExtensionConfig(list, first.id, "x", 1);
    const newer = { ...todo.manifest, version: "9.9.9" };
    const second = installExtension(list, {
      manifest: newer,
      main: todo.main,
      source: "gallery",
    });
    expect(second.action).toBe("updated");
    const ext = second.list.find((e) => e.id === first.id)!;
    expect(ext.manifest.version).toBe("9.9.9");
    expect(ext.enabled).toBe(false);
    expect(ext.config.x).toBe(1);
    expect(updateAvailable(ext)).toBeUndefined();
  });

  it("uninstall removes only that extension", () => {
    const installed = defaultInstalled();
    const next = uninstallExtension(installed, "whytrl.formatter");
    expect(next).toHaveLength(8);
    expect(isPackEnabled(next, "formatter")).toBe(false);
    expect(isPackEnabled(next, "lint-plus")).toBe(true);
  });

  it("configValue falls back to manifest default", () => {
    const installed = defaultInstalled();
    const lint = installed.find((e) => e.manifest.name === "lint-plus")!;
    expect(configValue(lint, "lintPlus.maxLineLength")).toBe(120);
    const changed = setExtensionConfig(installed, lint.id, "lintPlus.maxLineLength", 80);
    expect(
      configValue(changed.find((e) => e.id === lint.id)!, "lintPlus.maxLineLength"),
    ).toBe(80);
  });
});

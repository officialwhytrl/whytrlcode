import { describe, expect, it } from "vitest";
import {
  clampBottomHeight,
  clampSidebarWidth,
  defaultSidebarOpen,
  effectiveSidebarWidth,
  isMobileWidth,
  sanitizeLayout,
} from "@/lib/layout";

describe("layout (v3.2 sidebar fix)", () => {
  it("treats <=760px as mobile", () => {
    expect(isMobileWidth(390)).toBe(true);
    expect(isMobileWidth(760)).toBe(true);
    expect(isMobileWidth(761)).toBe(false);
    expect(isMobileWidth(1440)).toBe(false);
  });

  it("starts closed on phones, open on desktop, unless the user chose", () => {
    expect(defaultSidebarOpen(390, null)).toBe(false);
    expect(defaultSidebarOpen(390, undefined)).toBe(false);
    expect(defaultSidebarOpen(1440, null)).toBe(true);
    // Remembered preference wins on both form factors.
    expect(defaultSidebarOpen(390, true)).toBe(true);
    expect(defaultSidebarOpen(1440, false)).toBe(false);
  });

  it("clamps sidebar width to a sensible range", () => {
    expect(clampSidebarWidth(260)).toBe(260);
    expect(clampSidebarWidth(50)).toBe(180);
    expect(clampSidebarWidth(5000)).toBe(560);
    expect(clampSidebarWidth(Number.NaN)).toBe(260);
  });

  it("assistant wants 360px but never overflows a phone viewport", () => {
    expect(effectiveSidebarWidth(260, 1440, "assistant")).toBe(360);
    expect(effectiveSidebarWidth(260, 390, "assistant")).toBe(358); // 92vw
    expect(effectiveSidebarWidth(260, 320, "assistant")).toBe(294);
    expect(effectiveSidebarWidth(260, 390, "explorer")).toBe(260);
    expect(effectiveSidebarWidth(560, 390, "explorer")).toBe(358);
    expect(effectiveSidebarWidth(420, 1440, "explorer")).toBe(420);
  });

  it("clamps bottom panel height", () => {
    expect(clampBottomHeight(220, 900)).toBe(220);
    expect(clampBottomHeight(10, 900)).toBe(100);
    expect(clampBottomHeight(5000, 900)).toBe(630); // 70vh
    expect(clampBottomHeight(Number.NaN, 900)).toBe(220);
  });

  it("sanitizes persisted layout, dropping junk", () => {
    expect(sanitizeLayout(null)).toEqual({});
    expect(sanitizeLayout("nope")).toEqual({});
    expect(sanitizeLayout({ sidebarOpen: "yes", sidebarWidth: 9999, bottomHeight: 5 })).toEqual({
      sidebarWidth: 560,
      bottomHeight: 100,
    });
    expect(sanitizeLayout({ sidebarOpen: false, sidebarWidth: 300, bottomHeight: 240 })).toEqual({
      sidebarOpen: false,
      sidebarWidth: 300,
      bottomHeight: 240,
    });
  });
});

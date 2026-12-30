"use client";

import { EXTENSIONS, isEnabled, type ExtensionState } from "@/lib/extensions";

export interface ExtensionsPanelProps {
  state: ExtensionState;
  onToggle: (id: string) => void;
}

export default function ExtensionsPanel({ state, onToggle }: ExtensionsPanelProps) {
  const enabledCount = EXTENSIONS.filter((ext) => isEnabled(state, ext.id)).length;

  return (
    <div className="pad scroll" style={{ display: "flex", flexDirection: "column", gap: ".8rem" }}>
      <div>
        <h3 style={{ margin: "0 0 .25rem" }}>Extensions</h3>
        <p className="muted" style={{ margin: 0, fontSize: ".82rem" }}>
          Built-in WHYTRL Code packs ({enabledCount} of {EXTENSIONS.length} enabled) — not a
          marketplace and no third-party code. Toggling a pack changes editor behavior
          immediately.
        </p>
      </div>

      {EXTENSIONS.map((ext) => {
        const enabled = isEnabled(state, ext.id);
        return (
          <div
            key={ext.id}
            className="row"
            style={{ alignItems: "flex-start", gap: ".6rem" }}
          >
            <span style={{ fontSize: "1.25rem", lineHeight: 1.3 }} aria-hidden="true">
              {ext.icon}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: ".92rem" }}>
                {ext.name}{" "}
                <span
                  className={enabled ? "ok-t" : "muted"}
                  style={{ fontWeight: 400, fontSize: ".78rem" }}
                >
                  {enabled ? "● Enabled" : "○ Disabled"}
                </span>
              </div>
              <div className="muted" style={{ fontSize: ".83rem" }}>
                {ext.description}
              </div>
            </div>
            <button
              className={enabled ? "btn small" : "btn primary small"}
              onClick={() => onToggle(ext.id)}
            >
              {enabled ? "Disable" : "Enable"}
            </button>
          </div>
        );
      })}
    </div>
  );
}

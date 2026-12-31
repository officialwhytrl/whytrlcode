"use client";

/**
 * Extensions view (v3.1) — VS Code-style gallery + installed management.
 *
 * Honest scope: the WHYTRL Extension Gallery is built into the editor
 * (no hosted marketplace yet, no download counts or ratings). Third-party
 * extensions install from .whyext files / URLs / declarative VS Code
 * imports, and code extensions run sandboxed in a Web Worker.
 */

import { useMemo, useRef, useState } from "react";
import { GALLERY, type GalleryExtension } from "@/lib/extGallery";
import { extId, permissionsOf, type ExtManifest } from "@/lib/extManifest";
import {
  configValue,
  isCodeExtension,
  updateAvailable,
  type InstalledExtension,
} from "@/lib/extState";
import { markdownToHtml } from "@/lib/run";
import { ExtIcon, Icon } from "./icons";

export interface ExtensionsPanelProps {
  installed: InstalledExtension[];
  /** Extension ids whose worker host is currently activated. */
  activeIds: string[];
  onInstallGallery: (gallery: GalleryExtension) => void;
  onSetEnabled: (id: string, enabled: boolean) => void;
  onUninstall: (id: string) => void;
  onUpdate: (id: string) => void;
  onInstallFile: (files: FileList) => void;
  onInstallUrl: () => void;
  onCreateExtension: () => void;
  onPackageExtension: () => void;
  onConfig: (id: string, key: string, value: unknown) => void;
}

type Tab = "all" | "installed" | "enabled" | "disabled" | "recommended";

interface Row {
  id: string;
  manifest: ExtManifest;
  readme?: string;
  gallery?: GalleryExtension;
  installedExt?: InstalledExtension;
}

const PERMISSION_LABELS: Record<string, string> = {
  "editor.read": "Read the active editor (selection and file text)",
  "editor.write": "Edit the active file (insert / replace text)",
  "workspace.read": "Read workspace file names and contents",
  "ui.message": "Show messages and input boxes",
  storage: "Store its own settings data in this browser",
};

export default function ExtensionsPanel(props: ExtensionsPanelProps) {
  const { installed, activeIds } = props;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [tab, setTab] = useState<Tab>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const rows: Row[] = useMemo(() => {
    const byId = new Map<string, Row>();
    for (const g of GALLERY) {
      byId.set(extId(g.manifest), {
        id: extId(g.manifest),
        manifest: g.manifest,
        readme: g.readme,
        gallery: g,
      });
    }
    for (const ext of installed) {
      const existing = byId.get(ext.id);
      byId.set(ext.id, {
        id: ext.id,
        manifest: ext.manifest,
        readme: ext.readme ?? existing?.readme,
        gallery: existing?.gallery,
        installedExt: ext,
      });
    }
    return [...byId.values()].sort((a, b) =>
      (a.manifest.displayName ?? a.manifest.name).localeCompare(
        b.manifest.displayName ?? b.manifest.name,
      ),
    );
  }, [installed]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) for (const c of r.manifest.categories ?? []) set.add(c);
    return ["All", ...[...set].sort()];
  }, [rows]);

  const visible = rows.filter((r) => {
    if (tab === "installed" && !r.installedExt) return false;
    if (tab === "enabled" && !r.installedExt?.enabled) return false;
    if (tab === "disabled" && !(r.installedExt && !r.installedExt.enabled)) return false;
    if (tab === "recommended" && (r.installedExt || !r.gallery?.recommended)) return false;
    if (category !== "All" && !(r.manifest.categories ?? []).includes(category)) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const hay = [
      r.manifest.displayName ?? "",
      r.manifest.name,
      r.manifest.publisher,
      r.manifest.description ?? "",
      ...(r.manifest.categories ?? []),
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const selected = rows.find((r) => r.id === selectedId) ?? null;
  const enabledCount = installed.filter((e) => e.enabled).length;

  if (selected) {
    return (
      <ExtensionDetails
        row={selected}
        active={activeIds.includes(selected.id)}
        onBack={() => setSelectedId(null)}
        {...props}
      />
    );
  }

  return (
    <div className="pad scroll" style={{ display: "flex", flexDirection: "column", gap: ".7rem" }}>
      <div>
        <h3 style={{ margin: "0 0 .25rem" }}>Extensions</h3>
        <p className="muted" style={{ margin: 0, fontSize: ".82rem" }}>
          WHYTRL Extension Gallery — {installed.length} installed, {enabledCount} enabled.
          Code extensions run sandboxed in a Web Worker and ask permission before first
          activation. No hosted marketplace yet: install third-party extensions from a
          .whyext file or URL.
        </p>
      </div>

      <input
        className="field"
        placeholder="Search extensions…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search extensions"
      />
      <select
        className="field"
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        aria-label="Category"
      >
        {categories.map((c) => (
          <option key={c} value={c}>{c === "All" ? "All categories" : c}</option>
        ))}
      </select>
      <div className="seg" role="tablist" aria-label="Extension filter" style={{ flexWrap: "wrap" }}>
        {(["all", "installed", "enabled", "disabled", "recommended"] as Tab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      <div className="row" style={{ flexWrap: "wrap" }}>
        <button className="btn small" onClick={() => fileRef.current?.click()}>
          Install from file…
        </button>
        <button className="btn small" onClick={props.onInstallUrl}>Install from URL…</button>
        <button className="btn small" onClick={props.onCreateExtension}>Create Extension</button>
        <button className="btn small" onClick={props.onPackageExtension}>Package Extension</button>
        <input
          ref={fileRef}
          type="file"
          hidden
          accept=".whyext,.vsix,.zip,.json"
          aria-label="Install extension from file"
          onChange={(e) => {
            if (e.target.files?.length) props.onInstallFile(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      <p className="muted" style={{ margin: 0, fontSize: ".78rem" }}>
        .whyext packages and JSON manifests install fully. VS Code .vsix / theme / snippet
        imports apply declarative contributions only (themes, snippets, languages) — VS Code
        code extensions are not compatible with WHYTRL Code&apos;s API.
      </p>

      {visible.length === 0 && (
        <div className="empty-state">
          <Icon name="extensions" size={34} />
          <p>No extensions match your search.</p>
        </div>
      )}
      {visible.map((row) => (
        <ExtensionCard
          key={row.id}
          row={row}
          active={activeIds.includes(row.id)}
          onOpen={() => setSelectedId(row.id)}
          {...props}
        />
      ))}
    </div>
  );
}

function StateBadge({ row, active }: { row: Row; active: boolean }) {
  if (!row.installedExt) {
    return (
      row.gallery?.recommended ? (
        <span className="badge-pill recommended"><Icon name="star" size={12} /> Recommended</span>
      ) : (
        <span className="badge-pill">Not installed</span>
      )
    );
  }
  if (!row.installedExt.enabled) return <span className="badge-pill"><Icon name="circle" size={11} /> Disabled</span>;
  return (
    <span className="badge-pill on">
      <Icon name="dot" size={9} /> Enabled{active ? " · active" : ""}
      {updateAvailable(row.installedExt) ? " · update available" : ""}
    </span>
  );
}

function ActionButtons({
  row,
  onInstallGallery,
  onSetEnabled,
  onUninstall,
  onUpdate,
}: { row: Row } & ExtensionsPanelProps) {
  const ext = row.installedExt;
  if (!ext) {
    return row.gallery ? (
      <button className="btn primary small" onClick={() => onInstallGallery(row.gallery!)}>
        Install
      </button>
    ) : null;
  }
  return (
    <span className="row" style={{ flexWrap: "wrap" }}>
      {updateAvailable(ext) && (
        <button className="btn primary small" onClick={() => onUpdate(ext.id)}>Update</button>
      )}
      <button className="btn small" onClick={() => onSetEnabled(ext.id, !ext.enabled)}>
        {ext.enabled ? "Disable" : "Enable"}
      </button>
      <button
        className="btn small"
        onClick={() => {
          if (window.confirm(`Uninstall ${ext.manifest.displayName ?? ext.manifest.name}?`)) {
            onUninstall(ext.id);
          }
        }}
      >
        Uninstall
      </button>
    </span>
  );
}

function ExtensionCard({
  row,
  active,
  onOpen,
  ...props
}: { row: Row; active: boolean; onOpen: () => void } & ExtensionsPanelProps) {
  const m = row.manifest;
  return (
    <div className="row ext-card" style={{ alignItems: "flex-start", gap: ".75rem", padding: ".55rem .4rem", borderRadius: 10 }}>
      <ExtIcon name={m.displayName ?? m.name} size={42} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <button
          onClick={onOpen}
          style={{
            background: "none", border: 0, padding: 0, color: "inherit",
            fontWeight: 600, fontSize: ".92rem", textAlign: "left",
          }}
        >
          {m.displayName ?? m.name}
        </button>{" "}
        <span style={{ fontSize: ".78rem" }}>
          <StateBadge row={row} active={active} />
        </span>
        <div className="muted" style={{ fontSize: ".8rem" }}>
          {m.publisher} · v{m.version}
          {m.categories?.length ? ` · ${m.categories.join(", ")}` : ""}
        </div>
        <div className="muted" style={{ fontSize: ".83rem" }}>{m.description}</div>
        <div style={{ marginTop: ".35rem" }}>
          <ActionButtons row={row} {...props} />
        </div>
      </div>
    </div>
  );
}

function ExtensionDetails({
  row,
  active,
  onBack,
  onConfig,
  ...props
}: { row: Row; active: boolean; onBack: () => void } & ExtensionsPanelProps) {
  const m = row.manifest;
  const ext = row.installedExt;
  const c = m.contributes ?? {};
  const permissions = permissionsOf(m);
  const contributionLines: string[] = [
    ...(c.commands ?? []).map((cmd) => `Command: ${cmd.title} (${cmd.command})`),
    ...(c.keybindings ?? []).map((k) => `Keybinding: ${k.key} → ${k.command}`),
    ...(c.themes ?? []).map((t) => `Theme: ${t.label}`),
    ...(c.snippets ?? []).map((s) => `Snippet: ${s.prefix} (${s.language})`),
    ...(c.languages ?? []).map((l) => `Language: ${l.id} (${l.extensions.join(", ")})`),
    ...(c.views ?? []).map((v) => `View: ${v.name} (${v.id})`),
    ...Object.entries(c.menus ?? {}).flatMap(([menu, items]) =>
      items.map((i) => `Menu ${menu}: ${i.command}`),
    ),
    ...Object.keys(c.configuration?.properties ?? {}).map((k) => `Setting: ${k}`),
  ];
  const isCode = Boolean((ext && isCodeExtension(ext)) || m.main || m.browser);

  return (
    <div className="pad scroll" style={{ display: "flex", flexDirection: "column", gap: ".7rem" }}>
      <button className="btn small" style={{ alignSelf: "flex-start" }} onClick={onBack}>
        <Icon name="arrow-left" size={14} /> Extensions
      </button>
      <div className="row" style={{ alignItems: "flex-start", gap: ".6rem" }}>
        <ExtIcon name={m.displayName ?? m.name} size={54} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>
            {m.displayName ?? m.name}
          </div>
          <div className="muted" style={{ fontSize: ".82rem" }}>
            {m.publisher} · v{m.version} · {row.id}
          </div>
          <div className="muted" style={{ fontSize: ".85rem" }}>{m.description}</div>
          <div style={{ fontSize: ".8rem", marginTop: ".2rem" }}>
            <StateBadge row={row} active={active} />
            {ext && <span className="muted"> · source: {ext.source}</span>}
          </div>
        </div>
      </div>
      <ActionButtons row={row} onConfig={onConfig} {...props} />

      <div className="muted" style={{ fontSize: ".82rem", lineHeight: 1.7 }}>
        <div>Categories: {m.categories?.join(", ") || "—"}</div>
        <div>Engines: whytrl {m.engines?.whytrl ?? "(any)"}</div>
        <div>
          Type: {isCode
            ? "Code extension (sandboxed Web Worker host)"
            : "Declarative (no code runs)"}
        </div>
        <div>
          Activation: {m.activationEvents?.length ? m.activationEvents.join(", ") : "—"}
        </div>
      </div>

      <div>
        <h4 style={{ margin: "0 0 .3rem" }}>Permissions</h4>
        {permissions.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            None — declarative contributions only.
          </p>
        ) : (
          <ul className="muted" style={{ margin: 0, paddingLeft: "1.1rem", fontSize: ".83rem" }}>
            {permissions.map((p) => (
              <li key={p}>{PERMISSION_LABELS[p] ?? p} <code>({p})</code></li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h4 style={{ margin: "0 0 .3rem" }}>Contributions</h4>
        {contributionLines.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Built-in behavior pack.</p>
        ) : (
          <ul className="muted" style={{ margin: 0, paddingLeft: "1.1rem", fontSize: ".83rem" }}>
            {contributionLines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        )}
      </div>

      {ext && c.configuration?.properties && (
        <div>
          <h4 style={{ margin: "0 0 .3rem" }}>
            Settings{c.configuration.title ? ` — ${c.configuration.title}` : ""}
          </h4>
          {Object.entries(c.configuration.properties).map(([key, prop]) => {
            const value = configValue(ext, key);
            return (
              <label key={key} className="muted" style={{ display: "block", marginBottom: ".5rem" }}>
                {key}
                {prop.description ? ` — ${prop.description}` : ""}
                {prop.type === "boolean" ? (
                  <input
                    type="checkbox"
                    checked={Boolean(value)}
                    onChange={(e) => onConfig(ext.id, key, e.target.checked)}
                    style={{ marginLeft: ".5rem" }}
                  />
                ) : prop.enum ? (
                  <select
                    className="field"
                    style={{ marginTop: ".25rem" }}
                    value={String(value ?? prop.default ?? "")}
                    onChange={(e) => onConfig(ext.id, key, e.target.value)}
                  >
                    {prop.enum.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="field"
                    style={{ marginTop: ".25rem" }}
                    type={prop.type === "number" ? "number" : "text"}
                    defaultValue={String(value ?? "")}
                    key={String(value ?? "")}
                    onBlur={(e) =>
                      onConfig(
                        ext.id,
                        key,
                        prop.type === "number" ? Number(e.target.value) : e.target.value,
                      )
                    }
                  />
                )}
              </label>
            );
          })}
        </div>
      )}

      {row.readme && (
        <div>
          <h4 style={{ margin: "0 0 .3rem" }}>README</h4>
          <div
            className="ext-readme"
            style={{ fontSize: ".86rem", lineHeight: 1.55 }}
            dangerouslySetInnerHTML={{ __html: markdownToHtml(row.readme) }}
          />
        </div>
      )}
    </div>
  );
}

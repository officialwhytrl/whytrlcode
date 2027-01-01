"use client";

/**
 * Extensions view (v3.1) — VS Code-style gallery + installed management.
 *
 * Honest scope: the WHYTRL Extension Gallery is built into the editor
 * (no hosted marketplace yet, no download counts or ratings). Third-party
 * extensions install from .whyext files / URLs, and .vsix files import
 * with a compatibility report (v3.6): declarative contributions apply,
 * simple code extensions run on the vscode API shim, and anything needing
 * Node/native/language-server/debugger support is reported as skipped.
 * Not every VS Code extension can run here, and Marketplace terms
 * restrict Marketplace extensions in other editors.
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
import { t, type UiLang } from "@/lib/i18n";
import type { ExtCompatReport } from "@/lib/extCompat";
import { ExtIcon, Icon } from "./icons";

export interface ExtensionsPanelProps {
  lang?: UiLang;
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
  const lang: UiLang = props.lang ?? "en";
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
        <h3 style={{ margin: "0 0 .25rem" }}>{t(lang, "extensions")}</h3>
        <p className="muted" style={{ margin: 0, fontSize: ".82rem" }}>
          {installed.length} {t(lang, "extInstalledCount")}, {enabledCount}{" "}
          {t(lang, "extEnabledCount")}. {t(lang, "extGalleryNote")}
        </p>
        <p className="muted" style={{ margin: ".35rem 0 0", fontSize: ".82rem" }}>
          {t(lang, "extCompatNote")}
        </p>
      </div>

      <input
        className="field"
        placeholder={t(lang, "extSearch")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label={t(lang, "extSearch")}
      />
      <select
        className="field"
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        aria-label="Category"
      >
        {categories.map((c) => (
          <option key={c} value={c}>{c === "All" ? t(lang, "extAllCategories") : c}</option>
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
          {t(lang, "extInstallFromFile")}
        </button>
        <button className="btn small" onClick={props.onInstallUrl}>{t(lang, "extInstallFromUrl")}</button>
        <button className="btn small" onClick={props.onCreateExtension}>{t(lang, "extCreate")}</button>
        <button className="btn small" onClick={props.onPackageExtension}>{t(lang, "extPackage")}</button>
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
        {t(lang, "extInstallNote")}
      </p>

      {visible.length === 0 && (
        <div className="empty-state">
          <Icon name="extensions" size={34} />
          <p>{t(lang, "extNoMatch")}</p>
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

const REASON_LABELS: Record<string, { en: string; bn: string }> = {
  nodeApi: { en: "needs Node.js/desktop APIs (not in a browser sandbox)", bn: "Node.js/desktop API লাগে (browser sandbox-এ নেই)" },
  nativeBinary: { en: "native binary cannot run in a browser", bn: "native binary browser-এ চলতে পারে না" },
  tooLarge: { en: "too large to store in this browser", bn: "এই browser-এ রাখার জন্য খুব বড়" },
  moduleMissing: { en: "required module is not bundled in the package", bn: "প্রয়োজনীয় module package-এ নেই" },
  fileMissing: { en: "file not found in the package", bn: "package-এ file পাওয়া যায়নি" },
  invalidFile: { en: "file could not be parsed", bn: "file পড়া যায়নি" },
  codeCannotRun: { en: "extension code cannot run here", bn: "extension-এর code এখানে চলতে পারে না" },
  network: { en: "network stays blocked without declared capability + consent", bn: "ঘোষিত capability ও সম্মতি ছাড়া network বন্ধ থাকবে" },
  debugger: { en: "debugger API is not available", bn: "debugger API নেই" },
  tasks: { en: "task API is not available", bn: "task API নেই" },
  scm: { en: "source-control API is not available", bn: "source-control API নেই" },
  authentication: { en: "authentication API is not available", bn: "authentication API নেই" },
  notebooks: { en: "notebook API is not available", bn: "notebook API নেই" },
  testController: { en: "test controller API is not available", bn: "test controller API নেই" },
  chatApi: { en: "chat/language-model API is not available", bn: "chat/language-model API নেই" },
  webview: { en: "webviews cannot run in this editor", bn: "এই editor-এ webview চলতে পারে না" },
  treeView: { en: "tree views are not rendered (views show text content)", bn: "tree view দেখানো হয় না (view-তে লেখা দেখায়)" },
  terminal: { en: "extension terminals are not available", bn: "extension terminal নেই" },
  languageProvider: { en: "language providers (completion/hover/diagnostics) are not wired", bn: "language provider (completion/hover/diagnostics) যুক্ত নয়" },
  fsWrite: { en: "workspace files are read-only for extensions", bn: "extension-এর জন্য workspace file শুধু পড়া যায়" },
  fsProvider: { en: "file-system providers are not available", bn: "file-system provider নেই" },
  uriHandler: { en: "URI handlers are not available", bn: "URI handler নেই" },
  grammarHighlight: { en: "TextMate highlighting does not run; WHYTRL Code uses its own highlighter", bn: "TextMate highlighting চলে না; WHYTRL Code নিজের highlighter ব্যবহার করে" },
  menuUnsupported: { en: "this menu is not rendered in WHYTRL Code", bn: "এই menu WHYTRL Code-এ দেখানো হয় না" },
  viewContainer: { en: "custom view containers become sidebar views", bn: "custom view container sidebar view হয়ে যায়" },
  configType: { en: "only string/number/boolean settings are supported", bn: "শুধু string/number/boolean setting সমর্থিত" },
  contributionUnsupported: { en: "this contribution area is not supported", bn: "এই contribution ক্ষেত্র সমর্থিত নয়" },
  activationUnsupported: { en: "this activation event never fires here", bn: "এই activation event এখানে কখনো ঘটে না" },
};

export function CompatBadge({ lang, report }: { lang: UiLang; report?: ExtCompatReport }) {
  if (!report) return null;
  return (
    <span className="badge-pill" title={t(lang, `extCompat_${report.level}`)}>
      {t(lang, "extCompat")}: {t(lang, `extCompat_${report.level}`).split(" — ")[0]}
    </span>
  );
}

function CompatReport({ lang, report }: { lang: UiLang; report: ExtCompatReport }) {
  const bn = lang === "bn";
  return (
    <div>
      <h4 style={{ margin: "0 0 .3rem" }}>{t(lang, "extCompat")}</h4>
      <p className="muted" style={{ margin: "0 0 .4rem", fontSize: ".83rem" }}>
        {t(lang, `extCompat_${report.level}`)}
      </p>
      {report.applied.length > 0 && (
        <>
          <div className="muted" style={{ fontSize: ".82rem", fontWeight: 600 }}>
            {t(lang, "extCompatApplied")}
          </div>
          <ul className="muted" style={{ margin: "0 0 .4rem", paddingLeft: "1.1rem", fontSize: ".83rem" }}>
            {report.applied.map((entry, i) => (
              <li key={i}>{entry.area}: {entry.detail}</li>
            ))}
          </ul>
        </>
      )}
      {report.skipped.length > 0 && (
        <>
          <div className="muted" style={{ fontSize: ".82rem", fontWeight: 600 }}>
            {t(lang, "extCompatSkipped")}
          </div>
          <ul className="muted" style={{ margin: 0, paddingLeft: "1.1rem", fontSize: ".83rem" }}>
            {report.skipped.map((entry, i) => (
              <li key={i}>
                {entry.detail}
                {entry.reason && REASON_LABELS[entry.reason]
                  ? ` — ${bn ? REASON_LABELS[entry.reason].bn : REASON_LABELS[entry.reason].en}`
                  : ""}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function StateBadge({ row, active, lang = "en" }: { row: Row; active: boolean; lang?: UiLang }) {
  if (!row.installedExt) {
    return (
      row.gallery?.recommended ? (
        <span className="badge-pill recommended"><Icon name="star" size={12} /> {t(lang, "extRecommended")}</span>
      ) : (
        <span className="badge-pill">{t(lang, "extNotInstalled")}</span>
      )
    );
  }
  if (!row.installedExt.enabled) return <span className="badge-pill"><Icon name="circle" size={11} /> {t(lang, "extDisabled")}</span>;
  return (
    <span className="badge-pill on">
      <Icon name="dot" size={9} /> {t(lang, "extEnabled")}{active ? ` · ${t(lang, "extActive")}` : ""}
      {updateAvailable(row.installedExt) ? ` · ${t(lang, "extUpdateAvailable")}` : ""}
    </span>
  );
}

function ActionButtons({
  row,
  lang = "en",
  onInstallGallery,
  onSetEnabled,
  onUninstall,
  onUpdate,
}: { row: Row } & ExtensionsPanelProps) {
  const ext = row.installedExt;
  if (!ext) {
    return row.gallery ? (
      <button className="btn primary small" onClick={() => onInstallGallery(row.gallery!)}>
        {t(lang, "extInstall")}
      </button>
    ) : null;
  }
  return (
    <span className="row" style={{ flexWrap: "wrap" }}>
      {updateAvailable(ext) && (
        <button className="btn primary small" onClick={() => onUpdate(ext.id)}>{t(lang, "extUpdate")}</button>
      )}
      <button className="btn small" onClick={() => onSetEnabled(ext.id, !ext.enabled)}>
        {ext.enabled ? t(lang, "extDisable") : t(lang, "extEnable")}
      </button>
      <button
        className="btn small"
        onClick={() => {
          if (window.confirm(`Uninstall ${ext.manifest.displayName ?? ext.manifest.name}?`)) {
            onUninstall(ext.id);
          }
        }}
      >
        {t(lang, "extUninstall")}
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
  const lang: UiLang = props.lang ?? "en";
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
          <StateBadge row={row} active={active} lang={lang} />{" "}
          <CompatBadge lang={lang} report={m.compat} />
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
  const lang: UiLang = props.lang ?? "en";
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
        <Icon name="arrow-left" size={14} /> {t(lang, "extensions")}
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
            <StateBadge row={row} active={active} lang={lang} />{" "}
            <CompatBadge lang={lang} report={m.compat} />
            {ext && <span className="muted"> · {t(lang, "extSource")}: {ext.source}</span>}
          </div>
        </div>
      </div>
      <ActionButtons row={row} onConfig={onConfig} {...props} />

      <div className="muted" style={{ fontSize: ".82rem", lineHeight: 1.7 }}>
        <div>{t(lang, "extCategories")}: {m.categories?.join(", ") || "—"}</div>
        <div>
          Engines: whytrl {m.engines?.whytrl ?? "(any)"}
          {m.engines?.vscode ? ` · vscode ${m.engines.vscode}` : ""}
        </div>
        <div>{isCode ? t(lang, "extTypeCode") : t(lang, "extTypeDeclarative")}</div>
        <div>
          {t(lang, "extActivation")}: {m.activationEvents?.length ? m.activationEvents.join(", ") : "—"}
        </div>
      </div>

      {m.compat && <CompatReport lang={lang} report={m.compat} />}

      <div>
        <h4 style={{ margin: "0 0 .3rem" }}>{t(lang, "extPermissions")}</h4>
        {permissions.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            {t(lang, "extNoPermissions")}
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
        <h4 style={{ margin: "0 0 .3rem" }}>{t(lang, "extContributions")}</h4>
        {contributionLines.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{t(lang, "extBuiltInPack")}</p>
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
            {t(lang, "extSettings")}{c.configuration.title ? ` — ${c.configuration.title}` : ""}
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

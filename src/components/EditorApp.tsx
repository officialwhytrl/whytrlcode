"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { starterNodes } from "@/data/starter";
import { applyProposals, type FileProposal } from "@/lib/agent";
import { GALLERY, type GalleryExtension } from "@/lib/extGallery";
import { ExtensionHost } from "@/lib/extHost";
import {
  activationMatches,
  collectContributions,
  extId,
  permissionsOf,
} from "@/lib/extManifest";
import {
  packageWorkspaceExtension,
  parseExtensionPackage,
  scaffoldExtension,
} from "@/lib/extPackage";
import {
  configValue,
  defaultInstalled,
  installExtension,
  isCodeExtension,
  isPackEnabled,
  markConsented,
  setExtensionConfig,
  setExtensionEnabled,
  setExtensionStorage,
  uninstallExtension,
  type InstalledExtension,
} from "@/lib/extState";
import {
  createFile,
  createFolder,
  deleteNode,
  findNode,
  renameNode,
  updateContent,
} from "@/lib/fileTree";
import { formatCode } from "@/lib/formatter";
import { t, type UiLang } from "@/lib/i18n";
import {
  BOTTOM_DEFAULT_HEIGHT,
  MOBILE_BREAKPOINT,
  SIDEBAR_DEFAULT_WIDTH,
  clampBottomHeight,
  clampSidebarWidth,
  defaultSidebarOpen,
  effectiveSidebarWidth,
  sanitizeLayout,
  type LayoutPreference,
} from "@/lib/layout";
import {
  DEFAULT_KEYBINDINGS,
  matchKeybinding,
  type KeyAction,
} from "@/lib/keybindings";
import { outlineOf } from "@/lib/outline";
import { checkWorkspace, countProblems, type Problem } from "@/lib/problems";
import { findColors, isImagePath } from "@/lib/richViews";
import { runPython } from "@/lib/pythonRunner";
import {
  isStandaloneDisplay,
  registerServiceWorker,
  type BeforeInstallPromptEvent,
} from "@/lib/pwa";
import { buildHtmlPreview, canPreview, decideRunAction, markdownToHtml, runJavaScript } from "@/lib/run";
import {
  SETTINGS_SYNC_FILENAME,
  buildSettingsExport,
  parseSettingsImport,
  summarizeSettingsImport,
} from "@/lib/settingsSync";
import { replaceInWorkspace, type SearchMatch } from "@/lib/search";
import {
  addComment,
  commentsForFile,
  decodeWorkspace,
  encodeWorkspace,
  shareLink,
  type LineComment,
} from "@/lib/share";
import {
  commitStaged,
  computeChanges,
  discardChange,
  filesMap,
  restoreFromCommit,
  type LocalCommit,
} from "@/lib/sourceControl";
import { loadJson, saveJson } from "@/lib/storage";
import { parseConflicts, resolveConflict, type ConflictChoice } from "@/lib/mergeConflicts";
import { findDefinition, findReferences, groupReferences, renameSymbol, wordAt } from "@/lib/symbols";
import { defaultAutomations, type Automation } from "@/lib/tasks";
import { executeCommand, type TerminalAction } from "@/lib/terminal";
import { runAllTests } from "@/lib/testRunner";
import {
  baseName,
  DEFAULT_SETTINGS,
  extensionOf,
  languageOf,
  newId,
  THEMES,
  type EditorSettings,
  type Snapshot,
  type WorkspaceNode,
} from "@/lib/types";
import { workspaceZip } from "@/lib/zip";
import AssistantPanel, { InlineEditDialog } from "./AssistantPanel";
import { FileIcon, Icon, LogoMark, type IconName } from "./icons";
import BottomPanel, { type BottomTab } from "./BottomPanel";
import CodeEditor from "./CodeEditor";
import CommandPalette, { type PaletteCommand } from "./CommandPalette";
import DebugPanel from "./DebugPanel";
import { AboutDialog, DiffDialog } from "./Dialogs";
import Explorer from "./Explorer";
import ExtensionsPanel from "./ExtensionsPanel";
import RichView from "./RichView";
import {
  CommentsPanel,
  HistoryPanel,
  OutlinePanel,
  ProblemsPanel,
  ReferencesPanel,
  type ReferencesState,
  SearchPanel,
  SettingsPanel,
} from "./SidebarPanels";
import SourcePanel from "./SourcePanel";
import TasksPanel from "./TasksPanel";
import TestsPanel from "./TestsPanel";

type SidebarView =
  | "explorer" | "search" | "source" | "outline" | "problems" | "history"
  | "assistant" | "debug" | "tests" | "tasks" | "extensions" | "comments" | "settings" | "references"
  | `extview:${string}`;

const ACTIVITY: { id: SidebarView; icon: IconName; labelKey: string }[] = [
  { id: "explorer", icon: "files", labelKey: "explorer" },
  { id: "search", icon: "search", labelKey: "search" },
  { id: "source", icon: "source", labelKey: "sourceControl" },
  { id: "outline", icon: "outline", labelKey: "outline" },
  { id: "references", icon: "references", labelKey: "references" },
  { id: "problems", icon: "problems", labelKey: "problems" },
  { id: "history", icon: "history", labelKey: "history" },
  { id: "assistant", icon: "sparkle", labelKey: "assistant" },
  { id: "debug", icon: "debug", labelKey: "debug" },
  { id: "tests", icon: "tests", labelKey: "tests" },
  { id: "tasks", icon: "tasks", labelKey: "tasks" },
  { id: "extensions", icon: "extensions", labelKey: "extensions" },
  { id: "comments", icon: "comments", labelKey: "comments" },
  { id: "settings", icon: "settings", labelKey: "settings" },
];

export default function EditorApp() {
  const [loaded, setLoaded] = useState(false);
  const [nodes, setNodes] = useState<WorkspaceNode[]>(() => starterNodes());
  const [openIds, setOpenIds] = useState<string[]>(["f-script"]);
  const [activeId, setActiveId] = useState<string | null>("f-script");
  const [theme, setTheme] = useState<string>("midnight");
  const [settings, setSettings] = useState<EditorSettings>(DEFAULT_SETTINGS);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [view, setView] = useState<SidebarView>("explorer");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT_WIDTH);
  const [bottomHeight, setBottomHeight] = useState(BOTTOM_DEFAULT_HEIGHT);
  const [isMobile, setIsMobile] = useState(false);
  const [bottomOpen, setBottomOpen] = useState(false);
  const [bottomTab, setBottomTab] = useState<BottomTab>("terminal");
  const [output, setOutput] = useState<string[]>([]);
  const [outputError, setOutputError] = useState<string | undefined>();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [richOpen, setRichOpen] = useState(false);
  const [zen, setZen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [diffSnapshot, setDiffSnapshot] = useState<Snapshot | null>(null);
  const [gotoOpen, setGotoOpen] = useState(false);
  const [gotoValue, setGotoValue] = useState("");
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [jumpTo, setJumpTo] = useState<{ line: number; nonce: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [installedExts, setInstalledExts] = useState<InstalledExtension[]>(() =>
    defaultInstalled(),
  );
  const [activeExtIds, setActiveExtIds] = useState<string[]>([]);
  const [extViewContents, setExtViewContents] = useState<Record<string, string>>({});
  const [extStatusItems, setExtStatusItems] = useState<
    { extId: string; id: string; text: string; tooltip?: string }[]
  >([]);
  const hostRef = useRef<ExtensionHost | null>(null);
  const [uiLang, setUiLang] = useState<UiLang>("en");
  const [keybindings, setKeybindings] = useState<Record<KeyAction, string>>(DEFAULT_KEYBINDINGS);
  const [comments, setComments] = useState<LineComment[]>([]);
  const [automations, setAutomations] = useState<Automation[]>(() => defaultAutomations());
  const [scBase, setScBase] = useState<Record<string, string>>({});
  const [commits, setCommits] = useState<LocalCommit[]>([]);
  const [staged, setStaged] = useState<string[]>([]);
  const [breakpoints, setBreakpoints] = useState<Record<string, number[]>>({});
  const [debugLine, setDebugLine] = useState<number | null>(null);
  const [inlineEdit, setInlineEdit] = useState<{ start: number; end: number; text: string } | null>(null);
  const [referencesState, setReferencesState] = useState<ReferencesState | null>(null);
  const [refsDialog, setRefsDialog] = useState<{
    title: string;
    items: { path: string; line: number; text?: string }[];
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const nodesRef = useRef<WorkspaceNode[]>([]);
  const activeNodeRef = useRef<WorkspaceNode | null>(null);
  const installedRef = useRef<InstalledExtension[]>([]);
  const formatActiveRef = useRef<() => void>(() => {});
  const runTestsRef = useRef<() => void>(() => {});
  const showViewRef = useRef<(v: SidebarView) => void>(() => {});
  const openNodeRef = useRef<(node: WorkspaceNode) => void>(() => {});
  const langRef = useRef<UiLang>("en");
  const runExtCommandRef = useRef<
    (extId: string, command: string) => Promise<void>
  >(async () => {});
  const importInputRef = useRef<HTMLInputElement>(null);
  const settingsInputRef = useRef<HTMLInputElement>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [pythonRunning, setPythonRunning] = useState(false);
  const isMobileRef = useRef(false);
  const tabsRef = useRef<HTMLDivElement>(null);

  const extOn = useCallback(
    (name: string) => isPackEnabled(installedExts, name),
    [installedExts],
  );
  const lang: UiLang = extOn("language-bn") ? uiLang : "en";
  const contributions = useMemo(
    () => collectContributions(installedExts),
    [installedExts],
  );
  const contributedThemes = useMemo(
    () =>
      contributions.themes
        // Ocean/Rose ship as built-in themes gated by the Themes+ pack.
        .filter((th) => !(th.extId === "whytrl.themes-plus" && ["ocean", "rose"].includes(th.id)))
        .map((th) => ({
          id: `ext:${th.extId}:${th.id}`,
          name: th.label,
          dark: th.uiTheme !== "vs",
          colors: th.colors,
        })),
    [contributions],
  );
  const availableThemes = useMemo(
    () => [
      ...THEMES.filter((th) => !th.extension || extOn("themes-plus")),
      ...contributedThemes,
    ],
    [extOn, contributedThemes],
  );
  const activeThemeColors = useMemo(
    () => contributedThemes.find((th) => th.id === theme)?.colors,
    [contributedThemes, theme],
  );
  const displayLanguage = useCallback(
    (path: string) => {
      const ext = extensionOf(path);
      const contributed = contributions.languages.find((l) =>
        l.extensions.some((e) => e.replace(/^\./, "").toLowerCase() === ext),
      );
      return contributed?.aliases?.[0] ?? contributed?.id ?? languageOf(path);
    },
    [contributions],
  );

  /* ---------- persistence ---------- */
  useEffect(() => {
    let initialNodes = loadJson<WorkspaceNode[] | null>("nodes", null);
    // Share-by-link: #w=<encoded workspace>
    const hash = window.location.hash;
    if (hash.startsWith("#w=")) {
      const shared = decodeWorkspace(hash.slice(3));
      if (shared && shared.length > 0) {
        if (window.confirm("Open the shared workspace from this link? It will replace your current files.")) {
          initialNodes = shared;
        }
      }
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    const finalNodes = initialNodes && initialNodes.length > 0 ? initialNodes : starterNodes();
    setNodes(finalNodes);
    const savedTabs = loadJson<{ openIds: string[]; activeId: string | null } | null>("tabs", null);
    if (savedTabs && !hash.startsWith("#w=")) {
      const validIds = savedTabs.openIds.filter((id) =>
        finalNodes.some((n) => n.id === id && n.type === "file"),
      );
      setOpenIds(validIds);
      setActiveId(
        savedTabs.activeId && validIds.includes(savedTabs.activeId)
          ? savedTabs.activeId
          : validIds[validIds.length - 1] ?? null,
      );
    } else {
      const first = finalNodes.find((n) => n.type === "file");
      setOpenIds(first ? [first.id] : []);
      setActiveId(first?.id ?? null);
    }
    setTheme(loadJson<string>("theme", "midnight"));
    setSettings({ ...DEFAULT_SETTINGS, ...loadJson<Partial<EditorSettings>>("settings", {}) });
    setSnapshots(loadJson<Snapshot[]>("snapshots", []));
    const savedExts = loadJson<InstalledExtension[] | null>("extInstalled", null);
    if (savedExts) {
      // Refresh built-in pack manifests from the gallery, keep user state.
      setInstalledExts(
        savedExts.map((ext) => {
          const gallery = GALLERY.find((g) => extId(g.manifest) === ext.id);
          return gallery?.builtin
            ? { ...ext, manifest: gallery.manifest, main: gallery.main, readme: gallery.readme }
            : ext;
        }),
      );
    } else {
      setInstalledExts(
        defaultInstalled(loadJson<Record<string, boolean> | null>("extensions", null)),
      );
    }
    setUiLang(loadJson<UiLang>("uiLang", "en"));
    setKeybindings({ ...DEFAULT_KEYBINDINGS, ...loadJson<Partial<Record<KeyAction, string>>>("keybindings", {}) });
    setComments(loadJson<LineComment[]>("comments", []));
    setAutomations(loadJson<Automation[]>("automations", defaultAutomations()));
    const savedBase = loadJson<Record<string, string> | null>("scBase", null);
    setScBase(savedBase ?? filesMap(finalNodes));
    setCommits(loadJson<LocalCommit[]>("commits", []));
    setStaged(loadJson<string[]>("staged", []));
    setBreakpoints(loadJson<Record<string, number[]>>("breakpoints", {}));
    // Layout: remembered preference wins; on a phone the sidebar
    // starts closed so it never covers the editor on first open.
    const layout = sanitizeLayout(loadJson<LayoutPreference | null>("layout", null));
    if (layout.sidebarWidth) setSidebarWidth(layout.sidebarWidth);
    if (layout.bottomHeight) {
      setBottomHeight(clampBottomHeight(layout.bottomHeight, window.innerHeight));
    }
    setSidebarOpen(defaultSidebarOpen(window.innerWidth, layout.sidebarOpen));
    setLoaded(true);
  }, []);

  useEffect(() => { if (loaded) saveJson("nodes", nodes); }, [loaded, nodes]);
  useEffect(() => { if (loaded) saveJson("tabs", { openIds, activeId }); }, [loaded, openIds, activeId]);
  useEffect(() => { if (loaded) saveJson("theme", theme); }, [loaded, theme]);
  useEffect(() => { if (loaded) saveJson("settings", settings); }, [loaded, settings]);
  useEffect(() => { if (loaded) saveJson("snapshots", snapshots); }, [loaded, snapshots]);
  useEffect(() => { if (loaded) saveJson("extInstalled", installedExts); }, [loaded, installedExts]);
  useEffect(() => { if (loaded) saveJson("uiLang", uiLang); }, [loaded, uiLang]);
  useEffect(() => { if (loaded) saveJson("keybindings", keybindings); }, [loaded, keybindings]);
  useEffect(() => { if (loaded) saveJson("comments", comments); }, [loaded, comments]);
  useEffect(() => { if (loaded) saveJson("automations", automations); }, [loaded, automations]);
  useEffect(() => { if (loaded) saveJson("scBase", scBase); }, [loaded, scBase]);
  useEffect(() => { if (loaded) saveJson("commits", commits); }, [loaded, commits]);
  useEffect(() => { if (loaded) saveJson("staged", staged); }, [loaded, staged]);
  useEffect(() => { if (loaded) saveJson("breakpoints", breakpoints); }, [loaded, breakpoints]);
  useEffect(() => {
    if (loaded) saveJson("layout", { sidebarOpen, sidebarWidth, bottomHeight });
  }, [loaded, sidebarOpen, sidebarWidth, bottomHeight]);

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`);
    const update = () => {
      isMobileRef.current = mq.matches;
      setIsMobile(mq.matches);
    };
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // PWA (v3.3): offline shell in production + install prompt capture.
  useEffect(() => {
    registerServiceWorker();
    if (
      isStandaloneDisplay(
        (q) => window.matchMedia(q),
        (navigator as Navigator & { standalone?: boolean }).standalone,
      )
    ) {
      return;
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstallApp = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice.catch(() => null);
    if (choice?.outcome === "accepted") setInstallPrompt(null);
  }, [installPrompt]);

  // Keep the active tab visible when many files are open.
  useEffect(() => {
    tabsRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId, openIds]);

  // If the active theme belongs to a disabled pack, fall back.
  useEffect(() => {
    if (!availableThemes.some((th) => th.id === theme)) setTheme("midnight");
  }, [availableThemes, theme]);

  const activeNode = useMemo(
    () => nodes.find((n) => n.id === activeId && n.type === "file") ?? null,
    [nodes, activeId],
  );
  const problems = useMemo(
    () => checkWorkspace(nodes, { lintPlus: extOn("lint-plus") }),
    [nodes, extOn],
  );
  // One counting rule everywhere (v3.6.0): info notes never inflate
  // the badge/status counts — see countProblems.
  const problemCounts = countProblems(problems);
  const errorCount = problemCounts.errors;
  const warningCount = problemCounts.warnings;
  const changes = useMemo(() => computeChanges(nodes, scBase), [nodes, scBase]);
  const extraSnippets = useMemo(
    () =>
      contributions.snippets.map((s) => ({
        language: s.language,
        prefix: s.prefix,
        body: s.body,
        description: s.description,
      })),
    [contributions],
  );
  const activeBreakpoints = useMemo(
    () => new Set(activeNode ? breakpoints[activeNode.path] ?? [] : []),
    [breakpoints, activeNode],
  );
  const activeCommentLines = useMemo(
    () =>
      new Set(
        activeNode
          ? commentsForFile(comments, activeNode.path).filter((c) => !c.resolved).map((c) => c.line)
          : [],
      ),
    [comments, activeNode],
  );
  const cursorSymbol = useMemo(() => {
    if (!activeNode) return null;
    const symbols = outlineOf(activeNode.path, activeNode.content ?? "");
    let current: string | null = null;
    for (const s of symbols) if (s.line <= cursor.line) current = s.name;
    return current;
  }, [activeNode, cursor.line]);
  const richApplicable = useMemo(() => {
    if (!activeNode) return false;
    const ext = extensionOf(activeNode.path);
    if (["json", "csv", "md"].includes(ext) || isImagePath(activeNode.path)) return true;
    return findColors(activeNode.content ?? "").length > 0;
  }, [activeNode]);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 4000);
  }, []);

  const activeConflicts = useMemo(
    () => (activeNode ? parseConflicts(activeNode.content ?? "") : []),
    [activeNode],
  );
  const resolveActiveConflict = useCallback(
    (index: number, choice: ConflictChoice) => {
      if (!activeNode) return;
      const next = resolveConflict(activeNode.content ?? "", index, choice);
      setNodes((prev) => updateContent(prev, activeNode.id, next));
      flash(t(lang, "conflictResolved"));
    },
    [activeNode, flash, lang],
  );

  /* ---------- extension system (v3.1) ---------- */
  nodesRef.current = nodes;
  activeNodeRef.current = activeNode;
  installedRef.current = installedExts;
  langRef.current = lang;

  const extLog = useCallback((extIdValue: string, line: string) => {
    setOutput((prev) => [...prev.slice(-300), `[${extIdValue}] ${line}`]);
  }, []);

  const editorSnapshot = useCallback(() => {
    const active = activeNodeRef.current;
    const ta = textareaRef.current;
    const docOf = (n: WorkspaceNode) => ({
      path: n.path,
      languageId: languageOf(n.path).toLowerCase().replace("c++", "cpp"),
      text: n.content ?? "",
    });
    return {
      language: langRef.current,
      active: active ? docOf(active) : null,
      selectionStart: ta ? ta.selectionStart : 0,
      selectionEnd: ta ? ta.selectionEnd : 0,
      documents: nodesRef.current.filter((n) => n.type === "file").map(docOf),
    };
  }, []);

  // Keep extension workers' vscode.window.activeTextEditor in sync.
  useEffect(() => {
    if (!loaded) return;
    hostRef.current?.broadcastEditorState(editorSnapshot());
  }, [loaded, activeNode, cursor, nodes, editorSnapshot]);

  const getHost = useCallback((): ExtensionHost => {
    if (hostRef.current) return hostRef.current;
    const handler = async (
      extIdValue: string,
      method: string,
      params: unknown,
    ): Promise<unknown> => {
      const args = (params ?? {}) as Record<string, unknown>;
      const active = activeNodeRef.current;
      const ta = textareaRef.current;
      switch (method) {
        case "window.showInformationMessage":
          flash(String(args.message ?? ""));
          extLog(extIdValue, String(args.message ?? ""));
          return null;
        case "window.showErrorMessage":
          flash(String(args.message ?? ""));
          extLog(extIdValue, `ERROR: ${String(args.message ?? "")}`);
          return null;
        case "window.showInputBox": {
          const options = (args.options ?? args) as Record<string, unknown>;
          return window.prompt(
            String(options.prompt ?? options.title ?? "Input"),
            String(options.value ?? options.placeHolder ?? ""),
          );
        }
        case "editor.getSelection": {
          if (!active || !ta) return "";
          return (active.content ?? "").slice(ta.selectionStart, ta.selectionEnd);
        }
        case "editor.insertText": {
          if (!active) throw new Error("No active editor");
          const text = String(args.text ?? "");
          const current = active.content ?? "";
          const pos = ta ? ta.selectionStart : current.length;
          const end = ta ? ta.selectionEnd : current.length;
          setNodes((prev) =>
            updateContent(prev, active.id, current.slice(0, pos) + text + current.slice(end)),
          );
          return null;
        }
        case "editor.replaceSelection": {
          if (!active) throw new Error("No active editor");
          const text = String(args.text ?? "");
          const current = active.content ?? "";
          const start = ta ? ta.selectionStart : 0;
          const end = ta ? ta.selectionEnd : current.length;
          setNodes((prev) =>
            updateContent(prev, active.id, current.slice(0, start) + text + current.slice(end)),
          );
          return null;
        }
        case "editor.getActiveFile":
          return active
            ? { path: active.path, language: languageOf(active.path), text: active.content ?? "" }
            : null;
        case "editor.getText":
          return active?.content ?? "";
        case "editor.replaceAll": {
          if (!active) throw new Error("No active editor");
          setNodes((prev) => updateContent(prev, active.id, String(args.text ?? "")));
          return null;
        }
        case "workspace.listFiles":
          return nodesRef.current.filter((n) => n.type === "file").map((n) => n.path);
        case "workspace.readFile": {
          const node = findNode(nodesRef.current, String(args.path ?? ""));
          return node?.type === "file" ? node.content ?? "" : null;
        }
        case "views.setContent":
          setExtViewContents((prev) => ({
            ...prev,
            [String(args.viewId ?? "")]: String(args.content ?? ""),
          }));
          return null;
        case "statusBar.setItem": {
          const item = args as { id?: string; text?: string; tooltip?: string };
          setExtStatusItems((prev) => [
            ...prev.filter((i) => !(i.extId === extIdValue && i.id === item.id)),
            { extId: extIdValue, id: String(item.id ?? "item"), text: String(item.text ?? ""), tooltip: item.tooltip },
          ]);
          return null;
        }
        case "statusBar.removeItem":
          setExtStatusItems((prev) =>
            prev.filter((i) => !(i.extId === extIdValue && i.id === args.id)),
          );
          return null;
        case "output.appendLine":
          extLog(extIdValue, String(args.line ?? ""));
          return null;
        case "output.show":
          setBottomOpen(true);
          setBottomTab("output");
          return null;
        case "storage.get": {
          const ext = installedRef.current.find((e) => e.id === extIdValue);
          return ext?.storage[String(args.key ?? "")] ?? null;
        }
        case "storage.set":
          setInstalledExts((prev) =>
            setExtensionStorage(prev, extIdValue, String(args.key ?? ""), args.value),
          );
          return null;
        case "configuration.get": {
          const ext = installedRef.current.find((e) => e.id === extIdValue);
          return ext ? configValue(ext, String(args.key ?? "")) ?? null : null;
        }
        case "window.showWarningMessage":
          flash(String(args.message ?? ""));
          extLog(extIdValue, `WARNING: ${String(args.message ?? "")}`);
          return null;
        case "window.showMessage": {
          const message = String(args.message ?? "");
          const items = Array.isArray(args.items)
            ? args.items.map((i) => String(i))
            : [];
          extLog(extIdValue, message);
          if (items.length === 0) {
            flash(message);
            return null;
          }
          const choice = window.prompt(
            `${message}\n\n${items.map((item, i) => `${i + 1}. ${item}`).join("\n")}\n\n${t(langRef.current, "extChooseNumber")}`,
            "1",
          );
          if (choice === null) return null;
          const index = Number.parseInt(choice, 10) - 1;
          return items[index] ?? null;
        }
        case "window.showQuickPick": {
          const items = Array.isArray(args.items)
            ? (args.items as { label?: string; description?: string }[])
            : [];
          if (items.length === 0) return null;
          const options = (args.options ?? {}) as { placeHolder?: string };
          const choice = window.prompt(
            `${options.placeHolder ?? t(langRef.current, "extChoose")}\n\n${items
              .map(
                (item, i) =>
                  `${i + 1}. ${item.label ?? ""}${item.description ? ` — ${item.description}` : ""}`,
              )
              .join("\n")}\n\n${t(langRef.current, "extChooseNumber")}`,
            "1",
          );
          if (choice === null) return null;
          const index = Number.parseInt(choice, 10) - 1;
          return index >= 0 && index < items.length ? index : null;
        }
        case "editor.snapshot":
          return editorSnapshot();
        case "editor.applyEdits": {
          const node = findNode(nodesRef.current, String(args.path ?? ""));
          if (!node || node.type !== "file") throw new Error("No such file in workspace");
          const ops = (Array.isArray(args.ops) ? args.ops : []) as {
            start: number;
            end: number;
            text: string;
          }[];
          let text = node.content ?? "";
          for (const op of [...ops].sort((a, b) => b.start - a.start)) {
            text = text.slice(0, op.start) + String(op.text ?? "") + text.slice(op.end);
          }
          setNodes((prev) => updateContent(prev, node.id, text));
          return null;
        }
        case "editor.openFile": {
          const node = findNode(nodesRef.current, String(args.path ?? ""));
          if (!node || node.type !== "file") throw new Error("No such file in workspace");
          openNodeRef.current(node);
          return null;
        }
        case "commands.execute": {
          const command = String(args.command ?? "");
          const owner = installedRef.current.find((e) =>
            (e.manifest.contributes?.commands ?? []).some(
              (c) => c.command === command,
            ),
          );
          if (!owner) throw new Error(`Command "${command}" is not registered.`);
          await runExtCommandRef.current(owner.id, command);
          return null;
        }
        case "commands.list":
          return installedRef.current
            .filter((e) => e.enabled)
            .flatMap((e) =>
              (e.manifest.contributes?.commands ?? []).map((c) => c.command),
            );
        case "configuration.all": {
          const ext = installedRef.current.find((e) => e.id === extIdValue);
          if (!ext) return {};
          const out: Record<string, unknown> = {};
          for (const key of Object.keys(
            ext.manifest.contributes?.configuration?.properties ?? {},
          )) {
            out[key] = configValue(ext, key) ?? null;
          }
          return { ...out, ...ext.config };
        }
        case "configuration.set":
          setInstalledExts((prev) =>
            setExtensionConfig(prev, extIdValue, String(args.key ?? ""), args.value),
          );
          return null;
        case "storage.all": {
          const ext = installedRef.current.find((e) => e.id === extIdValue);
          return ext ? { ...ext.storage } : {};
        }
        case "env.clipboardWrite":
          try {
            await navigator.clipboard.writeText(String(args.text ?? ""));
          } catch {
            extLog(extIdValue, "Clipboard write was blocked by the browser.");
          }
          return null;
        case "env.clipboardRead":
          try {
            return await navigator.clipboard.readText();
          } catch {
            return "";
          }
        case "env.openExternal": {
          const uri = String(args.uri ?? "");
          if (/^https?:\/\//i.test(uri)) window.open(uri, "_blank", "noopener");
          return null;
        }
        default:
          throw new Error(`Unknown WHYTRL API method: ${method}`);
      }
    };
    hostRef.current = new ExtensionHost(handler, extLog);
    return hostRef.current;
  }, [flash, extLog, editorSnapshot]);

  const ensureActivated = useCallback(
    async (ext: InstalledExtension): Promise<boolean> => {
      if (!ext.enabled || !isCodeExtension(ext)) return false;
      const host = getHost();
      if (host.isActive(ext.id)) return true;
      if (!ext.consented) {
        const perms = permissionsOf(ext.manifest);
        const ok = window.confirm(
          `Allow extension "${ext.manifest.displayName ?? ext.manifest.name}" (${ext.id}) to run?

` +
            `It runs sandboxed in a Web Worker (no page or Node access) and requests:
` +
            (perms.length ? perms.map((p) => `• ${p}`).join("\n") : "• no special permissions"),
        );
        if (!ok) {
          flash(`Extension ${ext.id} not activated (permission declined)`);
          return false;
        }
        setInstalledExts((prev) => markConsented(prev, ext.id));
      }
      const result = await host.activate({
        id: ext.id,
        main: ext.main!,
        files: ext.files,
        entryPath: ext.entryPath,
        allowNetwork: (ext.manifest.capabilities ?? []).includes("network"),
      });
      setActiveExtIds(host.activeIds());
      if (!result.ok) {
        flash(`Extension ${ext.id} failed to activate: ${result.error ?? "unknown error"}`);
        extLog(ext.id, `Activation failed: ${result.error ?? "unknown error"}`);
        return false;
      }
      return true;
    },
    [getHost, flash, extLog],
  );

  const activateFor = useCallback(
    (trigger: {
      type: "startup" | "command" | "language" | "view" | "workspace";
      value?: string;
      files?: string[];
    }) => {
      for (const ext of installedRef.current) {
        if (
          ext.enabled &&
          isCodeExtension(ext) &&
          activationMatches(ext.manifest.activationEvents, trigger)
        ) {
          void ensureActivated(ext);
        }
      }
    },
    [ensureActivated],
  );

  // Lazy activation: startup + workspaceContains after load, onLanguage
  // when the active file's language changes.
  useEffect(() => {
    if (!loaded) return;
    activateFor({ type: "startup" });
    activateFor({
      type: "workspace",
      files: nodesRef.current.filter((n) => n.type === "file").map((n) => n.path),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);
  const activeLanguageId = activeNode
    ? languageOf(activeNode.path).toLowerCase().replace("c++", "cpp")
    : null;
  useEffect(() => {
    if (!loaded || !activeLanguageId) return;
    activateFor({ type: "language", value: activeLanguageId });
  }, [loaded, activeLanguageId, activateFor]);

  const deactivateExt = useCallback((id: string) => {
    hostRef.current?.deactivate(id);
    setActiveExtIds(hostRef.current?.activeIds() ?? []);
    setExtStatusItems((prev) => prev.filter((i) => i.extId !== id));
  }, []);

  const runExtCommand = useCallback(
    async (extIdValue: string, command: string) => {
      const builtin: Record<string, () => void> = {
        "whytrl.formatDocument": () => formatActiveRef.current(),
        "whytrl.runTests": () => runTestsRef.current(),
        "whytrl.importGithub": () => showViewRef.current("source"),
        "whytrl.toggleBanglaUi": () =>
          setUiLang((prev) => (prev === "bn" ? "en" : "bn")),
      };
      if (builtin[command]) return builtin[command]();
      const ext = installedRef.current.find((e) => e.id === extIdValue);
      if (!ext) return flash(`Extension ${extIdValue} is not installed.`);
      if (!ext.enabled) return flash(`Extension ${extIdValue} is disabled.`);
      if (!(await ensureActivated(ext))) return;
      const result = await getHost().executeCommand(ext.id, command);
      if (!result.ok) {
        flash(`Command ${command} failed: ${result.error ?? "unknown error"}`);
        extLog(ext.id, `Command ${command} failed: ${result.error ?? "unknown error"}`);
      }
    },
    [ensureActivated, getHost, flash, extLog],
  );

  runExtCommandRef.current = runExtCommand;

  const handleInstallGallery = useCallback(
    (gallery: GalleryExtension) => {
      setInstalledExts((prev) =>
        installExtension(prev, {
          manifest: gallery.manifest,
          main: gallery.main,
          readme: gallery.readme,
          source: "gallery",
        }).list,
      );
      flash(`Installed ${gallery.manifest.displayName ?? gallery.manifest.name}`);
    },
    [flash],
  );

  const handleSetExtEnabled = useCallback(
    (id: string, enabled: boolean) => {
      setInstalledExts((prev) => setExtensionEnabled(prev, id, enabled));
      if (!enabled) deactivateExt(id);
      flash(enabled ? `Enabled ${id}` : `Disabled ${id}`);
    },
    [deactivateExt, flash],
  );

  const handleUninstallExt = useCallback(
    (id: string) => {
      deactivateExt(id);
      setInstalledExts((prev) => uninstallExtension(prev, id));
      flash(`Uninstalled ${id}`);
    },
    [deactivateExt, flash],
  );

  const handleUpdateExt = useCallback(
    (id: string) => {
      const gallery = GALLERY.find((g) => extId(g.manifest) === id);
      if (!gallery) return;
      deactivateExt(id);
      setInstalledExts((prev) =>
        installExtension(prev, {
          manifest: gallery.manifest,
          main: gallery.main,
          readme: gallery.readme,
          source: "gallery",
        }).list,
      );
      flash(`Updated ${id} to v${gallery.manifest.version}`);
    },
    [deactivateExt, flash],
  );

  const installParsed = useCallback(
    (
      parsed: Awaited<ReturnType<typeof parseExtensionPackage>>,
      sourceLabel: string,
    ) => {
      if (!parsed.ok) {
        flash(`Extension install failed: ${parsed.errors.join("; ")}`);
        return;
      }
      const { pkg, warnings } = parsed;
      const isCode = Boolean(pkg.main);
      if (isCode) {
        const perms = permissionsOf(pkg.manifest);
        const ok = window.confirm(
          `Install code extension "${pkg.manifest.displayName ?? pkg.manifest.name}" ` +
            `(${extId(pkg.manifest)} v${pkg.manifest.version}) from ${sourceLabel}?

` +
            `It will run sandboxed in a Web Worker and requests:
` +
            (perms.length ? perms.map((p) => `• ${p}`).join("\n") : "• no special permissions") +
            (warnings.length ? `\n\n${warnings.join("\n")}` : ""),
        );
        if (!ok) return flash("Extension install cancelled.");
      } else if (warnings.length) {
        flash(warnings[0]);
      }
      setInstalledExts((prev) => {
        const r = installExtension(prev, {
          manifest: pkg.manifest,
          main: pkg.main,
          readme: pkg.readme,
          source: pkg.source,
        });
        return isCode ? markConsented(r.list, r.id) : r.list;
      });
      flash(
        `Installed ${pkg.manifest.displayName ?? pkg.manifest.name} v${pkg.manifest.version}` +
          (warnings.length ? ` — ${warnings[0]}` : ""),
      );
    },
    [flash],
  );

  const handleInstallExtFile = useCallback(
    async (files: FileList) => {
      const file = files[0];
      if (!file) return;
      try {
        const data = await file.arrayBuffer();
        installParsed(await parseExtensionPackage(data, file.name), file.name);
      } catch (err) {
        flash(`Extension install failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [installParsed, flash],
  );

  const handleInstallExtUrl = useCallback(async () => {
    const url = window.prompt(
      "Extension URL (.whyext, .vsix, or JSON manifest/theme/snippets):",
    );
    if (!url) return;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      const name = new URL(url).pathname.split("/").pop() || "extension.whyext";
      installParsed(await parseExtensionPackage(await res.arrayBuffer(), name), url);
    } catch (err) {
      flash(
        `Could not install from URL: ${err instanceof Error ? err.message : String(err)} ` +
          `(the server must allow CORS for browser downloads)`,
      );
    }
  }, [installParsed, flash]);

  const handleCreateExtension = useCallback(() => {
    const name = window.prompt("New extension name (kebab-case):", "my-extension");
    if (!name) return;
    let current = nodesRef.current;
    let created = 0;
    for (const file of scaffoldExtension(name)) {
      if (findNode(current, file.path)) continue;
      const r = createFile(current, file.path, file.content);
      if (!r.error) {
        current = r.nodes;
        created += 1;
      }
    }
    if (created === 0) return flash("Extension scaffold already exists in the workspace.");
    setNodes(current);
    const slug = name.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
    const main = findNode(current, `extensions/${slug}/main.js`);
    if (main) openNodeRef.current(main);
    flash(`Extension scaffold created in extensions/${slug}/ — edit, then Package Extension`);
  }, [flash]);

  const handlePackageExtension = useCallback(() => {
    const manifests = nodesRef.current
      .filter((n) => n.type === "file" && n.path.endsWith("/package.json"))
      .map((n) => n.path.replace(/\/package\.json$/, ""));
    const folder =
      manifests.length === 1
        ? manifests[0]
        : window.prompt(
            "Extension folder to package (contains package.json):",
            manifests[0] ?? "extensions/my-extension",
          );
    if (!folder) return;
    const result = packageWorkspaceExtension(nodesRef.current, folder);
    if (!result.ok) return flash(`Package failed: ${result.errors.join("; ")}`);
    downloadBlob(
      new Blob([result.bytes as BlobPart], { type: "application/zip" }),
      result.filename,
    );
    flash(`Packaged ${result.filename} — install it via Install from file`);
  }, [flash]);

  /* ---------- file operations ---------- */
  const openNode = useCallback((node: WorkspaceNode, line?: number) => {
    if (node.type !== "file") return;
    setOpenIds((prev) => (prev.includes(node.id) ? prev : [...prev, node.id]));
    setActiveId(node.id);
    if (line) setJumpTo({ line, nonce: Date.now() });
    // On a phone the sidebar overlays the editor: get out of the way.
    if (isMobileRef.current) setSidebarOpen(false);
  }, []);

  const openPath = useCallback(
    (path: string, line?: number) => {
      const node = findNode(nodes, path);
      if (node) openNode(node, line);
    },
    [nodes, openNode],
  );

  const closeTab = (id: string) => {
    const next = openIds.filter((x) => x !== id);
    setOpenIds(next);
    if (activeId === id) setActiveId(next[next.length - 1] ?? null);
  };

  const handleCreate = (path: string, type: "file" | "folder") => {
    const r = type === "file" ? createFile(nodes, path) : createFolder(nodes, path);
    if (r.error) return flash(r.error);
    setNodes(r.nodes);
    if (r.created?.type === "file") {
      setOpenIds((prev) => [...prev, r.created!.id]);
      setActiveId(r.created.id);
    }
    flash(`Created ${path}`);
  };

  const handleRename = (node: WorkspaceNode, newName: string) => {
    const r = renameNode(nodes, node.id, newName);
    if (r.error) return flash(r.error);
    setNodes(r.nodes);
  };

  const handleDelete = (node: WorkspaceNode) => {
    const r = deleteNode(nodes, node.id);
    setNodes(r.nodes);
    setOpenIds((prev) => prev.filter((id) => !r.removedIds.includes(id)));
    if (activeId && r.removedIds.includes(activeId)) setActiveId(null);
  };

  const handleUpload = async (files: FileList) => {
    let current = nodes;
    let lastCreated: WorkspaceNode | undefined;
    for (const file of Array.from(files)) {
      // Images are stored as data URLs so they can be previewed.
      const text = file.type.startsWith("image/")
        ? await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result ?? ""));
            reader.onerror = () => resolve("");
            reader.readAsDataURL(file);
          })
        : await file.text();
      let name = file.name;
      let attempt = 1;
      while (findNode(current, name)) {
        const ext = extensionOf(file.name);
        const stem = ext ? file.name.slice(0, -(ext.length + 1)) : file.name;
        name = ext ? `${stem}-${attempt}.${ext}` : `${stem}-${attempt}`;
        attempt += 1;
      }
      const r = createFile(current, name, text);
      if (!r.error) {
        current = r.nodes;
        lastCreated = r.created;
      }
    }
    setNodes(current);
    if (lastCreated) {
      setOpenIds((prev) => [...prev, lastCreated!.id]);
      setActiveId(lastCreated.id);
      if (isImagePath(lastCreated.path)) setRichOpen(true);
    }
    flash(`Uploaded ${files.length} file(s)`);
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownload = (node: WorkspaceNode) => {
    const content = node.content ?? "";
    if (content.startsWith("data:")) {
      const a = document.createElement("a");
      a.href = content;
      a.download = baseName(node.path);
      a.click();
      return;
    }
    downloadBlob(new Blob([content], { type: "text/plain" }), baseName(node.path));
  };

  const handleExportZip = useCallback(() => {
    const zip = workspaceZip(nodes);
    downloadBlob(new Blob([zip as BlobPart], { type: "application/zip" }), "whytrl-workspace.zip");
    flash("Workspace exported as ZIP");
  }, [nodes, flash]);

  const replaceWorkspace = useCallback((next: WorkspaceNode[], label: string) => {
    setNodes(next);
    const first = next.find((n) => n.type === "file");
    setOpenIds(first ? [first.id] : []);
    setActiveId(first?.id ?? null);
    setScBase(filesMap(next));
    setCommits([]);
    setStaged([]);
    flash(label);
  }, [flash]);

  const handleReset = () => replaceWorkspace(starterNodes(), "Workspace reset to the starter project");

  /* ---------- share ---------- */
  const handleShare = async () => {
    const { url, tooLarge } = shareLink(window.location.origin + window.location.pathname, nodes);
    if (tooLarge) {
      downloadBlob(
        new Blob([encodeWorkspace(nodes)], { type: "text/plain" }),
        "whytrl-workspace-share.txt",
      );
      flash("Workspace too large for a link — downloaded a share file instead (import via Commands)");
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      flash("Share link copied — anyone opening it can load this workspace");
    } catch {
      window.prompt("Copy your share link:", url);
    }
  };

  const handleImportShareFile = async (files: FileList) => {
    const file = files[0];
    if (!file) return;
    const text = (await file.text()).trim();
    const decoded = decodeWorkspace(text.startsWith("#w=") ? text.slice(3) : text);
    if (!decoded) return flash("That file is not a valid WHYTRL workspace share file.");
    if (window.confirm("Import this shared workspace? It will replace your current files.")) {
      replaceWorkspace(decoded, "Shared workspace imported");
    }
  };

  /* ---------- settings sync file (v3.3) ---------- */
  const handleExportSettings = useCallback(() => {
    const data = buildSettingsExport({
      theme,
      settings,
      keybindings,
      layout: { sidebarOpen, sidebarWidth, bottomHeight },
      uiLang,
      extensions: installedExts.map((e) => ({ id: e.id, enabled: e.enabled })),
    });
    downloadBlob(
      new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" }),
      SETTINGS_SYNC_FILENAME,
    );
    flash("Settings exported — theme, shortcuts, layout and extension list (no files or secrets).");
  }, [theme, settings, keybindings, sidebarOpen, sidebarWidth, bottomHeight, uiLang, installedExts, flash]);

  const handleImportSettingsFile = async (files: FileList) => {
    const file = files[0];
    if (!file) return;
    const result = parseSettingsImport(await file.text());
    if (!result.ok || !result.value) {
      flash(summarizeSettingsImport(result));
      return;
    }
    const v = result.value;
    const extraSkipped: string[] = [];
    if (v.theme) {
      if (availableThemes.some((th) => th.id === v.theme)) setTheme(v.theme);
      else extraSkipped.push(`theme "${v.theme}" (not available here — enable its extension first)`);
    }
    if (v.settings) setSettings(v.settings);
    if (v.keybindings) {
      setKeybindings((prev) => ({ ...prev, ...v.keybindings }));
    }
    if (v.layout) {
      if (typeof v.layout.sidebarOpen === "boolean") setSidebarOpen(v.layout.sidebarOpen);
      if (v.layout.sidebarWidth) setSidebarWidth(v.layout.sidebarWidth);
      if (v.layout.bottomHeight) {
        setBottomHeight(clampBottomHeight(v.layout.bottomHeight, window.innerHeight));
      }
    }
    if (v.uiLang) setUiLang(v.uiLang);
    if (v.extensions) {
      // Gallery extensions can be (re)installed from their ids alone;
      // third-party ids are only toggled when already installed here —
      // their code is deliberately never inside a settings file.
      let next = installedExts;
      for (const entry of v.extensions) {
        const gallery = GALLERY.find((g) => extId(g.manifest) === entry.id);
        if (gallery && !next.some((e) => e.id === entry.id)) {
          next = installExtension(next, {
            manifest: gallery.manifest,
            main: gallery.main,
            readme: gallery.readme,
            source: "gallery",
          }).list;
        }
        if (next.some((e) => e.id === entry.id)) {
          next = setExtensionEnabled(next, entry.id, entry.enabled);
          if (!entry.enabled) deactivateExt(entry.id);
        } else {
          extraSkipped.push(`extension "${entry.id}" (not installed here)`);
        }
      }
      setInstalledExts(next);
    }
    flash(
      summarizeSettingsImport({
        ...result,
        skipped: [...result.skipped, ...extraSkipped],
      }),
    );
  };

  /* ---------- run & preview ---------- */
  const runNode = useCallback(
    (node: WorkspaceNode) => {
      // Single decision for every Run entry point (v3.6.0).
      const action = decideRunAction(node.path);
      if (action.kind === "preview") {
        // HTML/Markdown: Run opens the live preview directly — never a
        // dead-end message telling the user to press something else.
        openNode(node);
        setPreviewOpen(true);
        setOutput([`▶ ${node.path} — ${t(lang, "previewOpened")}`]);
        setOutputError(undefined);
        return;
      }
      setBottomOpen(true);
      setBottomTab("output");
      if (action.kind === "javascript") {
        const result = runJavaScript(node.content ?? "");
        setOutput([`▶ ${node.path}`, ...result.lines]);
        setOutputError(result.error);
      } else if (action.kind === "python") {
        if (pythonRunning) {
          flash("Python is already running — wait for it to finish.");
          return;
        }
        setPythonRunning(true);
        setOutputError(undefined);
        setOutput([`▶ ${node.path} (Python, in-browser)`]);
        void runPython(node.content ?? "", baseName(node.path), (event) => {
          if (event.type === "loading") {
            setOutput((prev) => [...prev, `⏳ ${t(lang, "pythonLoading")}`]);
          } else if (event.type === "line") {
            setOutput((prev) => [...prev.slice(-500), event.text]);
          }
        })
          .then((result) => {
            if (result.lines.length === 0 && !result.error) {
              setOutput((prev) => [...prev, "(no output)"]);
            }
            setOutputError(result.error);
          })
          .finally(() => setPythonRunning(false));
      } else {
        // Friendly information only — never an error, never a problem.
        const lines = [`▶ ${node.path}`, t(lang, `runInfo${action.reason === "cpp" ? "Cpp" : action.reason === "css" ? "Css" : action.reason === "json" ? "Json" : "Generic"}`)];
        if (action.reason === "cpp") {
          lines.push(`  g++ ${baseName(node.path)} -o main && ./main`);
        }
        setOutput(lines);
        setOutputError(undefined);
      }
    },
    [pythonRunning, lang, flash, openNode],
  );

  const previewNode = useMemo(() => {
    if (activeNode && canPreview(activeNode.path)) return activeNode;
    return findNode(nodes, "index.html") ?? null;
  }, [activeNode, nodes]);

  const previewHtml = useMemo(() => {
    if (!previewNode) return "";
    return extensionOf(previewNode.path) === "md"
      ? markdownToHtml(previewNode.content ?? "")
      : buildHtmlPreview(previewNode, nodes);
  }, [previewNode, nodes]);

  /* ---------- snapshots ---------- */
  const takeSnapshot = useCallback((autoLabel?: string) => {
    const label = autoLabel ?? window.prompt("Snapshot label", `Snapshot ${snapshots.length + 1}`);
    if (label === null) return;
    setSnapshots((prev) => [
      { id: newId("s"), label: label || "Snapshot", createdAt: Date.now(), nodes },
      ...prev,
    ]);
    flash("Snapshot saved");
  }, [nodes, snapshots.length, flash]);

  const restoreSnapshot = (snapshot: Snapshot) => {
    if (!window.confirm(`Restore "${snapshot.label}"? Current files will be replaced (take a snapshot first if unsure).`)) return;
    setNodes(snapshot.nodes);
    setOpenIds((prev) => prev.filter((id) => snapshot.nodes.some((n) => n.id === id)));
    if (activeId && !snapshot.nodes.some((n) => n.id === activeId)) setActiveId(null);
    flash(`Restored ${snapshot.label}`);
  };

  /* ---------- formatting / symbols ---------- */
  const formatActive = useCallback(() => {
    if (!activeNode) return;
    if (!extOn("formatter")) return flash("Formatter pack is disabled — enable it in Extensions.");
    const r = formatCode(activeNode.path, activeNode.content ?? "", settings.tabSize);
    if (r.changed) {
      setNodes((prev) => updateContent(prev, activeNode.id, r.content));
      flash(`Formatted ${activeNode.path}`);
    } else {
      flash("Already formatted");
    }
  }, [activeNode, extOn, settings.tabSize, flash]);

  const formatAll = useCallback(() => {
    let count = 0;
    const next = nodes.map((n) => {
      if (n.type !== "file" || n.content === undefined || n.content.startsWith("data:")) return n;
      const r = formatCode(n.path, n.content, settings.tabSize);
      if (r.changed) { count += 1; return { ...n, content: r.content }; }
      return n;
    });
    setNodes(next);
    return count;
  }, [nodes, settings.tabSize]);

  const wordAtCursor = useCallback(() => {
    if (!activeNode) return null;
    const ta = textareaRef.current;
    const offset = ta ? ta.selectionStart : 0;
    return wordAt(activeNode.content ?? "", offset);
  }, [activeNode]);

  const renameSymbolAtCursor = useCallback(() => {
    const w = wordAtCursor();
    if (!w) return flash("Place the cursor on a symbol first.");
    const newName = window.prompt(`Rename "${w.word}" everywhere to:`, w.word);
    if (!newName || newName === w.word) return;
    const r = renameSymbol(nodes, w.word, newName);
    if (r.count === 0) return flash(`Could not rename — "${newName}" may be invalid or "${w.word}" not found.`);
    setNodes(r.nodes);
    flash(`Renamed ${w.word} → ${newName} (${r.count} places in ${r.filesChanged} file(s))`);
  }, [wordAtCursor, nodes, flash]);

  const goToDefinition = useCallback(() => {
    const w = wordAtCursor();
    if (!w) return flash("Place the cursor on a symbol first.");
    const defs = findDefinition(nodes, w.word);
    if (defs.length === 0) return flash(`No definition of "${w.word}" found in the workspace.`);
    if (defs.length === 1) return openPath(defs[0].path, defs[0].line);
    setRefsDialog({
      title: `Definitions of ${w.word}`,
      items: defs.map((d) => ({ path: d.path, line: d.line })),
    });
  }, [wordAtCursor, nodes, openPath, flash]);

  const showReferences = useCallback(() => {
    const w = wordAtCursor();
    if (!w) return flash(t(lang, "placeCursorOnSymbol"));
    const refs = findReferences(nodes, w.word);
    if (refs.length === 0) return flash(t(lang, "noReferences"));
    setReferencesState({
      symbol: w.word,
      groups: groupReferences(refs),
      definitionKeys: findDefinition(nodes, w.word).map((d) => `${d.path}:${d.line}`),
      total: refs.length,
    });
    setView("references");
    setSidebarOpen(true);
  }, [wordAtCursor, nodes, flash, lang]);

  /* ---------- assistant / agent / inline ---------- */
  const applyAssistantCode = (code: string, mode: "insert" | "append" | "replace") => {
    if (!activeNode) return;
    const current = activeNode.content ?? "";
    let next: string;
    if (mode === "replace") next = code;
    else if (mode === "append") next = current.replace(/\n*$/, "\n") + code;
    else {
      const ta = textareaRef.current;
      const pos = ta ? ta.selectionStart : current.length;
      next = current.slice(0, pos) + code + current.slice(pos);
    }
    setNodes((prev) => updateContent(prev, activeNode.id, next));
    flash(`FIDARAR AI code ${mode === "insert" ? "inserted" : mode === "append" ? "appended" : "applied"}`);
  };

  const applyAgentProposals = (proposals: FileProposal[]) => {
    if (proposals.length === 0) return;
    setNodes((prev) => applyProposals(prev, proposals, proposals.map((p) => p.path)));
    flash(`Applied ${proposals.length} agent edit(s) — review in Source Control`);
    openPath(proposals[0].path);
  };

  const openInlineEdit = useCallback(() => {
    const ta = textareaRef.current;
    if (!activeNode || !ta || ta.selectionStart === ta.selectionEnd) {
      setPaletteOpen(true);
      return;
    }
    setInlineEdit({
      start: ta.selectionStart,
      end: ta.selectionEnd,
      text: (activeNode.content ?? "").slice(ta.selectionStart, ta.selectionEnd),
    });
  }, [activeNode]);

  const acceptInlineEdit = (code: string) => {
    if (!activeNode || !inlineEdit) return;
    const current = activeNode.content ?? "";
    setNodes((prev) =>
      updateContent(prev, activeNode.id, current.slice(0, inlineEdit.start) + code + current.slice(inlineEdit.end)),
    );
    setInlineEdit(null);
    flash("Inline edit applied");
  };

  /* ---------- source control ---------- */
  const handleCommit = (message: string) => {
    const validStaged = staged.filter((p) => changes.some((c) => c.path === p));
    if (validStaged.length === 0) return flash("Nothing staged to commit.");
    const r = commitStaged(nodes, scBase, validStaged, message);
    setScBase(r.base);
    setCommits((prev) => [r.commit, ...prev]);
    setStaged([]);
    flash(`Committed locally: ${message}`);
  };

  const handleImport = (imported: WorkspaceNode[], repoLabel: string) => {
    if (!window.confirm(`Import ${repoLabel}? This replaces your current workspace files.`)) return;
    replaceWorkspace(imported, `Imported ${repoLabel}`);
  };

  /* ---------- tasks ---------- */
  const runTestsToOutput = useCallback(() => {
    const results = runAllTests(nodes);
    const lines: string[] = [];
    let pass = 0;
    let fail = 0;
    for (const f of results) {
      lines.push(`Test: ${f.path}`);
      if (f.error) lines.push(`  FAIL ${f.error}`);
      for (const r of f.results) {
        if (r.pass) pass += 1; else fail += 1;
        lines.push(`  ${r.pass ? "PASS" : "FAIL"} ${r.name}${r.error ? ` — ${r.error}` : ""}`);
      }
      lines.push(...f.output.map((l) => `  ${l}`));
    }
    if (results.length === 0) lines.push("No test files found (*.test.js).");
    lines.push(`Tests: ${pass} passed, ${fail} failed`);
    setOutput(lines);
    setOutputError(fail > 0 ? `${fail} test(s) failed` : undefined);
    setBottomOpen(true);
    setBottomTab("output");
  }, [nodes]);

  const handleTerminalAction = useCallback((action: TerminalAction) => {
    switch (action.type) {
      case "open": openPath(action.path); break;
      case "run": {
        const node = findNode(nodes, action.path);
        if (node) runNode(node);
        break;
      }
      case "theme":
        if (availableThemes.some((th) => th.id === action.theme)) setTheme(action.theme);
        else flash("That theme needs the Themes+ extension pack.");
        break;
      case "export": handleExportZip(); break;
      case "nodes": setNodes(action.nodes); break;
      case "clear": break;
    }
  }, [nodes, openPath, runNode, availableThemes, handleExportZip, flash]);

  const runTerminalCommand = useCallback((command: string): string[] => {
    const result = executeCommand(command, nodes);
    for (const action of result.actions) {
      if (action.type !== "clear") handleTerminalAction(action);
    }
    return result.lines;
  }, [nodes, handleTerminalAction]);

  const runAutomation = (automation: Automation) => {
    const lines: string[] = [`▶ Automation: ${automation.name}`];
    for (const step of automation.steps) {
      switch (step.kind) {
        case "terminal":
          lines.push(`$ ${step.command}`, ...runTerminalCommand(step.command));
          break;
        case "run-active":
          if (activeNode) { runNode(activeNode); lines.push(`Ran ${activeNode.path}`); }
          else lines.push("No active file to run.");
          break;
        case "format-all":
          lines.push(`Formatted ${formatAll()} file(s)`);
          break;
        case "snapshot":
          takeSnapshot(`Automation: ${automation.name}`);
          lines.push("Snapshot taken");
          break;
        case "run-tests":
          runTestsToOutput();
          lines.push("Tests run (see Output)");
          break;
      }
    }
    if (!automation.steps.some((s) => s.kind === "run-tests" || s.kind === "run-active")) {
      setOutput(lines);
      setOutputError(undefined);
      setBottomOpen(true);
      setBottomTab("output");
    }
    flash(`Automation "${automation.name}" finished`);
  };

  const runScript = (name: string, command: string) => {
    if (command.trim() === "run-tests") return runTestsToOutput();
    const lines = [`▶ npm run ${name}  (${command})`, ...runTerminalCommand(command)];
    setOutput(lines);
    setOutputError(undefined);
    setBottomOpen(true);
    setBottomTab("output");
  };

  /* ---------- search / problems ---------- */
  const openMatch = (m: SearchMatch) => openPath(m.path, m.line);
  const openProblem = (p: Problem) => openPath(p.path, p.line);
  const replaceAll = (
    query: string,
    replacement: string,
    opts: { caseSensitive: boolean; regex: boolean },
  ) => {
    const r = replaceInWorkspace(nodes, query, replacement, opts);
    if (r.error) return flash(r.error);
    setNodes(r.nodes);
    flash(`Replaced ${r.totalCount} occurrence(s) in ${r.filesChanged} file(s)`);
  };

  const toggleBreakpoint = useCallback((line: number) => {
    if (!activeNode) return;
    setBreakpoints((prev) => {
      const current = new Set(prev[activeNode.path] ?? []);
      if (current.has(line)) current.delete(line);
      else current.add(line);
      return { ...prev, [activeNode.path]: [...current].sort((a, b) => a - b) };
    });
  }, [activeNode]);

  const showView = useCallback((v: SidebarView) => {
    setView(v);
    setSidebarOpen(true);
  }, []);
  formatActiveRef.current = formatActive;
  runTestsRef.current = runTestsToOutput;
  showViewRef.current = showView;
  openNodeRef.current = openNode;

  /* ---------- command palette ---------- */
  const commands: PaletteCommand[] = useMemo(() => {
    const fileCommands = nodes
      .filter((n) => n.type === "file")
      .map((n) => ({
        id: `open-${n.id}`,
        label: `Open ${n.path}`,
        hint: languageOf(n.path),
        run: () => openNode(n),
      }));
    return [
      { id: "run", label: "Run current file", hint: "JS/Python → Output · HTML/Markdown → Preview", run: () => activeNode && runNode(activeNode) },
      { id: "debug", label: "Open debugger", hint: keybindings.debug, run: () => showView("debug") },
      { id: "inline", label: "Inline edit selection (AI/local)", hint: keybindings.inlineEdit, run: openInlineEdit },
      { id: "agent", label: "Open FIDARAR AI (Ask / Plan / Agent)", run: () => showView("assistant") },
      { id: "format", label: "Format document", hint: keybindings.format, run: formatActive },
      { id: "format-all", label: "Format all files", run: () => flash(`Formatted ${formatAll()} file(s)`) },
      { id: "rename-symbol", label: "Rename symbol…", run: renameSymbolAtCursor },
      { id: "definition", label: "Go to definition", run: goToDefinition },
      { id: "references", label: t(lang, "findReferences"), hint: keybindings.references, run: showReferences },
      { id: "next-edit-toggle", label: `${t(lang, "nextEdit")}: ${settings.nextEdit ? "off" : "on"}`, run: () => setSettings((s) => ({ ...s, nextEdit: !s.nextEdit })) },
      { id: "source", label: "Open Source Control", hint: `${changes.length} change(s)`, run: () => showView("source") },
      { id: "tests", label: "Run all tests", run: runTestsToOutput },
      { id: "tasks", label: "Open Tasks & automations", run: () => showView("tasks") },
      { id: "extensions", label: "Open Extensions", hint: keybindings.extensions, run: () => showView("extensions") },
      { id: "ext-install-file", label: "Extensions: Install from file…", run: () => showView("extensions") },
      { id: "ext-install-url", label: "Extensions: Install from URL…", run: () => void handleInstallExtUrl() },
      { id: "ext-create", label: "Extensions: Create Extension scaffold", run: handleCreateExtension },
      { id: "ext-package", label: "Extensions: Package Extension (.whyext)", run: handlePackageExtension },
      ...contributions.commands
        .filter((c) => !["whytrl.formatDocument"].includes(c.command))
        .map((c) => ({
          id: `extcmd-${c.extId}-${c.command}`,
          label: c.category ? `${c.category}: ${c.title}` : c.title,
          hint: c.extId,
          run: () => void runExtCommand(c.extId, c.command),
        })),
      { id: "comments", label: "Open Comments", run: () => showView("comments") },
      { id: "share", label: "Share workspace (copy link / file)", run: handleShare },
      { id: "import-share", label: "Import shared workspace file…", run: () => importInputRef.current?.click() },
      { id: "rich", label: "Toggle rich view (JSON/CSV/image/Markdown/colors)", run: () => setRichOpen((v) => !v) },
      { id: "preview", label: "Toggle split preview", run: () => setPreviewOpen((v) => !v) },
      { id: "terminal", label: "Toggle terminal", hint: keybindings.terminal, run: () => { setBottomOpen((v) => !v); setBottomTab("terminal"); } },
      { id: "goto", label: "Go to line…", run: () => setGotoOpen(true) },
      { id: "snapshot", label: "Take version snapshot", hint: keybindings.snapshot, run: () => takeSnapshot() },
      { id: "export", label: "Export workspace as ZIP", run: handleExportZip },
      { id: "settings-export", label: "Settings: Export settings sync file", run: handleExportSettings },
      { id: "settings-import", label: "Settings: Import settings sync file…", run: () => settingsInputRef.current?.click() },
      ...(installPrompt
        ? [{ id: "install-app", label: "Install WHYTRL Code app", run: () => void handleInstallApp() }]
        : []),
      { id: "zen", label: "Toggle zen mode", run: () => setZen((v) => !v) },
      { id: "about", label: "About WHYTRL Code", run: () => setAboutOpen(true) },
      ...availableThemes.map((th) => ({
        id: `theme-${th.id}`,
        label: `Theme: ${th.name}`,
        run: () => setTheme(th.id),
      })),
      ...fileCommands,
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, activeNode, openNode, runNode, takeSnapshot, handleExportZip, keybindings, changes.length, availableThemes, contributions, runExtCommand, handleInstallExtUrl, handleCreateExtension, handlePackageExtension, handleExportSettings, installPrompt, handleInstallApp]);

  /* ---------- global shortcuts (rebindable) ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const match = (action: KeyAction) => matchKeybinding(e, keybindings[action]);
      if (e.key === "Escape" && isMobileRef.current && sidebarOpen && !paletteOpen) {
        setSidebarOpen(false);
        return;
      }
      if (match("palette")) { e.preventDefault(); setPaletteOpen((v) => !v); return; }
      // While a dialog/palette is open, editor shortcuts stay out of the way.
      if (paletteOpen || aboutOpen || gotoOpen || inlineEdit || refsDialog) return;
      else if (match("inlineEdit")) { e.preventDefault(); openInlineEdit(); }
      else if (match("terminal")) { e.preventDefault(); setBottomOpen((v) => !v); setBottomTab("terminal"); }
      else if (match("sidebar")) { e.preventDefault(); setSidebarOpen((v) => !v); }
      else if (match("snapshot")) { e.preventDefault(); takeSnapshot(); }
      else if (match("format")) { e.preventDefault(); formatActive(); }
      else if (match("debug")) { e.preventDefault(); showView("debug"); }
      else if (match("extensions")) { e.preventDefault(); showView("extensions"); }
      else if (match("references")) { e.preventDefault(); showReferences(); }
      else {
        const target = e.target as HTMLElement | null;
        const typing =
          !!target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable);
        const contributed = contributions.keybindings.find(
          (k) =>
            matchKeybinding(e, k.key) &&
            // A plain-key extension binding must never eat typed text.
            (!typing || e.ctrlKey || e.metaKey),
        );
        if (contributed) {
          e.preventDefault();
          void runExtCommand(contributed.extId, contributed.command);
        }
      }
      if (e.key === "Escape" && zen) setZen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keybindings, openInlineEdit, takeSnapshot, formatActive, showView, showReferences, zen, contributions, runExtCommand, sidebarOpen, paletteOpen, aboutOpen, gotoOpen, inlineEdit, refsDialog]);

  const openTabs = openIds
    .map((id) => nodes.find((n) => n.id === id))
    .filter((n): n is WorkspaceNode => !!n && n.type === "file");
  const visibleActivity = ACTIVITY.filter(
    (a) => a.id !== "tests" || extOn("test-runner"),
  );

  return (
    <div
      className="app"
      data-theme={theme.startsWith("ext:") ? "midnight" : theme}
      style={
        activeThemeColors
          ? (Object.fromEntries(
              Object.entries(activeThemeColors).map(([k, v]) => [
                k.startsWith("--")
                  ? k
                  : ["keyword", "string", "number", "comment", "function", "type"].includes(k)
                    ? `--tok-${k}`
                    : `--${k}`,
                v,
              ]),
            ) as CSSProperties)
          : undefined
      }
    >
      {!zen && (
        <header className="header">
          <div className="logo">
            <LogoMark size={30} />
            <span>
              WHYTRL Code
              <small>{t(lang, "productTagline")}</small>
            </span>
          </div>
          <button
            className="btn primary"
            disabled={!activeNode || pythonRunning}
            onClick={() => activeNode && runNode(activeNode)}
          >
            {pythonRunning ? (<><Icon name="spinner" size={15} className="spinner-icon" /> Python…</>) : (<><Icon name="play" size={15} /> {t(lang, "run")}</>)}
          </button>
          {installPrompt && (
            <button className="btn" onClick={() => void handleInstallApp()}>
              <Icon name="install" size={15} /> {t(lang, "installApp")}
            </button>
          )}
          <button className="btn" onClick={() => setPreviewOpen((v) => !v)}>
            <Icon name={previewOpen ? "eye-off" : "eye"} size={15} />
            {previewOpen ? t(lang, "hidePreview") : t(lang, "preview")}
          </button>
          {richApplicable && (
            <button className="btn" onClick={() => setRichOpen((v) => !v)}>
              {richOpen ? t(lang, "hideRichView") : t(lang, "richView")}
            </button>
          )}
          <button className="btn hide-mobile" onClick={() => setPaletteOpen(true)}>
            <Icon name="command" size={15} /> {t(lang, "commands")} <span className="kbd">{keybindings.palette}</span>
          </button>
          <button className="btn hide-mobile" onClick={handleShare}>
            <Icon name="share" size={15} /> {t(lang, "share")}
          </button>
          <span className="spacer" />
          {notice && <span className="notice" role="status">{notice}</span>}
          <select
            className="btn"
            aria-label="Theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
          >
            {availableThemes.map((th) => (
              <option key={th.id} value={th.id}>{th.name}</option>
            ))}
          </select>
          <button className="btn hide-mobile" onClick={() => setZen(true)}><Icon name="zen" size={15} /> {t(lang, "zen")}</button>
          <button className="btn ghost" onClick={() => setAboutOpen(true)}>{t(lang, "about")}</button>
          <input
            ref={settingsInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            aria-label="Import settings sync file"
            onChange={(e) => {
              if (e.target.files?.length) void handleImportSettingsFile(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={importInputRef}
            type="file"
            hidden
            aria-label="Import shared workspace file"
            onChange={(e) => {
              if (e.target.files?.length) void handleImportShareFile(e.target.files);
              e.target.value = "";
            }}
          />
        </header>
      )}

      <div className="main">
        {!zen && (
          <nav className="activity" aria-label="Views">
            {visibleActivity.map((a) => (
              <button
                key={a.id}
                className={view === a.id && sidebarOpen ? "active" : ""}
                title={t(lang, a.labelKey)}
                aria-label={t(lang, a.labelKey)}
                aria-expanded={view === a.id && sidebarOpen}
                aria-controls="sidebar"
                onClick={() => {
                  if (view === a.id) setSidebarOpen((v) => !v);
                  else showView(a.id);
                }}
              >
                <Icon name={a.icon} size={21} />
                {a.id === "problems" && errorCount > 0 && <span className="badge">{errorCount}</span>}
                {a.id === "source" && changes.length > 0 && <span className="badge">{changes.length}</span>}
              </button>
            ))}
            {contributions.views.map((v) => {
              const viewId = `extview:${v.id}` as SidebarView;
              return (
                <button
                  key={v.id}
                  className={view === viewId && sidebarOpen ? "active" : ""}
                  title={`${v.name} (${v.extId})`}
                  aria-label={v.name}
                  aria-expanded={view === viewId && sidebarOpen}
                  aria-controls="sidebar"
                  onClick={() => {
                    if (view === viewId) setSidebarOpen((open) => !open);
                    else {
                      showView(viewId);
                      activateFor({ type: "view", value: v.id });
                    }
                  }}
                >
                  <Icon name="extensions" size={21} />
                </button>
              );
            })}
          </nav>
        )}

        {!zen && sidebarOpen && isMobile && (
          <button
            type="button"
            className="sidebar-backdrop"
            aria-label={t(lang, "closePanel")}
            onClick={() => setSidebarOpen(false)}
          />
        )}
        {!zen && sidebarOpen && (
          <aside
            id="sidebar"
            className="sidebar"
            aria-label={t(lang, ACTIVITY.find((a) => a.id === view)?.labelKey ?? "explorer")}
            style={{
              width: effectiveSidebarWidth(
                sidebarWidth,
                typeof window !== "undefined" ? window.innerWidth : 1440,
                view,
              ),
            }}
          >
            <button
              type="button"
              className="sidebar-close"
              aria-label={t(lang, "closePanel")}
              title={`${t(lang, "closePanel")} (${keybindings.sidebar})`}
              onClick={() => setSidebarOpen(false)}
            >
              <Icon name="close" size={15} />
            </button>
            <div
              className="sidebar-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize sidebar"
              tabIndex={0}
              onPointerDown={(e) => {
                e.preventDefault();
                const startX = e.clientX;
                const startWidth = sidebarWidth;
                const move = (ev: PointerEvent) =>
                  setSidebarWidth(clampSidebarWidth(startWidth + (ev.clientX - startX)));
                const up = () => {
                  window.removeEventListener("pointermove", move);
                  window.removeEventListener("pointerup", up);
                };
                window.addEventListener("pointermove", move);
                window.addEventListener("pointerup", up);
              }}
              onDoubleClick={() => setSidebarWidth(SIDEBAR_DEFAULT_WIDTH)}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") { e.preventDefault(); setSidebarWidth((w) => clampSidebarWidth(w - 16)); }
                if (e.key === "ArrowRight") { e.preventDefault(); setSidebarWidth((w) => clampSidebarWidth(w + 16)); }
              }}
            />
            {view === "explorer" && (
              <Explorer
                nodes={nodes}
                activeId={activeId}
                onOpen={(n) => openNode(n)}
                onCreate={handleCreate}
                onRename={handleRename}
                onDelete={handleDelete}
                onUpload={handleUpload}
                onDownload={handleDownload}
                onExportZip={handleExportZip}
                onReset={handleReset}
              />
            )}
            {view === "search" && (
              <SearchPanel lang={lang} nodes={nodes} onOpenMatch={openMatch} onReplaceAll={replaceAll} />
            )}
            {view === "source" && (
              <SourcePanel
                nodes={nodes}
                base={scBase}
                commits={commits}
                staged={staged}
                githubEnabled={extOn("github-import")}
                onStage={(paths) => setStaged((prev) => [...new Set([...prev, ...paths])])}
                onUnstage={(paths) => setStaged((prev) => prev.filter((p) => !paths.includes(p)))}
                onCommit={handleCommit}
                onDiscard={(path) => {
                  setNodes((prev) => discardChange(prev, scBase, path));
                  setStaged((prev) => prev.filter((p) => p !== path));
                  flash(`Discarded changes in ${path}`);
                }}
                onRestoreFromCommit={(commit, path) => {
                  setNodes((prev) => restoreFromCommit(prev, commit, path));
                  flash(`Restored ${path} from commit`);
                }}
                onOpenFile={(path) => openPath(path)}
                onImport={handleImport}
              />
            )}
            {view === "outline" && (
              <OutlinePanel lang={lang} node={activeNode} onJump={(line) => setJumpTo({ line, nonce: Date.now() })} />
            )}
            {view === "problems" && <ProblemsPanel lang={lang} problems={problems} onOpen={openProblem} />}
            {view === "references" && (
              <ReferencesPanel
                lang={lang}
                state={referencesState}
                onOpen={(path, line) => openPath(path, line)}
              />
            )}
            {view === "history" && (
              <HistoryPanel
                lang={lang}
                snapshots={snapshots}
                onSnapshot={() => takeSnapshot()}
                onRestore={restoreSnapshot}
                onDelete={(s) => setSnapshots((prev) => prev.filter((x) => x.id !== s.id))}
                onDiff={setDiffSnapshot}
              />
            )}
            {view === "assistant" && (
              <AssistantPanel
                nodes={nodes}
                activeNode={activeNode}
                onApplyCode={applyAssistantCode}
                onApplyProposals={applyAgentProposals}
              />
            )}
            {view === "debug" && (
              <DebugPanel
                node={activeNode}
                breakpoints={activeBreakpoints}
                onToggleBreakpoint={toggleBreakpoint}
                onJumpToLine={(line) => setJumpTo({ line, nonce: Date.now() })}
                onPauseLine={setDebugLine}
              />
            )}
            {view === "tests" && (
              <TestsPanel nodes={nodes} onOpenFile={(path) => openPath(path)} />
            )}
            {view === "tasks" && (
              <TasksPanel
                nodes={nodes}
                automations={automations}
                onAutomations={setAutomations}
                onRunAutomation={runAutomation}
                onRunScript={runScript}
              />
            )}
            {view === "extensions" && (
              <ExtensionsPanel
                lang={lang}
                installed={installedExts}
                activeIds={activeExtIds}
                onInstallGallery={handleInstallGallery}
                onSetEnabled={handleSetExtEnabled}
                onUninstall={handleUninstallExt}
                onUpdate={handleUpdateExt}
                onInstallFile={(files) => void handleInstallExtFile(files)}
                onInstallUrl={() => void handleInstallExtUrl()}
                onCreateExtension={handleCreateExtension}
                onPackageExtension={handlePackageExtension}
                onConfig={(id, key, value) =>
                  setInstalledExts((prev) => setExtensionConfig(prev, id, key, value))
                }
              />
            )}
            {view.startsWith("extview:") && (
              <div className="pad scroll">
                <h3 style={{ margin: "0 0 .5rem" }}>
                  {contributions.views.find((v) => `extview:${v.id}` === view)?.name ??
                    "Extension view"}
                </h3>
                <pre
                  style={{
                    whiteSpace: "pre-wrap",
                    fontSize: ".83rem",
                    lineHeight: 1.55,
                    margin: 0,
                  }}
                >
                  {extViewContents[view.slice("extview:".length)] ??
                    "This extension view has no content yet. Run its command from the command palette."}
                </pre>
              </div>
            )}
            {view === "comments" && (
              <CommentsPanel
                lang={lang}
                comments={comments}
                activePath={activeNode?.path ?? null}
                cursorLine={cursor.line}
                onAdd={(text) => {
                  if (!activeNode) return;
                  setComments((prev) => addComment(prev, activeNode.path, cursor.line, text));
                  flash("Comment added");
                }}
                onDelete={(id) => setComments((prev) => prev.filter((c) => c.id !== id))}
                onToggleResolved={(id) =>
                  setComments((prev) =>
                    prev.map((c) => (c.id === id ? { ...c, resolved: !c.resolved } : c)),
                  )
                }
                onOpen={(path, line) => openPath(path, line)}
              />
            )}
            {view === "settings" && (
              <SettingsPanel
                settings={settings}
                theme={theme}
                themes={availableThemes}
                onSettings={setSettings}
                onTheme={(th) => setTheme(th)}
                keybindings={keybindings}
                onKeybindings={setKeybindings}
                uiLang={uiLang}
                lang={lang}
                onExportSettings={handleExportSettings}
                onImportSettings={() => settingsInputRef.current?.click()}
                onUiLang={(l) => {
                  setUiLang(l);
                  if (l === "bn" && !extOn("language-bn")) {
                    flash(t(lang, "enableBanglaPack"));
                  }
                }}
              />
            )}
          </aside>
        )}

        <section className="editor-wrap">
          <div className="tabs" role="tablist" ref={tabsRef}>
            {openTabs.map((n) => (
              <button
                key={n.id}
                role="tab"
                aria-selected={n.id === activeId}
                className={`tab${n.id === activeId ? " active" : ""}`}
                onClick={() => setActiveId(n.id)}
                title={n.path}
              >
                <FileIcon path={n.path} size={15} />
                <span className="tab-name">{baseName(n.path)}</span>
                <span
                  className="x"
                  role="button"
                  aria-label={`Close ${n.path}`}
                  onClick={(e) => { e.stopPropagation(); closeTab(n.id); }}
                >
                  <Icon name="close" size={13} />
                </span>
              </button>
            ))}
            {openTabs.length === 0 && <span className="muted pad">{t(lang, "noFileOpen")}</span>}
          </div>

          {activeNode && !zen && (
            <div className="breadcrumbs" aria-label="Breadcrumbs">
              {activeNode.path.split("/").map((part, i, arr) => (
                <span key={i}>
                  {i === arr.length - 1 ? <b>{part}</b> : part}
                  {i < arr.length - 1 && <span className="crumb-sep"> › </span>}
                </span>
              ))}
              {cursorSymbol && <span>› ƒ {cursorSymbol}</span>}
              <span style={{ flex: 1 }} />
              <button className="btn small ghost" onClick={formatActive} title={`Format document (${keybindings.format})`}>
                <Icon name="format" size={14} /> {t(lang, "format")}
              </button>
              <button className="btn small ghost hide-mobile" onClick={renameSymbolAtCursor}><Icon name="rename" size={14} /> {t(lang, "renameSymbol")}</button>
              <button className="btn small ghost hide-mobile" onClick={goToDefinition}><Icon name="definition" size={14} /> {t(lang, "definition")}</button>
              <button className="btn small ghost hide-mobile" onClick={showReferences}><Icon name="references" size={14} /> {t(lang, "references")}</button>
              {(contributions.menus["editor/title"] ?? []).map((item) => {
                const cmd = contributions.commands.find((c) => c.command === item.command);
                return (
                  <button
                    key={`${item.extId}-${item.command}`}
                    className="btn small"
                    title={`${cmd?.title ?? item.command} (${item.extId})`}
                    onClick={() => void runExtCommand(item.extId, item.command)}
                  >
                    {cmd?.title ?? item.command}
                  </button>
                );
              })}
              <button className="btn small ghost" onClick={() => showView("comments")} aria-label={t(lang, "comments")}>
                <Icon name="comments" size={14} /> {commentsForFile(comments, activeNode.path).filter((c) => !c.resolved).length}
              </button>
            </div>
          )}

          {activeNode && activeConflicts.length > 0 && (
            <div className="conflict-bar" role="alert">
              <span className="conflict-label">
                <Icon name="warning" size={15} /> {activeConflicts.length} {t(lang, "mergeConflicts")}
              </span>
              {activeConflicts.map((c) => (
                <span key={c.index} className="row" style={{ gap: ".3rem", flexWrap: "wrap" }}>
                  <span className="muted">
                    #{c.index + 1} {lang === "bn" ? "লাইন" : "line"} {c.startLine}
                    {c.currentLabel || c.incomingLabel
                      ? ` (${c.currentLabel || "current"} ↔ ${c.incomingLabel || "incoming"})`
                      : ""}
                  </span>
                  <button className="btn small" onClick={() => resolveActiveConflict(c.index, "current")}>
                    {t(lang, "acceptCurrent")}
                  </button>
                  <button className="btn small" onClick={() => resolveActiveConflict(c.index, "incoming")}>
                    {t(lang, "acceptIncoming")}
                  </button>
                  <button className="btn small" onClick={() => resolveActiveConflict(c.index, "both")}>
                    {t(lang, "acceptBoth")}
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="editor-split">
            {activeNode ? (
              richOpen && richApplicable ? (
                <RichView
                  node={activeNode}
                  onChange={(content) =>
                    setNodes((prev) => updateContent(prev, activeNode.id, content))
                  }
                  onClose={() => setRichOpen(false)}
                />
              ) : (
                <CodeEditor
                  node={activeNode}
                  settings={settings}
                  textareaRef={textareaRef}
                  jumpTo={jumpTo}
                  onChange={(content) =>
                    setNodes((prev) => updateContent(prev, activeNode.id, content))
                  }
                  onCursor={(line, col) => setCursor({ line, col })}
                  breakpoints={activeBreakpoints}
                  onToggleBreakpoint={toggleBreakpoint}
                  debugLine={debugLine}
                  commentLines={activeCommentLines}
                  extraSnippets={extraSnippets}
                  lang={lang}
                />
              )
            ) : (
              <div className="welcome">
                <div className="welcome-inner">
                  <div className="welcome-head">
                    <LogoMark size={62} />
                    <div>
                      <h1>WHYTRL Code</h1>
                      <p className="welcome-tagline">{t(lang, "welcomeText")}</p>
                    </div>
                  </div>
                  <div className="welcome-cols">
                    <div>
                      <h2>{t(lang, "start")}</h2>
                      <div className="welcome-actions">
                        <button className="welcome-action" onClick={() => {
                          let name = "untitled.js";
                          let i = 1;
                          while (findNode(nodes, name)) { i += 1; name = `untitled-${i}.js`; }
                          handleCreate(name, "file");
                        }}>
                          <span className="wa-icon"><Icon name="new-file" size={20} /></span>
                          <span className="wa-text">
                            <span className="wa-title">{t(lang, "newFile")}</span>
                            <span className="wa-sub">{t(lang, "newFileSub")}</span>
                          </span>
                        </button>
                        <label className="welcome-action" style={{ cursor: "pointer" }}>
                          <span className="wa-icon"><Icon name="upload" size={20} /></span>
                          <span className="wa-text">
                            <span className="wa-title">{t(lang, "uploadFiles")}</span>
                            <span className="wa-sub">{t(lang, "uploadFilesSub")}</span>
                          </span>
                          <input
                            type="file"
                            multiple
                            hidden
                            aria-label={t(lang, "uploadFiles")}
                            onChange={(e) => {
                              if (e.target.files?.length) void handleUpload(e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        <button className="welcome-action" onClick={() => showView("assistant")}>
                          <span className="wa-icon"><Icon name="sparkle" size={20} /></span>
                          <span className="wa-text">
                            <span className="wa-title">{t(lang, "askAssistant")}</span>
                            <span className="wa-sub">{t(lang, "askAssistantSub")}</span>
                          </span>
                          <span className="wa-kbd kbd">{keybindings.inlineEdit}</span>
                        </button>
                        <button className="welcome-action" onClick={() => showView("extensions")}>
                          <span className="wa-icon"><Icon name="extensions" size={20} /></span>
                          <span className="wa-text">
                            <span className="wa-title">{t(lang, "browseExtensions")}</span>
                            <span className="wa-sub">{t(lang, "browseExtensionsSub")}</span>
                          </span>
                          <span className="wa-kbd kbd">{keybindings.extensions}</span>
                        </button>
                        <button className="welcome-action" onClick={() => showView("settings")}>
                          <span className="wa-icon"><Icon name="settings" size={20} /></span>
                          <span className="wa-text">
                            <span className="wa-title">{t(lang, "openSettings")}</span>
                            <span className="wa-sub">{t(lang, "openSettingsSub")}</span>
                          </span>
                        </button>
                        <button className="welcome-action" onClick={() => openPath("index.html")}>
                          <span className="wa-icon"><Icon name="play" size={20} /></span>
                          <span className="wa-text">
                            <span className="wa-title">{t(lang, "openStarter")}</span>
                            <span className="wa-sub">index.html</span>
                          </span>
                        </button>
                      </div>
                    </div>
                    <div>
                      <h2>{t(lang, "recent")}</h2>
                      <div className="welcome-recent">
                        {nodes.filter((n) => n.type === "file").slice(0, 6).map((n) => (
                          <button key={n.id} onClick={() => openNode(n)}>
                            <FileIcon path={n.path} size={16} />
                            <span>{baseName(n.path)}</span>
                            <span className="wr-path">{n.path}</span>
                          </button>
                        ))}
                        {nodes.every((n) => n.type !== "file") && (
                          <p className="muted">{t(lang, "noRecent")}</p>
                        )}
                      </div>
                      <div className="welcome-shortcuts">
                        <h2>{t(lang, "shortcuts")}</h2>
                        <div className="ws-row">{t(lang, "commandPalette")}<span className="kbd">{keybindings.palette}</span></div>
                        <div className="ws-row">{t(lang, "inlineEdit")}<span className="kbd">{keybindings.inlineEdit}</span></div>
                        <div className="ws-row">{t(lang, "toggleSidebar")}<span className="kbd">{keybindings.sidebar}</span></div>
                        <div className="ws-row">{t(lang, "terminal")}<span className="kbd">{keybindings.terminal}</span></div>
                        <div className="ws-row">{t(lang, "extensions")}<span className="kbd">{keybindings.extensions}</span></div>
                      </div>
                    </div>
                  </div>
                  <p className="welcome-foot">{t(lang, "welcomeFoot")}</p>
                </div>
              </div>
            )}

            {previewOpen && (
              <div className="preview-pane">
                <div className="pane-head">
                  <span>Preview{previewNode ? ` — ${previewNode.path}` : ""}</span>
                  <span style={{ flex: 1 }} />
                  <button className="btn small ghost" onClick={() => setPreviewOpen(false)} aria-label={t(lang, "close")}><Icon name="close" size={14} /></button>
                </div>
                {previewNode ? (
                  <iframe title="Preview" sandbox="allow-scripts" srcDoc={previewHtml} />
                ) : (
                  <p className="muted pad">Open an HTML or Markdown file to preview it.</p>
                )}
              </div>
            )}
          </div>

          {!zen && bottomOpen && (
            <BottomPanel
              tab={bottomTab}
              onTabChange={setBottomTab}
              nodes={nodes}
              output={output}
              outputError={outputError}
              problems={problems}
              lang={lang}
              onAction={handleTerminalAction}
              onOpenProblem={openProblem}
              onClose={() => setBottomOpen(false)}
              height={bottomHeight}
              onHeightChange={(h) =>
                setBottomHeight(clampBottomHeight(h, window.innerHeight))
              }
            />
          )}
        </section>
      </div>

      {!zen && (
        <footer className="statusbar">
          <span className="status-brand"><LogoMark size={16} /> WHYTRL Code v3.6.0</span>
          <button onClick={() => showView("source")} title="Local source control">
            <Icon name="branch" size={14} /> {changes.length} {t(lang, changes.length === 1 ? "change" : "changes")}
          </button>
          <button onClick={() => { setBottomOpen(true); setBottomTab("problems"); }} aria-label={t(lang, "problems")}>
            <span className={errorCount > 0 ? "status-err" : "status-ok"}><Icon name="error" size={14} /> {errorCount}</span>
            <span className={warningCount > 0 ? "status-warn" : undefined}><Icon name="warning" size={14} /> {warningCount}</span>
          </button>
          <span className="hide-mobile">{t(lang, "autoSaveOn")}</span>
          {extStatusItems.map((item) => (
            <span key={`${item.extId}-${item.id}`} title={item.tooltip ?? item.extId}>
              {item.text}
            </span>
          ))}
          <span className="spacer" />
          {activeNode && (
            <>
              <span>Ln {cursor.line}, Col {cursor.col}</span>
              <span>{displayLanguage(activeNode.path)}</span>
            </>
          )}
          <span>{availableThemes.find((th) => th.id === theme)?.name}</span>
          <span className="hide-mobile">{t(lang, "productTagline")}</span>
        </footer>
      )}
      {zen && (
        <button
          className="btn small"
          style={{ position: "fixed", bottom: 12, right: 12, zIndex: 50 }}
          onClick={() => setZen(false)}
        >
          {t(lang, "exitZen")}
        </button>
      )}

      {paletteOpen && <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />}
      {aboutOpen && <AboutDialog lang={lang} onClose={() => setAboutOpen(false)} />}
      {diffSnapshot && (
        <DiffDialog snapshot={diffSnapshot} current={nodes} onClose={() => setDiffSnapshot(null)} />
      )}
      {inlineEdit && activeNode && (
        <InlineEditDialog
          selection={inlineEdit.text}
          path={activeNode.path}
          lang={lang}
          onAccept={acceptInlineEdit}
          onClose={() => setInlineEdit(null)}
        />
      )}
      {refsDialog && (
        <div className="overlay" onClick={() => setRefsDialog(null)}>
          <div className="palette" onClick={(e) => e.stopPropagation()}>
            <div className="pad" style={{ fontWeight: 600 }}>{refsDialog.title}</div>
            <div className="items">
              {refsDialog.items.map((item, i) => (
                <button
                  key={i}
                  onClick={() => {
                    openPath(item.path, item.line);
                    setRefsDialog(null);
                  }}
                >
                  <span>{item.path}:{item.line}</span>
                  {item.text && <span className="hint">{item.text}</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {gotoOpen && (
        <div className="overlay" onClick={() => setGotoOpen(false)}>
          <div className="palette" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              type="number"
              min={1}
              placeholder="Go to line number…"
              value={gotoValue}
              onChange={(e) => setGotoValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setGotoOpen(false);
                if (e.key === "Enter") {
                  const line = Number(gotoValue);
                  if (line > 0) setJumpTo({ line, nonce: Date.now() });
                  setGotoOpen(false);
                  setGotoValue("");
                }
              }}
              aria-label="Go to line"
            />
          </div>
        </div>
      )}
    </div>
  );
}

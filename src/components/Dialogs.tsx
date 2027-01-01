"use client";

import { diffLines } from "@/lib/diff";
import { Icon, LogoMark } from "./icons";
import { t, type UiLang } from "@/lib/i18n";
import type { Snapshot, WorkspaceNode } from "@/lib/types";

export function AboutDialog({ lang = "en", onClose }: { lang?: UiLang; onClose: () => void }) {
  const bn = lang === "bn";
  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="logo" style={{ marginBottom: ".6rem" }}>
          <LogoMark size={34} />
          <span>
            WHYTRL Code
            <small>{t(lang, "productTagline")} · v3.6.0</small>
          </span>
        </div>
        <p>
          {bn ? (
            <>WHYTRL Code হলো <b>WHYTRL</b> (Why Technology And Research Labs)-এর কোড এডিটর — ইংরেজি ও বাংলায়, প্রশ্ন করে করে বানানোর জন্য তৈরি।</>
          ) : (
            <>WHYTRL Code is a code editor by <b>WHYTRL</b> (Why Technology And Research Labs) — built to ask <i>why</i> and <i>how</i>, in English and Bangla.</>
          )}
        </p>
        <h3>{bn ? "v3.6.0-এ ঠিক করা" : "Fixed in v3.6.0"}</h3>
        <ul style={{ lineHeight: 1.7 }}>
          {bn ? (
            <>
              <li>HTML/Markdown ফাইলে Run চাপলেই এখন live প্রিভিউ খোলে — আর &quot;Preview ব্যবহার করুন&quot; বার্তা দেখে থামতে হয় না</li>
              <li>Problems-এর সংখ্যা সব জায়গায় এক: তথ্যমূলক নোট (console.log, TODO) আর সমস্যা হিসেবে গণনা হয় না</li>
              <li>CSS/JSON/C++ ফাইলে Run চাপলে বন্ধুসুলভ ব্যাখ্যা আসে, ভুল হিসেবে নয়</li>
            </>
          ) : (
            <>
              <li>Run on an HTML/Markdown file now opens the live preview directly — no more dead-end &quot;use Preview&quot; message</li>
              <li>Problem counts agree everywhere: info notes (console.log, TODO) no longer inflate the PROBLEMS badge</li>
              <li>Run on CSS/JSON/C++ shows a friendly explanation, never an error</li>
            </>
          )}
        </ul>
        <h3>{bn ? "v3.5-এ নতুন" : "What's new in v3.5"}</h3>
        <ul style={{ lineHeight: 1.7 }}>
          {bn ? (
            <>
              <li>পেশাদার ডিজাইন — সব emoji আইকন বদলে একই স্টাইলের SVG আইকন সেট: activity bar, ফাইলের ধরন অনুযায়ী আইকন, ট্যাব, স্ট্যাটাস বার, এক্সটেনশন কার্ড</li>
              <li>নতুন Welcome স্ক্রিন — quick-action কার্ড, সাম্প্রতিক ফাইল আর শর্টকাটের তালিকা, VS Code-এর মতো সাজানো</li>
              <li>পরিমার্জিত থিম ও কনট্রাস্ট, শান্ত স্ট্যাটাস বার, প্রতিটি জায়গায় hover/active/focus অবস্থা, খালি অবস্থায় সুন্দর বার্তা</li>
            </>
          ) : (
            <>
              <li>Professional design — every emoji icon replaced by one consistent SVG icon set: activity bar, file-type icons, tabs, status bar, extension cards</li>
              <li>Redesigned Welcome screen — quick-action cards, recent files and a shortcut list, arranged like VS Code</li>
              <li>Refined themes and contrast, a calm status bar, hover/active/focus states everywhere, and proper empty states</li>
            </>
          )}
        </ul>
        <h3>What&apos;s new in v3.4</h3>
        <ul style={{ lineHeight: 1.7 }}>
          {bn ? (
            <>
              <li>ভাষার বিশুদ্ধতা — ইংরেজি মোড পুরোপুরি ইংরেজি, বাংলা মোড বাংলায়; মিশ্র লেখা আর নেই</li>
              <li>পরের এডিটের পরামর্শ — লেখার সময় ghost text সম্ভাব্য পরের এডিট আন্দাজ করে (local প্যাটার্ন, AI model নয়); Tab গ্রহণ, Esc বাতিল, সেটিংস/কমান্ড প্যালেট থেকে বন্ধ করা যায়</li>
              <li>মার্জ কনফ্লিক্ট সমাধান — কনফ্লিক্ট থাকলে এডিটরের উপরে বার আসে: বর্তমানটি / আগতটি / দুটোই রাখুন; Problems-এও গণনা হয়</li>
              <li>রেফারেন্স প্যানেল — Shift+F12 দিলে সিম্বলের সব রেফারেন্স ফাইল অনুযায়ী সাজানো, ক্লিকে সেই লাইনে যাওয়া যায়</li>
            </>
          ) : (
            <>
              <li>Language purity — English mode is fully English and Bangla mode is in Bangla; no more mixed text</li>
              <li>Next-edit suggestion — ghost text predicts the likely next edit while you type (local patterns, not an AI model); Tab accepts, Esc dismisses, toggle in Settings or the command palette</li>
              <li>Merge conflict resolver — conflicts show a bar above the editor with Accept Current / Incoming / Both, and are counted in Problems</li>
              <li>References panel — Shift+F12 lists every reference to the symbol at the cursor, grouped by file; click to jump</li>
            </>
          )}
        </ul>
        <h3>What&apos;s new in v3.3</h3>
        <ul style={{ lineHeight: 1.7 }}>
          <li>Python runs in the browser — press Run on a .py file (Pyodide/WebAssembly in a worker; first run downloads the runtime once, standard library only, input() not supported yet, runaway loops time out safely)</li>
          <li>Installable app + offline — install WHYTRL Code from the header button when offered, and the editor shell opens offline after the first visit</li>
          <li>Settings sync file — export/import theme, editor settings, shortcuts, layout and your extension list as JSON (Settings panel or command palette); never includes files or secrets</li>
        </ul>
        <h3>What&apos;s new in v3.2</h3>
        <ul style={{ lineHeight: 1.7 }}>
          <li>Sidebar fixed on phones: a visible close button, tap-outside backdrop, opening a file auto-closes it, and it starts closed on small screens (your choice is remembered)</li>
          <li>Drag-resizable sidebar and bottom panel on desktop (double-click the sidebar edge to reset); sizes and open/closed state are remembered</li>
          <li>Mobile polish: header/status bar no longer overflow, file actions work by touch, FIDARAR AI panel never exceeds the screen width</li>
          <li>Shortcut fixes: command palette toggles, editor shortcuts no longer fire behind dialogs, plain-key extension bindings cannot eat typed text</li>
        </ul>
        <h3>What&apos;s new in v3.1</h3>
        <ul style={{ lineHeight: 1.7 }}>
          <li>VS Code-style extension system — WHYTRL Extension Gallery (Ctrl+Shift+X) with search, categories, details, install/enable/disable/uninstall/update</li>
          <li>Real contribution points: commands, menus, keybindings, themes, snippets, languages, sidebar views, settings</li>
          <li>Code extensions run sandboxed in a Web Worker host with lazy activation and a permissions prompt; install from .whyext file or URL, create + package your own</li>
          <li>Declarative VS Code import (.vsix themes/snippets/languages only — code extensions are not compatible)</li>
        </ul>
        <h3>What&apos;s new in v3.0</h3>
        <ul style={{ lineHeight: 1.7 }}>
          <li>FIDARAR AI Agent modes — Ask / Plan / Agent with @file and @codebase context, multi-file edit proposals with diff review</li>
          <li>Inline edit (Ctrl+K on a selection) with accept/reject diff</li>
          <li>Source Control panel — stage, commit, history, restore (local, in your browser) + Import from GitHub</li>
          <li>JavaScript debugger — breakpoints, step, watch expressions, variables</li>
          <li>Formatter, rename symbol, go-to-definition, references, folding, multi-cursor (Ctrl+D)</li>
          <li>Test runner, rich views (JSON tree, CSV table, images, Markdown, color picker), tasks &amp; automations</li>
          <li>Line comments, share workspace by link/file, keyboard shortcuts editor, Bangla UI option</li>
        </ul>
        <h3>{bn ? "WHYTRL পরিবার" : "The WHYTRL family"}</h3>
        <div className="family">
          <div><b>Cyberlocked</b><span>{bn ? "উন্নত নিরাপত্তা ব্যবস্থার প্ল্যাটফর্ম" : "Advanced security system platform"}</span></div>
          <div><b>FIDARAR AI</b><span>{bn ? "WHYTRL-এর AI — WHYTRL Code-এর ভেতরের সহকারী" : "WHYTRL's AI — the assistant inside WHYTRL Code"}</span></div>
          <div><b>FIDARAR Business</b><span>{bn ? "ব্যবসায়িক যোগাযোগের প্ল্যাটফর্ম" : "Business communication platform"}</span></div>
          <div><b>URDHO</b><span>{bn ? "পার্টনার টিম" : "Partner team"}</span></div>
        </div>
        <p className="muted" style={{ marginTop: "1rem" }}>
          {bn
            ? "সৎ নোট: Python ব্রাউজারে চলে (standard library; প্রথমবার runtime ডাউনলোড হয়); C++ ফাইল শুধু edit করা যায় — compile করতে নিজের কম্পিউটারে ডাউনলোড করুন। ফাইল, commit ও মন্তব্য এই ব্রাউজারেই অটো-সেভ হয় — source control local, GitHub নয়, আর share হয় link/file দিয়ে, real-time নয়। FIDARAR AI আসল provider ব্যবহার করে শুধু server-এ API key থাকলে — নইলে স্পষ্টভাবে local mode-এ চলে।"
            : "Honest notes: Python runs in the browser (standard library; first run downloads the runtime); C++ files are edit-only — download them to compile on your computer. Files, commits and comments auto-save in this browser — source control is local, not GitHub, and sharing is by link/file, not real-time multiplayer. FIDARAR AI uses a real provider only when an API key is configured on the server — otherwise it clearly runs in local mode with real, limited transforms."}
        </p>
        <button className="btn primary" onClick={onClose}>{t(lang, "close")}</button>
      </div>
    </div>
  );
}

export function DiffDialog({
  snapshot,
  current,
  onClose,
}: {
  snapshot: Snapshot;
  current: WorkspaceNode[];
  onClose: () => void;
}) {
  const snapFiles = new Map(
    snapshot.nodes.filter((n) => n.type === "file").map((n) => [n.path, n.content ?? ""]),
  );
  const curFiles = new Map(
    current.filter((n) => n.type === "file").map((n) => [n.path, n.content ?? ""]),
  );
  const paths = [...new Set([...snapFiles.keys(), ...curFiles.keys()])].sort();
  const changed = paths.filter((p) => snapFiles.get(p) !== curFiles.get(p));

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h2>Diff — {snapshot.label}</h2>
        <p className="muted">
          Snapshot from {new Date(snapshot.createdAt).toLocaleString()} compared with the
          current workspace. <span className="diff-add">+ added</span>,{" "}
          <span className="diff-del">− removed</span> since the snapshot.
        </p>
        {changed.length === 0 && <p><span className="ok-t"><Icon name="check" size={15} /></span> No differences.</p>}
        {changed.map((path) => (
          <div key={path}>
            <h3 style={{ marginBottom: ".3rem" }}>{path}</h3>
            <pre>
              {diffLines(snapFiles.get(path) ?? "", curFiles.get(path) ?? "")
                .filter((l) => l.type !== "same")
                .slice(0, 200)
                .map((l, i) => (
                  <div key={i} className={l.type === "added" ? "diff-add" : "diff-del"}>
                    {l.type === "added" ? "+ " : "− "}
                    {l.text || " "}
                  </div>
                ))}
            </pre>
          </div>
        ))}
        <button className="btn primary" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

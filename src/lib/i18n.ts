/**
 * WHYTRL Code UI strings (v3.0): English + বাংলা for the main chrome.
 * `t()` falls back to English, then to the key itself, so a missing
 * translation never renders blank.
 */

export type UiLang = "en" | "bn";

export const STRINGS = {
  en: {
    explorer: "Explorer",
    search: "Search",
    outline: "Outline",
    problems: "Problems",
    history: "History",
    assistant: "FIDARAR AI",
    settings: "Settings",
    sourceControl: "Source Control",
    extensions: "Extensions",
    tests: "Tests",
    tasks: "Tasks",
    comments: "Comments",
    run: "Run",
    preview: "Preview",
    commands: "Commands",
    zen: "Zen Mode",
    about: "About",
    format: "Format",
    debug: "Debug",
    share: "Share",
    closePanel: "Close panel",
    installApp: "Install app",
    exportSettings: "Export settings",
    importSettings: "Import settings",
    settingsSync: "Settings sync file",
    settingsSyncNote: "Carry your theme, editor settings, shortcuts, layout and extension list to another device as a JSON file. No files, no secrets, no API keys are included.",
    pythonLoading: "Loading Python runtime (first run downloads it once)…",
  },
  bn: {
    explorer: "এক্সপ্লোরার",
    search: "অনুসন্ধান",
    outline: "রূপরেখা",
    problems: "সমস্যা",
    history: "ইতিহাস",
    assistant: "FIDARAR AI",
    settings: "সেটিংস",
    sourceControl: "সোর্স কন্ট্রোল",
    extensions: "এক্সটেনশন",
    tests: "টেস্ট",
    tasks: "টাস্ক",
    comments: "মন্তব্য",
    run: "চালান",
    preview: "প্রিভিউ",
    commands: "কমান্ড",
    zen: "জেন মোড",
    about: "সম্পর্কে",
    format: "ফরম্যাট",
    debug: "ডিবাগ",
    share: "শেয়ার",
    closePanel: "প্যানেল বন্ধ করুন",
    installApp: "অ্যাপ ইনস্টল করুন",
    exportSettings: "সেটিংস এক্সপোর্ট",
    importSettings: "সেটিংস ইমপোর্ট",
    settingsSync: "সেটিংস সিঙ্ক ফাইল",
    settingsSyncNote: "থিম, এডিটর সেটিংস, শর্টকাট, লেআউট আর এক্সটেনশনের তালিকা JSON ফাইল হিসেবে অন্য ডিভাইসে নিন। কোনো ফাইল, গোপন তথ্য বা API key এতে থাকে না।",
    pythonLoading: "Python runtime লোড হচ্ছে (প্রথমবার একবার ডাউনলোড হবে)…",
  },
} as const;

export type StringKey = keyof (typeof STRINGS)["en"];

/** Translate `key` for `lang`, falling back to English then the key. */
export function t(lang: UiLang, key: string): string {
  const table = STRINGS[lang] as Record<string, string>;
  return table[key] ?? (STRINGS.en as Record<string, string>)[key] ?? key;
}

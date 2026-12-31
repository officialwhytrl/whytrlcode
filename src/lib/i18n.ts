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
  },
} as const;

export type StringKey = keyof (typeof STRINGS)["en"];

/** Translate `key` for `lang`, falling back to English then the key. */
export function t(lang: UiLang, key: string): string {
  const table = STRINGS[lang] as Record<string, string>;
  return table[key] ?? (STRINGS.en as Record<string, string>)[key] ?? key;
}

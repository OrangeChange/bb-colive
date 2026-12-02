import type { UiLanguage } from '../i18n/index.ts';

function languageLabel(label: string): UiLanguage | undefined {
  const value = label.trim().toLowerCase();
  if (/^(简体中文|简体|中文|zh-cn|zh-hans)$/.test(value)) return 'zh-CN';
  if (/^(繁體中文|繁体中文|繁體|zh-hant|zh-tw)$/.test(value)) return 'zh-Hant';
  if (/^(english|en|en-us)$/.test(value)) return 'en';
  if (/^(日本語|日语|ja|ja-jp)$/.test(value)) return 'ja';
}

/** Select one translation from the release body's language sections. */
export function selectReleaseNotes(notes: string, language: UiLanguage) {
  const sections = new Map<UiLanguage, string[]>();
  let current: UiLanguage = 'zh-CN';
  const stack: UiLanguage[] = [];
  let localized = false;
  let fenced = false;
  for (const original of notes.split(/\r?\n/)) {
    const line = original.trim();
    if (/^```|^~~~/.test(line)) fenced = !fenced;
    if (!fenced) {
      if (/^<details(?:\s[^>]*)?>$/i.test(line)) {
        stack.push(current);
        continue;
      }
      if (/^<\/details>$/i.test(line)) {
        current = stack.pop() ?? current;
        continue;
      }
      const summary = line.match(/^<summary(?:\s[^>]*)?>(.*?)<\/summary>$/i);
      const heading = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
      const selected = languageLabel(summary?.[1] ?? heading?.[1] ?? '');
      if (selected) {
        current = selected;
        localized = true;
        continue;
      }
      if (summary) {
        const target = sections.get(current) ?? [];
        target.push(`### ${summary[1]}`);
        sections.set(current, target);
        continue;
      }
    }
    const target = sections.get(current) ?? [];
    target.push(original);
    sections.set(current, target);
  }
  const available = [...sections].filter(([, lines]) => lines.join('\n').trim());
  const selected = available.find(([key]) => key === language)
    ?? available.find(([key]) => key === 'zh-CN') ?? available[0];
  return { text: selected?.[1].join('\n').trim() ?? '', language: localized ? selected?.[0] ?? language : language };
}

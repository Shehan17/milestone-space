/**
 * Search on the Settings page. The page provides the query; each SettingRow and SettingBlock asks
 * settingMatcher() whether it matches and hides itself (the `hidden` attribute) when it doesn't. Cards and
 * sections left with nothing visible are hidden by CSS (`.settings-searching` in app.css).
 */
import { getContext, setContext } from "svelte";

const SEARCH = Symbol("settings-search");
const SECTION = Symbol("settings-section");

export class SettingsSearch {
  query = $state("");

  get active(): boolean {
    return this.query.trim() !== "";
  }
}

/** Called by the Settings page. */
export function provideSettingsSearch(): SettingsSearch {
  const search = new SettingsSearch();
  setContext(SEARCH, search);
  return search;
}

/** Called by SettingsSection: its name and keywords count for every setting in it ("notifications"). */
export function provideSectionText(text: string) {
  setContext(SECTION, text);
}

/** True when every word of the query is somewhere in the text, ignoring case. */
export function matches(query: string, text: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = text.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/** For a setting: whether it matches the search (always true with no search). Call it from component setup. */
export function settingMatcher(): (text: string) => boolean {
  const search = getContext<SettingsSearch | undefined>(SEARCH);
  const section = getContext<string | undefined>(SECTION) ?? "";
  return (text) => !search || matches(search.query, `${section} ${text}`);
}

<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import { getVersion } from "@tauri-apps/api/app";
  import { replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import type { IconName } from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import AboutSettings from "$lib/components/settings/AboutSettings.svelte";
  import AiSettings from "$lib/components/settings/AiSettings.svelte";
  import AppearanceSettings from "$lib/components/settings/AppearanceSettings.svelte";
  import DataSettings from "$lib/components/settings/DataSettings.svelte";
  import DateTimeSettings from "$lib/components/settings/DateTimeSettings.svelte";
  import GeneralSettings from "$lib/components/settings/GeneralSettings.svelte";
  import KeyboardSettings from "$lib/components/settings/KeyboardSettings.svelte";
  import NotificationSettings from "$lib/components/settings/NotificationSettings.svelte";
  import ProjectSettings from "$lib/components/settings/ProjectSettings.svelte";
  import SettingBlock from "$lib/components/settings/SettingBlock.svelte";
  import SettingsCard from "$lib/components/settings/SettingsCard.svelte";
  import SettingsNav from "$lib/components/settings/SettingsNav.svelte";
  import SettingsSection from "$lib/components/settings/SettingsSection.svelte";
  import TemplateManager from "$lib/components/settings/TemplateManager.svelte";
  import WindowSettings from "$lib/components/settings/WindowSettings.svelte";
  import { provideSettingsSearch } from "$lib/components/settings/search.svelte";
  import { saveSettings, settings } from "$lib/settings.svelte";
  import { useShortcuts } from "$lib/shortcuts.svelte";
  import { getTheme, type ThemeId } from "$lib/theme";

  // Every change is saved right away. (Settings changed elsewhere, like the last backup time,
  // are already saved; saving them again is harmless.)
  let saved = JSON.stringify(settings);
  $effect(() => {
    const current = JSON.stringify(settings);
    if (current === saved) return;
    saved = current;
    saveSettings();
  });

  let version = $state("");
  onMount(async () => {
    version = await getVersion();
  });

  // Shared by Appearance (shows and picks it) and General (Reset changes it); both can be on screen while searching.
  let theme = $state<ThemeId>(getTheme());

  // ----- Sections: one shown at a time, picked in the side list. In the address
  // (?section=data) so a link can open one, like the project page's tabs. -----

  type SectionId =
    | "general"
    | "appearance"
    | "window"
    | "datetime"
    | "notifications"
    | "shortcuts"
    | "projects"
    | "templates"
    | "data"
    | "ai"
    | "about";

  const SECTIONS: { id: SectionId; label: string; icon: IconName; group: string; keywords: string }[] = [
    {
      id: "general",
      label: "General",
      icon: "settings",
      group: "Preferences",
      keywords: "",
    },
    {
      id: "appearance",
      label: "Appearance",
      icon: "palette",
      group: "Preferences",
      keywords: "look",
    },
    {
      id: "window",
      label: "Window and widget",
      icon: "monitor",
      group: "Preferences",
      keywords: "",
    },
    {
      id: "datetime",
      label: "Date and time",
      icon: "calendar",
      group: "Preferences",
      keywords: "",
    },
    {
      id: "notifications",
      label: "Notifications",
      icon: "bell",
      group: "Preferences",
      keywords: "",
    },
    {
      id: "shortcuts",
      label: "Keyboard",
      icon: "keyboard",
      group: "Preferences",
      keywords: "shortcuts",
    },
    {
      id: "projects",
      label: "Projects and tasks",
      icon: "projects",
      group: "Work",
      keywords: "",
    },
    {
      id: "templates",
      label: "Templates",
      icon: "template",
      group: "Work",
      keywords: "",
    },
    {
      id: "data",
      label: "Data and backup",
      icon: "database",
      group: "App",
      keywords: "",
    },
    { id: "ai", label: "AI access", icon: "bot", group: "App", keywords: "" },
    { id: "about", label: "About", icon: "info", group: "App", keywords: "" },
  ];

  const isSection = (value: unknown): value is SectionId => SECTIONS.some((s) => s.id === value);

  function sectionFromUrl(): SectionId | null {
    const value = page.url.searchParams.get("section");
    return isSection(value) ? value : null;
  }

  // The last section used, so Settings opens where you left it (per computer, like the sidebar's state).
  const LAST_SECTION_KEY = "settings-section";

  function lastSection(): SectionId | null {
    try {
      const value = localStorage.getItem(LAST_SECTION_KEY);
      return isSection(value) ? value : null;
    } catch {
      return null;
    }
  }

  let section = $state<SectionId>(sectionFromUrl() ?? lastSection() ?? "general");
  let current = $derived(SECTIONS.find((s) => s.id === section) ?? SECTIONS[0]);

  // A link to another section while Settings is open switches to it.
  $effect(() => {
    const fromUrl = sectionFromUrl();
    if (fromUrl && untrack(() => section) !== fromUrl) section = fromUrl;
  });

  async function selectSection(id: string) {
    if (!isSection(id)) return;
    const navTop = document.getElementById("settings-nav")?.getBoundingClientRect().top;
    const wasSearching = search.active;
    search.query = "";
    if (id === section && !wasSearching) return;
    section = id;
    try {
      localStorage.setItem(LAST_SECTION_KEY, id);
    } catch {
      // Not remembered; harmless.
    }
    const url = new URL(page.url);
    url.searchParams.set("section", id);
    replaceState(url, {});
    // The side list stays where it is. While it's stuck to the top (the page is scrolled past the start of the
    // sections), the new section starts level with it; otherwise the scroll position doesn't change. The panel's
    // min-height keeps a short section from pulling the page (and the list) back down.
    await tick();
    const main = document.querySelector("main");
    if (!main || !panel || navTop === undefined) return;
    const offset = panel.getBoundingClientRect().top - navTop;
    if (offset < 0) main.scrollTop += offset;
  }

  // ----- Search: every section is shown and each setting hides itself when it doesn't match
  // (search.svelte.ts). The sections that still show something are read back from the page. -----

  const search = provideSettingsSearch();
  let searchInput = $state<HTMLInputElement>();
  let panel = $state<HTMLElement>();
  let matched = $state<Set<string> | null>(null);

  $effect(() => {
    if (!search.active) {
      matched = null;
      return;
    }
    search.query; // re-run for every change
    tick().then(() => {
      if (!panel || !search.active) return;
      const visible = Array.from(panel.querySelectorAll<HTMLElement>("[data-section]")).filter((el) =>
        el.querySelector("[data-setting]:not([hidden])")
      );
      matched = new Set(visible.map((el) => el.dataset.section!));
    });
  });

  function focusSearch() {
    searchInput?.focus();
    searchInput?.select();
  }

  useShortcuts({ "/": focusSearch });
</script>

{#snippet body(id: SectionId)}
  {#if id === "general"}
    <GeneralSettings bind:theme />
  {:else if id === "appearance"}
    <AppearanceSettings bind:theme />
  {:else if id === "window"}
    <WindowSettings />
  {:else if id === "datetime"}
    <DateTimeSettings />
  {:else if id === "notifications"}
    <NotificationSettings />
  {:else if id === "shortcuts"}
    <KeyboardSettings />
  {:else if id === "projects"}
    <ProjectSettings />
  {:else if id === "templates"}
    <SettingsCard>
      <SettingBlock label="Project templates" keywords="milestones outline new project">
        <div class="p-5">
          <TemplateManager />
        </div>
      </SettingBlock>
    </SettingsCard>
  {:else if id === "data"}
    <DataSettings />
  {:else if id === "ai"}
    <AiSettings />
  {:else if id === "about"}
    <AboutSettings {version} />
  {/if}
{/snippet}

<PageHeader title="Settings" />

<div class="page flex flex-col gap-6 pt-5 pb-12 lg:flex-row lg:gap-10 {search.active ? 'settings-searching' : ''}">
  <SettingsNav
    sections={SECTIONS}
    current={section}
    bind:query={search.query}
    bind:searchInput
    {matched}
    onselect={selectSection}
  />

  <div
    bind:this={panel}
    id="settings-panel"
    class="max-w-3xl min-w-0 flex-1 lg:min-h-[calc(100dvh-6rem)]"
    role="tabpanel"
    aria-labelledby={search.active ? undefined : `settings-tab-${section}`}
    aria-label={search.active ? "Search results" : undefined}
  >
    {#if search.active}
      <div class="space-y-10">
        {#each SECTIONS as item (item.id)}
          <SettingsSection section={item} onopen={() => selectSection(item.id)}>
            {@render body(item.id)}
          </SettingsSection>
        {/each}
      </div>
      {#if matched && matched.size === 0}
        <div class="card">
          <EmptyState
            icon="search"
            message="No settings match “{search.query.trim()}”"
            hint="Try another word, like theme, backup, reminder or tray."
            action={{ label: "Clear search", onclick: () => (search.query = "") }}
          />
        </div>
      {/if}
    {:else}
      {#key section}
        <SettingsSection section={current}>
          {@render body(section)}
        </SettingsSection>
      {/key}
    {/if}
  </div>
</div>

<!-- Settings → Appearance: theme, accent color, text size, spacing, the done toggle and page descriptions. -->
<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import Tabs from "$lib/components/Tabs.svelte";
  import { settings, type Density, type DoneToggleSide, type FontSize } from "$lib/settings.svelte";
  import { ACCENTS, THEMES, applyAppearance, setTheme, type Theme, type ThemeId } from "$lib/theme";
  import SettingBlock from "./SettingBlock.svelte";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";

  /** The page's current theme (General's reset changes it too). */
  let { theme = $bindable() }: { theme: ThemeId } = $props();

  let themeMode = $derived(THEMES.find((t) => t.id === theme)?.mode ?? "dark");

  function chooseTheme(id: ThemeId) {
    theme = id;
    setTheme(id);
    applyAppearance(settings); // the accent has light and dark shades
  }

  const densityOptions: { value: Density; label: string }[] = [
    { value: "compact", label: "Compact" },
    { value: "comfortable", label: "Comfortable" },
  ];
  const doneToggleOptions: { value: DoneToggleSide; label: string }[] = [
    { value: "left", label: "Left" },
    { value: "right", label: "Right" },
  ];
  const fontSizeOptions: { value: FontSize; label: string }[] = [
    { value: "small", label: "Small" },
    { value: "default", label: "Default" },
    { value: "large", label: "Large" },
    { value: "larger", label: "Larger" },
  ];
</script>

<!-- A miniature of the app drawn in the theme's own colors, so it previews correctly from any theme. -->
{#snippet preview(t: Theme)}
  {@const c = t.preview}
  <span class="flex h-20 gap-1.5 rounded-control p-2" style="background: {c.bg}">
    <span class="flex w-5 flex-col gap-1 rounded-[3px] p-1" style="background: {c.card}">
      <span class="h-1.5 rounded-[2px]" style="background: {c.accent}"></span>
      <span class="h-1.5 rounded-[2px] opacity-60" style="background: {c.muted}"></span>
      <span class="h-1.5 rounded-[2px] opacity-60" style="background: {c.muted}"></span>
    </span>
    <span class="flex flex-1 flex-col gap-1.25 rounded-inset border p-1.5" style="background: {c.card}; border-color: {c.border}">
      <span class="h-2 w-3/5 rounded-[3px]" style="background: {c.text}"></span>
      <span class="h-1.5 w-4/5 rounded-[3px] opacity-70" style="background: {c.muted}"></span>
      <span class="h-1.5 w-2/3 rounded-[3px] opacity-70" style="background: {c.muted}"></span>
      <span class="mt-auto h-2.5 w-8 rounded-[3px]" style="background: {c.accent}"></span>
    </span>
  </span>
{/snippet}

{#snippet swatch(color: string, selected: boolean, label: string, onclick: () => void)}
  <button
    type="button"
    class="transition-control size-7 cursor-pointer rounded-full ring-offset-2 ring-offset-surface active:scale-92 {selected
      ? 'ring-2 ring-strong'
      : 'hover:ring-2 hover:ring-line-strong'}"
    style="background-color: {color}"
    aria-label={label}
    aria-pressed={selected}
    title={label}
    {onclick}
  ></button>
{/snippet}

<SettingsCard title="Theme" icon="palette">
  <SettingBlock label="Theme" keywords="dark light mode color colour aurora midnight ocean sand">
    <div class="grid grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] gap-3 p-5">
      {#each THEMES as t (t.id)}
        {@const selected = theme === t.id}
        <button
          type="button"
          class="transition-control flex cursor-pointer flex-col gap-2.5 rounded-item border-2 bg-chrome p-2 pb-3 text-left active:translate-y-px {selected
            ? 'border-accent'
            : 'border-line hover:border-line-strong'}"
          aria-pressed={selected}
          title={t.description}
          onclick={() => chooseTheme(t.id)}
        >
          {@render preview(t)}
          <span class="flex items-start gap-2 px-1">
            <span class="min-w-0 flex-1">
              <span class="block text-ui font-semibold text-strong">{t.name}</span>
              <span class="block text-2xs text-faint">{t.mode === "dark" ? "Dark" : "Light"}</span>
            </span>
            {#if selected}<span class="mt-0.5 text-accent-text"><Icon name="check" size={15} /></span>{/if}
          </span>
        </button>
      {/each}
    </div>
  </SettingBlock>
  <SettingRow
    label="Accent color"
    keywords="colour highlight buttons"
  >
    {@render swatch(
      THEMES.find((t) => t.id === theme)?.preview.accent ?? "",
      settings.accent === "theme",
      "Theme default",
      () => (settings.accent = "theme")
    )}
    <span class="mx-1 h-5 w-px bg-line"></span>
    {#each ACCENTS as accent (accent.id)}
      {@render swatch(accent[themeMode][3], settings.accent === accent.id, accent.name, () => (settings.accent = accent.id))}
    {/each}
  </SettingRow>
</SettingsCard>

<SettingsCard title="Text and layout" icon="list">
  <SettingRow label="Text size" keywords="font zoom bigger smaller">
    <Tabs options={fontSizeOptions} bind:value={settings.font_size} label="Text size" />
  </SettingRow>
  <SettingRow label="Spacing" keywords="density compact comfortable">
    <Tabs options={densityOptions} bind:value={settings.density} label="Spacing" />
  </SettingRow>
  <SettingRow
    label="Done toggle"
    description="Which end of a task row it sits at."
    keywords="checkbox complete left right"
  >
    <Tabs options={doneToggleOptions} bind:value={settings.done_toggle_side} label="Done toggle" />
  </SettingRow>
  <SettingRow
    label="Page descriptions"
    description="The line under each page title."
    keywords="subtitle"
    toggle
  >
    <input type="checkbox" class="switch" bind:checked={settings.page_descriptions} />
  </SettingRow>
</SettingsCard>

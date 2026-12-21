<!--
  The Settings page's side list: a search field and the sections under their group names. In narrow windows
  the sections become a row of pills.
  ↑/↓ (←/→ in the row), Home and End move between sections.
-->
<script lang="ts">
  import Icon, { type IconName } from "$lib/components/Icon.svelte";
  import { ms } from "$lib/motion";

  interface Section {
    id: string;
    label: string;
    icon: IconName;
    group: string;
  }

  interface Props {
    sections: Section[];
    current: string;
    /** The search text. */
    query: string;
    /** While searching: the sections with a match (the others are dimmed). */
    matched: Set<string> | null;
    onselect: (id: string) => void;
    searchInput?: HTMLInputElement;
  }

  let { sections, current, query = $bindable(), matched, onselect, searchInput = $bindable() }: Props = $props();

  let tabs = $state<HTMLButtonElement[]>([]);
  let row = $state<HTMLElement>();

  // In narrow windows the sections are a row that scrolls sideways: keep the selected one in view. Only the
  // row scrolls (scrollIntoView could move the page too); in wide windows nothing overflows, so nothing moves.
  $effect(() => {
    const tab = tabs[sections.findIndex((s) => s.id === current)];
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
    const rowBox = row.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    const left = tabBox.left - rowBox.left + row.scrollLeft;
    const right = left + tabBox.width;
    const target =
      left < row.scrollLeft ? left - 8 : right > row.scrollLeft + row.clientWidth ? right - row.clientWidth + 8 : null;
    if (target !== null) row.scrollTo({ left: target, behavior: ms() ? "smooth" : "auto" });
  });

  function onTabKeydown(event: KeyboardEvent, index: number) {
    const last = sections.length - 1;
    const next =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? (index + 1) % sections.length
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? (index + last) % sections.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    onselect(sections[next].id);
    tabs[next]?.focus();
  }

  function onSearchKeydown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    if (query) query = "";
    else searchInput?.blur();
  }
</script>

<div id="settings-nav" class="flex shrink-0 flex-col gap-4 lg:sticky lg:top-6 lg:w-60 lg:self-start">
  <div class="relative">
    <span class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint"><Icon name="search" size={15} /></span>
    <input
      bind:this={searchInput}
      bind:value={query}
      type="text"
      role="searchbox"
      class="input h-9.5 py-0 pr-10 pl-9"
      placeholder="Search settings"
      aria-label="Search settings"
      autocomplete="off"
      spellcheck="false"
      onkeydown={onSearchKeydown}
    />
    {#if query}
      <button
        type="button"
        class="icon-btn absolute top-1/2 right-1.5 -translate-y-1/2 p-1"
        aria-label="Clear search"
        title="Clear (Esc)"
        onclick={() => {
          query = "";
          searchInput?.focus();
        }}
      >
        <Icon name="x" size={14} />
      </button>
    {:else}
      <kbd class="kbd pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2">/</kbd>
    {/if}
  </div>

  <div
    bind:this={row}
    class="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0"
    role="tablist"
    aria-label="Settings sections"
    aria-orientation="vertical"
  >
    {#each sections as item, i (item.id)}
      {@const selected = current === item.id && !matched}
      {@const dimmed = matched !== null && !matched.has(item.id)}
      {#if i === 0 || sections[i - 1].group !== item.group}
        <p class="eyebrow hidden px-2 pb-1.5 lg:block {i === 0 ? '' : 'pt-4'}" aria-hidden="true">{item.group}</p>
      {/if}
      <button
        bind:this={tabs[i]}
        id="settings-tab-{item.id}"
        type="button"
        role="tab"
        aria-selected={selected}
        aria-controls="settings-panel"
        tabindex={current === item.id ? 0 : -1}
        class="transition-control flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-left text-ui whitespace-nowrap active:translate-y-px lg:h-auto lg:gap-3 lg:rounded-control lg:border-0 lg:px-2 lg:py-1.5 {selected
          ? 'border-accent bg-accent/12 font-medium text-accent-text-strong lg:bg-selected lg:text-strong'
          : 'border-line text-muted hover:bg-hover hover:text-strong'} {dimmed ? 'opacity-50' : ''}"
        onclick={() => onselect(item.id)}
        onkeydown={(e) => onTabKeydown(e, i)}
      >
        <span
          class="transition-control hidden size-7 shrink-0 place-items-center rounded-control border lg:grid {selected
            ? 'border-transparent bg-accent/12 text-accent-text'
            : 'border-line bg-surface'}"
        >
          <Icon name={item.icon} size={15} />
        </span>
        <span class="lg:hidden"><Icon name={item.icon} size={15} /></span>
        {item.label}
      </button>
    {/each}
  </div>
</div>

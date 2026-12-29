<script lang="ts">
  import { page } from "$app/state";
  import { unseenAiChanges } from "$lib/aiActivity.svelte";
  import { inbox } from "$lib/inbox.svelte";
  import { openQuickAdd } from "$lib/quickadd.svelte";
  import { quickCaptureKeys, settings, updateSettings } from "$lib/settings.svelte";
  import { helpState } from "$lib/shortcuts.svelte";
  import { toast } from "$lib/toast.svelte";
  import { isSidebarCollapsed, sidebar, toggleSidebar } from "$lib/sidebar.svelte";
  import { MISC_PAGE } from "$lib/types";
  import Icon, { type IconName } from "./Icon.svelte";

  /** to: where the link goes, if not just to its page. key: the letter after G that opens the page (see shortcuts.svelte.ts). */
  type Link = { href: string; label: string; icon: IconName; key: string; badge?: number | string; to?: string };

  let mainLinks: Link[] = $derived([
    { href: "/", label: "Today", icon: "sun", key: "T" },
    { href: "/inbox", label: "Inbox", icon: "inbox", key: "I", badge: inbox.count },
    { href: "/projects", label: "Projects", icon: "projects", key: "P" },
    { href: "/misc", label: MISC_PAGE, icon: "shapes", key: "G" },
    { href: "/tasks", label: "All tasks", icon: "tasks", key: "A" },
  ]);

  /** Changes by AI apps the user hasn't looked at. */
  let unseen = $derived(unseenAiChanges());
  let moreLinks: Link[] = $derived([
    { href: "/network", label: "Network", icon: "clients", key: "N" },
    { href: "/categories", label: "Categories", icon: "layout-grid", key: "K" },
    { href: "/settings", label: "Settings", icon: "settings", key: "S", ...(unseen > 0 && { badge: unseen > 99 ? "99+" : unseen, to: "/settings?section=ai#ai-changes" }) },
  ]);

  let collapsed = $derived(isSidebarCollapsed());

  function isActive(href: string) {
    const path = page.url.pathname;
    return href === "/" ? path === "/" : path.startsWith(href);
  }

  const itemClass = "transition-control flex w-full cursor-pointer items-center rounded-control active:translate-y-px";

  async function hideCaptureTip() {
    await updateSettings({ sidebar_capture_tip: false });
    toast.undo("Tip hidden. Settings › Appearance brings it back.", () => updateSettings({ sidebar_capture_tip: true }));
  }
</script>

{#snippet navLink(link: Link)}
  {@const active = isActive(link.href)}
  <a
    href={link.to ?? link.href}
    data-tour={link.href}
    title={collapsed ? `${link.label} (G then ${link.key})` : `G then ${link.key}`}
    aria-current={active ? "page" : undefined}
    class="{itemClass} relative h-10 gap-3 text-sm {collapsed ? 'justify-center' : 'px-3'} {active
      ? 'bg-selected font-semibold text-strong before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent'
      : 'text-muted hover:bg-hover hover:text-strong'}"
  >
    <span class="relative {active ? 'text-accent-text' : ''}">
      <Icon name={link.icon} size={18} />
      {#if collapsed && link.badge}
        <span class="absolute -top-1.5 -right-2 min-w-4 rounded-full bg-accent px-1 text-center text-2xs leading-4 font-semibold text-on-accent tabular-nums">
          {link.badge}
        </span>
      {/if}
    </span>
    <span class={collapsed ? "sr-only" : "truncate"}>{link.label}</span>
    {#if !collapsed && link.badge}
      <span class="ml-auto min-w-5.5 rounded-full bg-accent/14 px-1.75 text-center text-2xs leading-5 font-semibold text-accent-text-strong tabular-nums">
        {link.badge}
      </span>
    {/if}
  </a>
{/snippet}

<aside
  class="flex shrink-0 flex-col gap-1 rounded-card border border-line bg-sidebar py-4 transition-[width] duration-150 {collapsed
    ? 'w-16 px-2.5'
    : 'w-58 px-3'}"
  aria-label="Main navigation"
>
  <!-- Settings › Appearance can hide it; N still opens the New dialog. -->
  {#if settings.sidebar_new_button}
    <button
      type="button"
      class="{itemClass} mb-4 h-10 gap-2.5 bg-accent text-sm font-semibold text-on-accent hover:bg-accent-hover {collapsed
        ? 'justify-center'
        : 'px-3'}"
      title="New task, idea or project"
      data-tour="new"
      onclick={() => openQuickAdd()}
    >
      <Icon name="plus" size={18} />
      {#if collapsed}
        <span class="sr-only">New</span>
      {:else}
        <span class="flex-1 text-left">New</span>
      {/if}
    </button>
  {/if}

  <nav class="space-y-1">
    {#each mainLinks as link (link.href)}
      {@render navLink(link)}
    {/each}
  </nav>

  {#if collapsed}
    <div class="mx-2 my-3 border-t border-line"></div>
  {:else}
    <p class="eyebrow mt-5 mb-1 px-3">More</p>
  {/if}
  <nav class="space-y-1">
    {#each moreLinks as link (link.href)}
      {@render navLink(link)}
    {/each}
  </nav>

  <div class="mt-auto space-y-2">
    {#if !collapsed && settings.sidebar_capture_tip}
      <div class="relative space-y-1.5 rounded-item border border-line bg-surface p-3.5">
        <p class="pr-6 text-xs font-semibold text-strong">Capture from anywhere</p>
        <p class="text-xs text-muted">
          Press <kbd class="kbd">{quickCaptureKeys()}</kbd> to drop an idea into your Inbox.
        </p>
        <!-- Once it's known, it can go: Settings › Appearance brings it back. -->
        <button
          type="button"
          class="icon-btn absolute top-2 right-2 p-1"
          aria-label="Hide this tip"
          title="Hide this tip"
          onclick={hideCaptureTip}
        >
          <Icon name="x" size={14} />
        </button>
      </div>
    {/if}
    <div class="flex gap-1 {collapsed ? 'flex-col items-center' : ''}">
      <button
        type="button"
        class="{itemClass} h-8 gap-2 text-xs text-faint hover:bg-hover hover:text-strong {collapsed ? 'justify-center' : 'flex-1 px-3'}"
        title="Keyboard shortcuts (?)"
        onclick={() => (helpState.open = true)}
      >
        <Icon name="keyboard" size={16} />
        <span class={collapsed ? "sr-only" : ""}>Shortcuts</span>
        {#if !collapsed}<kbd class="kbd ml-auto">?</kbd>{/if}
      </button>
      {#if !sidebar.narrow}
        <button
          type="button"
          class="{itemClass} size-8 shrink-0 justify-center text-faint hover:bg-hover hover:text-strong"
          title={collapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          onclick={toggleSidebar}
        >
          <Icon name="panel" size={16} />
        </button>
      {/if}
    </div>
  </div>
</aside>

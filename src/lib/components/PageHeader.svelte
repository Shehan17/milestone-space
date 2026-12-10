<!--
  The top of every page: a large title with a line under it, and the page's main buttons on the right,
  level with the title. When there isn't room, the buttons wrap under it.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { settings } from "$lib/settings.svelte";
  import Icon from "./Icon.svelte";

  interface Props {
    title: string;
    /** What the page is for. Hidden when Settings → Appearance → Page descriptions is off. */
    subtitle?: string;
    /** A small line above the title. */
    eyebrow?: string;
    /** Instead of `subtitle`, for a line with links or badges (project page). */
    meta?: Snippet;
    /** Before the title, e.g. the project's avatar. */
    leading?: Snippet;
    /** A "‹ Projects" link above the title. */
    back?: { href: string; label: string };
    actions?: Snippet;
    /** Single-column pages (Inbox, Network): the narrower page width. */
    narrow?: boolean;
  }

  let { title, subtitle, eyebrow, meta, leading, back, actions, narrow = false }: Props = $props();
</script>

<header class="page {narrow ? 'page-narrow' : ''} {back ? 'pt-6' : 'pt-9'} pb-2">
  {#if back}
    <a
      href={back.href}
      class="transition-control mb-2.5 -ml-2 inline-flex items-center gap-1 rounded-control px-2 py-1 text-ui text-muted hover:bg-hover hover:text-strong active:translate-y-px"
    >
      <Icon name="back" size={16} />{back.label}
    </a>
  {/if}
  <div class="flex min-w-0 items-center gap-3.5">
    {#if leading}{@render leading()}{/if}
    <div class="min-w-0 flex-1">
      {#if eyebrow}<p class="mb-1 text-ui text-faint">{eyebrow}</p>{/if}
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h1 class="min-w-48 flex-1 truncate text-title font-semibold text-strong" {title}>{title}</h1>
        {#if actions}
          <div class="flex shrink-0 flex-wrap items-center gap-2">{@render actions()}</div>
        {/if}
      </div>
      {#if meta}
        <div class="mt-1.5">{@render meta()}</div>
      {:else if subtitle && settings.page_descriptions}
        <p class="mt-1.5 text-sm text-muted">{subtitle}</p>
      {/if}
    </div>
  </div>
</header>

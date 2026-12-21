<!--
  The top of every page: a large title with a line under it, and the page's main buttons on the right,
  level with the title. When there isn't room, the buttons wrap under it.
  With `leading` (an avatar: project and person pages) the avatar, title and meta stay together as one block and
  the buttons sit beside the whole block or wrap under it, so the avatar always spans the title and meta.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import HelpTip from "./HelpTip.svelte";
  import Icon from "./Icon.svelte";

  interface Props {
    title: string;
    /** What the page is for, in a tooltip from the ? after the title. */
    help?: string;
    /** A line under the title that's always shown (Today's status). */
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

  let { title, help, subtitle, eyebrow, meta, leading, back, actions, narrow = false }: Props = $props();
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
  {#if leading}
    <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      <div class="flex min-w-56 flex-1 items-center gap-4">
        {@render leading()}
        <div class="min-w-0 flex-1">
          {#if eyebrow}<p class="mb-1 text-ui text-faint">{eyebrow}</p>{/if}
          <h1 class="truncate text-title font-semibold text-strong" {title}>{title}</h1>
          {#if meta}<div class="mt-1.5">{@render meta()}</div>{/if}
        </div>
      </div>
      {#if actions}
        <div class="flex shrink-0 flex-wrap items-center gap-2">{@render actions()}</div>
      {/if}
    </div>
  {:else}
    {#if eyebrow}<p class="mb-1 text-ui text-faint">{eyebrow}</p>{/if}
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div class="flex min-w-48 flex-1 items-center gap-1.5">
        <h1 class="min-w-0 truncate text-title font-semibold text-strong" {title}>{title}</h1>
        {#if help}<HelpTip text={help} />{/if}
      </div>
      {#if actions}
        <div class="flex shrink-0 flex-wrap items-center gap-2">{@render actions()}</div>
      {/if}
    </div>
    {#if meta}
      <div class="mt-1.5">{@render meta()}</div>
    {:else if subtitle}
      <p class="mt-1.5 text-sm text-muted">{subtitle}</p>
    {/if}
  {/if}
</header>

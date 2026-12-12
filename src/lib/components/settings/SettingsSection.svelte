<!--
  One Settings section: its name, then its cards. While searching, every section is
  shown stacked and the header gets an Open button that leaves the search for that section.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { provideSectionText } from "./search.svelte";

  interface Props {
    section: { id: string; label: string; keywords: string };
    onopen?: () => void;
    children: Snippet;
  }

  let { section, onopen, children }: Props = $props();

  // The section doesn't change while this is mounted (the page keys it by section).
  // svelte-ignore state_referenced_locally
  provideSectionText(`${section.label} ${section.keywords}`);
</script>

<section class="settings-section" data-section={section.id}>
  <header class="mb-5 flex min-h-9 items-center gap-3.5">
    <h2 class="min-w-0 flex-1 text-figure font-semibold text-strong">{section.label}</h2>
    {#if onopen}
      <button type="button" class="btn btn-ghost btn-sm shrink-0" onclick={onopen}>
        Open<Icon name="chevron-right" size={14} />
      </button>
    {/if}
  </header>
  <div class="space-y-5">
    {@render children()}
  </div>
</section>

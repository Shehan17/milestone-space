<!--
  The folded Stash card under a list (project tasks, General tasks, Inbox): things parked for later. Shown only
  while it has something; the rows go in as children.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { slide } from "svelte/transition";
  import { ms } from "$lib/motion";
  import Icon from "./Icon.svelte";

  interface Props {
    count: number;
    open?: boolean;
    /** What being stashed means here, beside the title on wide windows. */
    hint: string;
    children: Snippet;
  }

  let { count, open = $bindable(false), hint, children }: Props = $props();
</script>

<section class="card">
  <button
    type="button"
    class="flex min-h-14 w-full cursor-pointer items-center gap-2 px-5 py-3 text-left text-base font-semibold text-muted transition-colors duration-150 hover:text-strong"
    aria-expanded={open}
    onclick={() => (open = !open)}
  >
    <span class="transition-transform duration-150 ease-ui {open ? '' : '-rotate-90'}"><Icon name="down" size={16} /></span>
    Stash <span class="count">{count}</span>
    <span class="ml-auto hidden truncate text-xs font-normal text-faint lg:inline">{hint}</span>
  </button>
  {#if open}
    <div class="divide-y divide-line border-t border-line" transition:slide={{ duration: ms() }}>
      {@render children()}
    </div>
  {/if}
</section>

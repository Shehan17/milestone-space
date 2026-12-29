<!-- Questions that open in place. Native <details>, so they work without JavaScript and with find in page. -->
<script lang="ts">
  import { questions } from "$lib/content";
  import Icon from "./Icon.svelte";
</script>

<div class="divide-y divide-line border-y border-line">
  {#each questions as item (item.question)}
    <details class="group">
      <summary
        class="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-lg font-medium text-strong hover:text-accent-text [&::-webkit-details-marker]:hidden"
      >
        {item.question}
        <span class="text-faint transition-transform duration-150 group-open:rotate-180">
          <Icon name="chevron-down" />
        </span>
      </summary>
      <p class="max-w-prose pb-6 text-muted">{item.answer}</p>
    </details>
  {/each}
</div>

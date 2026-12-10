<!-- A task's people in a meta line: "Kasun, Nimal", each linking to their page in the Network. -->
<script lang="ts">
  import type { TaskMention } from "$lib/types";
  import Icon from "./Icon.svelte";

  let { mentions }: { mentions: TaskMention[] } = $props();
</script>

<span class="inline-flex min-w-0 items-center gap-1" title="People: {mentions.map((m) => m.name).join(', ')}">
  <Icon name="user" size={12} />
  <span class="truncate">
    {#each mentions as person, i (person.client_id ?? person.name)}
      {#if person.client_id !== null}
        <a href="/network/{person.client_id}" class="hover:text-fg hover:underline">{person.name}</a>
      {:else}
        {person.name}
      {/if}{#if i < mentions.length - 1},&nbsp;{/if}
    {/each}
  </span>
</span>

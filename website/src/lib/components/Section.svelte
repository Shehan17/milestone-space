<!-- A home page section: an optional anchor id (for the header links), a title and an intro. -->
<script lang="ts">
  import type { Snippet } from "svelte";

  let { id, title, intro, children }: { id?: string; title: string; intro?: string; children: Snippet } = $props();
</script>

<section {id} class="container-page py-16 sm:py-24">
  <div class="mb-10 max-w-3xl sm:mb-12">
    <h2 class="section-title">{title}</h2>
    {#if intro}<p class="mt-4 max-w-2xl text-lg text-muted">{intro}</p>{/if}
  </div>
  {@render children()}
</section>

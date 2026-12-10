<!-- Placeholder project cards while the Projects page loads: the same grid and card shape as the real ones. -->
<script lang="ts">
  let { cards = 6 }: { cards?: number } = $props();

  const WIDTHS = [62, 45, 54, 38, 70, 49];
</script>

<div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-3.5" aria-busy="true" aria-label="Loading">
  {#each { length: cards }, i (i)}
    <div class="card flex flex-col gap-4.5 p-4.5">
      <span class="space-y-2.5">
        <span class="skeleton block h-3" style="width: {WIDTHS[i % WIDTHS.length]}%"></span>
        <span class="skeleton block h-2 w-1/3"></span>
      </span>
      <span class="mt-auto space-y-2.5">
        <span class="skeleton block h-1.5 w-full"></span>
        <span class="flex items-center justify-between">
          <span class="skeleton h-2 w-20"></span>
          <span class="skeleton h-2 w-14"></span>
        </span>
      </span>
    </div>
  {/each}
</div>

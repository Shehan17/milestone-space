<!-- The tour: one screenshot at a time, picked with tabs (←/→, Home and End too). -->
<script lang="ts">
  import { screenshots } from "$lib/assets";
  import { tour } from "$lib/content";
  import Screenshot from "./Screenshot.svelte";

  const stops = tour.filter((stop) => screenshots[stop.screenshot]);

  let selected = $state(0);
  let tabs: HTMLButtonElement[] = $state([]);

  function onkeydown(event: KeyboardEvent) {
    const last = stops.length - 1;
    const next = {
      ArrowRight: selected === last ? 0 : selected + 1,
      ArrowLeft: selected === 0 ? last : selected - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selected = next;
    tabs[next]?.focus();
  }
</script>

<div role="tablist" aria-label="Pages of the app" tabindex="-1" class="mb-8 flex flex-wrap gap-2" {onkeydown}>
  {#each stops as stop, i (stop.screenshot)}
    <button
      bind:this={tabs[i]}
      type="button"
      role="tab"
      id="tab-{stop.screenshot}"
      aria-controls="panel-{stop.screenshot}"
      aria-selected={selected === i}
      tabindex={selected === i ? 0 : -1}
      class={[
        "min-h-11 rounded-control border px-4 text-sm font-medium transition-colors duration-150",
        selected === i
          ? "border-accent bg-accent text-on-accent"
          : "border-line-strong bg-surface text-muted hover:bg-hover hover:text-strong",
      ]}
      onclick={() => (selected = i)}
    >
      {stop.tab}
    </button>
  {/each}
</div>

{#each stops as stop, i (stop.screenshot)}
  <div role="tabpanel" id="panel-{stop.screenshot}" aria-labelledby="tab-{stop.screenshot}" hidden={selected !== i}>
    <div class="mb-6 max-w-2xl">
      <h3 class="text-xl font-semibold text-strong">{stop.title}</h3>
      <p class="mt-1.5 text-muted">{stop.text}</p>
    </div>
    <Screenshot name={stop.screenshot} alt={stop.alt} />
  </div>
{/each}

<!--
  A project's first letter on a tint of its color (project cards, pinned projects, project page).
  Mixed with the theme's own colors, so it reads on dark and light themes alike.
-->
<script lang="ts">
  let {
    name,
    color,
    size = 36,
    tint = 18,
  }: {
    name: string;
    color: string;
    size?: number;
    /** How much of the color fills it (%). Higher (with a thin edge) on a card already tinted with that color. */
    tint?: number;
  } = $props();

  let initial = $derived(name.trim().charAt(0).toUpperCase() || "?");
  // A stronger tint gets a thin edge of the color, so it still stands out on a tinted card.
  let edge = $derived(tint > 18 ? `box-shadow: inset 0 0 0 1px color-mix(in oklab, ${color} ${tint + 12}%, transparent)` : "");
</script>

<span
  class="grid shrink-0 place-items-center font-bold"
  style="width: {size}px; height: {size}px; border-radius: {Math.round(size * 0.2)}px; font-size: {Math.round(size * 0.42)}px;
    background-color: color-mix(in oklab, {color} {tint}%, var(--surface)); color: color-mix(in oklab, {color} 75%, var(--strong)); {edge}"
  aria-hidden="true"
>
  {initial}
</span>

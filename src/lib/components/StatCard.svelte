<!--
  A number tile on Today (Overdue / This week / Open tasks). It's a link (href) or a button (onclick,
  `pressed` while what it opened is showing), so every figure leads to the items it counts.
-->
<script lang="ts">
  import Icon from "./Icon.svelte";

  interface Props {
    label: string;
    /** null while loading. */
    value: number | null;
    /** Red when above zero (Overdue), and a green check at zero. */
    alert?: boolean;
    href?: string;
    onclick?: () => void;
    pressed?: boolean;
    title?: string;
    /** The element it shows (aria-controls), for a button. */
    controls?: string;
  }

  let { label, value, alert = false, href, onclick, pressed = false, title, controls }: Props = $props();

  let alarming = $derived(alert && !!value);
  let clear = $derived(alert && value === 0);
  let tileClass = $derived(
    `card-link block w-full rounded-item border bg-surface p-3.5 text-left shadow-card ${
      pressed ? "border-accent bg-accent/8" : alarming ? "border-danger/35" : "border-line"
    }`
  );
</script>

{#snippet body()}
  <span
    class="flex items-center gap-1.5 text-figure font-semibold tabular-nums {alarming ? 'text-danger' : clear ? 'text-success' : 'text-strong'}"
  >
    {#if clear}<Icon name="check-circle" size={18} />{/if}{value ?? "–"}
  </span>
  <span class="mt-0.5 block truncate text-xs {pressed ? 'text-accent-text-strong' : 'text-muted'}">{label}</span>
{/snippet}

{#if href}
  <a {href} class={tileClass} {title}>{@render body()}</a>
{:else}
  <button type="button" class={tileClass} {title} aria-pressed={pressed} aria-controls={controls} {onclick}>{@render body()}</button>
{/if}

<!--
  A setting: label and description on the left, its control on the right (under them when the panel is
  narrow). With `toggle`, the whole row is a label for the switch passed as the control (an
  <input class="switch">), so clicking anywhere flips it. `keywords` are other words people may search
  for; the row hides itself when the Settings search doesn't match.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { settingMatcher } from "./search.svelte";

  interface Props {
    label: string;
    description?: string;
    /** Other words that find this setting in the search ("dark mode", "tray"). */
    keywords?: string;
    toggle?: boolean;
    disabled?: boolean;
    /** Before the label: an icon tile or a logo (status rows). */
    leading?: Snippet;
    children?: Snippet;
    /** Extra content under the row (e.g. a folder path), full width. */
    below?: Snippet;
  }

  let { label, description, keywords = "", toggle = false, disabled = false, leading, children, below }: Props = $props();

  const matcher = settingMatcher();
  let hidden = $derived(!matcher(`${label} ${description ?? ""} ${keywords}`));
</script>

<svelte:element
  this={toggle ? "label" : "div"}
  data-setting
  {hidden}
  class="block px-5 py-4 transition-colors duration-150 {disabled ? 'opacity-50' : ''} {toggle && !disabled
    ? 'cursor-pointer hover:bg-hover'
    : ''}"
>
  <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
    <div class="flex min-w-0 flex-1 basis-64 items-center gap-3.5">
      {#if leading}{@render leading()}{/if}
      <div class="min-w-0">
        <p class="text-sm font-medium text-strong">{label}</p>
        {#if description}<p class="mt-0.5 text-xs text-muted">{description}</p>{/if}
      </div>
    </div>
    {#if children}<div class="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">{@render children()}</div>{/if}
  </div>
  {#if below}<div class="mt-3">{@render below()}</div>{/if}
</svelte:element>

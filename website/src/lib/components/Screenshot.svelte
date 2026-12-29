<!--
  An app screenshot from docs/screenshots in a bordered frame. `name` is the file name without the extension.
  On phones it shows the middle of the page (without the sidebar), so the text stays readable.
-->
<script lang="ts">
  import { screenshots } from "$lib/assets";

  let {
    name,
    alt,
    width = 1920,
    height = 1020,
    eager = false,
  }: { name: string; alt: string; width?: number; height?: number; eager?: boolean } = $props();
</script>

<img
  src={screenshots[name]}
  {alt}
  {width}
  {height}
  loading={eager ? "eager" : "lazy"}
  fetchpriority={eager ? "high" : undefined}
  decoding="async"
  class="h-auto w-full rounded-dialog border border-line-strong shadow-2xl shadow-black/50 max-sm:aspect-4/5 max-sm:object-cover max-sm:object-[39%_0]"
/>

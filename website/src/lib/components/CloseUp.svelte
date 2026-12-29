<!-- One part of a screenshot, close up. `region` is in the image's own pixels, `width` × `height`. -->
<script lang="ts">
  import { screenshots } from "$lib/assets";
  import type { Region } from "$lib/content";

  let {
    name,
    alt,
    region,
    width = 1920,
    height = 1020,
  }: { name: string; alt: string; region: Region; width?: number; height?: number } = $props();

  const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;
</script>

<div class="relative w-full overflow-hidden" style:aspect-ratio="{region.width} / {region.height}">
  <img
    src={screenshots[name]}
    {alt}
    {width}
    {height}
    loading="lazy"
    decoding="async"
    class="absolute h-auto max-w-none"
    style:width={percent(width, region.width)}
    style:left={percent(-region.x, region.width)}
    style:top={percent(-region.y, region.height)}
  />
</div>

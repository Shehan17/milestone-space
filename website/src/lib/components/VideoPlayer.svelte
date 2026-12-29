<!--
  A YouTube video as our own copy of its thumbnail and a play button. Nothing is loaded from YouTube until it's
  clicked. The button is a link, so the video still opens without JavaScript or with Ctrl+click.
-->
<script lang="ts">
  import { tick } from "svelte";
  import thumbnail from "$lib/video-thumbnail.jpg";
  import Icon from "./Icon.svelte";

  let { id, title }: { id: string; title: string } = $props();

  let playing = $state(false);
  let frame = $state<HTMLIFrameElement>();

  async function play(event: MouseEvent) {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    playing = true;
    await tick();
    frame?.focus();
  }
</script>

<div class="aspect-video overflow-hidden rounded-dialog border border-line-strong bg-canvas">
  {#if playing}
    <iframe
      bind:this={frame}
      class="size-full"
      src="https://www.youtube-nocookie.com/embed/{id}?autoplay=1&rel=0"
      {title}
      allow="autoplay; encrypted-media; picture-in-picture"
      referrerpolicy="strict-origin-when-cross-origin"
      allowfullscreen
    ></iframe>
  {:else}
    <a
      href="https://youtu.be/{id}"
      class="group relative block size-full focus-visible:-outline-offset-4"
      aria-label="Play video: {title}"
      data-goatcounter-click="play-video"
      onclick={play}
    >
      <img src={thumbnail} alt="" width="1280" height="720" loading="lazy" class="size-full object-cover" />
      <span class="absolute inset-0 grid place-items-center">
        <span
          class="grid size-16 place-items-center rounded-full bg-accent text-on-accent shadow-xl shadow-black/50 transition-transform duration-150 group-hover:scale-105 group-active:scale-95 sm:size-20"
        >
          <span class="translate-x-0.5"><Icon name="play" size={30} /></span>
        </span>
      </span>
    </a>
  {/if}
</div>

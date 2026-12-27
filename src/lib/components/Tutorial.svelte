<!--
  The tutorial (steps and when it opens: tutorial.svelte.ts): the app is dimmed except for the part a step is about,
  with a card next to it. Each step shows its own page behind it. Enter or → goes on, ← goes back, Esc skips.
  Steps point at elements marked `data-tour="name"`; if one isn't there (the New button can be hidden) the card is centered.
-->
<script lang="ts">
  import { fade } from "svelte/transition";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { ms, msOut } from "$lib/motion";
  import { quickCaptureKeys } from "$lib/settings.svelte";
  import { modalOpened } from "$lib/shortcuts.svelte";
  import { TUTORIAL_STEPS, closeTutorial, tutorial } from "$lib/tutorial.svelte";

  /** Between the target and its outline, the outline and the card, and the card and the window's edge. */
  const PAD = 4;
  const GAP = 14;
  const EDGE = 16;

  const uid = $props.id();

  let step = $derived(TUTORIAL_STEPS[tutorial.step]);
  let isLast = $derived(tutorial.step === TUTORIAL_STEPS.length - 1);
  let keys = $derived(step.keys === "quick-capture" ? quickCaptureKeys().split("+") : step.keys);

  let card = $state<HTMLElement>();
  let nextButton = $state<HTMLButtonElement>();
  let cardWidth = $state(0);
  let cardHeight = $state(0);
  let windowWidth = $state(0);
  let windowHeight = $state(0);

  // ----- What the step points at -----

  type Box = { left: number; top: number; width: number; height: number };
  let box = $state<Box | null>(null);

  // Followed every frame while a step is showing: its page may still be loading, and the window can be resized.
  $effect(() => {
    if (!tutorial.open) return;
    const name = step.target;
    box = null;
    if (!name) return;
    let last = "";
    let found: Element | null = null;
    let frame = 0;
    const follow = () => {
      const target = document.querySelector(`[data-tour="${name}"]`);
      if (target && target !== found) target.scrollIntoView({ block: "nearest" });
      found = target;
      const r = target?.getBoundingClientRect();
      const next = r && r.width > 0 ? { left: r.left - PAD, top: r.top - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD } : null;
      const key = JSON.stringify(next);
      if (key !== last) box = next;
      last = key;
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  });

  /** Beside the target (right), else under it, else above it; centered without one. Always inside the window. */
  let position = $derived.by(() => {
    const clamp = (value: number, max: number) => Math.max(EDGE, Math.min(value, max - EDGE));
    const maxLeft = windowWidth - cardWidth;
    const maxTop = windowHeight - cardHeight;
    if (!box) return { left: maxLeft / 2, top: maxTop / 2 };
    const right = box.left + box.width + GAP;
    if (right <= maxLeft - EDGE) return { left: right, top: clamp(box.top, maxTop) };
    const below = box.top + box.height + GAP;
    const top = below <= maxTop - EDGE ? below : box.top - GAP - cardHeight;
    return { left: clamp(box.left + box.width - cardWidth, maxLeft), top: clamp(top, maxTop) };
  });

  // ----- Moving through it -----

  // The step's page, behind the dimming.
  $effect(() => {
    if (tutorial.open && step.href && page.url.pathname !== step.href) goto(step.href, { keepFocus: true });
  });

  function move(by: number) {
    tutorial.step = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, tutorial.step + by));
    nextButton?.focus();
  }

  function next() {
    if (!isLast) return move(1);
    const { replay } = tutorial;
    closeTutorial();
    if (!replay) goto("/projects?new=1");
  }

  // Counts as an open dialog: the pages' shortcuts are off, and Esc is for the newest one.
  let stackEntry: ReturnType<typeof modalOpened> | null = null;

  $effect(() => {
    if (!tutorial.open) return;
    const entry = modalOpened();
    stackEntry = entry;
    return () => {
      entry.close();
      stackEntry = null;
    };
  });

  $effect(() => {
    if (tutorial.open) nextButton?.focus();
  });

  function onkeydown(event: KeyboardEvent) {
    if (!tutorial.open || !stackEntry?.isTop()) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeTutorial();
    } else if (event.key === "ArrowRight" && !isLast) {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Tab") {
      // Round the card's buttons, not into the page behind it.
      const buttons = [...(card?.querySelectorAll("button") ?? [])];
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const to = event.shiftKey ? (i <= 0 ? buttons.length - 1 : i - 1) : (i + 1) % buttons.length;
      event.preventDefault();
      buttons[to]?.focus();
    }
  }
</script>

<svelte:window {onkeydown} bind:innerWidth={windowWidth} bind:innerHeight={windowHeight} />

{#if tutorial.open}
  <!-- Covers the window, so a click can't reach the page. A stray click doesn't end the tutorial: Skip or Esc does. -->
  <div class="fixed inset-0 z-50 overflow-hidden" in:fade={{ duration: ms() }} out:fade={{ duration: msOut() }}>
    {#if box}
      <!-- The outline's huge shadow is the dimming, so the target itself stays bright. -->
      <div
        class="absolute rounded-item outline-2 outline-accent"
        style:left="{box.left}px"
        style:top="{box.top}px"
        style:width="{box.width}px"
        style:height="{box.height}px"
        style:box-shadow="0 0 0 9999px var(--scrim)"
      ></div>
    {:else}
      <div class="absolute inset-0 bg-(--scrim)"></div>
    {/if}

    <div
      bind:this={card}
      bind:offsetWidth={cardWidth}
      bind:offsetHeight={cardHeight}
      role="dialog"
      aria-modal="true"
      aria-labelledby="{uid}-title"
      aria-describedby="{uid}-text"
      class="absolute w-96 max-w-[calc(100vw-2rem)] overflow-clip rounded-dialog border border-line-strong bg-raised shadow-overlay"
      style:left="{position.left}px"
      style:top="{position.top}px"
    >
      <div class="space-y-2 px-6 py-5" aria-live="polite">
        {#if !step.target}<img src="/logo.png" alt="" class="mb-3 size-12 rounded-item" />{/if}
        <h2 id="{uid}-title" class="text-base font-semibold text-strong">{step.title}</h2>
        <p id="{uid}-text" class="text-sm text-fg">{step.text}</p>
        {#if keys}
          <p class="flex flex-wrap items-center gap-1 pt-1 text-xs text-muted">
            {#each keys as key (key)}<kbd class="kbd">{key}</kbd>{/each}
            <span class="ml-0.5">{step.keysText}</span>
          </p>
        {/if}
      </div>
      <div class="flex items-center gap-2 border-t border-line bg-field px-6 py-3">
        <span class="mr-auto text-xs text-faint tabular-nums">{tutorial.step + 1} of {TUTORIAL_STEPS.length}</span>
        {#if !isLast}
          <button type="button" class="btn btn-ghost" onclick={closeTutorial}>Skip</button>
        {:else if !tutorial.replay}
          <button type="button" class="btn btn-ghost" onclick={closeTutorial}>Look around</button>
        {/if}
        {#if tutorial.step > 0 && (!isLast || tutorial.replay)}
          <button type="button" class="btn btn-secondary" onclick={() => move(-1)}>Back</button>
        {/if}
        <button bind:this={nextButton} type="button" class="btn btn-primary" onclick={next}>
          {tutorial.step === 0 ? "Show me" : !isLast ? "Next" : tutorial.replay ? "Done" : "Create a project"}
        </button>
      </div>
    </div>
  </div>
{/if}

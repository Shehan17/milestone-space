<!--
  A small ? button that explains something in a tooltip: shown while it's hovered or focused, or toggled by a
  click (Enter / Space), hidden again on leave, blur or Escape. The tooltip is a popover anchored under the
  button (top layer), so no scroll area cuts it off.
-->
<script lang="ts">
  import Icon from "./Icon.svelte";

  let { text, label = "About this page" }: { text: string; label?: string } = $props();

  const uid = $props.id();
  const anchor = `--help-${uid}`;
  let tip: HTMLDivElement;

  function show() {
    if (!tip.matches(":popover-open")) tip.showPopover();
  }

  function hide() {
    if (tip.matches(":popover-open")) tip.hidePopover();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Escape" && tip.matches(":popover-open")) {
      event.stopPropagation();
      hide();
    }
  }
</script>

<button
  type="button"
  class="icon-btn rounded-full p-1"
  style="anchor-name: {anchor};"
  aria-label={label}
  aria-describedby="{uid}-tip"
  onpointerenter={show}
  onpointerleave={hide}
  onfocus={show}
  onblur={hide}
  onclick={() => (tip.matches(":popover-open") ? hide() : show())}
  {onkeydown}
>
  <Icon name="help" size={18} />
</button>
<div
  bind:this={tip}
  id="{uid}-tip"
  role="tooltip"
  popover="manual"
  class="tooltip"
  style="position-anchor: {anchor}; inset: auto; top: anchor(bottom); left: anchor(left); margin: 6px 0 0; position-try-fallbacks: flip-block, flip-inline;"
>
  {text}
</div>

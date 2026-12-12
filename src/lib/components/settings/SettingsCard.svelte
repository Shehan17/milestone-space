<!--
  A card of related settings within a Settings section: an optional header (title, description and buttons
  such as "Send a test"), then its SettingRows / SettingBlocks with a line between the visible ones.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon, { type IconName } from "$lib/components/Icon.svelte";

  interface Props {
    title?: string;
    description?: string;
    icon?: IconName;
    /** Buttons on the right of the header. */
    actions?: Snippet;
    /** "danger": a red edge and tint (a failed automatic backup). */
    tone?: "danger";
    children: Snippet;
  }

  let { title, description, icon, actions, tone, children }: Props = $props();
</script>

<section class="settings-card card {tone === 'danger' ? 'card-danger' : ''}">
  {#if title}
    <div class="card-header">
      <div class="min-w-0">
        <h3 class="card-title">
          {#if icon}<span class="text-muted"><Icon name={icon} size={17} /></span>{/if}{title}
        </h3>
        {#if description}<p class="mt-0.5 text-xs text-muted">{description}</p>{/if}
      </div>
      {#if actions}<div class="flex shrink-0 items-center gap-2">{@render actions()}</div>{/if}
    </div>
  {/if}
  <div class="settings-rows">
    {@render children()}
  </div>
</section>

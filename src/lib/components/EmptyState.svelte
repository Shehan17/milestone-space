<!-- What to show instead of an empty list: what's missing, and the button that fixes it. -->
<script lang="ts">
  import Icon, { type IconName } from "./Icon.svelte";

  interface Props {
    message: string;
    /** A second, quieter line: why it's empty or what to do. */
    hint?: string;
    icon: IconName;
    action?: { label: string; onclick: () => void; icon?: IconName; primary?: boolean };
    /** Less padding and a smaller button, for small cards and side columns. */
    compact?: boolean;
  }

  let { message, hint, icon, action, compact = false }: Props = $props();
</script>

<div class="flex flex-col items-center px-5 text-center {compact ? 'py-6' : 'py-11'}">
  <span class="grid place-items-center rounded-item bg-selected text-muted {compact ? 'mb-2.5 size-9' : 'mb-3.5 size-11'}">
    <Icon name={icon} size={compact ? 17 : 20} />
  </span>
  <p class="{compact ? 'text-sm' : 'text-base'} font-semibold text-strong">{message}</p>
  {#if hint}
    <p class="mt-1 max-w-sm text-ui text-muted">{hint}</p>
  {/if}
  {#if action}
    <button type="button" class="btn mt-4 {compact ? 'btn-sm' : ''} {action.primary ? 'btn-primary' : 'btn-secondary'}" onclick={action.onclick}>
      {#if action.icon}<Icon name={action.icon} size={compact ? 14 : 16} />{/if}{action.label}
    </button>
  {/if}
</div>

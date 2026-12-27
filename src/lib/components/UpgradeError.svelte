<!-- Shown instead of the app when the database couldn't be updated for this version (DatabaseUpgradeError in db.ts). -->
<script lang="ts">
  import { appPaths } from "$lib/backup.svelte";
  import type { DatabaseUpgradeError } from "$lib/db";
  import { openFeedback } from "$lib/feedback.svelte";
  import { openFolder } from "$lib/system";
  import Icon from "./Icon.svelte";

  let { error }: { error: DatabaseUpgradeError } = $props();
</script>

<div class="mx-auto flex min-h-full max-w-xl flex-col justify-center px-6 py-10">
  <h1 class="text-title font-semibold text-strong">Your data couldn't be updated</h1>
  {#if error.backup}
    <p class="mt-3 text-sm text-fg">
      This version of MilestoneSpace needs to update your data first, and that didn't work. Your data is still there: the
      part that failed was cancelled, and a full copy was saved before the update started.
    </p>
    <p class="mt-4 text-xs text-muted">The copy</p>
    <p class="mt-1 text-ui break-all text-fg select-text">{error.backup}</p>
  {:else}
    <p class="mt-3 text-sm text-fg">
      Before updating your data, MilestoneSpace saves a copy of it. That didn't work, so nothing was changed. Check that
      your disk isn't full, then try again.
    </p>
  {/if}
  <p class="mt-4 text-xs text-muted">What went wrong</p>
  <p class="mt-1 text-ui break-words text-fg select-text">{error.message}</p>
  <div class="mt-6 flex flex-wrap gap-2">
    <button type="button" class="btn btn-primary" onclick={() => location.reload()}>Try again</button>
    <button type="button" class="btn btn-secondary" onclick={async () => openFolder((await appPaths()).data_dir)}>
      <Icon name="folder" size={16} />Open data folder
    </button>
    <button type="button" class="btn btn-ghost" onclick={() => openFeedback("bug", `Your data couldn't be updated\n${error.message}`)}>
      Report
    </button>
  </div>
</div>

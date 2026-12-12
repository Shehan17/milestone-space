<!-- Settings → Projects and tasks: defaults for new projects and tasks, and where completed projects go. -->
<script lang="ts">
  import { onMount } from "svelte";
  import Tabs from "$lib/components/Tabs.svelte";
  import { getCategories } from "$lib/db";
  import { settings } from "$lib/settings.svelte";
  import { PRIORITIES, PRIORITY_LABELS, validCategoryId, type Category } from "$lib/types";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";

  let categories = $state<Category[]>([]);

  onMount(async () => {
    categories = await getCategories();
    settings.default_category_id = validCategoryId(settings.default_category_id, categories);
  });

  const priorityOptions = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }));
  const completedOptions = [
    { value: "show" as const, label: "Keep in the list" },
    { value: "archive" as const, label: "Move to Archive" },
  ];
</script>

<SettingsCard title="New projects and tasks" icon="plus">
  <SettingRow label="Default category" keywords="type project">
    <select class="input input-sm w-44" bind:value={settings.default_category_id} aria-label="Default category">
      {#each categories as category (category.id)}
        <option value={category.id}>{category.name}</option>
      {/each}
    </select>
  </SettingRow>
  <SettingRow label="Default task priority" keywords="low medium high">
    <Tabs options={priorityOptions} bind:value={settings.default_priority} label="Default task priority" />
  </SettingRow>
</SettingsCard>

<SettingsCard title="Completed projects" icon="archive">
  <SettingRow
    label="When a project is completed"
    description={settings.completed_projects === "archive" ? "Find them under Projects → Archive." : undefined}
    keywords="archive done finished hide"
  >
    <Tabs options={completedOptions} bind:value={settings.completed_projects} label="Completed projects" />
  </SettingRow>
</SettingsCard>

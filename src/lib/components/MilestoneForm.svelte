<script lang="ts">
  import type { MilestoneInput } from "$lib/types";
  import DateInput from "./DateInput.svelte";
  import Field from "./Field.svelte";

  let { values = $bindable() }: { values: MilestoneInput } = $props();

  const uid = $props.id();

  // "YYYY-MM-DD" strings compare as dates.
  let dueError = $derived(
    values.start_date && values.due_date && values.due_date < values.start_date ? "The due date is before the start date" : null
  );
</script>

<Field label="Title" error={values.title.trim() ? null : "Give the milestone a title"}>
  <input class="input" bind:value={values.title} required data-autofocus placeholder="e.g. Design approved" />
</Field>
<Field label="Start date" for="{uid}-start">
  <DateInput id="{uid}-start" bind:value={values.start_date} />
</Field>
<Field label="Due date" for="{uid}-due" error={dueError}>
  <DateInput id="{uid}-due" bind:value={values.due_date} />
</Field>
<Field label="Description">
  <textarea class="input" rows="3" bind:value={values.description}></textarea>
</Field>

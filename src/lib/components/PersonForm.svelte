<!--
  A person in your Network: their name, their role (Client / Team / Other, chosen here) and optional email and
  phone. `projectCount` is how many client projects they have: those keep them a client.
-->
<script lang="ts">
  import { ROLES, ROLE_HINTS, ROLE_LABELS, type ClientInput } from "$lib/types";
  import Field from "./Field.svelte";
  import Tabs from "./Tabs.svelte";

  let { values = $bindable(), projectCount = 0 }: { values: ClientInput; projectCount?: number } = $props();

  const uid = $props.id();
  const roleOptions = ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }));

  const emailOk = (email: string) => !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  let roleError = $derived(
    values.role !== "client" && projectCount > 0
      ? `Move their ${projectCount === 1 ? "project" : `${projectCount} projects`} to another client first`
      : null
  );
</script>

<Field label="Name" error={values.name.trim() ? null : "Give them a name"}>
  <input class="input" bind:value={values.name} required data-autofocus placeholder="A person or a company" />
</Field>
<!-- The label points at the group; Field also blocks Save while the role can't change. -->
<Field label="Role" for="{uid}-role" error={roleError} hint={ROLE_HINTS[values.role]}>
  <div id="{uid}-role">
    <Tabs options={roleOptions} bind:value={values.role} label="Role" />
  </div>
</Field>
<Field label="Email" error={emailOk(values.email) ? null : "That doesn't look like an email address"}>
  <input class="input" type="email" bind:value={values.email} placeholder="name@company.com" />
</Field>
<Field label="Phone">
  <input class="input" type="tel" bind:value={values.phone} placeholder="077 123 4567" />
</Field>

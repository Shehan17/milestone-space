<!-- A Network person's role (Client / Team / Other) as a badge. Clients stand out: projects can be for them. -->
<script lang="ts">
  import { ROLE_LABELS, type PersonRole } from "$lib/types";

  let { role }: { role: PersonRole } = $props();
</script>

<span class="badge shrink-0 {role === 'client' ? 'bg-accent/15 text-accent-text-strong' : 'bg-selected text-muted'}">{ROLE_LABELS[role]}</span>

<!-- A category's icon (chosen on the Categories page). Unknown or missing names show a folder. -->
<script lang="ts">
  import { categoryIcon } from "$lib/types";
  import Icon from "./Icon.svelte";

  let { icon, size = 14 }: { icon: string | null | undefined; size?: number } = $props();

  let name = $derived(categoryIcon(icon));
</script>

<Icon {name} {size} />

<!-- A category's icon (chosen on the Categories page). Unknown or missing names show a folder. -->
<script lang="ts">
  import { CATEGORY_ICONS } from "$lib/types";
  import Icon from "./Icon.svelte";

  let { icon, size = 14 }: { icon: string | null | undefined; size?: number } = $props();

  let name = $derived(CATEGORY_ICONS.find((i) => i === icon) ?? "folder");
</script>

<Icon {name} {size} />

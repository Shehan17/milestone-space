<!--
  Settings content that isn't a row (the theme grid, the shortcut list, the template manager). It takes part
  in the Settings search like a SettingRow: hidden when the search matches neither its label nor its keywords.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { settingMatcher } from "./search.svelte";

  let { label, keywords = "", children }: { label: string; keywords?: string; children: Snippet } = $props();

  const matcher = settingMatcher();
  let hidden = $derived(!matcher(`${label} ${keywords}`));
</script>

<div data-setting {hidden}>
  {@render children()}
</div>

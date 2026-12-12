<!-- Settings → Keyboard: the quick capture keys, and every keyboard shortcut. -->
<script lang="ts">
  import ShortcutList from "$lib/components/ShortcutList.svelte";
  import { shortcutGroups } from "$lib/shortcuts.svelte";
  import HotkeyRecorder from "./HotkeyRecorder.svelte";
  import SettingBlock from "./SettingBlock.svelte";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";

  // Every shortcut's name, so searching "undo" or "stash" finds the list.
  const shortcutWords = shortcutGroups()
    .flatMap((group) => [group.title, ...group.items.map((item) => item.label)])
    .join(" ");
</script>

<SettingsCard title="Quick capture" icon="inbox">
  <SettingRow
    label="Quick capture keys"
    description="Add to the Inbox from any app."
    keywords="hotkey global shortcut capture"
  >
    <HotkeyRecorder />
  </SettingRow>
</SettingsCard>

<SettingsCard title="All keyboard shortcuts" icon="keyboard">
  <SettingBlock label="All keyboard shortcuts" keywords="keys hotkeys {shortcutWords}">
    <div class="p-5">
      <ShortcutList columns />
    </div>
  </SettingBlock>
</SettingsCard>

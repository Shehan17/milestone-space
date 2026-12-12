<!-- Settings → Data and backup: backups (manual and automatic), restore, export, data folder. -->
<script lang="ts">
  import { onMount } from "svelte";
  import { open } from "@tauri-apps/plugin-dialog";
  import Field from "$lib/components/Field.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import Tabs from "$lib/components/Tabs.svelte";
  import {
    appPaths,
    autoBackupStatus,
    backupNow,
    deleteEverything,
    exportJson,
    exportProjectsCsv,
    exportTasksCsv,
    restoreBackup,
    type AppPaths,
  } from "$lib/backup.svelte";
  import { formatDateTime } from "$lib/dates";
  import { getDataCounts, type DataCounts } from "$lib/db";
  import { settings, type AutoBackup } from "$lib/settings.svelte";
  import { openFolder } from "$lib/system";
  import { toast } from "$lib/toast.svelte";
  import SettingRow from "./SettingRow.svelte";
  import SettingsCard from "./SettingsCard.svelte";

  let paths = $state<AppPaths | null>(null);
  let folder = $derived(settings.backup_folder ?? paths?.default_backup_dir ?? "");

  onMount(async () => {
    paths = await appPaths();
  });

  let busy = $state(false);

  /** Runs one action at a time; a failure becomes an error message. */
  async function run(failure: string, action: () => Promise<void>) {
    busy = true;
    try {
      await action();
    } catch (e) {
      toast.error(failure, e);
    } finally {
      busy = false;
    }
  }

  const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
  const parentFolder = (path: string) => path.slice(0, Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/")));

  /** "Saved as …" with a button that shows the file in Explorer. */
  function savedToast(message: string, path: string) {
    const dir = parentFolder(path);
    toast.success(message, { detail: fileName(path), action: { label: "Show", run: () => openFolder(dir) } });
  }

  const backup = () =>
    run("The backup didn't work", async () => {
      const path = await backupNow();
      autoBackupStatus.error = null;
      savedToast("Backup saved", path);
    });

  async function chooseFolder() {
    const picked = await open({ directory: true, defaultPath: folder || undefined, title: "Backup folder" });
    if (typeof picked === "string") settings.backup_folder = picked;
  }

  const exportWith = (action: () => Promise<string | null>) =>
    run("The export didn't work", async () => {
      const path = await action();
      if (path) savedToast("Exported", path);
    });

  // ----- Restore -----
  let restorePath = $state<string | null>(null);

  async function pickRestore() {
    const picked = await open({
      title: "Restore from backup",
      defaultPath: folder || undefined,
      filters: [{ name: "MilestoneSpace backup", extensions: ["db"] }],
    });
    if (typeof picked === "string") restorePath = picked;
  }

  async function restore() {
    const path = restorePath;
    if (!path) return;
    try {
      await restoreBackup(path);
    } catch (e) {
      restorePath = null;
      toast.error("The restore didn't work. Your data wasn't changed.", e);
      return;
    }
    // Every page reloads its data from the restored database.
    location.reload();
  }

  // ----- Delete all data: a backup first, then everything goes (backup.svelte.ts). Typing DELETE confirms. -----
  let deleteOpen = $state(false);
  let counts = $state<DataCounts | null>(null);
  let confirmText = $state("");
  let deleting = $state(false);

  async function openDelete() {
    confirmText = "";
    counts = await getDataCounts();
    deleteOpen = true;
  }

  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  let countText = $derived(
    counts
      ? [
          plural(counts.projects, "project"),
          plural(counts.milestones, "milestone"),
          plural(counts.tasks, "task"),
          plural(counts.people, "person", "people"),
          plural(counts.notes, "note"),
          plural(counts.inbox, "Inbox idea"),
          plural(counts.templates, "template"),
        ].join(" · ")
      : ""
  );
  let confirmError = $derived(confirmText.trim().toUpperCase() === "DELETE" ? null : "Type DELETE to confirm");

  async function deleteAll() {
    deleting = true;
    try {
      await deleteEverything();
    } catch (e) {
      deleting = false;
      deleteOpen = false;
      toast.error("Nothing was deleted", e);
      return;
    }
    // Every page reloads its data from the emptied database.
    location.reload();
  }

  const backupOptions: { value: AutoBackup; label: string }[] = [
    { value: "off", label: "Off" },
    { value: "daily", label: "Daily" },
    { value: "weekly", label: "Weekly" },
  ];
  const KEEP_OPTIONS = [5, 10, 14, 30, 60];

  let scheduleText = $derived(
    settings.auto_backup === "off"
      ? "Automatic backups are off."
      : `Automatic: ${settings.auto_backup}, keeping the last ${settings.backup_keep}, in ${fileName(folder) || "the backup folder"}.`
  );
</script>

<SettingsCard title="Backups" tone={autoBackupStatus.error ? "danger" : undefined} icon="database">
  {#snippet actions()}
    <button type="button" class="btn btn-primary btn-sm" disabled={busy} onclick={backup}>Back up now</button>
  {/snippet}
  <SettingRow
    label={autoBackupStatus.error
      ? "The last automatic backup failed"
      : settings.last_backup_at
        ? `Last backup ${formatDateTime(new Date(settings.last_backup_at))}`
        : "No backup made yet"}
    description={autoBackupStatus.error ?? scheduleText}
    keywords="backup now status last"
  >
    {#snippet leading()}
      <span
        class="grid size-10 shrink-0 place-items-center rounded-item {autoBackupStatus.error
          ? 'bg-danger/10 text-danger'
          : 'bg-accent/12 text-accent-text'}"
      >
        <Icon name={autoBackupStatus.error ? "alert" : "check-circle"} size={19} />
      </span>
    {/snippet}
  </SettingRow>

  <SettingRow label="Automatic backup" keywords="schedule daily weekly">
    <Tabs options={backupOptions} bind:value={settings.auto_backup} label="Automatic backup" />
  </SettingRow>

  <SettingRow label="Backups to keep" keywords="keep count old">
    <select class="input input-sm w-36" bind:value={settings.backup_keep} aria-label="Backups to keep">
      {#each KEEP_OPTIONS as n (n)}
        <option value={n}>Keep {n} backups</option>
      {/each}
    </select>
  </SettingRow>

  <SettingRow
    label="Backup folder"
    description="A Google Drive or OneDrive folder keeps a copy off this computer."
    keywords="location path cloud drive onedrive"
  >
    {#snippet below()}
      <div class="flex items-center gap-2">
        <p class="input input-sm min-w-0 flex-1 truncate text-muted" title={folder}>{folder}</p>
        <button
          type="button"
          class="icon-btn"
          title="Open the folder"
          aria-label="Open the backup folder"
          onclick={() => run("Couldn't open the folder", () => openFolder(folder))}
        >
          <Icon name="folder" size={15} />
        </button>
      </div>
    {/snippet}
    {#if settings.backup_folder}
      <button type="button" class="btn btn-ghost btn-sm" onclick={() => (settings.backup_folder = null)}>Use default</button>
    {/if}
    <button type="button" class="btn btn-secondary btn-sm" onclick={chooseFolder}>Change…</button>
  </SettingRow>

  <SettingRow label="Restore from a backup" description="Replaces all data. The current data is saved first." keywords="restore import">
    <button type="button" class="btn btn-secondary btn-sm" disabled={busy} onclick={pickRestore}>Choose backup…</button>
  </SettingRow>
</SettingsCard>

<SettingsCard title="Export and files" icon="download">
  <SettingRow label="Export" keywords="csv json excel sheets">
    <button type="button" class="btn btn-secondary btn-sm" disabled={busy} onclick={() => exportWith(exportJson)}>JSON</button>
    <button type="button" class="btn btn-secondary btn-sm" disabled={busy} onclick={() => exportWith(exportTasksCsv)}>Tasks CSV</button>
    <button type="button" class="btn btn-secondary btn-sm" disabled={busy} onclick={() => exportWith(exportProjectsCsv)}>Projects CSV</button>
  </SettingRow>

  <SettingRow label="Data folder" keywords="database location path sqlite">
    {#snippet below()}
      <p class="input input-sm truncate text-muted select-all" title={paths?.database}>{paths?.database ?? ""}</p>
    {/snippet}
    <button
      type="button"
      class="btn btn-secondary btn-sm"
      disabled={!paths}
      onclick={() => paths && run("Couldn't open the folder", () => openFolder(paths!.data_dir))}
    >
      <Icon name="folder" size={14} />Open data folder
    </button>
  </SettingRow>
</SettingsCard>

<SettingsCard tone="danger">
  <SettingRow
    label="Delete all data"
    description="Projects, tasks, the Network, notes, Inbox ideas and templates. Settings stay."
    keywords="erase wipe clear reset everything remove"
  >
    <button type="button" class="btn btn-danger btn-sm" disabled={busy} onclick={openDelete}>
      <Icon name="trash" size={14} />Delete all data…
    </button>
  </SettingRow>
</SettingsCard>

<Modal
  open={restorePath !== null}
  title="Restore from backup?"
  submitLabel="Restore"
  danger
  onclose={() => (restorePath = null)}
  onsubmit={restore}
>
  <p class="text-sm text-fg">
    All current clients, projects, tasks and notes will be replaced with the data in
    <span class="font-medium text-strong">{restorePath ? fileName(restorePath) : ""}</span>.
  </p>
  <p class="text-xs text-faint">
    A copy of the current data is saved in the data folder first ("…backup-before-restore-…"), so it can be brought
    back. The app reloads when it's done.
  </p>
</Modal>

<Modal
  open={deleteOpen}
  title="Delete all data?"
  submitLabel={deleting ? "Deleting…" : "Delete everything"}
  danger
  onclose={() => {
    if (!deleting) deleteOpen = false;
  }}
  onsubmit={deleteAll}
>
  <div class="flex gap-3 rounded-item border border-danger/30 bg-danger/10 p-3.5" role="alert">
    <span class="mt-0.5 text-danger"><Icon name="alert" size={18} /></span>
    <div class="min-w-0 space-y-1">
      <p class="text-sm font-semibold text-danger">This deletes everything in MilestoneSpace.</p>
      <p class="text-xs text-fg">{countText}</p>
      <p class="text-xs text-fg">Categories go back to Personal, Study and Freelance.</p>
    </div>
  </div>
  <p class="text-xs text-muted">
    A backup is saved in your backup folder first, so Restore from a backup can bring it all back. Your settings stay
    as they are. The app reloads when it's done.
  </p>
  <Field label="Type DELETE to confirm" error={confirmError}>
    <input class="input" bind:value={confirmText} autocomplete="off" spellcheck="false" data-autofocus disabled={deleting} />
  </Field>
</Modal>

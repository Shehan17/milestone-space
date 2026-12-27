<script lang="ts">
  import "@fontsource-variable/onest";
  import "../app.css";
  import { onMount } from "svelte";
  import { listen } from "@tauri-apps/api/event";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import FeedbackDialog from "$lib/components/FeedbackDialog.svelte";
  import QuickAdd from "$lib/components/QuickAdd.svelte";
  import ShortcutsHelp from "$lib/components/ShortcutsHelp.svelte";
  import Sidebar from "$lib/components/Sidebar.svelte";
  import TitleBar from "$lib/components/TitleBar.svelte";
  import Toaster from "$lib/components/Toaster.svelte";
  import Tutorial from "$lib/components/Tutorial.svelte";
  import { answerAiRequests } from "$lib/ai";
  import { runAutoBackup } from "$lib/backup.svelte";
  import { DatabaseUpgradeError, initDb } from "$lib/db";
  import UpgradeError from "$lib/components/UpgradeError.svelte";
  import { onInboxChanged, refreshInboxCount } from "$lib/inbox.svelte";
  import { checkNotifications } from "$lib/notifications";
  import { settings } from "$lib/settings.svelte";
  import { handleGlobalKey } from "$lib/shortcuts.svelte";
  import { checkForUpdatesQuietly } from "$lib/updates.svelte";
  import { applyAppearance, followThemeChanges } from "$lib/theme";
  import { toast } from "$lib/toast.svelte";
  import { startTutorialIfNew } from "$lib/tutorial.svelte";
  import { applyWindowEdge } from "$lib/windowEdge.svelte";

  let { children } = $props();

  // The quick capture window (/quick) and the Today widget (/widget) are just the page: no sidebar,
  // shortcuts or error messages.
  const bare = page.url.pathname.startsWith("/quick") || page.url.pathname.startsWith("/widget");

  // No browser right-click menu (Back, Refresh, Print...) in any window, except in text fields,
  // where Cut / Copy / Paste and spelling suggestions stay.
  const NON_TEXT_INPUTS = ["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"];
  function oncontextmenu(event: MouseEvent) {
    const target = event.target;
    const isText =
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLInputElement && !NON_TEXT_INPUTS.includes(target.type)) ||
      (target instanceof HTMLElement && target.isContentEditable);
    if (!isText) event.preventDefault();
  }

  /** Set when the database couldn't be updated for this version: nothing else can work then. */
  let upgradeError = $state.raw<DatabaseUpgradeError | null>(null);

  onMount(() => {
    // Any failed database call that isn't caught on a page ends up here, as an error message.
    const showError = (event: PromiseRejectionEvent) => {
      if (event.reason instanceof DatabaseUpgradeError) return; // every page gets it; shown once, below
      toast.error("Something went wrong. Your last change may not have been saved.", event.reason);
    };
    window.addEventListener("unhandledrejection", showError);
    initDb()
      .then(() => (bare ? undefined : Promise.all([refreshInboxCount(), startTutorialIfNew()])))
      .catch((e) => {
        if (e instanceof DatabaseUpgradeError) upgradeError = e;
        else toast.error("Couldn't open the database", e);
      });
    // Keep the sidebar's Inbox count right when the quick capture window saves something.
    const stopListening = bare ? () => {} : onInboxChanged(refreshInboxCount);
    // A theme picked in another window. The accent's shades depend on light / dark, so apply it again.
    const stopTheme = followThemeChanges(() => {
      applyAppearance(settings);
      if (bare) applyWindowEdge();
    });
    if (bare) applyWindowEdge();
    // The widget opens a page here (open_main in src-tauri/src/lib.rs).
    const stopNavigate = bare ? undefined : listen<string>("navigate", ({ payload }) => goto(payload));

    // AI apps' requests (Settings › AI access), when it's on.
    const stopAi = bare ? () => {} : answerAiRequests();

    // Reminders, automatic backups and update checks run in the main window, which stays alive in the tray.
    // A failed check is logged rather than shown, and tried again on the next round.
    const timers: ReturnType<typeof setInterval>[] = [];
    if (!bare) {
      const notifications = () => checkNotifications().catch((e) => console.error("Notifications:", e));
      const backup = () => runAutoBackup().catch((e) => console.error("Auto backup:", e));
      timers.push(setTimeout(notifications, 5_000), setInterval(notifications, 60_000));
      timers.push(setTimeout(backup, 30_000), setInterval(backup, 15 * 60_000));
      // Not in dev: the dev build would always look out of date or up to date, whatever is being worked on.
      const updates = () => {
        if (settings.check_for_updates && !import.meta.env.DEV) checkForUpdatesQuietly();
      };
      timers.push(setTimeout(updates, 20_000), setInterval(updates, 24 * 60 * 60_000));
    }

    return () => {
      window.removeEventListener("unhandledrejection", showError);
      stopListening();
      stopTheme();
      stopAi();
      stopNavigate?.then((stop) => stop());
      timers.forEach(clearInterval);
    };
  });
</script>

<svelte:window onkeydown={bare ? undefined : handleGlobalKey} {oncontextmenu} />

{#if bare}
  {@render children()}
{:else if upgradeError}
  <div class="flex h-screen flex-col overflow-hidden bg-chrome">
    <TitleBar />
    <main class="mx-2.5 mb-2.5 min-h-0 flex-1 overflow-y-auto rounded-card border border-line bg-canvas">
      <UpgradeError error={upgradeError} />
    </main>
  </div>
  <FeedbackDialog />
  <Toaster />
{:else}
  <!-- Title bar on top, then the sidebar and the page as two panels on the window's chrome. -->
  <div class="flex h-screen flex-col overflow-hidden bg-chrome">
    <TitleBar />
    <div class="flex min-h-0 flex-1 gap-2.5 px-2.5 pb-2.5">
      <Sidebar />
      <main class="min-w-0 flex-1 overflow-y-auto rounded-card border border-line bg-canvas">
        {@render children()}
      </main>
    </div>
  </div>

  <QuickAdd />
  <FeedbackDialog />
  <ShortcutsHelp />
  <Tutorial />
  <Toaster />
{/if}

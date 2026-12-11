/**
 * Checks GitHub for a newer release. It only tells: downloading and installing stay manual (the installer
 * updates in place and reopens the app). The main window checks on its own while "Check for updates
 * automatically" is on (+layout.svelte); Settings › About has Check now.
 */
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "./toast.svelte";

const LATEST_API = "https://api.github.com/repos/Shehan17/milestone-space/releases/latest";
const RELEASES_URL = "https://github.com/Shehan17/milestone-space/releases/latest";

export type UpdateStatus = "idle" | "checking" | "available" | "current" | "error";

export const update = $state({
  status: "idle" as UpdateStatus,
  /** The latest release's version, e.g. "0.3.0". */
  latest: null as string | null,
  /** Its page on GitHub. */
  url: null as string | null,
  checkedAt: null as Date | null,
});

/** True when version `a` ("0.3.0" or "v0.3.0") is newer than `b`. */
export function isNewer(a: string, b: string): boolean {
  const parts = (v: string) => v.replace(/^v/, "").split(/[.+-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** Asks GitHub for the latest release. Never throws: a failed check sets the status to "error". */
export async function checkForUpdates(): Promise<UpdateStatus> {
  if (update.status === "checking") return update.status;
  update.status = "checking";
  try {
    const response = await fetch(LATEST_API, { headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
    const release: { tag_name: string; html_url: string } = await response.json();
    update.latest = release.tag_name.replace(/^v/, "");
    update.url = release.html_url;
    update.status = isNewer(update.latest, await getVersion()) ? "available" : "current";
  } catch (e) {
    console.error("Update check:", e);
    update.status = "error";
  }
  update.checkedAt = new Date();
  return update.status;
}

export function openReleasePage(): Promise<void> {
  return openUrl(update.url ?? RELEASES_URL);
}

let notified: string | null = null;

/** The automatic check: a toast the first time each new version is seen while the app runs. */
export async function checkForUpdatesQuietly() {
  if ((await checkForUpdates()) !== "available" || update.latest === notified) return;
  notified = update.latest;
  toast.info(`MilestoneSpace ${update.latest} is available`, {
    detail: `You have ${await getVersion()}.`,
    action: { label: "Download", run: openReleasePage },
    duration: 0,
  });
}

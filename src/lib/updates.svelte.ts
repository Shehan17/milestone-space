/**
 * Checks GitHub for a newer release. It only tells: downloading and installing stay manual (the installer
 * updates in place and reopens the app). The main window checks on its own while "Check for updates
 * automatically" is on (+layout.svelte); Settings › About has Check now.
 * A full version (0.2.0) only hears of full releases; a beta (0.3.0-beta.1) also of newer betas.
 */
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "./toast.svelte";

/** The newest full release: GitHub's "latest" skips drafts and prereleases. */
const LATEST_API = "https://api.github.com/repos/Shehan17/milestone-space/releases/latest";
/** Recent releases, prereleases included (drafts are only listed for the repo's owner). */
const RELEASES_API = "https://api.github.com/repos/Shehan17/milestone-space/releases?per_page=20";
const RELEASES_URL = "https://github.com/Shehan17/milestone-space/releases/latest";

type Release = { tag_name: string; html_url: string; draft?: boolean };

export type UpdateStatus = "idle" | "checking" | "available" | "current" | "error";

export const update = $state({
  status: "idle" as UpdateStatus,
  /** The latest release's version, e.g. "0.3.0". */
  latest: null as string | null,
  /** Its page on GitHub. */
  url: null as string | null,
  checkedAt: null as Date | null,
});

/** A beta or other preview: "0.3.0-beta.1". */
const isPrerelease = (version: string) => version.includes("-");

/**
 * True when version `a` ("0.3.0", "v0.3.0", "0.3.0-beta.1") is newer than `b`, in semver order:
 * 0.2.0 < 0.3.0-beta.1 < 0.3.0-beta.2 < 0.3.0-beta.10 < 0.3.0.
 */
export function isNewer(a: string, b: string): boolean {
  const split = (v: string) => {
    const [core, pre] = v.replace(/^v/, "").split("+")[0].split(/-(.*)/);
    return { core: core.split(".").map((n) => parseInt(n, 10) || 0), pre: pre ? pre.split(".") : [] };
  };
  const [x, y] = [split(a), split(b)];
  for (let i = 0; i < 3; i++) if ((x.core[i] ?? 0) !== (y.core[i] ?? 0)) return (x.core[i] ?? 0) > (y.core[i] ?? 0);
  // Same numbers: the full release is newer than any of its betas.
  if (!x.pre.length || !y.pre.length) return !x.pre.length && y.pre.length > 0;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const [p, q] = [x.pre[i], y.pre[i]];
    if (p === q) continue;
    if (p === undefined || q === undefined) return q === undefined;
    const [m, n] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (m && n) return Number(p) > Number(q);
    if (m !== n) return n; // Words come after numbers.
    return p > q;
  }
  return false;
}

/** The release to compare with: the latest full one, or for a beta also newer betas. */
async function newestRelease(current: string): Promise<Release> {
  const headers = { Accept: "application/vnd.github+json" };
  const response = await fetch(isPrerelease(current) ? RELEASES_API : LATEST_API, { headers });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  if (!isPrerelease(current)) return response.json();
  const releases: Release[] = (await response.json()).filter((r: Release) => !r.draft);
  if (!releases.length) throw new Error("GitHub listed no releases");
  return releases.reduce((best, r) => (isNewer(r.tag_name, best.tag_name) ? r : best));
}

/** Asks GitHub for the latest release. Never throws: a failed check sets the status to "error". */
export async function checkForUpdates(): Promise<UpdateStatus> {
  if (update.status === "checking") return update.status;
  update.status = "checking";
  try {
    const current = await getVersion();
    const release = await newestRelease(current);
    update.latest = release.tag_name.replace(/^v/, "");
    update.url = release.html_url;
    update.status = isNewer(update.latest, current) ? "available" : "current";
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

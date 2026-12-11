// The latest release's setup .exe, looked up in the browser so the download buttons start the
// download directly. Until the lookup is done, or if it fails, `url` is the releases page.
// `downloads` adds up the setup .exe downloads of every release (GitHub's download counts).

import { site } from "./site";

type Asset = { name: string; size: number; browser_download_url: string; download_count: number };
type Release = { tag_name: string; draft: boolean; prerelease: boolean; assets: Asset[] };

export const release = $state<{
  url: string;
  version: string | null;
  size: number | null;
  downloads: number | null;
}>({
  url: site.download,
  version: null,
  size: null,
  downloads: null,
});

let started = false;

const setupExe = (r: Release) => r.assets.find((a) => a.name.endsWith("-setup.exe"));

export async function loadLatestRelease() {
  if (started) return;
  started = true;
  try {
    const res = await fetch(site.releasesApi, { headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) return;
    // Newest first, like GitHub's own "latest" (which skips drafts and pre-releases).
    const releases: Release[] = await res.json();
    release.downloads = releases.reduce((sum, r) => sum + (setupExe(r)?.download_count ?? 0), 0);
    const latest = releases.find((r) => !r.draft && !r.prerelease && setupExe(r));
    const exe = latest && setupExe(latest);
    if (!latest || !exe) return;
    release.url = exe.browser_download_url;
    release.version = latest.tag_name.replace(/^v/, "");
    release.size = exe.size;
  } catch {
    // Offline or rate-limited: keep the releases page link.
  }
}

export function formatSize(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDownloads(count: number) {
  return `${count.toLocaleString("en-US")} ${count === 1 ? "download" : "downloads"}`;
}

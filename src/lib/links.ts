/** Project links: web addresses and Windows folders (ProjectLinks.svelte, LinkForm.svelte). */

/** A Windows path like "G:\My Drive\designs" or "\\server\share". */
export const isLocalPath = (url: string) => /^[a-z]:[\\/]|^\\\\/i.test(url.trim());

/**
 * The project's code repository among its links, for the header's repo button: the first GitHub link, else the
 * first web link to GitHub, GitLab or Bitbucket. null when there is none.
 */
export function repoLink<T extends { url: string; type: string }>(links: T[]): T | null {
  return (
    links.find((l) => l.type === "github") ??
    links.find((l) => /^(https?:\/\/)?([^/]+\.)?(github\.com|gitlab\.com|bitbucket\.org)(\/|$)/i.test(l.url.trim())) ??
    null
  );
}

/** "github.com/me/repo" → "https://github.com/me/repo", so the opener accepts it. Paths stay as they are. */
export function normalizeUrl(url: string): string {
  const trimmed = url.trim();
  if (isLocalPath(trimmed) || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/** Why the link can't be opened, or null when it's fine. */
export function linkError(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return "Add a web address or a folder path";
  if (isLocalPath(trimmed)) return null;
  try {
    const parsed = new URL(normalizeUrl(trimmed));
    if (/^https?:$/.test(parsed.protocol) && !parsed.hostname.includes(".") && parsed.hostname !== "localhost") {
      return "That doesn't look like a web address (e.g. github.com/you/repo)";
    }
    return null;
  } catch {
    return "That doesn't look like a web address (e.g. github.com/you/repo)";
  }
}

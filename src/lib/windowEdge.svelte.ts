/**
 * The border of the quick capture box and the Today widget. On Windows 11 the system draws it, so it follows the
 * rounded corners (src-tauri/src/frame_win.rs); it only needs the theme's color. Elsewhere the page draws its own.
 */
import { invoke } from "@tauri-apps/api/core";

/** `native`: Windows draws the border. Assumed until it says no, so the page's own doesn't flash. */
export const windowEdge = $state({ native: true });

/** Gives this window's border the theme's --line-strong. Call it at start and when the theme changes. */
export async function applyWindowEdge() {
  const color = getComputedStyle(document.documentElement).getPropertyValue("--line-strong").trim();
  try {
    windowEdge.native = await invoke<boolean>("set_window_edge", { color });
  } catch (e) {
    console.error("Window edge:", e);
    windowEdge.native = false;
  }
}

/**
 * Keyboard shortcuts. One window keydown listener (in +layout.svelte) calls handleGlobalKey:
 * it handles "g then a letter" navigation, "?", "j", "[" and Ctrl+Z itself, then passes other keys
 * to the page that is showing, which registers its own keys with useShortcuts(). "n" on a page
 * without its own "n" opens the New dialog (QuickAdd.svelte).
 *
 * When adding a shortcut, also add it to shortcutGroups() so the help dialog and the Settings page list it.
 * Task rows handle their own keys (j/k, x, e, t, s, Delete) in TaskRow.svelte.
 */
import { goto } from "$app/navigation";
import { onMount } from "svelte";
import { openQuickAdd } from "./quickadd.svelte";
import { quickCaptureKeys } from "./settings.svelte";
import { toggleSidebar } from "./sidebar.svelte";
import { undoLatest } from "./toast.svelte";

/** The shortcuts dialog, opened with "?" or from the sidebar. */
export const helpState = $state({ open: false });

// Open modals, newest last (Modal.svelte). Page shortcuts are off while one is open, and only
// the newest one reacts to Esc.
const modalStack: object[] = [];

/** Called by a modal when it opens. */
export function modalOpened() {
  const entry = {};
  modalStack.push(entry);
  return {
    isTop: () => modalStack.at(-1) === entry,
    close: () => {
      const i = modalStack.indexOf(entry);
      if (i >= 0) modalStack.splice(i, 1);
    },
  };
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * The key for a shortcut, or null when the press should be left alone: while typing, with
 * Ctrl/Alt/Meta held (browser and system shortcuts), on key repeat, or while a modal is open.
 */
export function plainKey(e: KeyboardEvent): string | null {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || modalStack.length > 0 || isTyping(e.target)) return null;
  return e.key;
}

type ShortcutMap = Record<string, () => void>;

// Most recently mounted page last; only the top one gets keys.
const pageShortcuts: ShortcutMap[] = [];

/** Registers a page's keys for as long as the page is mounted. Call it from component setup. */
export function useShortcuts(map: ShortcutMap) {
  onMount(() => {
    pageShortcuts.push(map);
    return () => {
      const i = pageShortcuts.lastIndexOf(map);
      if (i >= 0) pageShortcuts.splice(i, 1);
    };
  });
}

const GO_TO: Record<string, string> = {
  t: "/",
  i: "/inbox",
  p: "/projects",
  a: "/tasks",
  g: "/misc",
  k: "/categories",
  n: "/network",
  s: "/settings",
};

// "g" was pressed and is waiting for its second key.
let goPending = false;
let goTimer: ReturnType<typeof setTimeout> | undefined;

export function handleGlobalKey(e: KeyboardEvent) {
  if (e.defaultPrevented) return; // already handled, e.g. by a focused task row

  // Ctrl+Z outside text fields: undo the last delete (while its message is showing).
  const ctrlZ = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z";
  if (ctrlZ && !isTyping(e.target) && modalStack.length === 0) {
    if (undoLatest()) e.preventDefault();
    return;
  }

  const key = plainKey(e);
  if (key === null) return;

  if (goPending) {
    goPending = false;
    clearTimeout(goTimer);
    const path = GO_TO[key.toLowerCase()];
    if (path) {
      e.preventDefault();
      goto(path);
    }
    return;
  }

  if (key === "g") {
    goPending = true;
    goTimer = setTimeout(() => (goPending = false), 1500);
    e.preventDefault();
    return;
  }

  if (key === "?") {
    e.preventDefault();
    helpState.open = true;
    return;
  }

  if (key === "[") {
    e.preventDefault();
    toggleSidebar();
    return;
  }

  if (key === "j") {
    const first = document.querySelector<HTMLElement>("[data-task-row]");
    if (first) {
      e.preventDefault();
      first.focus();
    }
    return;
  }

  const action = pageShortcuts.at(-1)?.[key] ?? (key === "n" ? () => openQuickAdd() : undefined);
  if (action) {
    e.preventDefault();
    action();
  }
}

/** One shortcut for the help dialog. keys: alternatives, each a sequence of keys ("G", "T"). */
export interface ShortcutInfo {
  keys: string[][];
  label: string;
}

/** Every shortcut, by group. A function because the quick capture keys can be changed in Settings. */
export const shortcutGroups = (): { title: string; items: ShortcutInfo[] }[] => [
  {
    title: "Go to",
    items: [
      { keys: [["G", "T"]], label: "Today" },
      { keys: [["G", "I"]], label: "Inbox" },
      { keys: [["G", "P"]], label: "Projects" },
      { keys: [["G", "G"]], label: "General tasks" },
      { keys: [["G", "A"]], label: "All tasks" },
      { keys: [["G", "N"]], label: "Network" },
      { keys: [["G", "K"]], label: "Categories" },
      { keys: [["G", "S"]], label: "Settings" },
    ],
  },
  {
    title: "Anywhere",
    items: [
      { keys: [quickCaptureKeys().split("+")], label: "Quick capture to Inbox (even when the app is hidden)" },
      { keys: [["←"], ["→"]], label: "In quick capture or the New dialog: what to add (Inbox, Today, project task, General)" },
      { keys: [["↑"], ["↓"]], label: "In quick capture or the New dialog: previous / next project for the task" },
      { keys: [["Shift", "↑"], ["Shift", "↓"]], label: "In quick capture: previous / next milestone for the task" },
      { keys: [["?"]], label: "Show keyboard shortcuts" },
      { keys: [["N"]], label: "New: the page's own (task, project, person, note, inbox item), else the New dialog" },
      { keys: [["J"]], label: "Focus the first task" },
      { keys: [["Ctrl", "Z"]], label: "Undo the last delete (while its message shows)" },
      { keys: [["["]], label: "Collapse or expand the sidebar" },
    ],
  },
  {
    title: "Focused task",
    items: [
      { keys: [["J"], ["↓"]], label: "Next task" },
      { keys: [["K"], ["↑"]], label: "Previous task" },
      { keys: [["X"], ["Space"]], label: "Mark done / not done" },
      { keys: [["Enter"], ["E"]], label: "Edit" },
      { keys: [["T"]], label: "Add to / remove from Today" },
      { keys: [["S"]], label: "Move to the stash (project page, General tasks, All tasks)" },
      { keys: [["Delete"]], label: "Delete (Ctrl+Z brings it back)" },
    ],
  },
  {
    title: "Today",
    items: [{ keys: [["P"]], label: "Pick today's tasks" }],
  },
  {
    title: "Project page",
    items: [
      { keys: [["M"]], label: "New milestone" },
      { keys: [["E"]], label: "Edit project" },
      { keys: [["O"]], label: "Open the project folder" },
      { keys: [["V"]], label: "Open the project folder in VS Code" },
      { keys: [["C"]], label: "Open a terminal in the project folder" },
      { keys: [["R"]], label: "Open the project's repository (its GitHub link)" },
      { keys: [["1"], ["2"], ["3"], ["4"]], label: "Overview / Tasks / Milestones / Info" },
      { keys: [["B"]], label: "Switch tasks between list and board" },
    ],
  },
  {
    title: "Board card",
    items: [
      { keys: [["←"], ["→"]], label: "Move to the previous / next column" },
      { keys: [["Enter"]], label: "Edit" },
      { keys: [["S"]], label: "Move to the stash" },
      { keys: [["Delete"]], label: "Delete (Ctrl+Z brings it back)" },
    ],
  },
  {
    title: "Client page",
    items: [
      { keys: [["N"]], label: "New note" },
      { keys: [["E"]], label: "Edit client" },
    ],
  },
  {
    title: "Note card",
    items: [
      { keys: [["←"], ["→"]], label: "Move earlier / later (or drag it)" },
      { keys: [["Enter"]], label: "Open" },
      { keys: [["P"]], label: "Pin to the top / unpin" },
      { keys: [["Delete"]], label: "Delete (Ctrl+Z brings it back)" },
      { keys: [["Ctrl", "Enter"]], label: "In an open note: close it (it saves as you type)" },
    ],
  },
  {
    title: "Settings",
    items: [{ keys: [["/"]], label: "Search settings" }],
  },
  {
    title: "Forms",
    items: [
      { keys: [["Enter"]], label: "Save (in a one-line field)" },
      { keys: [["Ctrl", "Enter"]], label: "Save (also inside text areas)" },
      { keys: [["Esc"]], label: "Close" },
    ],
  },
];

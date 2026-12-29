/**
 * What AI apps changed (ai.ts), newest first, for Settings › AI access › Recent AI changes. Kept until the app closes.
 *
 * Undo puts old values back, so a late one could overwrite the user's own edits. Each change therefore remembers the
 * updated_at of the rows it touched, and is only undone while they still have it.
 */
import { goto } from "$app/navigation";
import { rowStamps, type RowRef, type RowStamps, type Undo } from "./db";
import { notifyInboxChanged } from "./inbox.svelte";
import { notifyDataChanged } from "./quickadd.svelte";
import { dismissToast, toast, toasts } from "./toast.svelte";

export interface AiChange {
  id: number;
  at: Date;
  message: string;
  undone: boolean;
}

interface NewChange {
  message: string;
  /** Every row the change made, edited or removed. */
  rows: RowRef[];
  /**
   * Rows that may have changed along with them: a task's milestone, which follows its tasks. The user editing one
   * doesn't stop this Undo, but an older change to it can still be undone after this one.
   */
  alongside?: RowRef[];
  /** rowStamps() of all these rows before the change; leave out the ones it made. */
  before?: RowStamps;
  undo: Undo;
  /** Another reason Undo isn't safe now, or null (a new project that has content by now). */
  blocked?: () => Promise<string | null>;
}

type Entry = AiChange & Required<Pick<NewChange, "rows" | "alongside" | "before" | "undo">> & Pick<NewChange, "blocked"> & { after: RowStamps };

const MAX_CHANGES = 50;
let entries = $state.raw<Entry[]>([]);
let nextId = 1;

/** The toast of the latest burst: a change made while it still shows joins it. */
let burst = { toastId: 0, count: 0 };

export const aiChanges = (): readonly AiChange[] => entries;

let queue: Promise<unknown> = Promise.resolve();

/** Runs AI requests and their Undos one at a time, so an Undo never lands in the middle of a request. */
export function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}

/** After a change by an AI app: reloads the open page, lists it, and shows a toast. */
export async function recordAiChange({ message, rows, alongside = [], before = {}, undo, blocked }: NewChange) {
  const after = await rowStamps([...rows, ...alongside]);
  const entry: Entry = { id: nextId++, at: new Date(), message, undone: false, rows, alongside, before, after, undo, blocked };
  entries = [entry, ...entries].slice(0, MAX_CHANGES);
  await reload(rows);

  if (toasts.some((t) => t.id === burst.toastId)) {
    dismissToast(burst.toastId);
    burst.count++;
    burst.toastId = toast.info(`AI made ${burst.count} changes`, {
      detail: `Latest: ${message}`,
      action: { label: "Review", run: () => goto("/settings?section=ai#ai-changes") },
    });
  } else {
    burst = { toastId: toast.undo(message, () => undoAiChange(entry.id)), count: 1 };
  }
}

/** Undoes one change, or says why it can't be undone any more. */
export function undoAiChange(id: number): Promise<void> {
  return inTurn(async () => {
    const entry = entries.find((e) => e.id === id);
    if (!entry || entry.undone) return;
    const all = [...entry.rows, ...entry.alongside];
    const now = await rowStamps(all);
    const untouched = (key: string) => now[key] === entry.after[key];
    const reason = entry.rows.some((row) => !untouched(`${row.table}:${row.id}`))
      ? "It was changed or deleted since then. Undo the newer AI changes first, or change it by hand."
      : ((await entry.blocked?.()) ?? null);
    if (reason) {
      toast.info("Can't undo that any more", { detail: reason, duration: 8000 });
      return;
    }

    await entry.undo();
    const restored = await rowStamps(all);
    entries = entries.map((e) => {
      if (e.id === id) return { ...e, undone: true };
      // Undoing counts as an edit too. An older change that left a row as it is again can still be undone.
      const after = { ...e.after };
      for (const key of Object.keys(after)) {
        if (key in entry.before && untouched(key) && after[key] === entry.before[key]) after[key] = restored[key];
      }
      return { ...e, after };
    });
    await reload(entry.rows);
  });
}

async function reload(rows: RowRef[]) {
  notifyDataChanged();
  if (rows.some((row) => row.table === "inbox_items")) await notifyInboxChanged();
}

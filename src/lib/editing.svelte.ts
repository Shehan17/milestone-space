/**
 * Which rows are open in an edit form. A form saves every field as it was when it opened, so a change by an AI app in
 * the meantime would be lost: ai.ts refuses to touch these rows until the form closes.
 */
import type { RowRef } from "./db";

const open = new Set<RowRef>();

/** Returns the function to call when the form closes. */
export function startEditing(row: RowRef): () => void {
  open.add(row);
  return () => void open.delete(row);
}

/** Call from component setup; `row` gives what the form is editing now, or null (closed, or something new). */
export function useEditing(row: () => RowRef | null) {
  $effect(() => {
    const editing = row();
    if (editing) return startEditing(editing);
  });
}

export const beingEdited = ({ table, id }: RowRef) => [...open].some((row) => row.table === table && row.id === id);

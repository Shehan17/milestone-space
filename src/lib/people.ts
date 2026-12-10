/**
 * The people on tasks (Network): the delete warning, and @names typed in quick capture and the New dialog
 * ("UI design @Kasun @Nimal"). A name that isn't in the Network yet comes back with client_id null, and
 * addTask adds it as a Team member (resolveMentions in db.ts).
 */
import type { Client, TaskMention } from "./types";

type Person = Pick<Client, "id" | "name" | "email" | "phone">;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What deleting a person also does, for the confirm dialog. */
export function personDeleteWarning(person: Pick<Client, "project_count" | "task_count">): string {
  if (person.project_count > 0)
    return `This also deletes their ${plural(person.project_count, "project")} with all milestones and tasks, and their notes.`;
  if (person.task_count > 0) return `Their notes are deleted, and their name is taken off ${plural(person.task_count, "task")}.`;
  return "Their notes are deleted too.";
}

/** A person as one of a task's people. */
export function mentionOf(person: Person): TaskMention {
  return { client_id: person.id, name: person.name, contact: person.email || person.phone };
}

/** Characters that end a new @name (a known person's name may contain spaces). */
const NAME_CHARS = /^[^\s@,;:!?()]+/;

/** True when the @ at `at` starts a tag: at the start or after a space, so an email address isn't one. */
const startsTag = (text: string, at: number) => text[at] === "@" && (at === 0 || /\s/.test(text[at - 1]));

/** The person whose name `rest` starts with, as a whole word (the longest one wins), or undefined. */
function personAtStart(rest: string, people: Person[]): Person | undefined {
  const lower = rest.toLowerCase();
  let best: Person | undefined;
  for (const p of people) {
    const name = p.name.trim().toLowerCase();
    if (!name || !lower.startsWith(name)) continue;
    if (rest.length > name.length && !/[\s,;:!?.()]/.test(rest[name.length])) continue;
    if (!best || name.length > best.name.trim().length) best = p;
  }
  return best;
}

/** People for a partly typed @name: names starting with it first, then names containing it. */
export function tagMatches(query: string, people: Person[], limit = 5): Person[] {
  const q = query.trim().toLowerCase();
  if (!q) return people.slice(0, limit);
  const starts = people.filter((p) => p.name.toLowerCase().startsWith(q));
  const contains = people.filter((p) => !starts.includes(p) && p.name.toLowerCase().includes(q));
  return [...starts, ...contains].slice(0, limit);
}

/**
 * The @name the caret is in ("Call @Ka|"), or null. It may have spaces while it's still the start of a
 * known name ("@Kasun Pe|"); otherwise it ends at the first space.
 */
export function tagAt(text: string, caret: number, people: Person[]): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  for (let at = before.lastIndexOf("@"); at >= 0; at = at > 0 ? before.lastIndexOf("@", at - 1) : -1) {
    if (!startsTag(text, at)) continue;
    const query = before.slice(at + 1);
    if (!/\s/.test(query)) return { start: at, query };
    const lower = query.toLowerCase();
    return people.some((p) => p.name.toLowerCase().startsWith(lower)) ? { start: at, query } : null;
  }
  return null;
}

/** What Tab would do in a field: the people the @name could be, or a new name. null outside a tag. */
export function tagHint(text: string, caret: number, people: Person[]): { query: string; matches: Person[] } | null {
  const tag = tagAt(text, caret, people);
  if (!tag) return null;
  return { query: tag.query, matches: tagMatches(tag.query, people) };
}

/**
 * Tab in a text field: completes the @name at the caret to a person's full name. Pressed again right away,
 * it moves on to the next match. Make one per field.
 */
export function tagCompleter() {
  let last: { text: string; start: number; end: number; query: string; index: number } | null = null;

  return {
    /** The new text and caret, or null when the caret isn't in an @name that matches someone. */
    complete(text: string, caret: number, people: Person[]): { text: string; caret: number } | null {
      let start: number;
      let end: number;
      let query: string;
      let index = 0;
      if (last && last.text === text && last.end === caret) {
        ({ start, end, query } = last);
        index = last.index + 1;
      } else {
        const tag = tagAt(text, caret, people);
        if (!tag) return null;
        start = tag.start;
        query = tag.query;
        end = caret + (text.slice(caret).match(NAME_CHARS)?.[0].length ?? 0);
      }
      const matches = tagMatches(query, people);
      if (matches.length === 0) return null;
      const name = matches[index % matches.length].name.trim();
      const after = text.slice(end).replace(/^ /, "");
      const next = `${text.slice(0, start)}@${name} ${after}`;
      const nextCaret = start + name.length + 2;
      last = { text: next, start, end: nextCaret, query, index };
      return { text: next, caret: nextCaret };
    },
  };
}

/**
 * Takes the @names out of a task title: each one becomes one of the task's people (someone in the Network, or a
 * new name with client_id null). Names at the end are removed ("UI design @Kasun @Nimal" → "UI design"); a name
 * inside the sentence stays as a word ("Call @Kasun about the logo" → "Call Kasun about the logo").
 */
export function extractTags(text: string, people: Person[]): { title: string; mentions: TaskMention[] } {
  const tags: { start: number; end: number; word: string; mention: TaskMention }[] = [];
  for (let at = text.indexOf("@"); at >= 0; at = text.indexOf("@", at + 1)) {
    if (!startsTag(text, at)) continue;
    const rest = text.slice(at + 1);
    const person = personAtStart(rest, people);
    if (person) {
      const end = at + 1 + person.name.trim().length;
      tags.push({ start: at, end, word: person.name.trim(), mention: mentionOf(person) });
      at = end - 1;
      continue;
    }
    const word = rest.match(NAME_CHARS)?.[0].replace(/[.]+$/, "");
    if (!word) continue;
    tags.push({ start: at, end: at + 1 + word.length, word, mention: { client_id: null, name: word, contact: "" } });
  }

  // Tags with only spaces (or other tags) after them are at the end.
  let trailingFrom = tags.length;
  for (let i = tags.length - 1; i >= 0; i--) {
    const nextStart = i + 1 < tags.length ? tags[i + 1].start : text.length;
    if (text.slice(tags[i].end, nextStart).trim() !== "") break;
    trailingFrom = i;
  }

  let title = "";
  let from = 0;
  tags.forEach((tag, i) => {
    title += text.slice(from, tag.start) + (i >= trailingFrom ? "" : tag.word);
    from = tag.end;
  });
  title = (title + text.slice(from)).replace(/\s+/g, " ").trim();

  const mentions: TaskMention[] = [];
  for (const { mention } of tags) {
    const same = mentions.some((m) =>
      mention.client_id !== null ? m.client_id === mention.client_id : m.client_id === null && m.name.toLowerCase() === mention.name.toLowerCase()
    );
    if (!same) mentions.push(mention);
  }
  return { title, mentions };
}

/**
 * The distinct people on a list of tasks, most tasks first (then by name): the project page's "People".
 */
export function peopleOnTasks(tasks: { mentions: TaskMention[] }[]): TaskMention[] {
  const counts = new Map<number, { mention: TaskMention; n: number }>();
  for (const t of tasks) {
    for (const m of t.mentions) {
      if (m.client_id === null) continue;
      const seen = counts.get(m.client_id);
      if (seen) seen.n++;
      else counts.set(m.client_id, { mention: m, n: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.mention.name.localeCompare(b.mention.name)).map((c) => c.mention);
}

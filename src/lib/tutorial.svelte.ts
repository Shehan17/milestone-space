/**
 * The tutorial: a short tour of the app for someone opening it for the first time (Tutorial.svelte, in
 * +layout.svelte). It explains; the Getting started list on Today is where the first steps are done.
 * It opens by itself once, only while the app is still empty, and again from Settings › About.
 */
import { getClients, getInboxItems, getProjects, getTasks } from "./db";
import { MISC_PAGE } from "./types";

export interface TutorialStep {
  title: string;
  text: string;
  /** The page shown behind the step. */
  href?: string;
  /** The `data-tour` name of what the step points at. Without one (or when it's hidden) the step is centered. */
  target?: string;
  /** A line with keys: quick capture's, or the ones given here. */
  keys?: "quick-capture" | string[];
  keysText?: string;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: "Welcome to MilestoneSpace",
    text: "Your projects, tasks and deadlines in one place, saved on this computer. Here's a one-minute look around.",
    href: "/",
  },
  {
    title: "Start with a project",
    text: "A project is anything you're working on: a job, a course, an idea. Open one to add its tasks, milestones and notes.",
    href: "/projects",
    target: "/projects",
  },
  {
    title: "Plan your day",
    text: "On Today, pick the tasks you want to do from all your projects, then tick them off as you go.",
    href: "/",
    target: "plan",
    keys: ["P"],
    keysText: "opens the picker on Today.",
  },
  {
    title: "Catch ideas in the Inbox",
    text: "Write a thought down now and sort it later. Quick capture works from any app, as long as MilestoneSpace is running.",
    href: "/inbox",
    target: "/inbox",
    keys: "quick-capture",
    keysText: "opens quick capture.",
  },
  {
    title: "Small jobs need no project",
    text: `Paying a bill or calling someone back goes in ${MISC_PAGE}. You can plan these for today too.`,
    href: "/misc",
    target: "/misc",
  },
  {
    title: "Add anything from here",
    text: "New adds a task, an idea or a project without leaving the page you're on.",
    href: "/",
    target: "new",
    keys: ["?"],
    keysText: "lists every keyboard shortcut.",
  },
  {
    title: "You're ready",
    text: "Create your first project, or look around on your own. You can see this tutorial again from Settings › About.",
    href: "/",
  },
];

/** `replay`: opened from Settings, so it doesn't end with "create your first project". */
export const tutorial = $state({ open: false, step: 0, replay: false });

const SEEN_KEY = "milestonespace.tutorialSeen";

function hasSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true; // It couldn't be remembered, so it would open on every start.
  }
}

function rememberSeen() {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // See hasSeen().
  }
}

export function openTutorial(replay = true) {
  tutorial.step = 0;
  tutorial.replay = replay;
  tutorial.open = true;
}

/** Finished or skipped: either way it doesn't open by itself again. */
export function closeTutorial() {
  tutorial.open = false;
  rememberSeen();
}

/** At startup. Someone updating from a version without the tutorial already has data, and never sees it. */
export async function startTutorialIfNew() {
  if (hasSeen()) return;
  const lists = await Promise.all([getProjects(), getTasks(), getClients(), getInboxItems()]);
  if (lists.some((list) => list.length > 0)) rememberSeen();
  else openTutorial(false);
}

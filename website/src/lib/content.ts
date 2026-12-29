// The home page's copy. Sections render these lists, so adding a feature, a tour tab or a question is
// one more entry here. Icon names are the keys in components/Icon.svelte.
import type { IconName } from "./components/Icon.svelte";

/** The short facts under the hero's buttons. */
export const facts = ["Free", "Open source", "Fast and light", "No account", "Works offline"];

export type Feature = { icon: IconName; title: string; text: string };

/** What any project manager should have. */
export const basics: Feature[] = [
  { icon: "folder", title: "Projects", text: "Status, progress, color and deadline, sorted into your own categories." },
  { icon: "board", title: "List or Kanban board", text: "Drag tasks across To do, In progress and Done." },
  { icon: "flag", title: "Milestones", text: "Split a project into steps and see them on a timeline." },
  { icon: "bell", title: "Reminders", text: "Windows notifications before deadlines, with quiet hours." },
  { icon: "note", title: "Notes and links", text: "Markdown cards with checklists, next to the work they're about." },
  { icon: "users", title: "People", text: "Keep clients and teammates, and see which tasks they're on." },
  { icon: "keyboard", title: "Shortcuts and Undo", text: "Press ? for every shortcut, Ctrl+Z after a delete." },
  { icon: "palette", title: "Themes", text: "Six color themes, light and dark, and your own accent color." },
];

/** Part of a screenshot, in the image's own pixels. Check these after retaking a screenshot. */
export type Region = { x: number; y: number; width: number; height: number };

/** The parts of the screenshots shown close up under "What makes it different". */
export const closeUps: Record<"today" | "capture" | "widget", Region> = {
  today: { x: 440, y: 208, width: 919, height: 474 },
  capture: { x: 0, y: 0, width: 590, height: 193 },
  widget: { x: 330, y: 0, width: 630, height: 540 },
};

/** The table in the AI access block: what's on when AI access is first turned on (the app's aiPermissions.ts). */
export const aiPermissions: { label: string; see: boolean | "always"; change: boolean; remove: boolean }[] = [
  { label: "Projects and milestones", see: "always", change: true, remove: false },
  { label: "Tasks", see: "always", change: true, remove: false },
  { label: "Inbox ideas", see: true, change: true, remove: false },
  { label: "Project notes", see: false, change: false, remove: false },
  { label: "Project links", see: false, change: false, remove: false },
];

/** The big figures in the "Fast and light" block. Check them against a new release's installer and install folder. */
export const sizes: { value: string; label: string }[] = [
  { value: "3 MB", label: "to download" },
  { value: "9 MB", label: "once installed" },
];

export const dataFacts: Feature[] = [
  { icon: "database", title: "One file", text: "Everything is in a single SQLite database on your PC." },
  { icon: "shield", title: "Automatic backups", text: "Saved to a folder you choose. Restore one in a few clicks." },
  { icon: "download", title: "Yours to take", text: "Export to JSON or CSV whenever you like." },
];

export type TourStop = {
  tab: string;
  title: string;
  text: string;
  /** File name in docs/screenshots without the extension. A stop without its file yet isn't shown. */
  screenshot: string;
  alt: string;
};

export const tour: TourStop[] = [
  {
    tab: "Project",
    title: "Know where a project stands",
    text: "Progress, the next milestone, the deadline and what to do next, on one page.",
    screenshot: "project-overview",
    alt: "A project's overview with its progress, next milestone, deadline and next tasks",
  },
  {
    tab: "Board",
    title: "Move work along",
    text: "Drag tasks between columns, or switch to a list. Park the ones you're not ready for in the Stash.",
    screenshot: "board",
    alt: "A project's tasks on a Kanban board with To do, In progress and Done columns",
  },
  {
    tab: "Milestones",
    title: "See the road ahead",
    text: "Each milestone shows its tasks and when it's due, and completes itself when they're all done.",
    screenshot: "milestones",
    alt: "A project's milestones on a timeline",
  },
  {
    tab: "Notes",
    title: "Keep the details with the work",
    text: "Note cards with checklists and colors, links, and details like a rate that copy in one click.",
    screenshot: "notes",
    alt: "Note cards on a project's Notes and links tab",
  },
  {
    tab: "Network",
    title: "Remember who it's for",
    text: "Each person has a page with their projects, their tasks and your notes about them.",
    screenshot: "client",
    alt: "A client's page with their project and notes",
  },
  {
    tab: "AI access",
    title: "Decide what AI apps can do",
    text: "One switch each for seeing, changing and deleting. You can turn it all off at any time.",
    screenshot: "ai-access",
    alt: "The AI access settings with a table of permission switches",
  },
];

/** Team tools next to MilestoneSpace. `team` / `ours`: a short answer, or yes / no. */
export const comparison: { label: string; team: string | boolean; ours: string | boolean }[] = [
  { label: "Projects, boards and milestones", team: true, ours: true },
  { label: "Works without internet", team: "Often limited", ours: true },
  { label: "Account needed", team: "Usually", ours: "No" },
  { label: "Price", team: "Often per person, per month", ours: "Free" },
  { label: "Where your data lives", team: "Their servers", ours: "Your PC" },
  { label: "Sharing and live teamwork", team: true, ours: false },
  { label: "Phone and web apps", team: true, ours: false },
  { label: "Runs on", team: "Most devices", ours: "Windows 10 and 11" },
];

export const questions: { question: string; answer: string }[] = [
  {
    question: "Is it really free?",
    answer:
      "Yes. You get every feature, with no trial and no ads. It's free software under the GNU GPL v3, so anyone can " +
      "read, change and share the code.",
  },
  {
    question: "Why does Windows warn me when I install it?",
    answer:
      "The installer isn't signed with a paid certificate, so Windows SmartScreen may say it doesn't recognize the " +
      "app. Choose More info, then Run anyway. Only do that for a file you downloaded from this site or its GitHub page.",
  },
  {
    question: "Does it ever use the internet?",
    answer:
      "Only for small things: it asks GitHub once a day if there's a new version (you can turn that off), and it sends " +
      "feedback when you press Send. There are no analytics in the app.",
  },
  {
    question: "What can an AI app see?",
    answer:
      "Nothing until you turn AI access on. Then it can read your projects, milestones and tasks, plus the Inbox, notes " +
      "and links if their switches are on. What it reads goes to the company behind that AI. Your contacts, notes about " +
      "people, project details and folder paths are never shared, but a name you typed into a task or project is part of its text.",
  },
  {
    question: "How do I move to a new PC?",
    answer:
      "Make a backup in Settings, copy that file to the new PC, install MilestoneSpace there and restore it.",
  },
  {
    question: "Can I use it with my team?",
    answer:
      "It's made for one person. You can note which teammate a task is with, but they can't sign in or see your " +
      "projects. For shared boards, a team tool is the better choice.",
  },
];

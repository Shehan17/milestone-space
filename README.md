<p align="center">
  <img src="MilestonespaceIcon.png" alt="MilestoneSpace icon" width="96" />
</p>

<h1 align="center">MilestoneSpace</h1>

<p align="center">A personal desktop workspace for tracking projects, milestones, tasks and deadlines.<br />
Offline, private, and made for freelancers who juggle client work, side projects and study.</p>

<p align="center">
  <a href="https://shehan17.github.io/milestone-space/"><strong>Website</strong></a> ·
  <a href="https://github.com/Shehan17/milestone-space/releases/latest"><strong>Download for Windows</strong></a>
</p>

<p align="center">
  <img src="docs/screenshots/today.png" alt="The Today page: today's plan, what needs attention, pinned projects and what's coming up" />
</p>

## Why MilestoneSpace

**It works offline.** There is no account, no server, no subscription and no sync. Everything
lives in one SQLite file on your own computer, so the app opens instantly, works on a train or during a
power-cut-and-hotspot afternoon, and your data stays on your machine unless you choose to connect an AI app
(off by default, see [Privacy](#privacy)). Automatic backups (and a one-click restore) keep that file safe.

**It's built for freelancers.** A typical week mixes a couple of client jobs, a finished project waiting
for a testimonial, your own app, a side game and a university module. MilestoneSpace keeps all of them
in one place without turning into a team tool:

- **Clients and their projects**: each client has a page with its projects and notes ("prefers WhatsApp,
  calls before noon").
- **Everything about a job in one project**: milestones and deadlines, tasks on a list or a Kanban board,
  links to the repo, Figma, Drive or the store page, and details like your rate, the fixed price and what's
  been paid, the package name or a staging login, one click to copy.
- **A plan for today**: pick tasks from every project each morning and work down one list. Overdue and
  due-soon work is flagged for you, and Windows reminders nudge you before deadlines.
- **Capture without switching**: a client calls mid-task? Press a global shortcut, type it, press Enter.
  It waits in the Inbox (or goes straight to a project or today's list).
- **Always within reach**: the app sits in the tray, starts with Windows, and a small Today widget keeps
  your plan on the desktop.

## Tour

### Today
The start page. Tasks you picked for today from all your projects, what needs attention (overdue and due
soon), quick stats, pinned projects and what's coming up this week. Press **P** to pick today's tasks.

### Projects
Personal, study and freelance projects, each with a color, status, progress and deadline. Pin the ones you're
focused on; completed projects can move to an archive.

![Projects page](docs/screenshots/projects.png)

### A project
The **Overview** shows progress, the next milestone, the deadline and the nearest tasks.

![Project overview](docs/screenshots/project-overview.png)

**Tasks** can be a list or a **Kanban board** (To do / In progress / Done) with drag and drop, filtered by
milestone. Tasks you're not ready for can go to the project's **Stash**, out of every list until you need them.

![Kanban board](docs/screenshots/board.png)

**Milestones** show as a timeline; expand one to see its tasks.

![Milestones](docs/screenshots/milestones.png)

**Notes & links**: Keep-style note cards in markdown (checklists, pinning, colors, drag to reorder), links
that open in your browser or Explorer, and label/value details with one-click copy.

![Notes and links](docs/screenshots/notes.png)

### All tasks
Every task across all projects, grouped by project and filterable by status, priority and project.

![All tasks](docs/screenshots/all-tasks.png)

### Inbox and quick capture
Ideas land in the Inbox and become tasks later. **Ctrl+Shift+Space** opens quick capture from any app, even
with MilestoneSpace hidden; ←/→ send it to Today, a project or General tasks instead, ↑/↓ pick the project.

![Inbox](docs/screenshots/inbox.png)

![Quick capture](docs/screenshots/quick-capture.png)

### New
The sidebar's **New** button (or **N**) adds a task for today, a project task, an Inbox idea, a general task or
a whole project in one line.

![New dialog](docs/screenshots/new-dialog.png)

### General tasks
To-dos that don't need a project ("cancel a subscription", "pay the internet bill"): just a title, a priority and
done. They can be planned for today too.

![General tasks](docs/screenshots/misc.png)

### Network
The people you deal with: clients, your team and others. A person's page shows the tasks they're on, their projects
if they're a client, and notes.

![Client page](docs/screenshots/client.png)

### Today widget
Today's plan in a small window on your desktop. Check tasks off, add one for today, or click a task to open
it in the app. It stays on the desktop, even through Win+D.

![The Today widget on the Windows desktop](docs/screenshots/widget-desktop.jpg)

### AI access
Off until you turn it on. Then an AI app that supports MCP can plan projects, add tasks and sort your Inbox, with a
switch for each thing it may see, change or delete.

![AI access permissions](docs/screenshots/ai-access.png)

### Settings
Six color themes (Aurora, Midnight, Deep Ocean, Dusk, Daylight, Sand) and an accent color, text size and spacing,
date and time formats, reminders and quiet hours, the default project category, the quick capture shortcut,
backups and more.

![Settings](docs/screenshots/settings.png)

## Features

- **Today**: plan the day from all projects; needs attention, stats, pinned projects, coming up, and a
  Getting started checklist.
- **Projects** with editable categories (Personal, Study, Freelance and your own), color, status, deadline
  and pinning; completed projects can be archived.
- **Categories**: add, rename, reorder and delete them; deleting one moves its projects to a category you
  pick (with Undo).
- **Project page** tabs: Overview, Tasks (list or Kanban board, Stash), Milestones (timeline), Notes & links.
- **Tasks** with priorities, due dates and milestones; friendly deadlines (overdue in red, due within
  3 days in orange).
- **Note cards** for projects and people: markdown, clickable checklists, colors, pinning, reorder by drag.
- **Links and details** per project; open a project's local folder in Explorer or VS Code.
- **Inbox** and **quick capture** from anywhere with a global shortcut.
- **General tasks** for to-dos that don't need a project.
- **All tasks** with filters, and a **Network** of clients, team members and others, each with their own page.
- **Today widget** on the desktop.
- **Reminders**: Windows notifications for deadlines, a daily summary, quiet hours.
- **Backups**: automatic backups to a folder you choose, manual backup and restore.
- **AI access** (from 0.4, optional): let ChatGPT, Claude or another MCP app on your computer list, add and edit your
  projects, milestones and tasks, and sort your Inbox. A switch for each thing it may see, change or delete; notes, links
  and deleting are off until you turn them on. Recent AI changes are listed in Settings, with Undo until you quit.
- **Themes**: 6 color themes plus an accent color.
- **Keyboard first**: shortcuts everywhere (press **?**), and Undo (Ctrl+Z) after deleting a task, note or link.
- Runs in the tray and can start with Windows.

## Privacy

Your projects, tasks, clients and notes are stored only on your computer. The app has no account, no analytics and no
server of its own. It goes online for three things:

- **Update check**: once a day it asks GitHub for the latest version. Nothing about you or your data is sent, and you
  can turn it off in Settings › About.
- **Feedback**: only when you press Send. Your message, the app version, the error text if you're reporting an
  error, and your email if you add it go to the developer through Web3Forms.
- **Links you open** go to your browser.

**AI access** is off until you turn it on in Settings › AI access. MilestoneSpace still sends nothing itself, but
what a connected AI app reads goes to the company behind that AI: project names, descriptions, categories and deadlines,
milestones and tasks, plus Inbox ideas, project notes and project links if their switches are on (notes and links start off).
Your Network (names, emails, phone numbers), who is on a task, notes about people, project details and folders are never
given to it. A client's name that you typed into a project, milestone, task, idea, note or link is part of that text, so
the AI app will see it.

## Tech stack

- [Tauri 2](https://tauri.app/) (Rust) for the desktop shell
- [SvelteKit](https://svelte.dev/) with Svelte 5 runes and TypeScript, as a static single-page app
- [Tailwind CSS v4](https://tailwindcss.com/)
- SQLite through [tauri-plugin-sql](https://v2.tauri.app/plugin/sql/), with versioned migrations
- [marked](https://marked.js.org/) and [DOMPurify](https://github.com/cure53/DOMPurify) for notes

## Getting started

Prerequisites: [Node.js](https://nodejs.org/) 24+ (the sample data script uses the built-in `node:sqlite`),
[Rust](https://www.rust-lang.org/tools/install), and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform.

```bash
npm install
npm run tauri dev     # run the app in development
npm run tauri build   # build an installer
```

Other scripts:

```bash
npm run seed:dev              # add the sample projects from the screenshots to the dev database
npm run seed:dev -- --reset   # empty the dev database first
npm run check                 # type-check and lint the Svelte code
npm run build                 # build the frontend only
```

## Data

The database is created on first launch at `%APPDATA%\com.shehan.milestonespace\tracker.db` on Windows
(the folder comes from the app `identifier` in `src-tauri/tauri.conf.json`). The development build uses
`tracker-dev.db` in the same folder, so trying things out never touches your real data. Schema changes are
applied automatically by the migrations in `src/lib/migrations.ts`. Backups go to the `backups` folder next
to the database unless you pick another one in Settings → Data and backup.

## Project structure

```
src/
  lib/
    db.ts            all SQL queries (typed functions per table)
    migrations.ts    schema migrations, tracked with PRAGMA user_version
    types.ts         shared types
    theme.ts         color themes
    components/      reusable UI components
  routes/            pages: Today, inbox, projects, tasks, misc, categories, network, settings,
                     plus the quick capture and widget windows
src-tauri/           Tauri (Rust) app, config and icons
scripts/seed-dev.mjs sample data for the dev database
docs/screenshots/    the screenshots in this README
```

## License

Copyright (C) 2026 Shehan

MilestoneSpace is free software: you can redistribute it and/or modify it under the terms of the
GNU General Public License as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version. It comes with no warranty. See [LICENSE](LICENSE).

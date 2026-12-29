// Site-wide settings: name, links and the header navigation. Add a page by creating
// src/routes/<name>/+page.svelte and, if it belongs in the header, an entry in `nav`.

export const site = {
  name: "MilestoneSpace",
  tagline: "The project manager that's just for you.",
  description:
    "A fast, free and open source project management app for freelancers, students and solo makers. " +
    "Projects, Kanban boards, milestones and a plan for today. A 3 MB download that works offline. For Windows.",
  url: "https://shehan17.github.io/milestone-space/",
  video: { id: "PBXLgqCujdg", title: "Your Sticky Notes Are Not a System. Try This Free App" },
  repo: "https://github.com/Shehan17/milestone-space",
  // Installers are published as GitHub Releases. The download buttons look up the latest
  // release's setup .exe in `releasesApi` (release.svelte.ts), which also gives the download
  // count; `download` is the fallback.
  download: "https://github.com/Shehan17/milestone-space/releases/latest",
  releasesApi: "https://api.github.com/repos/Shehan17/milestone-space/releases?per_page=100",
  // GoatCounter site code (https://<code>.goatcounter.com): visits and download clicks, no cookies.
  // Only loaded in production builds; "" turns it off.
  goatcounter: "milestonespace",
  platform: "Windows 10 and 11",
  author: "Shehan",
  license: { name: "GNU GPL v3", url: "https://github.com/Shehan17/milestone-space/blob/main/LICENSE" },
};

// `href` starting with "#" is a section on the home page.
export const nav: { label: string; href: string }[] = [
  { label: "Features", href: "#features" },
  { label: "What's different", href: "#different" },
  { label: "Look inside", href: "#tour" },
  { label: "Questions", href: "#questions" },
];

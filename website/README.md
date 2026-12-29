# MilestoneSpace website

The app's landing page: a static site built with SvelteKit (every page prerendered), Tailwind CSS v4 and the
app's Aurora colors and Onest font. It's a separate project with its own `package.json`; the app's build
and checks don't include it.

```bash
cd website
npm install
npm run dev       # http://localhost:5173
npm run build     # static files in website/build
npm run preview   # serve the build
npm run check     # type-check
```

## Where things are

```
src/lib/site.ts          name, description, GitHub and download links, the YouTube video, header navigation
src/lib/content.ts       the home page copy: features, tour tabs, comparison, questions, close-up regions
src/lib/assets.ts        screenshots (from ../docs/screenshots) and the app icon (from ../src-tauri/icons)
src/lib/components/      Header, Footer, Section, Screenshot, CloseUp (part of a screenshot), VideoPlayer,
                         TourTabs, AiPermissions (a drawing of the app's table), Faq, Icon (inline Lucide icons)
src/routes/+page.svelte  the home page
src/app.css              color tokens and shared classes (.btn, .card, .section-title, .block-title...)
static/social.png        the picture shown when the site is shared (1200 × 630)
```

- **Add a feature, question or tour tab**: one more entry in `content.ts`. A tour tab names a screenshot in
  `docs/screenshots` (file name without the extension), so it's the same image as in the app's README. A tab
  whose screenshot doesn't exist isn't shown.
- **Retake a screenshot**: keep the file name and size, and start the dev app without its DEV badge (PowerShell):
  `$env:VITE_HIDE_DEV_BADGE = 1; npm run tauri dev`. Then check `closeUps` in `content.ts`: it says which part of the
  Today, quick capture and widget screenshots is shown close up.
- **Change the video**: its id and title in `site.ts`, and its picture in `src/lib/video-thumbnail.jpg` (our own copy:
  nothing loads from YouTube until someone presses play).
- **Add a page**: create `src/routes/<name>/+page.svelte` (it gets the header and footer from
  `+layout.svelte`) and add it to `nav` in `site.ts` if it belongs in the header.
- **Add an icon**: copy it from [Lucide](https://lucide.dev) into `Icon.svelte`.

## Deploying

The site is on GitHub Pages at https://shehan17.github.io/milestone-space/. The workflow
`.github/workflows/website.yml` checks, builds and publishes it on every push to `main` that changes
`website/`, `docs/screenshots/` or `src-tauri/icons/` (app-only commits don't deploy). It can also be run by
hand from the Actions tab. One-time setup: Settings → Pages → Source: **GitHub Actions**.

The site is served from `/milestone-space`, so the workflow builds with `BASE_PATH=/milestone-space`.
To try a build like that locally: `BASE_PATH=/milestone-space npm run build`.

<script lang="ts">
  import { appIcon } from "$lib/assets";
  import { basics, closeUps, comparison, dataFacts, facts, sizes } from "$lib/content";
  import { onMount } from "svelte";
  import { formatDownloads, formatSize, loadLatestRelease, release } from "$lib/release.svelte";
  import { site } from "$lib/site";
  import AiPermissions from "$lib/components/AiPermissions.svelte";
  import CloseUp from "$lib/components/CloseUp.svelte";
  import Faq from "$lib/components/Faq.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import Screenshot from "$lib/components/Screenshot.svelte";
  import Section from "$lib/components/Section.svelte";
  import TourTabs from "$lib/components/TourTabs.svelte";
  import VideoPlayer from "$lib/components/VideoPlayer.svelte";

  const pageTitle = `${site.name}: free, open source project manager for one person`;

  onMount(loadLatestRelease);
</script>

<svelte:head>
  <title>{pageTitle}</title>
  <meta name="description" content={site.description} />
  <meta property="og:type" content="website" />
  <meta property="og:title" content={pageTitle} />
  <meta property="og:description" content={site.description} />
  <meta property="og:url" content={site.url} />
  <meta property="og:image" content="{site.url}social.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="canonical" href={site.url} />
  <meta name="google-site-verification" content="NN_CZeCzwCnH5xuGZltOs81yu0hO2MacY97iaIx3cXs" />
</svelte:head>

{#snippet answer(value: string | boolean)}
  {#if typeof value === "string"}
    {value}
  {:else}
    <span class={["inline-flex align-middle", value ? "text-accent-text" : "text-faint"]}>
      <Icon name={value ? "check" : "minus"} />
      <span class="sr-only">{value ? "Yes" : "No"}</span>
    </span>
  {/if}
{/snippet}

<!-- Hero -->
<section class="glow">
  <div class="container-page grid gap-8 pt-14 pb-12 sm:pt-20 lg:grid-cols-12 lg:items-end lg:gap-12">
    <h1 class="text-[2.75rem] leading-[1.04] font-semibold tracking-tight text-balance text-strong sm:text-7xl lg:col-span-7">
      The project manager that’s just for you
    </h1>
    <div class="lg:col-span-5">
      <p class="text-lg text-muted sm:text-xl">
        Projects, tasks and deadlines in one fast, lightweight Windows app, made for freelancers, students and solo
        makers instead of teams.
      </p>
      <div class="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <a href={release.url} class="btn btn-primary btn-lg" data-goatcounter-click="download-top">
          <Icon name="download" />
          Download for Windows
        </a>
        <a href="#video" class="btn btn-secondary btn-lg">
          <Icon name="play" size={16} />
          Watch the video
        </a>
      </div>
      <ul class="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-fg">
        {#each facts as fact (fact)}
          <li class="flex items-center gap-1.5">
            <span class="text-accent-text"><Icon name="check" size={16} /></span>{fact}
          </li>
        {/each}
      </ul>
    </div>
  </div>
  <div class="container-page pb-8">
    <Screenshot
      name="today"
      alt="The Today page: today's plan, what needs attention, pinned projects and what's coming up"
      eager
    />
  </div>
</section>

<!-- Video -->
<section id="video" class="container-page grid items-center gap-8 py-16 sm:py-24 lg:grid-cols-12 lg:gap-12">
  <div class="lg:col-span-4">
    <h2 class="section-title">Sticky notes are not a system</h2>
    <p class="mt-4 text-lg text-muted">
      Half-remembered notes, a chat thread and a list somewhere. See how MilestoneSpace puts them in one place.
    </p>
  </div>
  <div class="lg:col-span-8">
    <VideoPlayer id={site.video.id} title={site.video.title} />
  </div>
</section>

<!-- The common features -->
<div class="border-y border-line bg-canvas">
  <Section id="features" title="Everything you expect from a project manager">
    <div class="grid gap-x-8 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
      {#each basics as feature (feature.title)}
        <div>
          <span class="text-accent-text"><Icon name={feature.icon} size={22} /></span>
          <h3 class="mt-3 font-semibold text-strong">{feature.title}</h3>
          <p class="mt-1 text-muted">{feature.text}</p>
        </div>
      {/each}
    </div>
  </Section>
</div>

<!-- The unusual ones -->
<Section
  id="different"
  title="And a few things you don't"
  intro="Team tools are built around sharing. This one is built around your day."
>
  <div class="grid gap-5 lg:grid-cols-2">
    <article class="card reveal grid items-center gap-8 overflow-hidden p-6 sm:p-10 lg:col-span-2 lg:grid-cols-5">
      <div class="lg:col-span-2">
        <h3 class="block-title">One plan for today, from every project</h3>
        <p class="mt-3 text-muted">
          Pick tasks from your client work, your course and your side project, then work down one list. Anything overdue
          or due soon is waiting next to it.
        </p>
      </div>
      <div class="overflow-hidden rounded-card lg:col-span-3">
        <CloseUp name="today" region={closeUps.today} alt="Today's plan with tasks from several projects" />
      </div>
    </article>

    <article class="card reveal grid items-center gap-8 p-6 sm:p-10 lg:col-span-2 lg:grid-cols-5 lg:gap-12">
      <div class="lg:col-span-2">
        <h3 class="block-title">Fast and light</h3>
        <p class="mt-3 text-muted">
          It uses the web engine Windows already has instead of packing a whole browser, and reads your work straight
          from your disk.
        </p>
      </div>
      <dl class="grid grid-cols-2 gap-6 lg:col-span-3">
        {#each sizes as size (size.label)}
          <div class="flex flex-col-reverse justify-end">
            <dt class="mt-1 text-muted">{size.label}</dt>
            <dd class="text-5xl font-semibold tracking-tight text-accent-text sm:text-6xl">{size.value}</dd>
          </div>
        {/each}
      </dl>
    </article>

    <article class="card glow reveal flex flex-col overflow-hidden">
      <div class="p-6 sm:p-10">
        <h3 class="block-title">Catch an idea without leaving your work</h3>
        <p class="mt-3 text-muted">
          Press <kbd class="kbd">Ctrl</kbd> <kbd class="kbd">Shift</kbd> <kbd class="kbd">Space</kbd> in any app, type it
          and press Enter. It goes to your Inbox, today's plan or a project.
        </p>
      </div>
      <div class="grid flex-1 items-center pt-4 pb-12 pl-6 sm:pl-10">
        <div class="overflow-hidden rounded-l-dialog border border-r-0 border-line-strong shadow-2xl shadow-black/50">
          <CloseUp
            name="quick-capture"
            region={closeUps.capture}
            width={853}
            height={193}
            alt="The quick capture box with an idea typed in"
          />
        </div>
      </div>
    </article>

    <article class="card reveal flex flex-col overflow-hidden">
      <div class="p-6 sm:p-10">
        <h3 class="block-title">Your plan, on the desktop</h3>
        <p class="mt-3 text-muted">
          A small widget keeps today's tasks in view, even when you show the desktop. Tick them off or add one right
          there.
        </p>
      </div>
      <div class="mt-auto">
        <CloseUp
          name="widget-desktop"
          region={closeUps.widget}
          width={960}
          height={540}
          alt="The Today widget in the corner of the Windows desktop"
        />
      </div>
    </article>

    <article class="card reveal grid items-center gap-8 p-5 sm:p-10 lg:col-span-2 lg:grid-cols-2 lg:gap-12">
      <div>
        <p class="mb-4 inline-flex rounded-control border border-accent/50 bg-accent/15 px-2.5 py-1 text-sm font-medium text-accent-text">
          New in 0.4
        </p>
        <h3 class="block-title">Let your AI app help, on your terms</h3>
        <p class="mt-3 text-muted">
          Connect ChatGPT, Claude or another app that supports MCP, and ask it to plan a project, add tasks or sort your
          Inbox.
        </p>
        <ul class="mt-5 space-y-2.5 text-fg">
          {#each ["Off until you turn it on", "You choose what it can see, change and delete", "Every change is listed, with Undo until you quit the app"] as point (point)}
            <li class="flex gap-2.5">
              <span class="mt-0.5 text-accent-text"><Icon name="check" size={18} /></span>{point}
            </li>
          {/each}
        </ul>
      </div>
      <AiPermissions />
    </article>

    <article class="card reveal grid gap-8 p-6 sm:p-10 lg:col-span-2 lg:grid-cols-5 lg:gap-12">
      <div class="lg:col-span-2">
        <h3 class="block-title">Your work stays on your PC</h3>
        <p class="mt-3 text-muted">No sign-up and nothing uploaded. It works the same on a train with no signal.</p>
      </div>
      <div class="grid gap-6 sm:grid-cols-3 lg:col-span-3">
        {#each dataFacts as fact (fact.title)}
          <div>
            <span class="text-accent-text"><Icon name={fact.icon} size={22} /></span>
            <h4 class="mt-3 font-semibold text-strong">{fact.title}</h4>
            <p class="mt-1 text-sm text-muted">{fact.text}</p>
          </div>
        {/each}
      </div>
    </article>
  </div>
</Section>

<!-- Tour -->
<div class="border-y border-line bg-canvas">
  <Section id="tour" title="Look inside">
    <TourTabs />
  </Section>
</div>

<!-- Comparison -->
<Section
  title="Is it right for you?"
  intro="If you work with others on the same board all day, use a team tool. If the projects are yours, this is simpler."
>
  <table class="w-full text-left text-sm sm:text-base">
    <thead>
      <tr class="border-b border-line-strong text-strong">
        <td class="w-2/5 py-3 pr-3"></td>
        <th scope="col" class="px-2 py-3 font-medium text-muted sm:px-4">Typical team tool</th>
        <th scope="col" class="px-2 py-3 font-semibold sm:px-4">{site.name}</th>
      </tr>
    </thead>
    <tbody>
      {#each comparison as row (row.label)}
        <tr class="border-b border-line">
          <th scope="row" class="py-3.5 pr-3 font-normal text-fg">{row.label}</th>
          <td class="px-2 py-3.5 text-muted sm:px-4">{@render answer(row.team)}</td>
          <td class="px-2 py-3.5 font-medium text-strong sm:px-4">{@render answer(row.ours)}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</Section>

<!-- Open source -->
<section class="bg-accent text-on-accent">
  <div class="container-page grid gap-8 py-14 sm:py-20 lg:grid-cols-12 lg:items-end">
    <div class="lg:col-span-7">
      <h2 class="text-3xl font-semibold tracking-tight sm:text-5xl">Free, and open source</h2>
      <p class="mt-4 max-w-xl text-lg">
        Every feature is free, with nothing locked. All the code is on GitHub, so you can check what it does, suggest a
        change or build it yourself.
      </p>
    </div>
    <div class="flex flex-col gap-3 sm:flex-row lg:col-span-5 lg:justify-end">
      <a href={site.repo} class="btn btn-lg bg-on-accent text-chrome hover:bg-strong focus-visible:outline-on-accent" data-goatcounter-click="github">
        <Icon name="github" />
        Star it on GitHub
      </a>
      <a href="{site.repo}/issues" class="btn btn-lg border border-on-accent hover:bg-accent-hover focus-visible:outline-on-accent">
        Report a problem
      </a>
    </div>
  </div>
</section>

<!-- Questions -->
<section id="questions" class="container-page grid gap-8 py-16 sm:py-24 lg:grid-cols-12 lg:gap-12">
  <h2 class="section-title lg:col-span-4">Good to know</h2>
  <div class="lg:col-span-8"><Faq /></div>
</section>

<!-- Download -->
<section id="download" class="glow border-t border-line">
  <div class="container-page py-20 text-center sm:py-28">
    <img src={appIcon} alt="" width="80" height="80" class="mx-auto mb-6" />
    <h2 class="section-title">Give your projects a home</h2>
    <p class="mx-auto mt-4 max-w-xl text-lg text-muted">
      Free for {site.platform}. A short tour shows you around the first time you open it.
    </p>
    <a href={release.url} class="btn btn-primary btn-lg mt-8" data-goatcounter-click="download-bottom">
      <Icon name="download" />
      Download for Windows
    </a>
    {#if release.version && release.size}
      <p class="mt-4 text-sm text-muted">
        Version {release.version} · {formatSize(release.size)}{#if release.downloads}{" "}· {formatDownloads(
            release.downloads,
          )}{/if}
      </p>
    {/if}
    {#if release.beta}
      <p class="mt-2 text-sm text-muted">
        Want to try what's next?
        <a href={release.beta.url} class="link" data-goatcounter-click="download-beta">
          Download {release.beta.version}</a
        >
        (a preview, so it may have bugs).
      </p>
    {/if}
  </div>
</section>

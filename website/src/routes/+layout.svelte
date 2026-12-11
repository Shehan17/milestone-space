<script lang="ts">
  import "@fontsource-variable/onest";
  import "../app.css";
  import type { Snippet } from "svelte";
  import { dev } from "$app/environment";
  import { appIcon } from "$lib/assets";
  import Footer from "$lib/components/Footer.svelte";
  import Header from "$lib/components/Header.svelte";
  import { site } from "$lib/site";

  let { children }: { children: Snippet } = $props();
</script>

<svelte:head>
  <link rel="icon" type="image/png" href={appIcon} />
  {#if !dev && site.goatcounter}
    <script async data-goatcounter="https://{site.goatcounter}.goatcounter.com/count" src="https://gc.zgo.at/count.js"></script>
  {/if}
</svelte:head>

<div class="flex min-h-screen flex-col">
  <Header />
  <main class="flex-1">
    {@render children()}
  </main>
  <Footer />
</div>

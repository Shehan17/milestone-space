<!--
  Send feedback: a problem or an idea, emailed to the developer (feedback.svelte.ts), or a prefilled GitHub
  issue instead. Lives in +layout.svelte, opened with openFeedback().
-->
<script lang="ts">
  import { getVersion } from "@tauri-apps/api/app";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { FEEDBACK_ACCESS_KEY, FEEDBACK_KINDS, feedback, githubIssueUrl, sendFeedback } from "$lib/feedback.svelte";
  import { toast } from "$lib/toast.svelte";
  import Field from "./Field.svelte";
  import Icon from "./Icon.svelte";
  import Modal from "./Modal.svelte";
  import Tabs from "./Tabs.svelte";

  const uid = $props.id();
  const canSend = FEEDBACK_ACCESS_KEY !== "";
  const emailOk = (email: string) => !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  let version = $state("");
  getVersion().then((v) => (version = v));

  /** Why the last Send failed, shown in the dialog (an error toast would offer Report again). */
  let failed = $state(false);

  $effect(() => {
    if (feedback.open) failed = false;
  });

  function close() {
    feedback.open = false;
  }

  async function send() {
    failed = false;
    try {
      await sendFeedback(feedback.values);
    } catch (e) {
      console.error("Send feedback:", e);
      failed = true;
      return;
    }
    close();
    toast.success("Thanks! Your feedback was sent");
  }

  async function openIssue() {
    await openUrl(await githubIssueUrl(feedback.values));
    close();
  }
</script>

<Modal
  open={feedback.open}
  title="Send feedback"
  description="Report a problem or suggest an idea. It goes straight to the developer."
  submitLabel="Send"
  onclose={close}
  onsubmit={canSend ? send : undefined}
>
  <Field label="What is it about?" for="{uid}-kind">
    <div id="{uid}-kind">
      <Tabs options={FEEDBACK_KINDS} bind:value={feedback.values.kind} label="What is it about?" />
    </div>
  </Field>
  <Field label="Message" error={canSend && !feedback.values.message.trim() ? "Write a few words first" : null}>
    <textarea
      class="input"
      rows="5"
      bind:value={feedback.values.message}
      data-autofocus
      placeholder={feedback.values.kind === "bug"
        ? "What happened, and what did you expect?"
        : feedback.values.kind === "idea"
          ? "What would make MilestoneSpace better for you?"
          : "Anything you'd like to tell the developer"}
    ></textarea>
  </Field>
  {#if feedback.values.error}
    <div>
      <span class="mb-1 block text-xs font-medium text-muted">Error (included in the report)</span>
      <p class="max-h-24 overflow-y-auto rounded-control border border-line bg-field px-3 py-2 text-xs break-words text-muted">
        {feedback.values.error}
      </p>
    </div>
  {/if}
  {#if canSend}
    <Field
      label="Your email (optional)"
      hint="Only if you'd like a reply."
      error={emailOk(feedback.values.email) ? null : "That doesn't look like an email address"}
    >
      <input class="input" type="email" bind:value={feedback.values.email} placeholder="name@example.com" />
    </Field>
    <p class="text-xs text-faint">Also sent: the app version{version ? ` (${version})` : ""}. Nothing else.</p>
  {:else}
    <p class="text-ui text-muted">Sending from the app isn't set up yet. Report it on GitHub instead.</p>
  {/if}
  {#if failed}
    <p class="field-error" role="alert">
      <Icon name="alert" size={12} />Couldn't send it. Check your internet connection, or report it on GitHub.
    </p>
  {/if}

  {#snippet footer()}
    <button type="button" class="link inline-flex items-center gap-1" onclick={openIssue}>
      <Icon name="github" size={12} />{canSend ? "Report on GitHub instead" : "Report on GitHub"}
    </button>
  {/snippet}
</Modal>

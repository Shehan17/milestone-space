/**
 * Send feedback: problem reports and ideas for the developer (FeedbackDialog.svelte, opened from
 * Settings › About and the Report button on error toasts). Sent through Web3Forms, which emails them;
 * the dialog also offers a prefilled GitHub issue instead.
 */
import { getVersion } from "@tauri-apps/api/app";

/**
 * Web3Forms access key (web3forms.com). It can only send mail to the developer's address, so it is fine in a
 * public repo. Empty: the dialog offers only the GitHub issue.
 */
export const FEEDBACK_ACCESS_KEY: string = "f58a3243-c3ec-4184-905d-1696a13b9898";

const ISSUES_URL = "https://github.com/Shehan17/milestone-space/issues/new";

export type FeedbackKind = "bug" | "idea" | "other";

export const FEEDBACK_KINDS: { value: FeedbackKind; label: string }[] = [
  { value: "bug", label: "Problem" },
  { value: "idea", label: "Idea" },
  { value: "other", label: "Other" },
];

const KIND_LABELS: Record<FeedbackKind, string> = { bug: "Problem", idea: "Idea", other: "Other" };

export interface FeedbackValues {
  kind: FeedbackKind;
  message: string;
  /** For a reply; optional. */
  email: string;
  /** The error being reported (from an error toast), or "". */
  error: string;
}

export const feedback = $state({ open: false, values: emptyFeedback() as FeedbackValues });

function emptyFeedback(kind: FeedbackKind = "idea", error = ""): FeedbackValues {
  return { kind, message: "", email: "", error };
}

/** Opens the dialog with a fresh draft; `error` is shown and sent along. */
export function openFeedback(kind: FeedbackKind = "idea", error = "") {
  feedback.values = emptyFeedback(kind, error);
  feedback.open = true;
}

async function appVersion(): Promise<string> {
  return `${await getVersion()}${import.meta.env.DEV ? " (development build)" : ""}`;
}

/** Emails the feedback to the developer. Throws when it couldn't be sent. */
export async function sendFeedback(values: FeedbackValues) {
  const version = await appVersion();
  const response = await fetch("https://api.web3forms.com/submit", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      access_key: FEEDBACK_ACCESS_KEY,
      subject: `MilestoneSpace: ${KIND_LABELS[values.kind]}`,
      from_name: `MilestoneSpace ${version}`,
      ...(values.email.trim() ? { email: values.email.trim() } : {}),
      type: KIND_LABELS[values.kind],
      message: values.message.trim(),
      ...(values.error ? { error: values.error } : {}),
      app_version: version,
    }),
  });
  const result: { success?: boolean; message?: string } = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.message ?? `The form service answered ${response.status}`);
}

/** A new GitHub issue, prefilled. */
export async function githubIssueUrl(values: FeedbackValues): Promise<string> {
  const message = values.message.trim();
  const title = message ? message.split("\n")[0].slice(0, 80) : "";
  const body = [
    message.slice(0, 4000),
    values.error ? `**Error**\n\n\`\`\`\n${values.error.slice(0, 1500)}\n\`\`\`` : "",
    `MilestoneSpace ${await appVersion()}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const params = new URLSearchParams({ title, body });
  if (values.kind !== "other") params.set("labels", values.kind === "bug" ? "bug" : "enhancement");
  return `${ISSUES_URL}?${params}`;
}

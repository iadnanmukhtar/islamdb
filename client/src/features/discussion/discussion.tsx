import { ActivityTime } from "../../shared/activity-time";
import { FormattedBody } from "../../shared/formatted-body";
import { PublishingMarkdown } from "../../shared/publishing-markdown";
import { Show, type JSX } from "solid-js";
import type { Row } from "../../shared/data";
import { Icon } from "../../shared/icon";

export function orderedReplies(rows: Row[]) {
  const children = new Map<unknown, Row[]>();
  const ids = new Set(rows.map(row => row.id));
  const seen = new Set();
  const ordered: Row[] = [];
  for (const row of rows) {
    const parent = ids.has(row.parentId) ? row.parentId : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(row);
  }
  function append(row: Row) {
    if (seen.has(row.id)) return;
    seen.add(row.id);
    ordered.push(row);
    children.get(row.id)?.forEach(append);
  }
  children.get(null)?.forEach(append);
  rows.forEach(append);
  return ordered;
}

export function DiscussionDisclosure(p: {
  id: string; title: string; count: number; signed: boolean; initiallyOpen?: boolean;
  bind?: (el: HTMLDetailsElement) => void; requireSignIn: () => void;
  onToggle: (open: boolean) => void; children: JSX.Element;
}) {
  return <details id={p.id} class="discussion-disclosure" ref={p.bind} open={p.initiallyOpen}
    onToggle={event => p.onToggle(event.currentTarget.open)}>
    <summary aria-disabled={!p.signed} onClick={event => {
      if (!p.signed) { event.preventDefault(); p.requireSignIn(); }
    }}>
      <strong>{p.title}</strong>
      <span data-action-count={p.count}><Icon name="chat-right-text" /> {p.count}</span>
      <Icon name="chevron-down" />
    </summary>
    {p.children}
  </details>;
}

export function DiscussionEntry(p: {
  id?: string; author?: string; postedAt?: string | number; reply: boolean; deleted: boolean;
  rendered?: string; text?: string; prefix: string; children: JSX.Element;
}) {
  return <article id={p.id} class="discussion-entry" classList={{ "discussion-reply": p.reply }}>
    <strong class="discussion-author">{p.author}</strong>
    <ActivityTime timestamp={p.postedAt} class="discussion-time" />
    <Show when={!p.deleted} fallback={<p>This reflection was deleted.</p>}>
      <FormattedBody rendered={p.rendered} prefix={p.prefix}>{p.rendered == null ? p.text : ""}</FormattedBody>
      {p.children}
    </Show>
  </article>;
}

export const emptyDiscussion = "No reflections yet. Be the first to share.";

export function DiscussionActions(p: { children: JSX.Element }) {
  return <div class="reading-action-bar discussion-actions" role="group" aria-label="Reflection actions">{p.children}</div>;
}

export function DiscussionComposer(p: {
  value: string; label: string; placeholder: string; busy: boolean; disabled?: boolean;
  context?: string; cancelLabel?: string; cancel?: () => void;
  inputRef?: (el: HTMLElement) => void; onInput: (value: string) => void;
  onSubmit: () => void; submitLabel?: string;
}) {
  return <form class="discussion-composer" onSubmit={event => {
    event.preventDefault();
    if (p.value.trim() && !p.busy && !p.disabled) p.onSubmit();
  }}>
    <Show when={p.context}>
      <p class="discussion-context">
        {p.context}{" "}
        <button type="button" class="ux-text-action" onClick={p.cancel}>{p.cancelLabel || "Cancel"}</button>
      </p>
    </Show>
    <PublishingMarkdown label={p.label} placeholder={p.placeholder} disabled={p.disabled || p.busy}
      value={p.value} change={p.onInput} inputRef={p.inputRef} maxLength={10000} />
    <button class="btn btn-primary btn-sm" type="submit" disabled={p.busy || p.disabled || !p.value.trim()}>
      {p.submitLabel || "Post"}
    </button>
  </form>;
}

import { passageFragments } from "../reader/passage-text";
import type { Row } from "../../shared/data";
import { createUniqueId, For, type JSX, Show } from "solid-js";
import { Icon } from "../../shared/icon";

export function AyahDisclosure(p: {
  title: string;
  author: string;
  range?: string;
  entryId?: string;
  open?: boolean;
  stacked?: boolean;
  children: JSX.Element;
}) {
  return <details data-study-entry={p.entryId} class="ayah-irab" dir="rtl" lang="ar" open={p.open}>
    <summary classList={{ "ayah-source-below": p.stacked }}>
      <Icon name="chevron-left"/>
      <strong>{p.title}</strong>
      <Show when={p.range}><bdi dir="ltr">{p.range}</bdi></Show>
      <small>{p.author}</small>
    </summary>
    {p.children}
  </details>;
}

export function AyahSections(p: { sections: Row[]; expandFirst?: boolean }) {
  const prefix = createUniqueId();
  return <For each={p.sections}>{(section, index) => {
    const markup = () => {
      const parts = passageFragments(section.content, section.notes, prefix + "-" + index());
      return parts.body + parts.notes;
    };
    return <AyahDisclosure entryId={section.entryId} open={p.expandFirst && index() === 0} title={section.title} range={section.range} author={section.author}>
      <Show when={section.plain} fallback={<div class="prose" innerHTML={markup()}/>}>
        <div class="ayah-irab-plain">{section.plain}</div>
      </Show>
    </AyahDisclosure>;
  }}</For>;
}

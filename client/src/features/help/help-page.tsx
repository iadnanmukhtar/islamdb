import { publicPageLinks } from "../../shared/reader-link";
import { trackVisibleHeading } from "../../shared/track-visible-heading";
import { BookHeadingRail } from "../reader/book-heading-rail";
import { SectionNavigation } from "../../shared/section-navigation";
import { For, Show, createSignal, onMount, onCleanup, type JSX } from "solid-js";
import { helpGuides } from "../../../../shared/help-guides";
import { Icon } from "../../shared/icon";
import { PageMetadata } from "../../shared/page-metadata";
import "./help.css";

export function HelpPage(p: {
  guide?: keyof typeof helpGuides;
  page?: { title: string; path: string; description: string };
  heading?: string;
  titleArabic?: string;
  introduction?: JSX.Element;
  activeTopic?: string;
  onTopic?: (id: string) => void;
  railTitle?: string;
  topics?: { id: string; name: string }[];
  children: JSX.Element;
}) {
  const guide = () => p.guide && helpGuides[p.guide];
  const parent = () => {
    const entry = guide();
    return entry && "parent" in entry ? helpGuides[entry.parent] : undefined;
  };
  const page = () => p.page ?? guide();
  const title = () => page()?.title ?? "Help";
  const description = () => page()?.description ?? "Find guides to studying the Quran and hadith, reviewing your memorization, writing notes, and taking part in Community.";
  const pageTitle = () => {
    const entry = guide();
    return entry && "searchTitle" in entry ? entry.searchTitle : title();
  };
  let content!: HTMLDivElement;
  const [active, setActive] = createSignal(p.topics?.[0]?.id);
  onMount(() => {
    if (p.activeTopic || !p.topics?.length) return;
    const headings = content.querySelectorAll<HTMLElement>("section > h2[id]");
    if (!headings.length) return;
    onCleanup(trackVisibleHeading(
      () => headings,
      heading => setActive(heading.id),
      first => {
        const line = parseFloat(getComputedStyle(first).scrollMarginTop);
        if (window.scrollY <= 0 || window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 1)
          return line + 1;
        // Several short sections can share the same final scroll position.
        const target = document.getElementById(location.hash.slice(1));
        const top = target?.closest("section")?.querySelector("h2[id]")?.getBoundingClientRect().top;
        return top != null && top >= line - 1 ? top + 1 : Infinity;
      },
      content,
    ));
  });
  const destinations = () => (p.topics ?? []).map(topic => ({
    onClick: p.onTopic && ((event: MouseEvent) => {
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) p.onTopic?.(topic.id);
    }),
    label: topic.name, href: "#" + topic.id, value: topic.id, get current() { return (p.activeTopic ?? active()) === topic.id; },
  }));
  return <>
    <Show when={p.topics}>
      <SectionNavigation class="help-navigation" label={p.page ? "Page sections" : "Guide sections"} caption="Topic"
        placeholder="Choose topic" locationLinks items={destinations()} />
    </Show>
    <main class="ux-system help-page" classList={{ "ui-narrow-page": !p.topics, "ui-sidebar-page section-rail-layout": !!p.topics }}>
      <PageMetadata browserTitle={pageTitle()} title={pageTitle() + " | Hadith Unlocked"} description={description()}
        path={page()?.path ?? "/help"} pageType={page() ? "WebPage" : "CollectionPage"} />
      <header class="ux-page-heading">
        <Show when={guide()}><nav class="help-breadcrumb" aria-label="Breadcrumb">
          <a href="/help">Help</a> <Icon name="chevron-right" />
          <Show when={parent()}>{entry => <>
            <a href={entry().path}>{entry().title}</a> <Icon name="chevron-right" />
          </>}</Show>
          <span aria-current="page">{title()}</span>
        </nav></Show>
        <h1 class="ux-page-title">{p.heading ?? title()}<Show when={p.titleArabic}> <span lang="ar" dir="rtl">{p.titleArabic}</span></Show></h1>
        <p>{p.introduction ?? description()}</p>
      </header>
      <Show when={p.topics}>
        <BookHeadingRail class="section-right-rail help-rail" label={p.page ? "Page topics" : "Guide topics"} title={p.railTitle ?? (p.page ? "On this page" : "In this guide")}>
          <For each={destinations()}>{topic =>
            <a href={topic.href} onClick={topic.onClick} target="_self" aria-current={topic.current ? "location" : undefined}>{topic.label}</a>
          }</For>
        </BookHeadingRail>
      </Show>
      <div class="help-content" ref={content}>{p.children}</div>
    </main>
  </>;
}

// The heading in the authored guide also supplies its navigation label.
export function htmlTopics(markup: string) {
  return Array.from(markup.matchAll(/<h2 id="([^"]+)">([^<]+)<\/h2>/g),
    ([, id, name]) => ({ id, name }));
}

export function HtmlHelpGuide(p: { guide: keyof typeof helpGuides; markup: string; children?: JSX.Element }) {
  return <HelpPage guide={p.guide} topics={htmlTopics(p.markup)}>
    {p.children}
    <div innerHTML={publicPageLinks(p.markup)} />
  </HelpPage>;
}

import { For, type JSX } from "solid-js";
import { helpGuides } from "../../../../shared/help-guides";
import { HelpPage } from "../../features/help/help-page";
import { Icon } from "../../shared/icon";

type Guides = typeof helpGuides;
type GuideKey = { [K in keyof Guides]: Guides[K] extends { parent: string } ? never : K }[keyof Guides];
const entries: Record<GuideKey, { icon: () => JSX.Element; summary?: string; link: string }> = {
  markdown: {
    icon: () => <span class="ux-app-icon about-community-icon"><Icon name="pencil" /></span>,
    summary: "See how to format notes, articles, and Community posts with examples of Arabic text, quotations, and footnotes.",
    link: "Explore Markdown formatting",
  },
  notebook: {
    icon: () => <span class="ux-app-icon about-notebook-icon"><Icon name="sticky" /></span>,
    link: "Learn to use My Notebook",
  },
  community: {
    icon: () => <span class="ux-app-icon about-community-icon"><Icon name="people-fill" /></span>,
    link: "Explore Community",
  },
  quran: {
    icon: () => <img class="ux-app-icon" src="/static/img/quran-logo2.svg" alt="" width="48" height="48" />,
    link: "Explore the Quran readers",
  },
  qiraat: {
    icon: () => entries.quran.icon(),
    link: "Explore Qiraat",
  },
  hadith: {
    icon: () => <img class="ux-app-icon" src="/static/img/logo2.svg" alt="" width="48" height="48" />,
    link: "Explore a hadith page",
  },
  mudhakkir: {
    icon: () => <img class="ux-app-icon" src="/static/img/quran/mudhakkir.svg" alt="" width="48" height="48" />,
    link: "Learn to use Mudhakkir",
  },
  dictionary: {
    icon: () => <span class="ux-app-icon about-community-icon"><Icon name="translate" /></span>,
    link: "Look up a Quran word",
  },
  epub: {
    icon: () => <span class="ux-app-icon about-community-icon"><Icon name="book" /></span>,
    link: "Read or download a book",
  },
};

export default function HelpIndex() {
  return <HelpPage><div class="public-tool-grid">
    <For each={Object.keys(entries) as GuideKey[]}>{key => {
      const guide = helpGuides[key];
      const entry = entries[key];
      return <section aria-labelledby={"help-" + key}>
        {entry.icon()}
        <h2 class="ux-section-title" id={"help-" + key}>{guide.title}</h2>
        <p>{entry.summary ?? guide.description}</p>
        {key === "notebook" && <a href={helpGuides.sampler.path}>Try the interactive Notebook Sampler <Icon name="arrow-right" /></a>}
        <a href={guide.path}>{entry.link} <Icon name="arrow-right" /></a>
      </section>;
    }}</For>
  </div></HelpPage>;
}

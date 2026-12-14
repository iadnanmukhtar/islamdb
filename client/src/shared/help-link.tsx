import { helpGuides } from "../../../shared/help-guides";
import { Icon } from "./icon";
import { readerHref } from "./reader-link";

export function HelpLink(p: { guide: keyof typeof helpGuides; label: string; class?: string; text?: boolean }) {
  return <a href={readerHref(helpGuides[p.guide].path)} target="_blank" rel="noopener" class={p.class}
    aria-label={p.label} title={p.label + " (opens in a new tab)"}>
    {p.text ? p.label : <Icon name="question-circle" />}
  </a>;
}

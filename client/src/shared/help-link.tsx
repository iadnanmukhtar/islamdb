import { helpGuides } from "../../../shared/help-guides";
import { Icon } from "./icon";
import { readerHref } from "./reader-link";

export function HelpLink(p: { guide: keyof typeof helpGuides; section?: string; label: string; class?: string; text?: boolean }) {
  const href = () => readerHref(helpGuides[p.guide].path + (p.section ? "#" + p.section : ""));
  return <a href={href()} target="_blank" rel="noopener" class={p.class}
    aria-label={p.label} title={p.label + " (opens in a new tab)"}>
    {p.text ? p.label : <Icon name="question-circle" />}
  </a>;
}

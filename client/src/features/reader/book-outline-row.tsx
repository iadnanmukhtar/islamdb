import { Show, type JSX } from "solid-js";
import type { Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { headingNumber } from "./book-heading-number";

export const outlineCode = (heading: Row) =>
  (heading.level === 1 ? "C" : "S") + headingNumber(heading);

export function BookOutlineRow(p: {
  heading: Row;
  chapterId?: number;
  id?: string;
  code?: string;
  disclosureLabel?: string;
  open?: boolean;
  toggle?: () => void;
  children: JSX.Element;
}) {
  return <tr id={p.id} data-chapter={p.chapterId} data-level={p.heading.level}
    classList={{chapter: p.chapterId != null, "toc-section-row": p.chapterId == null, "toc-subsection-row": Number(p.heading.level) === 3}}>
    <td class="hadith-start-number">{p.heading.start}</td>
    <td class="book-outline-number toc-outline-cell">
      <Show when={p.disclosureLabel}>
        <button type="button" class="toc-expand-btn" aria-expanded={p.open}
          aria-label={(p.open ? "Hide" : "Show") + " sections for " + p.disclosureLabel}
          onClick={p.toggle}><Icon name={p.open ? "chevron-down" : "chevron-right"} /></button>
      </Show>
      {p.code ?? outlineCode(p.heading)}
    </td>
    {p.children}
  </tr>;
}

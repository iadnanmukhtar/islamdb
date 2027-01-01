import { For, Show, createMemo } from "solid-js";
import { useLocation } from "@solidjs/router";
import { BookOutlineTitles } from "../reader/book-outline-row";
import { Icon } from "../../shared/icon";
import type { Row } from "../../shared/data";
import { normalizeContentFilter } from "../quran/quran-toc";
import type { ColumnLanguage } from "./language-columns";
import "./canonical-contents.css";

import { topicHref } from "./canonical-location";
export function canonicalMatches(topics: Row[], term: string) {
  if (!term) return topics;
  const matches = topics.filter(t => normalizeContentFilter([t.code,t.title,t.title_en].join(" ")).includes(term));
  return topics.filter(t => matches.some(m => m === t || m.code.startsWith(t.code + ".") || t.code.startsWith(m.code + ".")));
}

export function CanonicalOutline(p: {alias: string; topics: Row[]; term: string; only?: ColumnLanguage;
  overrides: Record<string, boolean>; onChange: (value: Record<string, boolean>) => void}) {
  const loc = useLocation();
  const selected = createMemo(() => p.topics.find(t => t.id === new URLSearchParams(loc.search).get("topic")));
  const open = (t: Row) => p.overrides[p.term + "/" + t.id] ?? (!!p.term || !!selected()?.code.startsWith(t.code + "."));
  const render = (parent: string | null) => <For each={p.topics.filter(t => t.parent === parent)}>{t => {
    const children = () => p.topics.some(child => child.parent === t.id);
    const level = t.code.split(".").length;
    const href = topicHref(p.alias,t.id);
    return <>
      <tr data-chapter={!parent ? t.code : undefined} classList={{chapter: !parent}} data-level={level}>
        <td class="canonical-number"><span>
          <Show when={children()} fallback={<i class="toc-expand-spacer" aria-hidden="true" />}>
            <button type="button" class="toc-expand-btn" aria-expanded={open(t)} aria-label={(open(t) ? "Collapse " : "Expand ") + t.title_en}
              onClick={() => p.onChange({...p.overrides,[p.term + "/" + t.id]: !open(t)})}>
              <Icon name={open(t) ? "chevron-down" : "chevron-right"}/>
            </button>
          </Show><span title={level === 4 ? t.code : undefined}>{level === 4 ? "↳" : t.code}</span>
        </span></td>
        <BookOutlineTitles english={t.title_en} arabic={t.title} href={href} only={p.only} count={t.count} fullTitle />
      </tr>
      <Show when={children() && open(t)}>{render(t.id)}</Show>
    </>;
  }}</For>;
  return <><table id="canonical-toc" class="ux-toc-table canonical-toc"><tbody>{render(null)}</tbody></table>
    <Show when={!p.topics.length}><p role="status">No matching entries.</p></Show></>;
}

import { Icon } from "../../shared/icon";
import { passageFragments } from "../reader/passage-text";
import { createUniqueId, createResource, For, Show } from "solid-js";
import { load, type Row } from "../../shared/data";

type Token = {
  text: string;
  pos: string;
  rel: string;
  rel_ar: string | null;
  head: { surah: number; ayah: number; word: number } | null;
  constituent: { label: string } | null;
};
type Word = { number: number; text: string; tokens: Token[] };

function grammarRows(data: Row) {
  const words = new Map<number, Word>();
  for (const sentence of data.sentences) {
    for (const word of sentence.words as Word[]) {
      // Tokens of one written word may belong to consecutive sentences.
      const previous = words.get(word.number);
      if (previous) previous.tokens.push(...word.tokens);
      else words.set(word.number, { ...word, tokens: [...word.tokens] });
    }
  }
  function related(word: Word, { head }: Token) {
    if (!head) return;
    const ref = head.surah + ":" + head.ayah;
    if (ref !== data.ref) return ref + ":" + head.word;
    if (head.word !== word.number) return words.get(head.word)?.text;
  }
  return Array.from(words.values(), word => ({
    ...word,
    links: [...new Set(word.tokens.map(t => related(word, t)).filter(Boolean))],
    roles: word.tokens.map(t => t.constituent?.label || t.rel_ar ||
      (t.rel === "root" ? "أصل الجملة" : null)).filter(Boolean),
  }));
}

export function AyahGrammar(p: { reference: string }) {
  const prefix = createUniqueId();
  const [entry, { refetch }] = createResource(() => p.reference,
    ref => load("/reader/quran/ayah-study/" + ref.replace(":", "/") + "/grammar").catch(() => null));
  return <Show when={!entry.loading} fallback="Loading…">
    <Show when={entry()} keyed fallback={<button type="button" class="btn btn-link" onClick={() => refetch()}>Retry loading grammar</button>}>
      {data => (
        <><div class="ayah-grammar-scroll"><table class="ayah-grammar" lang="ar" dir="rtl">
          <thead><tr><th>الكلمة</th><th>النوع</th><th>الإعراب</th><th>الارتباط</th></tr></thead>
          <tbody>
            <For each={grammarRows(data)}>{word =>
              <tr>
                <th scope="row" class="text-primary">{word.text}</th>
                <td>{word.tokens.map(t => t.pos).join(" + ")}</td>
                <td>{word.roles.join("، ") || "—"}</td>
                <td>{word.links.join("، ") || "—"}</td>
              </tr>
            }</For>
          </tbody>
        </table></div>
        <For each={data.sections}>{(section, index) => {
          const markup = () => {
            const parts = passageFragments(section.content, section.notes, prefix + "-" + index());
            return parts.body + parts.notes;
          };
          return <details class="ayah-irab" dir="rtl" lang="ar">
            <summary>
              <Icon name="chevron-left"/>
              <strong>{section.title}</strong>
              <Show when={section.range}><bdi dir="ltr">{section.range}</bdi></Show>
              <small>{section.author}</small>
            </summary>
            <Show when={section.plain} fallback={<div class="prose" innerHTML={markup()}/>}>
              <div class="ayah-irab-plain">{section.plain}</div>
            </Show>
          </details>;
        }}</For></>
      )}
    </Show>
  </Show>;
}

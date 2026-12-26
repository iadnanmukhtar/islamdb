import { AyahSections } from "./ayah-disclosure";
import { createResource, For, Show } from "solid-js";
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
  const [entry, { refetch }] = createResource(() => p.reference,
    ref => load("/reader/quran/ayah-study/" + ref.replace(":", "/") + "/grammar").catch(() => null));
  return <Show when={!entry.loading} fallback="Loading…">
    <Show when={entry()} keyed fallback={<button type="button" class="btn btn-link" onClick={() => refetch()}>Retry loading grammar</button>}>
      {data => (
        <><div data-study-entry={"tree_"+p.reference.replace(":","_")} class="ayah-grammar-scroll"><table class="ayah-grammar" lang="ar" dir="rtl">
          <thead><tr><th>الكلمة</th><th>النوع</th><th>الإعراب</th><th>الارتباط</th></tr></thead>
          <tbody>
            <For each={grammarRows(data)}>{word =>
              <tr>
                <th scope="row">{word.text}</th>
                <td>{word.tokens.map(t => t.pos).join(" + ")}</td>
                <td>{word.roles.join("، ") || "—"}</td>
                <td>{word.links.join("، ") || "—"}</td>
              </tr>
            }</For>
          </tbody>
        </table></div>
        <AyahSections sections={data.sections}/></>
      )}
    </Show>
  </Show>;
}

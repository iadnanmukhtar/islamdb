import { createMemo, createResource, createSignal, onMount, Show } from "solid-js";
import { rememberTafsir } from "./tafsir-choice";
import { devicePreferences, readPreferences, tafsirPreferenceRank } from "../settings/preferences";
import { load, type Row } from "../../shared/data";
import { CommentaryBookSwitcher, type CommentaryChoice } from "../reader/commentary-book-switcher";

export function TafsirBookSwitcher(p: {book: Row; passage: string; search: string; headingsBar?: HTMLElement; focus?: string}) {
  const [disabled, setDisabled] = createSignal<string[]>([]);
  const [order, setOrder] = createSignal<Record<string,string[]>>({});
  onMount(async () => {
    rememberTafsir(p.book.alias);
    const preferences = await readPreferences().catch(() => devicePreferences());
    setOrder(preferences.tafsirs?.order || {});
    setDisabled(preferences.tafsirs?.disabledAliases || []);
  });
  const [catalog, { refetch }] = createResource(async () => {
    try { return (await load("/catalog/tafsir")).books as Row[]; }
    catch { return null; }
  });
  const choices = createMemo<CommentaryChoice[]>(() => {
    const verse = p.passage.match(/quran:(\d+):(\d+)(?:-(\d+))?$/);
    if (!verse) return [];
    const focus = new URLSearchParams(p.search).get("ayah") || p.focus || "";
    const ayah = Number(focus.split(":")[1]);
    const samePassage = focus.split(":")[0] === verse[1] && ayah >= +verse[2] && ayah <= +(verse[3] || verse[2]);
    const target = "/quran:" + verse[1] + ":" + (samePassage ? ayah : verse[2]);
    return (catalog() || []).filter(book => book.alias === p.book.alias || !disabled().includes(book.alias)).map((book): CommentaryChoice => ({
      alias: book.alias,
      label: (book.shortName_en || book.name_en || book.alias).replace(/^tafs[īi]r\s+/i, ""),
      search: [book.name_en, book.name, book.shortName, book.title_en, book.title, book.author, book.authorAr].join(" "),
      href: book.alias === p.book.alias ? p.passage + p.search : book.href + target,
      language: book.language === "ar" ? "ar" : "en",
      size: book.size,
    })).sort((a, b) => tafsirPreferenceRank(a,order()) - tafsirPreferenceRank(b,order()) || Number(b.alias === "mokhtasar") - Number(a.alias === "mokhtasar") ||
      a.label.localeCompare(b.label, "en", {sensitivity: "base"}));
  });
  return <Show when={choices().length > 1} fallback={<Show when={catalog() === null}>
    <button onClick={() => refetch()}>Retry loading tafsir books</button>
  </Show>}>
    <CommentaryBookSwitcher tafsir headingsBar={p.headingsBar} choices={choices()} alias={p.book.alias} passage={p.passage + p.search}
      title={choices().find(work => work.alias === p.book.alias)?.label || p.book.shortName_en || p.book.alias}/>
  </Show>;
}

import { verseScriptBody, verseScriptEnding } from "../../../../shared/verse-script";
import { siteBrand } from "../../shared/site-brand";
import { Show, createSignal, createEffect, lazy, on, onCleanup } from "solid-js";
import { plainTextMarkdown } from "../../shared/marked-color";
import { html } from "../../shared/text";
import { type Row } from "../../shared/data";
import { ShareOptions } from "./share-options";
const HadithShare = lazy(() => import("./hadith-share"));

export function plainShareText(source?: string) {
  if (!source) return "";
  const content = document.createElement("div");
  content.innerHTML = html(
    plainTextMarkdown.parse(source.replace(/\[\^[^\]]+\]/g, ""), {
      async: false,
    }) as string,
  );
  for (const br of content.querySelectorAll("br")) br.replaceWith("\n");
  for (const block of content.querySelectorAll("p,div,li,blockquote"))
    block.append("\n\n");
  return content.textContent.replace(/\n{3,}/g, "\n\n").trim();
}

type EditedShare = {
  title: string;
  text: string;
  arabic: string;
  english: string;
  path?: string;
};
export function RecordShare(p: {
  book: Row;
  item: Row;
  context?: Row[];
  open: boolean;
  close: () => void;
  bookReading?: boolean;
  print?: () => void;
}) {
  const [editing, setEditing] = createSignal(false),
    [mounted, setMounted] = createSignal(false);
  const [draft, setDraft] = createSignal<EditedShare>();
  let trigger: HTMLElement | null = null;
  createEffect(
    on(
      () => p.open,
      (open) => {
        if (open)
          trigger =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
      },
    ),
  );
  const close = () => {
    setEditing(false);
    p.close();
    trigger?.focus({ preventScroll: true });
  };
  onCleanup(() => {
    if (trigger?.isConnected && p.open) trigger.focus({ preventScroll: true });
  });
  const quran = () => p.book.alias === "quran";
  const history = () => ["history", "sirah"].includes(p.book.type);
  const ref = () => p.book.alias + ":" + (p.item.displayNumber || p.item.num);
  const path = () => "/" + ref();
  const title = () =>
    draft()?.title ||
    (quran()
      ? (p.item.h1_title_en || "Qurʾān") + " " + p.item.num
      : p.item.title_en || (history() && p.item.title)) ||
    ref();
  const arabic = () => plainShareText(p.item.body);
  const english = () => plainShareText(p.item.body_en);
  const englishAyah = () =>
    [
      ...(p.item.verses || [])
        .filter((v: Row) => v.body_en)
        .map(
          (v: Row, i: number) =>
            (i ? v.num.split(":")[1] : v.num) + " " + plainShareText(v.body_en),
        ),
      "— " + p.item.translationName,
    ].join("\n");
  const arabicAyah = (portable = false) =>
    (p.item.verses || [])
      .map(
        (v: Row) =>
          verseScriptBody(plainShareText(portable ? v.portableArabic : v.body), portable ? "body" : v.scriptField) +
          " " + verseScriptEnding(Number(v.num.split(":")[1]), portable ? "body" : v.scriptField),
      )
      .join(" ");
  const caption = () =>
    quran() ? englishAyah() : (draft()?.english ?? english());
  const postPath = () =>
    quran() && p.item.translationAlias
      ? "/quran/" + encodeURIComponent(p.item.translationAlias) + path()
      : path();
  return (
    <>
      <Show when={p.open && !editing()}>
        <ShareOptions
          print={p.print}
          title={title()}
          path={path()}
          text={
            history()
              ? [title(), english() || arabic(), "hadithunlocked.com"].join(
                  "\n\n",
                )
              : (draft()?.text ??
                [
                  quran() || p.item.title_en ? title() : "",
                  quran() ? arabicAyah() : arabic(),
                  quran() ? englishAyah() : english(),
                  ref(),
                  siteBrand(path()).domain,
                ]
                  .filter(Boolean)
                  .join("\n\n"))
          }
          draft={
            history()
              ? {
                  path: path(),
                  title: title(),
                  arabic: "",
                  english: "",
                  description: english() || arabic(),
                }
              : {
                  path: postPath(),
                  title: title(),
                  arabic:
                    draft()?.arabic ?? (quran() ? arabicAyah(true) : arabic()),
                  english:
                    !quran() && caption()
                      ? caption() + " — " + ref()
                      : caption(),
                }
          }
          image={
            history()
              ? undefined
              : () => {
                  setMounted(true);
                  setEditing(true);
                }
          }
          close={close}
        />
      </Show>
      <Show when={mounted()}>
        <HadithShare
          open={editing() && p.open}
          onDraft={setDraft}
          path={path()}
          book={p.book}
          item={p.item}
          context={p.context}
          bookReading={p.bookReading}
          close={close}
        />
      </Show>
    </>
  );
}

import { defaultTranslationAlias } from "../../../../shared/quran-translation";
import { verseScriptBody, verseScriptEnding } from "../../../../shared/verse-script";
import { createEffect, createSignal, on, Show } from "solid-js";
import { load, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { portableAyah } from "./quran-selection-copy";
import { shareRows, shareVerseText } from "./share-rows";
import { RecordShare } from "../hadith/record-share";
import { devicePreferences } from "../settings/preferences";
import { script } from "../settings/reader-settings";

const quran = {
  alias: "quran",
  type: "quran",
  shortName: "القرآن",
  shortName_en: "Qurʾān",
};

export function QuranShare(p: {
  reference: string;
  alias?: string;
  item?: Row;
  open?: boolean;
  close?: () => void;
  scriptField?: string;
  label?: string;
  print?: () => void;
}) {
  const [active, setActive] = createSignal(false),
    [record, setRecord] = createSignal<Row>();
  const [error, setError] = createSignal(""),
    [retry, setRetry] = createSignal(0);
  const open = () => p.open ?? active();
  const close = () => {
    setActive(false);
    p.close?.();
  };
  let revision = 0,
    lastKey = "";
  createEffect(
    on(
      () =>
        [
          p.reference,
          p.alias,
          open(),
          retry(),
          p.scriptField || script(),
        ] as const,
      ([reference, alias, opened, , field]) => {
        const own = ++revision;
        if (!opened) return;
        const selected =
          alias ||
          devicePreferences().translations?.preferredAlias ||
          defaultTranslationAlias;
        const key = [reference, selected, field].join("/");
        if (record() && lastKey === key) return;
        setRecord(undefined);
        setError("");
        const chapter = reference.split(":")[0];
        const source =
          p.item?.num === reference && p.item.body_ar_alt
            ? Promise.resolve({ items: [p.item] })
            : shareRows("/pages/quran:" + reference);
        Promise.all([
          source,
          shareRows(
            "/pages/quran/" +
              encodeURIComponent(selected) +
              "/quran:" +
              reference,
          ),
          load("/pages/quran/" + chapter + "?limit=100"),
        ])
          .then(([arabic, translation, outline]) => {
            if (revision !== own) return;
            const seen = new Set<number>();
            const verses = arabic.items.map((row) => {
              const number = Number(row.num.split(":")[1]);
              const match = translation.items.find(
                (entry) => entry.ayahFrom <= number && entry.ayahTo >= number,
              );
              if (!match)
                throw Error(
                  "The selected translation is unavailable for this passage.",
                );
              const duplicate = seen.has(match.id);
              seen.add(match.id);
              const scriptField = row[field] ? field : "body";
              return {
                scriptField,
                ending: verseScriptEnding(number, scriptField),
                num: row.num,
                body: verseScriptBody(row[scriptField] || "", scriptField),
                portableArabic: portableAyah(row) || row.body,
                body_en: duplicate
                  ? ""
                  : shareVerseText(
                      match.text_en || match.text_ur || match.text || "",
                    ),
              };
            });
            if (!verses.length)
              throw Error("The selected passage is unavailable.");
            const section = outline.headings?.items?.find(
              (h: Row) =>
                Number(h.start?.split(":")[1]) <=
                  Number(verses[0].num.split(":")[1]) &&
                Number(h.end?.split(":")[1]) >=
                  Number(verses[0].num.split(":")[1]),
            );
            lastKey = key;
            setRecord({
              num: reference,
              verses,
              body: verses.map((v) => v.body).join(" "),
              body_en: verses
                .map((v) => v.body_en)
                .filter(Boolean)
                .join(" "),
              portableArabic: verses.map((v) => v.portableArabic).join(" "),
              translationName: translation.book?.shortName_en || selected,
              translationAlias: selected,
              h1_title_en: outline.heading?.title_en,
              h2_title_en: section?.title_en,
            });
          })
          .catch((err) => {
            if (own === revision)
              setError(err.message || "Could not load the selected ayah.");
          });
      },
    ),
  );
  const label = () =>
    p.label ||
    (p.reference.includes("-")
      ? "Share selected ayahs"
      : "Share selected ayah");
  return (
    <>
      <Show when={p.open === undefined}>
        <button
          aria-label={label()}
          title={label()}
          onClick={() => setActive(true)}
        >
          <Icon name="share" />
        </button>
      </Show>
      <Show when={open() && !record()}>
        <span role="status">
          {error() || "Loading share options…"}{" "}
          <Show when={error()}>
            <button onClick={() => setRetry((n) => n + 1)}>Retry</button>
          </Show>{" "}
          <button onClick={close}>Cancel</button>
        </span>
      </Show>
      <Show when={record()} keyed>
        {(item) => (
          <RecordShare item={item} book={quran} open={open()} close={close} print={p.print} />
        )}
      </Show>
    </>
  );
}

import { CountPill } from "../../shared/count-pill";
import { Icon } from "../../shared/icon";
import { createResource, createSignal, For, Show, Suspense } from "solid-js";
import { devicePreferences } from "../settings/preferences";
import { json, load, type Row } from "../../shared/data";
import { passageFragments } from "../reader/passage-text";
import { ArabicVerse } from "./quran-verse-words";

function quantity(value: number, singular: string, plural = singular + "s") {
  return value + " " + (Number(value) === 1 ? singular : plural);
}

function percent(value: number) {
  const n = Number(value);
  return (Number.isInteger(n) ? n : n.toFixed(2)) + "%";
}

export function RelatedAyah(p: {
  verse: Row;
  prefix?: string;
  similar?: boolean;
  referenceLabel?: string;
  onTranslations?: (verse: Row) => void;
}) {
  const v = () => p.verse;
  const translation = () => v().text_en || v().text_ur || v().text || "";
  return (
    <article class="quran-related-ayah">
      <Show when={p.onTranslations}>
        <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none"
          aria-haspopup="dialog" aria-label={"View translations of Quran " + v().ref}
          onClick={() => p.onTranslations?.(v())}>
          <Icon name="translate" /> Translations
        </button>
      </Show>
      <a href={(p.prefix || "") + "/quran:" + v().ref} aria-label={"Quran " + v().ref}>{p.referenceLabel ? <bdi lang="ar" dir="rtl">{p.referenceLabel}</bdi> : v().ref}</a>
      <div class="quran-related-arabic" lang="ar" dir="rtl"><ArabicVerse verse={v()} marker highlights={v().highlights} /></div>
      <div class="quran-related-translation" dir="auto" lang={v().text_en ? "en" : v().text_ur ? "ur" : "ar"}>
        <div innerHTML={passageFragments(translation().replace(/\[\^[^\]]+\]/g, ""), "", "related-" + v().ref).body} />
        <Show when={v().translator}>
          <span class="quran-study-attribution"> — {v().translator}</span>
        </Show>
      </div>
      <Show when={p.similar}>
        <footer>Match: {quantity(v().matched_words_count, "word")} · Coverage: {percent(v().coverage)} · Similarity: {percent(v().similarity_score)}</footer>
      </Show>
    </article>
  );
}

export function AyahStudy(p: {
  refNum: string;
  kinds?: string[];
  related?: boolean;
  arabic?: string;
  versePrefix?: string;
  work?: string;
}) {
  const [counts] = createResource(
    () => p.related && p.refNum,
    (ref) =>
      load(
        "/reader/quran/ayah-study/" + ref.replace(":", "/") + "/counts",
      ).catch(() => undefined),
  );

  return (
    <div class="ayah-disclosures">
      <For
        each={[
          ["words", "Word study"],
          ["similar", "Similar ayat"],
          ["phrases", "Similar phrases (Mutashābihāt)"],
        ].filter(([kind]) =>
          p.related
            ? Number(counts()?.[kind]) > 0
            : !p.kinds || p.kinds.includes(kind),
        )}
      >
        {([kind, label]) => {
          const [open, setOpen] = createSignal(false),
            [offset, setOffset] = createSignal(0);
          const [data, { refetch }] = createResource(
            () =>
              open() &&
              "/reader/quran/ayah-study/" +
                p.refNum.replace(":", "/") +
                "/" +
                (kind === "phrases" ? "phrase-groups" : kind) +
                "?offset=" +
                offset() + "&work=" + encodeURIComponent(p.work || "en-khattab"),
            async (key) => {
              try {
                return { ...(await load(key)), error: "" } as Row;
              } catch (e) {
                return { error: (e as Error).message } as Row;
              }
            },
          );
          return (
            <details onToggle={(e) => setOpen(e.currentTarget.open)}>
              <summary class="ui-disclosure-summary">
                <Show when={p.related}>
                  <Icon name={kind === "similar" ? "intersect" : "subtract"} />
                </Show>{" "}
                <span>{kind === "phrases" ? <>Similar phrases <span class="quran-related-name">(Mutashābihāt)</span></> : label}</span>{" "}
                <Show when={p.related}>
                  <CountPill>{counts()?.[kind]}</CountPill>
                </Show>
              </summary>
              <Show when={open()}>
                <Suspense
                  fallback={<p role="status">Loading {label.toLowerCase()}…</p>}
                >
                  <Show when={data()}>
                    {(d) => (
                      <>
                        <Show when={d().error}>
                          <p role="alert">
                            {d().error}{" "}
                            <button onClick={() => refetch()}>Retry</button>
                          </p>
                        </Show>
                        <div class={kind === "words" ? undefined : "quran-related-list"}>
                          <For each={d().items} fallback={!d().error && <p>No entries for this ayah.</p>}>
                            {(r) => {
                              if (kind === "similar") return <RelatedAyah verse={r} prefix={p.versePrefix} similar />;
                              if (kind === "words") return (
                                <div><span dir="rtl" lang="ar">{r.text}</span> · {r.meaning_en} <small dir="rtl">{r.root}</small></div>
                              );
                              return (
                                <article class="quran-related-phrase">
                                  <div class="quran-related-phrase-text" dir="rtl" lang="ar">
                                    {p.arabic?.trim().split(/\s+/).slice(r.word_from - 1, r.word_to).join(" ") || `Words ${r.word_from}–${r.word_to}`}
                                  </div>
                                  <footer>Repeated {quantity(r.occurrence_count, "time")} in {quantity(r.ayah_count, "ayah", "ayat")} across {quantity(r.surah_count, "surah")}.</footer>
                                  <details class="quran-related-matches">
                                    <summary class="ui-disclosure-summary">View matching ayat <CountPill>{r.matches.length}</CountPill></summary>
                                    <div class="quran-related-list">
                                      <For each={r.matches}>{(verse) => <RelatedAyah verse={verse as Row} prefix={p.versePrefix} />}</For>
                                    </div>
                                  </details>
                                </article>
                              );
                            }}
                          </For>
                        </div>
                        <Show when={offset() > 0}>
                          <button onClick={() => setOffset(offset() - 25)}>
                            Previous entries
                          </button>
                        </Show>
                        <Show when={d().nextOffset != null}>
                          <button onClick={() => setOffset(d().nextOffset)}>
                            More entries
                          </button>
                        </Show>
                      </>
                    )}
                  </Show>
                </Suspense>
              </Show>
            </details>
          );
        }}
      </For>
    </div>
  );
}

export async function ayahAudioUrl(ref: string) {
  const clips: Row[] = await json(
    "/reader/quran/audio/" + ref.replace(":", "/"),
  );
  if (!clips.length) throw Error("Audio unavailable for this ayah.");
  const clip =
    clips.find(
      (row) => row.slug === devicePreferences().audio?.preferredReciter,
    ) || clips[0];
  return (
    clip.audio_url.split("#")[0] +
    "#t=" +
    clip.start_ms / 1000 +
    "," +
    clip.end_ms / 1000
  );
}

export { AyahDialog } from "./ayah-dialog";

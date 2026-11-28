import { loadDrawerNavigation } from "./quran-navigation-data";
import {printReading} from "./print-reading";
import { devicePreferences } from "./preferences";
import { useLocation } from "@solidjs/router";
import { script } from "./reader-settings";
import { json } from "./data";
import { createResource, createSignal, onCleanup, For, Show } from "solid-js";
import type { Row } from "./data";
import { Icon } from "./unlocked-shell";

export function MushafPage(p: {
  lines: Row[];
  words: Row[];
  practice: boolean;
  page: number;
  leaf?: boolean;
  format: (text: string) => string;
}) {
  const loc = useLocation();
  const edition = () =>
    new URLSearchParams(loc.search).get("script") ||
    (
      { body_indopak: "indo-pak", body_warsh: "warsh" } as Record<
        string,
        string
      >
    )[script()] ||
    "uthmani";
  const [selected, setSelected] = createSignal<Row>();
  let dialog!: HTMLDialogElement;
  let book!: HTMLDialogElement;
  const [opening, setOpening] = createSignal(0),
    [reciting, setReciting] = createSignal(false);
  const [spread] = createResource(
    () => opening() || false,
    async (page) => {
      try {
        return {
          pages: await json(
            "/reader/quran/page-batch/" +
              (page < 604 ? page + "," + (page + 1) : page),
          ),
          error: "",
        };
      } catch (e) {
        return { pages: [], error: (e as Error).message };
      }
    },
  );
  const [clip] = createResource(
    () =>
      reciting() && selected() && selected()!.surah + "/" + selected()!.ayah,
    async (key) => {
      try {
        const clips: Row[] = await json("/reader/quran/audio/" + key);
        const c =
          clips.find(
            (c) => c.slug === devicePreferences().audio?.preferredReciter,
          ) || clips[0];
        return c
          ? c.audio_url.split("#")[0] +
              "#t=" +
              c.start_ms / 1000 +
              "," +
              c.end_ms / 1000
          : "";
      } catch {
        return "";
      }
    },
  );
  const ref = (w: Row) => w.surah + ":" + w.ayah;
  const [alternate] = createResource(
    () => {
      const refs = [...new Set(p.words.map(ref))];
      return refs.length && ["indo-pak", "warsh"].includes(edition())
        ? "/reader/quran/script/" +
            edition() +
            "?refs=" +
            encodeURIComponent(refs.join(","))
        : false;
    },
    async (path) => (await json(path)).wordsByAyah,
  );
  const token = (w: Row) =>
    alternate()?.[ref(w)]?.find((x: Row) => Number(x.word) === Number(w.word))
      ?.text ||
    w.source_text ||
    w.text;
  const [shown, setShown] = createSignal(new Set<number>());
  const [auto, setAuto] = createSignal(false);
  let leaf!:HTMLElement;
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  onCleanup(() => timers.forEach(clearTimeout));
  const words = () => p.words.filter((w) => !Number(w.is_ayah_marker));
  const id = (w: Row) => Number(w.global_word_id);
  const [navigation] = createResource(() => !p.leaf, loadDrawerNavigation);
  const firstSurah = () => navigation()?.surahs.find(s => s.num === Number(words()[0]?.surah));
  const firstJuz = () => {
    const word = words()[0];
    if (!word) return;
    return navigation()?.juz.filter(j => {
      const [surah, ayah] = j.ref.split(":").map(Number);
      return surah < word.surah || (surah === Number(word.surah) && ayah <= word.ayah);
    }).at(-1);
  };
  const sameAyah = (a: Row, b: Row) => a.surah === b.surah && a.ayah === b.ayah;
  function toggle(items: Row[], visible: boolean) {
    const next = new Set(shown());
    for (const w of items) {
      clearTimeout(timers.get(id(w)));
      timers.delete(id(w));
      if (visible) next.add(id(w));
      else next.delete(id(w));
    }
    setShown(next);
  }
  function tap(w: Row) {
    if (Number(w.is_ayah_marker)) {
      const ayah = words().filter((a) => sameAyah(w, a));
      toggle(
        ayah,
        ayah.some((a) => !shown().has(id(a))),
      );
      return;
    }
    const visible = !shown().has(id(w));
    toggle([w], visible);
    if (visible && auto())
      timers.set(
        id(w),
        setTimeout(() => toggle([w], false), 2500),
      );
  }
  function turn(reveal: boolean) {
    const eligible = words().filter((w) => shown().has(id(w)) !== reveal);
    const chosen = reveal ? eligible[0] : eligible.at(-1);
    if (chosen)
      toggle(
        words().filter((w) => sameAyah(w, chosen)),
        reveal,
      );
  }
  return (
    <>
      <Show when={!p.leaf}><button onClick={()=>void printReading(leaf,"Mushaf · Page "+p.page)}>Print current page</button></Show>
      <Show when={!p.leaf && !p.practice}>
        <button
          aria-label="Open full-screen book"
          onClick={() => {
            setOpening(p.page % 2 ? p.page : p.page - 1);
            book.showModal();
          }}
        >
          <Icon name="arrows-fullscreen" />
        </button>
        <dialog ref={book} class="mushaf-spread" onClose={() => setOpening(0)}>
          <div class="tools d-flex flex-wrap align-items-center">
            <button
              aria-label="Previous spread"
              disabled={opening() <= 1}
              onClick={() => setOpening(opening() - 2)}
            >
              ‹
            </button>
            <label>
              Page{" "}
              <input
                type="number"
                min="1"
                max="604"
                value={opening()}
                onChange={(e) => {
                  const n = e.currentTarget.valueAsNumber;
                  if (n >= 1 && n <= 604 && Number.isInteger(n))
                    setOpening(n % 2 ? n : n - 1);
                }}
              />
            </label>
            <button
              aria-label="Next spread"
              disabled={opening() >= 603}
              onClick={() => setOpening(opening() + 2)}
            >
              ›
            </button>
            <button
              aria-label="Close full-screen Mushaf"
              onClick={() => book.close()}
            >
              <Icon name="x-lg" />
            </button>
          </div>
          <Show when={!spread.loading} fallback={<p>Loading…</p>}>
            <p role="status">{spread()?.error}</p>
            <div class="facing-pages" dir="rtl">
              <For each={spread()?.pages}>
                {(page) => (
                  <div>
                    <MushafPage
                      lines={page.lines}
                      words={page.words}
                      page={page.page}
                      leaf
                      practice={false}
                      format={p.format}
                    />
                    <small>{page.page}</small>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </dialog>
      </Show>
      <Show when={p.practice}>
        <div class="tools practice-tools d-flex flex-wrap align-items-center">
          <button
            aria-label={
              shown().size === words().length
                ? "Hide all words"
                : "View all words"
            }
            aria-pressed={shown().size === words().length}
            onClick={() => toggle(words(), shown().size !== words().length)}
          >
            <Icon name="eye" />
          </button>
          <button
            aria-label="Auto-hide clicked words"
            aria-pressed={auto()}
            onClick={() => {
              setAuto(!auto());
              if (!auto()) {
                timers.forEach(clearTimeout);
                timers.clear();
              }
            }}
          >
            <Icon name="clock" />
          </button>
          <button aria-label="Hide one ayah" onClick={() => turn(false)}>
            <Icon name="dash" />
          </button>
          <button aria-label="Reveal one ayah" onClick={() => turn(true)}>
            <Icon name="plus" />
          </button>
        </div>
      </Show>
      <article ref={leaf} class="mushaf" dir="rtl">
        <Show when={!p.leaf}>
          <div class="mushaf-navigation-meta" dir="ltr">
            <Show when={firstJuz()}>{j => <button class="quran-mushaf-navigation-label" data-bs-toggle="offcanvas" data-bs-target="#quran-navigation-rail"
              aria-controls="quran-navigation-rail" data-navigation-open-tab="juz" data-navigation-page={p.page} data-navigation-juz={j().num}
              aria-label={"Choose a Juz. Current Juz " + j().num + "."}>Juz {j().num}</button>}</Show>
            <Show when={firstSurah()}>{s => <button class="quran-mushaf-navigation-label" data-bs-toggle="offcanvas" data-bs-target="#quran-navigation-rail"
              aria-controls="quran-navigation-rail" data-navigation-open-tab="surah" data-navigation-page={p.page} data-navigation-surah={s().num}
              aria-label={"Choose a Surah. Current Surah " + s().num + "."}><span lang="ar">سُورَةُ {s().arabic}</span> · {s().num}</button>}</Show>
          </div>
        </Show>
        <For each={p.lines}>
          {(line) => (
            <p classList={{ "surah-header": line.line_type === "surah_name" }}>
              {line.line_type === "surah_name" ? (
                <img
                  alt={"سورة " + line.surah_number}
                  src={
                    "/static/img/quran/surah-header/names/" +
                    Number(line.surah_number) +
                    ".svg"
                  }
                />
              ) : line.line_type === "basmallah" ? (
                "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ"
              ) : (
                ""
              )}
              <For
                each={p.words.filter(
                  (w) =>
                    id(w) >= line.first_word_id && id(w) <= line.last_word_id,
                )}
              >
                {(w) => {
                  const marker = !!Number(w.is_ayah_marker);
                  const label = () =>
                    marker
                      ? "﴿" + Number(w.ayah).toLocaleString("ar-EG") + "﴾"
                      : p.format(token(w));
                  return (
                    <>
                      <Show
                        when={p.practice}
                        fallback={
                          <button
                            class="practice-word"
                            aria-label={"Play or study Quran " + ref(w)}
                            onClick={() => {
                              setSelected(w);
                              dialog.showModal();
                            }}
                          >
                            {label()}
                          </button>
                        }
                      >
                        <button
                          class="practice-word"
                          classList={{
                            concealed: !marker && !shown().has(id(w)),
                          }}
                          aria-label={
                            marker
                              ? "Toggle ayah " + w.surah + ":" + w.ayah
                              : shown().has(id(w))
                                ? label()
                                : "Reveal word " + w.word
                          }
                          onClick={() => tap(w)}
                        >
                          {label()}
                        </button>
                      </Show>{" "}
                    </>
                  );
                }}
              </For>
            </p>
          )}
        </For>
        <Show when={!p.leaf}><div class="text-center"><button class="quran-mushaf-navigation-label" data-bs-toggle="offcanvas" data-bs-target="#quran-navigation-rail"
          aria-controls="quran-navigation-rail" data-navigation-page={p.page} data-navigation-open-tab="page"
          aria-label={"Choose a Mushaf page. Current page " + p.page + "."}>{p.page}</button></div></Show>
      </article>
      <dialog
        class="surface-dialog catalog-details"
        ref={dialog}
        onClose={() => {
          setReciting(false);
          setSelected(undefined);
        }}
      >
        <button aria-label="Close" onClick={() => dialog.close()}>
          <Icon name="x-lg" />
        </button>
        <Show when={selected()}>
          {(w) => (
            <>
              <h2>Quran {ref(w())}</h2>
              <p dir="rtl" lang="ar">
                {token(w())}
              </p>
              <p>{w().source_meaning_en || w().meaning_en}</p>
              <div class="tools d-flex flex-wrap align-items-center">
                <button onClick={() => setReciting(!reciting())}>
                  {reciting() ? "Stop" : "Play selected ayah"}
                </button>
                <Show when={reciting() && !clip.loading}>
                  {clip() ? (
                    <audio controls autoplay src={clip()} />
                  ) : (
                    <span>Audio unavailable for this ayah.</span>
                  )}
                </Show>
                <a href={"/quran:" + ref(w())}>Study by ayah</a>
                <a
                  href={
                    "/notebook?cite=" + encodeURIComponent("/quran:" + ref(w()))
                  }
                >
                  Note
                </a>
                <a href={"/quran/translations/quran:" + ref(w())}>
                  Translations
                </a>
                <a href={"/quran/tafsir/mokhtasar/quran:" + ref(w())}>Tafsir</a>
              </div>
            </>
          )}
        </Show>
      </dialog>
    </>
  );
}

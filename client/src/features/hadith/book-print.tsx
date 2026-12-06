import { CanonicalLocation } from "./canonical-location";
import { readingOutline } from "./reading-outline";
import { onCleanup, createSignal, For, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { load, type Row } from "../../shared/data";
import { PassageField } from "../reader/passage-text";
import { TafsirPrintEntry, tafsirPrintChoices, tafsirPrintPage, tafsirPrintSection } from "../quran/tafsir-print";

export function BookPrint(p: { book: Row; page: Row; tafsir?: boolean; triggerId?: string }) {
  let dialog!: HTMLDialogElement;
  let returnFocus: HTMLElement | null = null;
  const [choices, setChoices] = createSignal<Row[]>([]),
    [mode, setMode] = createSignal("sections"),
    [start, setStart] = createSignal(0),
    [end, setEnd] = createSignal(0),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [pages, setPages] = createSignal<Row[]>([]);
  let generation = 0;
  const entry = () => p.page.items[0];
  onCleanup(() => generation++);
  async function choose(value: string) {
    const id = ++generation;
    setMode(value);
    setChoices([]);
    setError("");
    try {
      const items: Row[] = p.tafsir ? await tafsirPrintChoices(p.book, entry(), value === "chapters") : (
        await readingOutline(p.page, value === "chapters" ? undefined : Number(p.page.heading.h1))
      ).items.filter((h: Row) => value === "chapters" || (p.page.trail ? h.level === p.page.heading.level && h.parent === p.page.heading.parent : Number(h.level) === 2));
      if (id !== generation) return;
      const index = Math.max(
        0,
        items.findIndex(
          (h) => p.tafsir ? tafsirPrintSection(h, entry()) : p.page.trail ? h.id === (value === "chapters" ? p.page.chapter.id : p.page.heading.id) :
            Number(value === "chapters" ? h.h1 : h.h2) ===
            Number(value === "chapters" ? p.page.heading.h1 : p.page.heading.h2),
        ),
      );
      setChoices(items);
      setStart(index);
      setEnd(index);
    } catch (e) {
      if (id === generation) setError((e as Error).message);
    }
  }
  async function print(current: boolean) {
    if (busy()) return;
    setBusy(true);
    setError("");
    const request = generation;
    try {
      const output: Row[] = [];
      if (p.tafsir) {
        const r = entry();
        const selected = current ? [{id:r.id,level:2,h1:r.surah,start:r.surah+":"+r.ayahFrom,end:r.surah+":"+r.ayahTo,
          title_en:r.surah+":"+r.ayahFrom+(r.ayahTo > r.ayahFrom ? "-"+r.ayahTo : "")}] : choices().slice(start(),end()+1);
        const seen = new Set<number>();
        for (const heading of selected) {
          if (generation !== request) return;
          const page = await tafsirPrintPage(p.book, heading, seen, current ? p.page.items : undefined);
          if (page) output.push(page);
        }
      } else if (current) {
        output.push(p.page);
      } else {
        for (const h of choices().slice(start(), end() + 1)) {
          const chapter = mode() === "chapters";
          const inRange = (path?: string | null) => {
            const pathname = path?.split("?")[0];
            return pathname === h.path || (chapter && pathname?.startsWith(h.path + "/"));
          };
          const visited = new Set<string>();
          let path: string | null = h.href;
          while (path) {
            if (visited.has(path)) throw Error("This reading range repeats a page.");
            visited.add(path);
            const section = await load("/pages" + path);
            if (section.canonical && inRange(section.canonical)) {
              path = section.canonical;
              continue;
            }
            output.push(section);
            const next: string | null = section.next;
            // A chapter may mix section-owned passages and passages attached
            // directly to the chapter. Follow the reader's order for both.
            path = inRange(next) ? next : null;
          }
        }
      }
      if (generation !== request || !dialog.open) return;
      if (!output.length) throw Error("No sections in this range.");
      setPages(output);
      await document.fonts.ready;
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
      const thumbnails = document.querySelectorAll<HTMLImageElement>(".book-printout .markdown-video-thumbnail img");
      await Promise.all(Array.from(thumbnails, image => {
        image.loading = "eager";
        return image.decode().catch(() => {});
      }));
      if (generation !== request || !dialog.open) return;
      dialog.close();
      window.addEventListener("afterprint", () => setPages([]), { once: true });
      window.print();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button hidden={p.tafsir} id={p.triggerId || "chapter-print"} class="chapter-print" title="Print book" aria-label="Print book"
        onClick={e => {
          const menu = e.currentTarget.closest("details");
          returnFocus = menu?.open ? menu.querySelector("summary") : null;
          dialog.showModal();
          void choose(!p.tafsir && p.page.heading.level === 1 ? "chapters" : "sections");
        }}
      >
        <i class="bi bi-printer" aria-hidden="true" /> Print book
      </button>
      <Portal><dialog class="book-print-dialog" ref={dialog} aria-label="Print book" onClose={() => {generation++;returnFocus?.focus({ preventScroll: true });}}>
        <h2>Print book</h2>
        <label>
          Range{" "}
          <select
            disabled={busy()}
            value={mode()}
            onChange={(e) => void choose(e.currentTarget.value)}
          >
            <Show when={p.tafsir || p.page.heading.level > 1}>
              <option value="sections">Sections in this chapter</option>
            </Show>
            <option value="chapters">Chapters</option>
          </select>
        </label>
        <For each={["Start", "End"]}>
          {(key) => (
            <label>
              {key}{" "}
              <select
                disabled={busy()}
                onChange={(e) => {
                  const i = Number(e.currentTarget.value);
                  if (key === "Start") {
                    setStart(i);
                    setEnd(Math.max(end(), i));
                  } else setEnd(i);
                }}
              >
                <For each={choices()}>
                  {(h, i) => (
                    <option
                      value={i()}
                      selected={i() === (key === "Start" ? start() : end())}
                      disabled={key === "End" && i() < start()}
                    >
                      {h.code || Number(h.level === 1 ? h.h1 : h.h2)}.{" "}
                      {h.title_en || h.title}
                    </option>
                  )}
                </For>
              </select>
            </label>
          )}
        </For>
        <p role="status">{error() || (busy() ? "Preparing pages…" : "")}</p>
        <button
          disabled={busy() || !choices().length}
          onClick={() => void print(false)}
        >
          Print range
        </button>
        <button disabled={busy()} onClick={() => void print(true)}>
          Print current page
        </button>
        <button disabled={busy()} onClick={() => dialog.close()}>
          Cancel
        </button>
      </dialog></Portal>
      <Show when={pages().length}>
        <Portal>
          <main class="book-printout">
            <h1>
              {p.book.shortName_en} · {p.book.shortName}
            </h1>
            <For each={pages()}>
              {(page, i) => (
                <section>
                  <Show when={page.heading.id !== pages()[i() - 1]?.heading.id}>
                    <h2>
                      {page.heading.title_en}{" "}
                      <span dir="rtl">{page.heading.title}</span>
                    </h2>
                    <PassageField row={page.heading} field="intro_en" />
                    <PassageField row={page.heading} field="intro" />
                  </Show>
                  <For each={page.items}>
                    {(r) => (
                      <Show when={p.tafsir} fallback={<article>
                        <h3>
                          {p.book.alias}:{r.displayNumber || r.num}
                        </h3>
                        <For each={["en", "ar"] as const}>
                          {(lang) => {
                            const suffix = lang === "en" ? "_en" : "";
                            return (
                              <div>
                                <Show when={r["title" + suffix]}>
                                  <h4 lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>{r["title" + suffix]}</h4>
                                </Show>
                                <PassageField row={r} field={"chain"+suffix} prefix={`print-${r.id}-chain${suffix}`} />
                                <PassageField row={r} field={"body"+suffix} noteField={"footnote"+suffix}
                                  history={p.book.type === "sirah"} prefix={"print-" + r.id + lang} />
                                <PassageField row={r} field={"note"+suffix} prefix={`print-${r.id}-note${suffix}`} />
                                <CanonicalLocation path={r.canonicalPath} book={p.book} arabic={lang === "ar"} />
                              </div>
                            );
                          }}
                        </For>
                      </article>}>
                        <TafsirPrintEntry entry={r} ayahs={page.ayahs}/>
                      </Show>
                    )}
                  </For>
                </section>
              )}
            </For>
          </main>
        </Portal>
      </Show>
    </>
  );
}

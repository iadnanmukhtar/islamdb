import { createSignal, For, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { load, type Row } from "./data";
import { PassageText } from "./passage-text";
import { Markdown } from "./text";

export function BookPrint(p: { book: Row; heading: Row }) {
  let dialog!: HTMLDialogElement;
  const [choices, setChoices] = createSignal<Row[]>([]),
    [mode, setMode] = createSignal("sections"),
    [start, setStart] = createSignal(0),
    [end, setEnd] = createSignal(0),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [pages, setPages] = createSignal<Row[]>([]);
  const outline = (chapter?: number) =>
    load(
      "/reader/hadith/" +
        encodeURIComponent(p.book.alias) +
        "/outline" +
        (chapter === undefined ? "" : "/" + chapter),
    );
  let generation = 0;
  async function choose(value: string) {
    const id = ++generation;
    setMode(value);
    setChoices([]);
    setError("");
    try {
      const items: Row[] = (
        await outline(value === "chapters" ? undefined : Number(p.heading.h1))
      ).items.filter((h: Row) => value === "chapters" || Number(h.level) === 2);
      if (id !== generation) return;
      const index = Math.max(
        0,
        items.findIndex(
          (h) =>
            Number(value === "chapters" ? h.h1 : h.h2) ===
            Number(value === "chapters" ? p.heading.h1 : p.heading.h2),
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
    try {
      const paths: string[] = [];
      if (current) paths.push(location.pathname + location.search);
      else
        for (const h of choices().slice(start(), end() + 1)) {
          if (mode() === "chapters" && h.firstSection != null) {
            const sections = await outline(Number(h.h1));
            paths.push(
              ...sections.items
                .filter((s: Row) => Number(s.level) === 2)
                .map((s: Row) => s.href),
            );
          } else paths.push(h.href);
        }
      const output: Row[] = [];
      for (const path of paths) {
        const url = new URL(path, location.origin);
        let more = true;
        while (more) {
          const section = await load("/pages" + url.pathname + url.search);
          output.push(section);
          more = !current && section.nextOffset != null;
          if (more) url.search = "?offset=" + Number(section.nextOffset);
        }
      }
      if (!output.length) throw Error("No sections in this range.");
      setPages(output);
      await document.fonts.ready;
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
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
      <button
        onClick={() => {
          dialog.showModal();
          void choose(p.heading.level === 1 ? "chapters" : "sections");
        }}
      >
        Print book
      </button>
      <dialog class="book-print-dialog" ref={dialog} aria-label="Print book">
        <h2>Print book</h2>
        <label>
          Range{" "}
          <select
            disabled={busy()}
            value={mode()}
            onChange={(e) => void choose(e.currentTarget.value)}
          >
            <Show when={p.heading.level > 1}>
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
                      {Number(h.level === 1 ? h.h1 : h.h2)}.{" "}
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
      </dialog>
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
                    <Markdown text={page.heading.intro_en} />
                    <Markdown arabic text={page.heading.intro} />
                  </Show>
                  <For each={page.items}>
                    {(r) => (
                      <article>
                        <h3>
                          {p.book.alias}:{r.displayNumber || r.num}
                        </h3>
                        <For each={["en", "ar"] as const}>
                          {(lang) => {
                            const suffix = lang === "en" ? "_en" : "";
                            return (
                              <div>
                                <Markdown
                                  arabic={lang === "ar"}
                                  text={r["chain" + suffix]}
                                />
                                <PassageText
                                  lang={lang}
                                  prefix={"print-" + r.id + lang}
                                  body={r["body" + suffix]}
                                  notes={r["footnote" + suffix]}
                                />
                                <Markdown
                                  arabic={lang === "ar"}
                                  text={r["note" + suffix]}
                                />
                              </div>
                            );
                          }}
                        </For>
                      </article>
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

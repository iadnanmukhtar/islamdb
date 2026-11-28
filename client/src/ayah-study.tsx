import { Suspense, createResource, createSignal, For, Show } from "solid-js";
import { load, type Row } from "./data";
import { Markdown } from "./text";
export function AyahStudy(p: { refNum: string }) {
  return (
    <div class="ayah-disclosures">
      <For
        each={[
          ["words", "Word study"],
          ["similar", "Similar ayat"],
          ["phrases", "Mutashabihat"],
        ]}
      >
        {([kind, label]) => {
          const [open, setOpen] = createSignal(false),
            [offset, setOffset] = createSignal(0);
          const [data] = createResource(
            () =>
              open() &&
              "/reader/quran/ayah-study/" +
                p.refNum.replace(":", "/") +
                "/" +
                kind +
                "?offset=" +
                offset(),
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
              <summary>{label}</summary>
              <Show when={data()}>
                {(d) => (
                  <>
                    <Show when={d().error}>
                      <p role="alert">{d().error}</p>
                    </Show>
                    <For
                      each={d().items}
                      fallback={!d().error && <p>No entries for this ayah.</p>}
                    >
                      {(r, i) => (
                        <div>
                          <Show
                            when={kind === "words"}
                            fallback={
                              <>
                                <Show
                                  when={
                                    kind === "phrases" &&
                                    d().items[i() - 1]?.phrase_id !==
                                      r.phrase_id
                                  }
                                >
                                  <h4>
                                    Words {r.word_from}–{r.word_to}
                                  </h4>
                                </Show>
                                <a href={"/quran:" + r.ref}>Quran {r.ref}</a>
                                <Markdown arabic text={r.body} />
                                <Markdown text={r.body_en} />
                              </>
                            }
                          >
                            <span dir="rtl" lang="ar">
                              {r.text}
                            </span>{" "}
                            · {r.meaning_en} <small dir="rtl">{r.root}</small>
                          </Show>
                        </div>
                      )}
                    </For>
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
            </details>
          );
        }}
      </For>
    </div>
  );
}

export function AyahDialog(p: { refNum: string }) {
  let dialog!: HTMLDialogElement;
  const [tab, setTab] = createSignal("translations"),
    [opened, setOpened] = createSignal(false);
  const route = () =>
    tab() === "translations"
      ? "/quran/translations/quran:" + p.refNum
      : "/quran/tafsir/jalalayn/quran:" + p.refNum;
  const [entries] = createResource(
    () => opened() && route(),
    async (url) => {
      try {
        return await load("/pages" + url);
      } catch (e) {
        return { error: (e as Error).message, items: [] };
      }
    },
  );
  return (
    <>
      <button
        onClick={() => {
          dialog.showModal();
          setOpened(true);
        }}
      >
        Study ayah {p.refNum}
      </button>
      <dialog
        aria-label={"Study Quran " + p.refNum}
        class="surface-dialog catalog-details ayah-dialog"
        ref={dialog}
        onClose={() => setOpened(false)}
      >
        <button aria-label="Close" onClick={() => dialog.close()}>
          ×
        </button>
        <h2>Quran {p.refNum}</h2>
        <div class="tools d-flex flex-wrap align-items-center">
          <For each={["translations", "tafsir"]}>
            {(kind) => (
              <button
                aria-pressed={tab() === kind}
                onClick={() => setTab(kind)}
              >
                {kind === "tafsir" ? "Tafsir" : "Translations"}
              </button>
            )}
          </For>
          <a href={route()}>Open full page</a>
        </div>
        <Suspense fallback={<p>Loading…</p>}><Show when={entries()?.error}>
          <p role="alert">{entries()?.error}</p>
        </Show>
        <For each={entries()?.items}>
          {(r: Row) => (
            <article>
              <b>{r.alias}</b>
              <Markdown arabic text={r.text} />
              <Markdown text={r.text_en || r.text_ur} />
            </article>
          )}
        </For></Suspense>
      </dialog>
    </>
  );
}

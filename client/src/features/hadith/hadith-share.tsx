import { CanonicalLocation, SourceLocation } from "./canonical-location";
import { verseScriptBody, verseScriptEnding } from "../../../../shared/verse-script";
import { siteBrand } from "../../shared/site-brand";
import { arabicHadithNumber as digits } from "./hadith-number";
import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
} from "solid-js";
import { json, load, type Row } from "../../shared/data";
import { html, sourceMarkdown } from "../../shared/text";
import { Icon } from "../../shared/icon";
import { shareRows, shareVerseText } from "../quran/share-rows";
import { devicePreferences } from "../settings/preferences";
import { dismissShareBackdrop, ShareComposer } from "./share-composer";

function EditableBody(p: { source: string; editing: boolean }) {
  let node!: HTMLDivElement;
  const incomingText = createMemo(() => p.source);
  let source = "";
  function render() {
    node.innerHTML = html(sourceMarkdown.parse(source, { async: false }) as string);
  }
  createEffect(() => {
    source = incomingText();
    render();
  });
  return (
    <div
      class="hadith-share-text"
      ref={node}
      contentEditable={p.editing}
      onFocus={() => {
        if (p.editing) {
          node.innerText = source;
          node.classList.add("editing-markdown");
        }
      }}
      onBlur={() => {
        if (node.classList.contains("editing-markdown")) {
          source = node.innerText;
          node.classList.remove("editing-markdown");
          render();
        }
      }}
    />
  );
}

const shortHeading = (value: string) =>
  value.length <= 60
    ? value
    : value.slice(0, 58).replace(/\s+\S*$/, "") + "...";

export function HadithShare(p: {
  book: Row;
  item: Row;
  bookReading?: boolean;
  path?: string;
  context?: Row[];
  close: () => void;
  open?: boolean;
  onDraft?: (draft: {
    title: string;
    text: string;
    arabic: string;
    english: string;
    path?: string;
  }) => void;
}) {
  let dialog!: HTMLDialogElement, card!: HTMLElement, inner!: HTMLDivElement;
  let fitFrame = 0,
    renderTimer = 0,
    revision = 0,
    lastEnglishSize = 100,
    editionRequest = 0;
  let prepared: Promise<Blob> | undefined;
  const [format, setFormat] = createSignal<"portrait" | "square">("portrait");
  const [editing, setEditing] = createSignal(false),
    [logo, setLogo] = createSignal(true);
  const [ar, setAr] = createSignal(100),
    [en, setEn] = createSignal(100);
  const [message, setMessage] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  const [composer, setComposer] = createSignal<Blob>();
  const [hasMenu, setHasMenu] = createSignal(false),
    [menuOpen, setMenuOpen] = createSignal(false);
  const [translations, setTranslations] = createSignal<Row[]>([]),
    [selected, setSelected] = createSignal(["en"]);
  const [languageError, setLanguageError] = createSignal(""),
    [editionBusy, setEditionBusy] = createSignal(false);
  const [editions, setEditions] = createSignal<Row[]>([]);
  const item = () => p.item;
  const quran = () => p.book.alias === "quran";
  const brand = () => siteBrand(quran() ? "/quran" : "/");
  const num = () => String(item().displayNumber || item().num);
  const reference = () => p.path?.slice(1) || p.book.alias + ":" + num();
  const baseAlias = () => item().translationAlias || "";
  const verses = (): Row[] =>
    item().verses?.length ? item().verses : [item()];
  const verseText = (ref: string, body: string) =>
    "<sup>" + ref + "</sup> " + shareVerseText(body);
  const baseText = () =>
    verses()
      .map(
        (v, index) =>
          v.body_en &&
          verseText(index ? v.num.split(":")[1] : v.num, v.body_en),
      )
      .filter(Boolean)
      .join(" ");
  const [edition, setEdition] = createSignal({
    alias: baseAlias(),
    name: item().translationName || "Khattab",
    text: quran() ? baseText() : item().body_en || "",
    lang: "en",
  });
  const title = () => item().title_en || item().title || "";
  const arabic = () =>
    quran()
      ? verses()
          .map(
            (v) =>
              v.body &&
              v.body + " " + v.ending,
          )
          .filter(Boolean)
          .join(" ")
      : item().body || "";
  const english = () => (quran() ? edition().text : item().body_en || "");
  const grade = () => item().primaryGrades?.[0];
  const report = () =>
    !quran() && p.book.type !== "sirah" && !Number(item().remark);
  const headings = () => (p.context || []).filter((h) => Number(h.level) <= 2);
  const sourceTitle = () => {
    if (quran())
      return [
        "Qurʾān",
        item().h1_title_en,
        item().h2_title_en && "Passage " + shortHeading(item().h2_title_en),
      ]
        .filter(Boolean)
        .join(" > ");
    const context = headings().map(
      (h) =>
        (Number(h.level) === 2 ? "§ " : "") +
        shortHeading(
          h.title_en || (Number(h.level) === 2 ? "Section" : "Chapter"),
        ),
    );
    return [p.book.shortName_en, ...context].filter(Boolean).join(" > ");
  };
  function narrator(arabic: boolean) {
    if (!report()) return "";
    const suffix = arabic ? "" : "_en";
    return (
      item().hdithNarrator?.["name" + suffix] ||
      item()["narrator" + suffix] ||
      (!arabic &&
        item()
          .chain_en?.split(/>|&gt;/)
          .at(-1)
          ?.trim()) ||
      ""
    );
  }
  function fit() {
    if (!dialog?.open || !card?.isConnected) return;
    card.style.removeProperty("--share-content-zoom");
    let scale = 1;
    card.style.setProperty("--share-scale", "1");
    while (inner.scrollHeight > inner.clientHeight + 1 && scale > 0.48) {
      scale -= 0.03;
      card.style.setProperty("--share-scale", scale.toFixed(2));
    }
    // Very long passages need the references, artwork and footer to scale too.
    let zoom = 1;
    while (inner.scrollHeight > inner.clientHeight + 1 && zoom > 0.01) {
      zoom *= 0.9;
      card.style.setProperty("--share-content-zoom", String(zoom));
    }
  }
  async function renderImage() {
    await document.fonts.ready;
    if (!card.isConnected) throw Error("Share dialog closed.");
    fit();
    const { toBlob } = await import("html-to-image");

    card.classList.add("hadith-share-exporting");
    try {
      const blob = await toBlob(card, {
        canvasWidth: 1080,
        canvasHeight: format() === "square" ? 1080 : 1350,
        pixelRatio: 1,
        filter: (node) =>
          !(node instanceof Element && node.hasAttribute("data-share-control")),
        onImageErrorHandler: () => {
          throw Error("Unable to render a share card image.");
        },
      });
      if (!blob) throw Error("Unable to render image.");
      return blob;
    } finally {
      card.classList.remove("hadith-share-exporting");
    }
  }
  function image() {
    if (!prepared) {
      const generation = revision;
      prepared = renderImage().catch((err) => {
        if (generation === revision) prepared = undefined;
        throw err;
      });
    }
    return prepared;
  }
  function invalidate() {
    revision++;
    prepared = undefined;
    cancelAnimationFrame(fitFrame);
    clearTimeout(renderTimer);
    fitFrame = requestAnimationFrame(fit);
    // Native share sheets require user activation. Prepare the latest card before the tap.
    if (
      dialog.open &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function"
    )
      renderTimer = window.setTimeout(() => void image().catch(() => {}), 250);
  }
  async function fetchLanguages() {
    setLanguageError("");
    try {
      const feature = await json("/content-translations/languages");
      if (!feature.enabled) return;
      setHasMenu(true);
      const data =
        item().contentTranslations ||
        (
          await json(
            "/content-translations/available?type=hadith&id=" +
              encodeURIComponent(item().id),
          )
        ).translations;
      const choices: Row[] = Array.isArray(data) ? data : [];
      setTranslations(choices);
      const preferred = sessionStorage.getItem("hadithdb_content_language");
      setSelected([
        choices.find((t) => t.code === preferred)?.code ||
          choices.find((t) => t.code === "en")?.code ||
          choices[0]?.code ||
          "en",
      ]);
    } catch {
      setLanguageError("Unable to load available translations.");
    }
  }
  async function chooseEdition(alias: string, choices = editions()) {
    const request = ++editionRequest;
    setMessage("");
    setEditionBusy(true);
    try {
      const book = choices.find((b) => b.alias === alias);
      const body =
        alias === baseAlias() && item().body_en
          ? baseText()
          : await shareRows(
              "/pages/quran/" + encodeURIComponent(alias) + "/quran:" + num(),
            ).then((result) => {
              const entries: Row[] = result.items || [];
              const surah = num().split(":")[0];
              if (
                verses().some(
                  (v) =>
                    !entries.some(
                      (entry) =>
                        entry.ayahFrom <= Number(v.num.split(":")[1]) &&
                        entry.ayahTo >= Number(v.num.split(":")[1]),
                    ),
                )
              )
                throw Error(
                  "Selected translation is unavailable for part of this passage.",
                );
              return entries
                .map((entry, index) => {
                  const text =
                    entry["text_" + (book?.lang || "en")] ||
                    entry.text_en ||
                    entry.text;
                  return (
                    text &&
                    verseText(
                      index
                        ? String(entry.ayahFrom)
                        : surah + ":" + entry.ayahFrom,
                      text,
                    )
                  );
                })
                .filter(Boolean)
                .join(" ");
            });
      if (!body)
        throw Error("Selected translation is unavailable for this ayah.");
      if (request === editionRequest)
        setEdition({
          alias,
          name: book?.shortName_en || item().translationName || alias,
          text: body,
          lang: book?.lang || "en",
        });
    } catch (error) {
      if (request === editionRequest)
        setMessage(
          error instanceof Error
            ? error.message
            : "Unable to load translation.",
        );
    } finally {
      if (request === editionRequest) setEditionBusy(false);
    }
  }
  onMount(() => {
    createEffect(() => {
      if (p.open !== false && !dialog.open) {
        dialog.showModal();
        invalidate();
      } else if (p.open === false && dialog.open) dialog.close();
    });
    let lastWidth = -1;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0].contentRect.width;
      if (width !== lastWidth) {
        lastWidth = width;
        invalidate();
      }
    });
    observer.observe(card.parentElement!, { box: "content-box" });
    const changes = new MutationObserver(invalidate);
    changes.observe(inner, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    let mounted = true;
    document.fonts.ready.then(() => {
      if (mounted) invalidate();
    });
    if (quran()) {
      load("/pages/quran/translations?limit=100")
        .then((result) => {
          if (!mounted) return;
          const preferences = devicePreferences().translations || {};
          const order = new Map<string, number>(
            (preferences.order || []).map((alias: string, index: number) => [
              alias,
              index,
            ]),
          );
          const disabled = new Set<string>(preferences.disabledAliases || []);
          const choices: Row[] = [...(result.items || [])].sort(
            (a, b) =>
              Number(b.alias === "en-saheeh-intl") -
                Number(a.alias === "en-saheeh-intl") ||
              Number(disabled.has(a.alias)) - Number(disabled.has(b.alias)) ||
              (order.get(a.alias) ?? Infinity) -
                (order.get(b.alias) ?? Infinity),
          );
          setEditions(choices);
          const alias =
            baseAlias() ||
            devicePreferences().translations?.preferredAlias ||
            "en-khattab";
          if (choices.some((b: Row) => b.alias === alias))
            void chooseEdition(alias, choices);
        })
        .catch(() => setMessage("Unable to load translator choices."));
    } else void fetchLanguages();
    onCleanup(() => {
      mounted = false;
      editionRequest++;
      observer.disconnect();
      changes.disconnect();
      cancelAnimationFrame(fitFrame);
      clearTimeout(renderTimer);
    });
  });
  function sizeControl(lang: string) {
    const arabic = lang === "Arabic";
    const value = arabic ? ar : en;
    return (
      <label>
        {lang}
        <input
          type="range"
          min="0"
          max="130"
          step="5"
          aria-label={lang + " text size"}
          aria-valuetext={value() ? value() + "%" : "Off"}
          value={value()}
          onInput={(event) => {
            const n = event.currentTarget.valueAsNumber;
            if (arabic) setAr(n);
            else {
              setEn(n);
              if (n) lastEnglishSize = n;
            }
            invalidate();
          }}
        />
      </label>
    );
  }
  function fieldText(selector: string) {
    return Array.from(card.querySelectorAll<HTMLElement>(selector), (node) => {
      const clone = node.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
      clone
        .querySelectorAll("p,blockquote,div,li")
        .forEach((block) => block.append("\n\n"));
      return (clone.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
    })
      .filter(Boolean)
      .join("\n\n");
  }
  function visibleText() {
    return [
      fieldText(".hadith-share-title"),
      fieldText(".hadith-share-section:not([hidden]) :is(.hadith-share-text,.hadith-share-attribution)"),
      reference(),
      fieldText(".hadith-share-site"),
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  function close() {
    const arabicBody = fieldText(
      ".hadith-share-section[lang=ar] .hadith-share-text",
    );
    const originalArabic = quran()
      ? verses()
          .map(
            (v) =>
              verseScriptBody(v.portableArabic || v.body) +
              " " + verseScriptEnding(Number(v.num.split(":")[1])),
          )
          .join(" ")
      : arabicBody;
    const postEnglish = fieldText(
      quran() ? ".hadith-share-section:not([lang=ar]) :is(.hadith-share-text,.hadith-share-attribution)" : ".hadith-share-section[lang=en] .hadith-share-text",
    );
    p.onDraft?.({
      title: fieldText(".hadith-share-title") || reference(),
      text: visibleText(),
      arabic: quran() && arabicBody === arabic() ? originalArabic : arabicBody,
      english: quran()
        ? postEnglish.replace(/ — ([^\n]+)$/, "\n— $1")
        : postEnglish,
      path:
        quran() && edition().alias
          ? "/quran/" + edition().alias + "/" + reference()
          : p.path,
    });
    setMenuOpen(false);
    setMessage("");
    p.close();
  }
  function download(blob: Blob, filename: string) {
    const link = document.createElement("a"),
      url = URL.createObjectURL(blob);
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function exportCard(action: string) {
    if (busy() || editionBusy()) return;
    setBusy(true);
    setMessage("");
    try {
      if (action === "Copy text") {
        await navigator.clipboard.writeText(visibleText());
        setMessage("Text copied.");
        return;
      }
      if (
        action === "Copy image" &&
        navigator.clipboard?.write &&
        typeof ClipboardItem !== "undefined"
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": image() }),
        ]);
        setMessage("Image copied.");
        return;
      }
      const blob = await image();
      if (!dialog.isConnected || !dialog.open) return;
      if (action === "Post image to Community") {
        setComposer(blob);
        return;
      }
      const file = new File(
        [blob],
        reference().replace(/[^\w.-]+/g, "_") + ".png",
        { type: "image/png" },
      );
      if (action === "Share image" && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: reference() });
          return;
        } catch (error) {
          if ((error as Error).name === "AbortError") return;
        }
      }
      download(blob, file.name);
      setMessage("Downloaded PNG.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to share image.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      class="ui-dialog hadith-share-dialog"
      aria-label={
        quran()
          ? (num().includes("-") ? "Share selected ayahs" : "Share selected ayah")
          : p.book.type === "sirah"
            ? "Share passage"
            : "Share hadith"
      }
      onClick={(e) => {
        if (e.target === dialog) dismissShareBackdrop(e);
        else if (!(e.target as Element).closest(".hadith-share-languages"))
          setMenuOpen(false);
      }}
      onCancel={(e) => {
        if (menuOpen()) {
          e.preventDefault();
          setMenuOpen(false);
          dialog
            .querySelector<HTMLButtonElement>(
              ".hadith-share-languages > button",
            )
            ?.focus();
        }
      }}
      onClose={(e) => {
        if (e.target === dialog) close();
      }}
    >
      <header class="hadith-share-toolbar">
        <button
          title={editing() ? "Done editing" : "Edit text"}
          aria-label={editing() ? "Done editing" : "Edit text"}
          aria-pressed={editing()}
          onClick={() => {
            setEditing(!editing());
            invalidate();
          }}
        >
          <Icon name={editing() ? "check" : "pencil"} />
        </button>
        <div class="hadith-share-settings">
          <Show when={quran()}>
            <label class="form-switch hadith-share-english-toggle">
              <input
                type="checkbox"
                class="form-check-input"
                role="switch"
                checked={en() > 0}
                onChange={(e) => {
                  setEn(e.currentTarget.checked ? lastEnglishSize : 0);
                  invalidate();
                }}
              />{" "}
              English
            </label>
            <Show when={editing() && editions().length}>
              <select
                aria-label="Share image translator"
                value={edition().alias}
                onChange={(e) => {
                  const select = e.currentTarget;
                  void chooseEdition(select.value).then(
                    () => (select.value = edition().alias),
                  );
                }}
              >
                <For each={editions()}>
                  {(b) => (
                    <option value={b.alias}>
                      {b.shortName_en || b.name_en}
                    </option>
                  )}
                </For>
              </select>
            </Show>
          </Show>
          <Show when={!quran() && hasMenu()}>
            <div class="hadith-share-languages">
              <button
                aria-expanded={menuOpen()}
                title="Share languages"
                onClick={() => setMenuOpen(!menuOpen())}
              >
                {translations().length && selected().length
                  ? selected().length + " selected"
                  : "Translations"}{" "}
                <Icon name="chevron-down" />
              </button>
              <Show when={menuOpen()}>
                <div
                  class="hadith-share-language-menu"
                  role="group"
                  aria-label="Share languages"
                >
                  <Show when={languageError()}>
                    <button onClick={fetchLanguages}>
                      Retry loading translations
                    </button>
                  </Show>
                  <Show when={!translations().length && !languageError()}>
                    No translations available
                  </Show>
                  <For each={translations()}>
                    {(t) => (
                      <label>
                        <input
                          type="checkbox"
                          checked={selected().includes(t.code)}
                          onChange={(e) =>
                            setSelected(
                              e.currentTarget.checked
                                ? [...selected(), t.code]
                                : selected().filter((code) => code !== t.code),
                            )
                          }
                        />
                        {t.label || t.code}
                      </label>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </Show>
          <div class="hadith-share-sliders">
            <Show when={quran()}>{sizeControl("English")}</Show>
            <Show when={arabic()}>{sizeControl("Arabic")}</Show>
            <Show when={!quran() && (english() || translations().length)}>
              {sizeControl("Translation")}
            </Show>
          </div>
        </div>
        <div class="hadith-share-exports">
          <button
            class="hadith-share-format-toggle"
            aria-label="Square image format"
            aria-pressed={format() === "square"}
            title={format() === "square" ? "Square (1:1) · Switch to portrait" : "Portrait (4:5) · Switch to square"}
            onClick={() => {
              setFormat(format() === "square" ? "portrait" : "square");
              invalidate();
            }}
          >
            <Icon name="square" />
          </button>
          <For
            each={[
              ["Copy text", "card-text"],
              ["Copy image", "clipboard"],
              ["Post image to Community", "people"],
              ["Share image", "share"],
            ]}
          >
            {([name, icon]) => (
              <button
                disabled={busy() || editionBusy()}
                title={name}
                aria-label={name}
                onClick={() => exportCard(name)}
              >
                <Icon name={icon} />
              </button>
            )}
          </For>
        </div>
        <button aria-label="Close" title="Close" onClick={() => dialog.close()}>
          <Icon name="x-lg" />
        </button>
      </header>
      <div class="hadith-share-body">
        <article
          ref={card}
          class="hadith-share-card"
          classList={{
            "hadith-share-english-only": !ar() || !arabic(),
            "hadith-share-quran": quran(),
          }}
          style={{
            "aspect-ratio": format() === "square" ? "1" : "4 / 5",
            "--share-ar": (ar() || 100) / 100,
            "--share-en": (en() || 100) / 100,
          }}
          onInput={invalidate}
        >
          <div class="hadith-share-card-inner" ref={inner}>
            <Show
              when={quran()}
              fallback={
                <Show when={title()}>
                  <h2
                    class="hadith-share-title"
                    dir="auto"
                    contentEditable={editing()}
                  >
                    {title()}
                  </h2>
                </Show>
              }
            >
              <h2 class="hadith-share-title hadith-share-surah">
                <span class="visually-hidden">
                  {item().h1_title_en || "Qurʾān"} {num()}
                </span>
                <img alt="" src="/static/img/quran/surah-header/border.svg" />
                <img
                  alt=""
                  src={
                    "/static/img/quran/surah-header/names/" +
                    num().split(":")[0] +
                    ".svg"
                  }
                />
              </h2>
            </Show>
            <Show when={arabic()}>
              <section
                lang="ar"
                dir="rtl"
                class="hadith-share-section"
                hidden={!ar()}
              >
                <Show when={!quran()}>
                  <div class="hadith-share-ref" contentEditable={editing()}>
                    {p.book.shortName} {digits(num())}:{" "}
                    {narrator(true) && "عن " + narrator(true) + " —"}
                  </div>
                </Show>
                <Show when={quran()} fallback={<EditableBody source={arabic()} editing={editing()} />}>
                  <div class="hadith-share-text" contentEditable={editing()}>
                    <For each={verses()}>{(verse, index) =>
                      <span data-script={verse.scriptField}>{index() ? " " : ""}{verse.body}{" "}
                        <span class="quran-study-ending" dir="rtl">{verse.ending}</span>
                      </span>
                    }</For>
                  </div>
                </Show>
              </section>
            </Show>
            <Show when={english()}>
              <section
                lang={quran() ? edition().lang : "en"}
                dir="auto"
                class="hadith-share-section"
                hidden={
                  !en() ||
                  (hasMenu() &&
                    translations().length > 0 &&
                    !selected().includes("en"))
                }
              >
                <Show when={!quran()}>
                  <div class="hadith-share-ref" contentEditable={editing()}>
                    {String(
                      item().sourceShortName_en ||
                        p.book.shortName_en ||
                        p.book.alias,
                    ).toUpperCase()}{" "}
                    {num()}:{" "}
                    {narrator(false) && (
                      <>
                        from <i>{narrator(false)}</i> —
                      </>
                    )}
                  </div>
                </Show>
                <EditableBody
                  source={english()}
                  editing={editing()}
                />
                <Show when={quran()}><span class="hadith-share-attribution" contentEditable={false}>— {edition().name}</span></Show>
              </section>
            </Show>
            <For
              each={translations().filter((t) => t.code !== "en" && t.content)}
            >
              {(t) => (
                <section
                  lang={t.code}
                  dir={t.dir || "auto"}
                  class="hadith-share-section"
                  hidden={!selected().includes(t.code) || !en()}
                >
                  <div class="hadith-share-ref" contentEditable={editing()}>
                    {t.label || t.code}
                  </div>
                  <EditableBody
                    source={[
                      t.content.title,
                      t.content.body || t.content.text,
                      t.content.footnote || t.content.footnotes,
                    ]
                      .filter(Boolean)
                      .join("\n\n")}
                    editing={editing()}
                  />
                </section>
              )}
            </For>
            <footer class="hadith-share-footer">
              <div>
                <Show when={report() && grade()?.grade_en}>
                  <div class="hadith-share-grade" contentEditable={editing()}>
                    {grade()?.grade_en}
                    {grade()?.shortName_en &&
                      " (" + grade()?.shortName_en + ")"}
                  </div>
                </Show>
                <div class="hadith-share-location" contentEditable={editing()}><Show when={!quran() && p.book.type !== "sirah"} fallback={sourceTitle()}>
                  <SourceLocation book={p.book} headings={headings().filter(h => !h.topic).slice().reverse()} arabic={false} shorten />
                </Show></div>
                <Show when={en()}><CanonicalLocation path={item().canonicalPath} book={p.book} arabic={false} /></Show>
                <Show when={ar()}><CanonicalLocation path={item().canonicalPath} book={p.book} arabic /></Show>
              </div>
              <div class="hadith-share-brand">
                <span class="hadith-share-site" contentEditable={editing()}>
                  {brand().domain}
                </span>
                <Show when={logo()}>
                  <span class="hadith-share-logo">
                    <img
                      src={brand().logo}
                      width="34"
                      height="34"
                      alt={brand().name}
                    />
                    <Show when={editing()}>
                      <button
                        data-share-control
                        aria-label="Remove logo"
                        title="Remove logo"
                        onClick={() => setLogo(false)}
                      >
                        <Icon name="x-lg" />
                      </button>
                    </Show>
                  </span>
                </Show>
              </div>
            </footer>
          </div>
        </article>
      </div>
      <Show when={message() || busy() || editionBusy()}>
        <p class="hadith-share-status" role="status">
          {busy()
            ? "Preparing…"
            : editionBusy()
              ? "Loading translation…"
              : message()}
        </p>
      </Show>
      <Show when={composer()}>
        {(blob) => (
          <ShareComposer
            draft={{
              path:
                quran() && edition().alias
                  ? "/quran/" + edition().alias + "/" + reference()
                  : p.path || "/" + reference(),
              title: reference(),
              arabic: "",
              english: "",
              image: blob(),
            }}
            close={() => setComposer(undefined)}
          />
        )}
      </Show>
    </dialog>
  );
}

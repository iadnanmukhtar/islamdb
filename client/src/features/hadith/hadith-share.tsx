import { crumbSeparator } from "../reader/breadcrumbs";
import { OverflowMenu } from "../../shared/overflow-menu";
import { ShareSize } from "./share-size";
import { fitShareCard, overflows } from "./share-fit";
import { defaultTranslationAlias } from "../../../../shared/quran-translation";
import { containDialogArrowKey, dismissDialogBackdrop } from "../reader/dialog-events";
import { Dynamic } from "solid-js/web";
import { SourceLocation } from "./canonical-location";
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
import { load, type Row } from "../../shared/data";
import { PublishingMarkdown } from "../../shared/publishing-markdown";
import { renderNoteFragment } from "../notebook/note-renderer";
import { Icon } from "../../shared/icon";
import { shareRows, shareVerseText } from "../quran/share-rows";
import { devicePreferences } from "../settings/preferences";
import { ShareComposer } from "./share-composer";

function EditableBody(p: { source: string; editing: boolean; label: string; prefix: string; verse?: boolean }) {
  const incoming = createMemo(() => p.source);
  const [source, setSource] = createSignal(incoming());
  createEffect(() => setSource(incoming()));
  let preview!: HTMLElement;
  createEffect(() => {
    if (p.verse && source() === incoming()) preview.textContent = source();
    else preview.innerHTML = renderNoteFragment(source(), false, p.prefix);
  });
  return <>
    <Dynamic component={p.verse ? "span" : "div"} ref={(el: HTMLElement) => preview = el} class="content-markdown"
      classList={{"hadith-share-text": !p.verse, "share-verse-text": p.verse, "share-preview-editing": p.editing}} />
    <Show when={p.editing}>
      <div class="hadith-share-text-editor" data-share-control>
        <PublishingMarkdown value={source()} change={setSource} label={p.label} />
      </div>
    </Show>
  </>;
}

const shortHeading = (value: string) =>
  value.length <= 60
    ? value
    : value.slice(0, 58).replace(/\s+\S*$/, "") + "...";

export default function HadithShare(p: {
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
  createEffect(() => {
    if (!["Image copied.", "Text copied.", "Downloaded PNG."].includes(message())) return;
    const timer = window.setTimeout(() => setMessage(""), 2400);
    onCleanup(() => clearTimeout(timer));
  });
  const [composer, setComposer] = createSignal<Blob>();
  const [editionBusy, setEditionBusy] = createSignal(false);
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
    "^" + ref + "^ " + shareVerseText(body);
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
    name: item().translationName || "Sahih International",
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
  const headings = () => (p.context || []);
  const sourceTitle = () => {
    if (quran())
      return [
        "Qurʾān",
        item().h1_title_en,
        item().h2_title_en && "Passage " + shortHeading(item().h2_title_en),
      ]
        .filter(Boolean)
        .reverse().join(crumbSeparator);
    const context = headings().map(
      (h) =>
        (Number(h.level) === 2 ? "§ " : "") +
        shortHeading(
          h.title_en || (Number(h.level) === 2 ? "Section" : "Chapter"),
        ),
    );
    return [p.book.shortName_en, ...context].filter(Boolean).reverse().join(crumbSeparator);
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
  const [overflow, setOverflow] = createSignal(false);
  let manual = false;
  function refit() {
    manual = false;
    invalidate();
  }
  async function renderImage() {
    await document.fonts.ready;
    if (!card.isConnected) throw Error("Share dialog closed.");
    const { toBlob } = await import("html-to-image");

    // Measure the printable snapshot independently so native share preparation
    // can run while a reader is still typing in the inline editor.
    const stage = document.createElement("div");
    stage.className = "hadith-share-export-stage";
    stage.inert = true;
    stage.style.width = card.getBoundingClientRect().width + "px";
    const snapshot = card.cloneNode(true) as HTMLElement;
    snapshot.querySelectorAll("[data-share-control]").forEach(control => control.remove());
    snapshot.classList.add("hadith-share-exporting");
    stage.append(snapshot);
    dialog.append(stage);
    try {
      // The cloned surah artwork needs its intrinsic size before we fit the text.
      await Promise.all(Array.from(snapshot.querySelectorAll("img"), image => image.decode()));
      const content = snapshot.querySelector<HTMLElement>(".hadith-share-card-inner")!;
      if (!manual || overflows(content)) fitShareCard(snapshot, content);
      if (overflows(content)) throw Error("Shorten the text to fit this image.");
      const blob = await toBlob(snapshot, {
        canvasWidth: 1080,
        canvasHeight: format() === "square" ? 1080 : 1350,
        pixelRatio: 1,
        onImageErrorHandler: () => {
          throw Error("Unable to render a share card image.");
        },
      });
      if (!blob) throw Error("Unable to render image.");
      return blob;
    } finally {
      stage.remove();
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
    fitFrame = requestAnimationFrame(() => {
      if (!dialog.open || !card.isConnected) return;
      if (!manual) fitShareCard(card, inner);
      setOverflow(overflows(inner));
    });
    // Native share sheets require user activation. Prepare the latest card before the tap.
    if (
      dialog.open &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function"
    )
      renderTimer = window.setTimeout(() => {
        if (!overflow() && dialog.open) void image().catch(() => {});
      }, 450);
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
      const width = entries[0].borderBoxSize[0].inlineSize;
      if (width !== lastWidth) {
        lastWidth = width;
        refit();
      }
    });
    observer.observe(card, { box: "border-box" });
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
              Number(b.alias === defaultTranslationAlias) -
                Number(a.alias === defaultTranslationAlias) ||
              Number(disabled.has(a.alias)) - Number(disabled.has(b.alias)) ||
              (order.get(a.alias) ?? Infinity) -
                (order.get(b.alias) ?? Infinity),
          );
          setEditions(choices);
          const alias =
            baseAlias() ||
            devicePreferences().translations?.preferredAlias ||
            defaultTranslationAlias;
          if (choices.some((b: Row) => b.alias === alias))
            void chooseEdition(alias, choices);
        })
        .catch(() => setMessage("Unable to load translator choices."));
    }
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
    return <ShareSize label={lang} value={value()} change={next => {
      if (value() === next) return;
      manual = !!value() && !!next;
      if (arabic) setAr(next);
      else {
        if (next) lastEnglishSize = next;
        setEn(next);
      }
      invalidate();
    }} />;
  }
  function action(name: string, icon: string, label = name) {
    return <button aria-label={name} disabled={busy() || editionBusy() || (overflow() && name !== "Copy text")}
      onClick={() => exportCard(name)}>
      <Icon name={icon} /> {label}
    </button>;
  }
  function secondaryActions() {
    return <>
      {action("Copy text", "card-text")}
      {action("Post image to Community", "people", "Post to Community")}
    </>;
  }
  function fieldText(selector: string) {
    return Array.from(card.querySelectorAll<HTMLElement>(selector), (node) => {
      const clone = node.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("[data-share-control]").forEach(control => control.remove());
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
      on:keydown={containDialogArrowKey}
      aria-label={
        quran()
          ? (num().includes("-") ? "Share selected ayahs" : "Share selected ayah")
          : p.book.type === "sirah"
            ? "Share passage"
            : "Share hadith"
      }
      onClick={dismissDialogBackdrop}
      onClose={(e) => {
        if (e.target === dialog) close();
      }}
    >
      <header class="hadith-share-toolbar">
        <strong>Share image</strong>
        <button aria-pressed={editing()} onClick={() => {
          setEditing(!editing());
          invalidate();
        }}>
          <Icon name={editing() ? "check" : "pencil"} />
          {editing() ? "Done editing" : "Edit text"}
        </button>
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
                <Show when={quran()} fallback={<EditableBody source={arabic()} editing={editing()} label="Arabic text" prefix="share-arabic" />}>
                  <div class="hadith-share-text">
                    <For each={verses()}>{(verse, index) =>
                      <span data-script={verse.scriptField}>{index() ? " " : ""}
                        <EditableBody verse source={verse.body} editing={editing()} label={"Arabic text " + verse.num} prefix={"share-verse-" + index()} />{" "}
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
                hidden={!en()}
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
                  label="Translation text" prefix="share-translation" source={english()}
                  editing={editing()}
                />
                <Show when={quran()}><span class="hadith-share-attribution" contentEditable={false}>— {edition().name}</span></Show>
              </section>
            </Show>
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
      <div class="hadith-share-settings">
        <strong>Image format</strong>
        <div class="share-formats">
          <For each={["portrait", "square"] as const}>{shape => {
            const label = shape === "portrait" ? "Portrait" : "Square";
            return <button aria-label={label + " image format"} aria-pressed={format() === shape}
              onClick={() => { setFormat(shape); refit(); }}>
              <Icon name="square" /> {label} <span>{shape === "portrait" ? "4:5" : "1:1"}</span>
            </button>;
          }}</For>
        </div>
        <div class="share-size-heading">
          <strong>Text size</strong>
          <button onClick={refit}><Icon name="arrow-counterclockwise" /> Fit text</button>
        </div>
        <div class="share-sizes">
          <Show when={arabic()}>{sizeControl("Arabic")}</Show>
          <Show when={quran() || english()}>{sizeControl(quran() ? "English" : "Translation")}</Show>
        </div>
        <Show when={quran()}>
          <div class="share-edition">
              <label class="form-switch hadith-share-english-toggle">
                <input
                  type="checkbox"
                  class="form-check-input"
                  role="switch"
                  checked={en() > 0}
                  onChange={(e) => {
                    setEn(e.currentTarget.checked ? lastEnglishSize : 0);
                    refit();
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
          </div>
        </Show>
      </div>
      <div class="hadith-share-exports">
        <div class="share-secondary">{secondaryActions()}</div>
        {action("Share image", "share", "Share")}
        {action("Copy image", "clipboard")}
        <OverflowMenu label="More sharing options">{secondaryActions()}</OverflowMenu>
      </div>
      <Show when={overflow() || message() || busy() || editionBusy()}>
        <p class="hadith-share-status" role="status">
          {busy()
            ? "Preparing…"
            : editionBusy()
              ? "Loading translation…"
              : overflow() ? "Text exceeds the frame. Select Fit text to share." : message()}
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

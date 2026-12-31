import { SlashTable, resizeTable } from "./slash-table";
import {
  slashBlock,
  tableSize,
  tableExample,
  defaultTable,
  type TableSize,
} from "./slash-blocks";
import {
  arabicLayout,
  arabicMessages,
  hasArabic,
  normalizeCommand,
  showArabic,
} from "./slash-arabic";
import {
  suggestionLimit,
  suggestionPage,
  type SuggestionPage,
} from "../../../../shared/suggestion-page";
import {
  untrack,
  createSignal,
  createMemo,
  createEffect,
  For,
  Show,
  onCleanup,
  onMount,
} from "solid-js";
import type { EditorView, ViewUpdate } from "@codemirror/view";
import {
  commands,
  commandTopics,
  arabicTopics,
  commandName,
  commandOptions,
} from "./slash-commands";
import {
  ayahReference,
  helpIndex,
  matches,
  sources,
  type Choice,
  type Topic,
} from "./slash-data";
import { browserStorage } from "../../shared/browser-storage";
import { notebookJson } from "./notebook-request";
import "./slash-menu.css";

export type RegisterDemo = (
  run: (command: string, line: number) => void,
) => void;

export function SlashMenu(p: {
  view: () => EditorView;
  registerDemo?: RegisterDemo;
  register: (refresh: (update: ViewUpdate) => void) => void;
  format: (command: string, value?: string) => void;
  search: (
    q: string,
    limit?: number,
  ) => Promise<{ notes: { title: string }[] }>;
}) {
  let menu!: HTMLDivElement,
    dialog!: HTMLDialogElement,
    input!: HTMLInputElement,
    list!: HTMLDivElement;
  const [context, setCurrent] = createSignal<{
    from: number;
    to: number;
    name: string;
    query: string;
    space: boolean;
  }>();
  const [grid, setGrid] = createSignal<TableSize>();
  const [rows, setRows] = createSignal<Choice[]>([]),
    [index, select] = createSignal(-1),
    [message, status] = createSignal("");
  const [page, setPage] = createSignal<SuggestionPage<Choice>>();
  const [loadingMore, setLoadingMore] = createSignal(false);
  const [helpLimit, setHelpLimit] = createSignal(suggestionLimit);
  const [arabic, setArabic] = createSignal(false);
  const tr = (en: string, ar: string) => (arabic() ? ar : en);
  const translate = (text: string) =>
    arabic() ? arabicMessages[text] || text : text;
  const [guides, setGuides] = createSignal<Topic[]>();
  const topics = createMemo(() => [
    ...(arabic() ? arabicTopics : commandTopics),
    ...(guides() || []),
  ]);
  const [partial, setPartial] = createSignal(""),
    [query, setQuery] = createSignal(""),
    [topic, setTopic] = createSignal<Topic>();
  const defaultFormat = "arabic";
  const [format, setFormat] = createSignal<string>(defaultFormat);
  const storage = p.registerDemo ? undefined : browserStorage("localStorage");
  const preferences = new Map<string, string>();
  const results = createMemo(() => matches(topics(), query()));
  const area = () => context()?.name;
  const source = () => area() === "quran" || area() === "hadith";
  // Only track explicitly started commands. Scanning restored text could
  // send private prose to search or consume text after an inline command.
  const scopes = new Map<number, number>();
  function setContext(c: NonNullable<ReturnType<typeof context>>) {
    scopes.set(c.from, c.to);
    setCurrent(c);
  }
  function close() {
    setCurrent(undefined);
    if (menu.matches(":popover-open")) menu.hidePopover();
  }
  function refresh(update: ViewUpdate) {
    const view = p.view(),
      { doc, selection } = view.state,
      { head } = selection.main;
    const active = untrack(context);
    if (update.docChanged) {
      const editing = update.transactions.some(
        (tr) =>
          tr.isUserEvent("input.type") ||
          tr.isUserEvent("input.paste") ||
          tr.isUserEvent("delete"),
      );
      const before = update.startState.selection.main;
      const previous = [...scopes];
      scopes.clear();
      for (const [start, end] of previous) {
        const replacingInside =
          !before.empty && before.from > start && before.to <= end;
        if (
          update.changes.touchesRange(start, end) &&
          (!editing || (active?.from !== start && !replacingInside))
        )
          continue;
        const from = update.changes.mapPos(start, 1);
        const to = update.changes.mapPos(end, 1);
        if (from < to && doc.lineAt(from).to >= to) scopes.set(from, to);
      }
      if (!editing) return close();
    }
    if (
      !selection.main.empty ||
      selection.ranges.length !== 1 ||
      !view.hasFocus ||
      view.state.readOnly
    )
      return close();
    let from: number | undefined;
    for (const [start, end] of scopes) {
      if (start < head && head <= end) {
        from = start;
        break;
      }
    }
    if (
      from === undefined &&
      update.transactions.some((tr) => tr.isUserEvent("input.type"))
    ) {
      update.changes.iterChanges((_a, _b, start, end, text) => {
        if (
          end === head &&
          text.length === 1 &&
          ["/", "؟"].includes(text.toString())
        )
          from = start;
      });
    }
    if (from === undefined) return close();
    const to = scopes.get(from) ?? head;
    if (!update.docChanged && active?.from === from && active.to === to) return;
    const discard = () => {
      scopes.delete(from!);
      close();
    };
    const match =
      /^[\/؟]([a-z0-9\p{Script=Arabic}\p{M}]*|[?؟])(?: (.*))?$/iu.exec(
        doc.sliceString(from, to),
      );
    if (!match) return discard();
    if (!active) {
      const prefix = doc.sliceString(doc.lineAt(from).from, from);
      if (
        (prefix && !/\s$/.test(prefix)) ||
        prefix.split("`").length % 2 === 0 ||
        (doc.sliceString(0, from).match(/^\s*(?:```|~~~)/gm)?.length ?? 0) % 2
      )
        return close();
    }
    const token = match[1],
      space = match[2] != null;
    const name = token === "؟" ? "help" : commandName(token);
    if (token) setArabic(token === "؟" || hasArabic(token));
    else if (!active) {
      const question = doc.sliceString(from, from + 1) === "؟";
      const preceding = doc
        .sliceString(Math.max(0, from - 120), from)
        .trimEnd();
      setArabic(
        question ||
          hasArabic(preceding.match(/\p{L}(?=[^\p{L}]*$)/u)?.[0] || ""),
      );
      if (!question)
        void arabicLayout().then((ar) => {
          const current = context();
          if (
            ar !== undefined &&
            current &&
            current.from === from &&
            current.to === to &&
            !current.name
          )
            setArabic(ar);
        });
    }
    if (space && name !== "table" && !commands.get(name)?.example)
      return discard();
    setContext({ from, to, name, space, query: match[2]?.trim() || "" });
  }
  function position() {
    const c = context();
    if (!c) return;
    const rect = p.view().coordsAtPos(c.to);
    if (!rect) return close();
    const vp = window.visualViewport,
      top = vp?.offsetTop || 0,
      bottom = top + (vp?.height || innerHeight);
    const below = bottom - rect.bottom,
      above = rect.top - top,
      up = below < 270 && above > below;
    menu.style.maxHeight =
      Math.min(410, Math.max(90, (up ? above : below) - 12)) + "px";
    menu.style.left =
      Math.max(
        6,
        Math.min(
          innerWidth - menu.offsetWidth - 6,
          arabic() ? rect.right - menu.offsetWidth : rect.left,
        ),
      ) + "px";
    menu.style.top =
      (up ? rect.top - menu.offsetHeight - 4 : rect.bottom + 4) + "px";
  }
  function loadHelp() {
    if (partial() === "Searching guides…" || (guides() && !partial())) return;
    setPartial("Searching guides…");
    void helpIndex().then((data) => {
      setGuides(data.topics);
      setPartial(data.partial ? "Some guides are unavailable." : "");
    });
  }
  function localChoices(
    name: string,
    query: string,
    offset: number,
  ): Promise<Choice[]> {
    if (name === "help")
      return Promise.resolve(
        matches(topics(), query).map((topic) => ({
          title: topic.title,
          detail: topic.guide,
          topic,
        })),
      );
    return p
      .search(query, offset + 2 * suggestionLimit)
      .then((result) =>
        result.notes.map(({ title }) => ({ title, note: title })),
      );
  }
  async function readPage(
    c: NonNullable<ReturnType<typeof context>>,
    offset = 0,
  ) {
    setLoadingMore(!!offset);
    status(offset ? "" : "Searching…");
    try {
      const result =
        c.name === "note" || c.name === "help"
          ? suggestionPage(
              (await localChoices(c.name, c.query, offset)).slice(offset),
              offset,
            )
          : await sources(c.name, c.query, offset);
      if (context() !== c) return;
      const seen = new Set(
        rows()
          .map((row) => row.ref)
          .filter(Boolean),
      );
      const start = rows().length;
      setRows((previous) => [
        ...previous,
        ...result.items.filter((row) => !row.ref || !seen.has(row.ref)),
      ]);
      setPage(result);
      status(
        c.name === "help"
          ? partial() || (!rows().length ? "Press Enter to search Help" : "")
          : rows().length
            ? ""
            : "No matches",
      );
      if (offset && start < rows().length) {
        select(start);
        reveal(start);
      }
      position();
    } catch {
      if (context() === c) status("Search unavailable. Try again.");
    } finally {
      if (context() === c) setLoadingMore(false);
    }
  }
  const moreLabel = (count: number) =>
    tr("Load " + count + " more ↓", "عرض " + count + " أخرى ↓");
  function reveal(index: number) {
    const button = list.querySelectorAll("button")[index];
    if (!button) return;
    if (index === 0) list.scrollTop = 0;
    else button.scrollIntoView({ block: "nearest" });
  }
  function more() {
    const c = context(),
      offset = page()?.next;
    if (c && offset != null && !loadingMore()) void readPage(c, offset);
  }
  createEffect(() => {
    const c = context();
    setGrid(undefined);
    setPage(undefined);
    setLoadingMore(false);
    if (!c) return;
    select(c.name === "help" ? -1 : 0);
    status("");
    setRows([]);
    if (!menu.matches(":popover-open")) menu.showPopover();
    list.scrollTop = 0;
    const frame = requestAnimationFrame(position);
    onCleanup(() => cancelAnimationFrame(frame));
    if (!c.space) {
      const options = commandOptions.filter(
        ({ id, en, ar, names }) =>
          id === c.name ||
          normalizeCommand(arabic() ? ar.category : en.category).startsWith(
            c.name,
          ) ||
          (arabic()
            ? names.some((name) => name.startsWith(c.name)) ||
              normalizeCommand(ar.title).includes(c.name)
            : id.startsWith(c.name) || en.title.toLowerCase().includes(c.name)),
      );
      // Keep the exact match first without splitting its category in two.
      const category = commands.get(c.name)?.en.category;
      const priority = (entry: (typeof commandOptions)[number]) =>
        entry.id === c.name ? 2 : entry.en.category === category ? 1 : 0;
      if (category) options.sort((a, b) => priority(b) - priority(a));
      setRows(options.map((option) => (arabic() ? option.ar : option.en)));
      if (!options.length) close();
      return;
    }
    if (c.name === "table") {
      const size = tableSize(c.query);
      if (!size)
        status(
          tr(
            "Use /table 3x4 · 1–50 columns, 1–100 rows",
            "اكتب /جدول ٣×٤ · من ١ إلى ٥٠ عمودًا ومن ١ إلى ١٠٠ صف",
          ),
        );
      else
        setRows([
          {
            command: "table",
            title:
              tr("Table", "جدول") + " · " + size.columns + " × " + size.rows,
            example: tr(tableExample[0], showArabic(tableExample[1])),
          },
        ]);
      return;
    }
    if (c.name === "help") {
      if (!partial() && !guides()) untrack(loadHelp);
      void readPage(c);
      return;
    }
    if (source()) {
      const saved =
        preferences.get(c.name) ||
        storage?.getItem("notebook.format." + c.name);
      setFormat(
        saved && ["both", "english", "reference", "arabic"].includes(saved)
          ? saved
          : defaultFormat,
      );
      const exact = c.name === "quran" && ayahReference(c.query);
      if (exact) {
        setRows([exact]);
        return;
      }
    }
    if (c.query.length < 2) {
      status(
        arabic()
          ? commands.get(c.name)?.ar.example || ""
          : commands.get(c.name)?.example || "",
      );
      return;
    }
    status("Searching…");
    const timer = setTimeout(() => void readPage(c), 180);
    onCleanup(() => clearTimeout(timer));
  });
  function replace(insert: string, field = "") {
    const c = context();
    if (!c) return;
    close();
    const view = p.view();
    const anchor = c.from + (field ? insert.indexOf(field) : insert.length);
    view.dispatch({
      changes: { from: c.from, to: c.to, insert },
      selection: { anchor, head: anchor + field.length },
      scrollIntoView: true,
      userEvent: "input.complete",
    });
    view.focus();
  }
  function help(selected?: Topic) {
    setHelpLimit(suggestionLimit);
    setQuery(context()?.query || "");
    setTopic(selected);
    replace("");
    loadHelp();
    dialog.showModal();
    input.focus();
  }
  function closeHelp() {
    dialog.close();
    p.view().focus();
  }
  function insertTemplate(
    template: NonNullable<ReturnType<typeof slashBlock>>,
  ) {
    const c = context();
    if (!c) return;

    const { text, field, inline } = template;
    if (inline) return replace(text, field);
    const doc = p.view().state.doc;
    const left = doc.sliceString(Math.max(0, c.from - 2), c.from);
    const right = doc.sliceString(c.to, c.to + 2);
    const before =
      !left || left.endsWith("\n\n") ? "" : left.endsWith("\n") ? "\n" : "\n\n";
    const after = right.startsWith("\n\n")
      ? ""
      : right.startsWith("\n")
        ? "\n"
        : "\n\n";
    replace(before + text + after, field);
  }
  function insertTable(size: TableSize) {
    const template = slashBlock("table", arabic(), size);
    if (template) insertTemplate(template);
  }
  async function choose(row?: Choice) {
    const c = context();
    if (!c || message() === "Inserting…") return;
    if (row?.topic || (!row && c.name === "help")) return help(row?.topic);
    if (row?.command) {
      const { id, action, example, name } = commands.get(row.command)!;
      if (id === "help") return help();
      if (id === "table") {
        if (!c.query) setGrid(defaultTable);
        else {
          const size = tableSize(c.query);
          if (size) insertTable(size);
        }
        return;
      }
      const template = slashBlock(id, arabic());
      if (template) return insertTemplate(template);
      if (example) {
        const insert = "/" + tr(id, name) + " ";
        replace(insert);
        setContext({
          from: c.from,
          to: c.from + insert.length,
          name: id,
          space: true,
          query: "",
        });
        return;
      }
      replace("");
      p.format(
        action || id,
        action === "style" ? (id === "subtext" ? id : id.slice(1)) : undefined,
      );
      // Line tools select their output for the toolbar. Leave a typing
      // position after the prefix when starting a line via a command.
      if (
        [
          "divider",
          "style",
          "formatBlock",
          "insertOrderedList",
          "insertUnorderedList",
        ].includes(action || id)
      ) {
        const view = p.view();
        view.dispatch({ selection: { anchor: view.state.selection.main.to } });
      }
    } else if (row?.note) replace("[[" + row.note + "]]");
    else if (row?.ref) {
      const mode = format();
      status("Inserting…");
      try {
        const { markdown } = await notebookJson(
          "/notebook/reference-text?" +
            new URLSearchParams({ reference: row.ref, format: mode }),
        );
        if (context() === c && p.view().dom.isConnected)
          replace(mode === "reference" ? markdown : "\n\n" + markdown + "\n\n");
      } catch {
        if (context() === c)
          status(
            "Could not insert this reference. Check the source and try again.",
          );
      }
    }
  }
  function key(e: KeyboardEvent) {
    const current = context();
    if (!current || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const n = rows().length;
    if (e.key === "Escape") {
      scopes.delete(current.from);
      close();
    } else if (grid()) {
      if (e.key === "Enter") insertTable(grid()!);
      else if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)
      )
        setGrid(resizeTable(grid()!, e.key, arabic()));
      else return;
    } else if (e.key === "Enter" && index() === n && page()?.more) more();
    else if (e.key === "Enter") void choose(rows()[index()]);
    else if (n && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      const count = n + (page()?.more ? 1 : 0);
      const next =
        e.key === "ArrowDown"
          ? (index() + 1) % count
          : index() <= 0
            ? count - 1
            : index() - 1;
      select(next);
      reveal(next);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  onMount(() => {
    const view = p.view();
    p.register(refresh);
    p.registerDemo?.((command, line) => {
      close();
      view.focus();
      setArabic(false);
      const [token, query = ""] = command.slice(1).split(/ (.*)/);
      const name = commandName(token);
      if (name === "help") return help();
      // Keep each example on a fresh line under the active heading.
      const pos = view.state.doc.line(line).to;
      const from = pos + 2,
        to = from + command.length;
      view.dispatch({
        changes: { from: pos, insert: "\n\n" + command + "\n" },
        selection: { anchor: to },
        userEvent: "input.complete",
      });
      setContext({ from, to, name, query, space: !!query });
      if (name === "table") queueMicrotask(() => setGrid(defaultTable));
    });
    const outside = (e: Event) => {
      if (
        !menu.contains(e.target as Node) &&
        !view.contentDOM.contains(e.target as Node)
      )
        close();
    };
    view.dom.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", position);
    const scroll = (event: Event) => {
      if (!menu.contains(event.target as Node) && context()) position();
    };
    document.addEventListener("scroll", scroll, true);
    window.visualViewport?.addEventListener("resize", position);
    const observer = new ResizeObserver(position);
    observer.observe(menu);
    onCleanup(() => {
      observer.disconnect();
      document.removeEventListener("scroll", scroll, true);
      view.dom.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("resize", position);
    });
  });
  return (
    <>
      <div
        ref={menu}
        class="note-slash"
        lang={tr("en", "ar")}
        dir={arabic() ? "rtl" : "ltr"}
        popover="manual"
        onMouseDown={(e) => {
          if (!(e.target instanceof HTMLSelectElement)) e.preventDefault();
        }}
      >
        <Show when={source() && context()?.space}>
          <header>
            {area() === "quran"
              ? tr("Quran", "القرآن")
              : tr("Hadith", "الحديث")}
            <select
              aria-label={tr("Insert format", "صيغة الإدراج")}
              value={format()}
              onChange={(e) => {
                setFormat(e.currentTarget.value);
                const key = area()!;
                preferences.set(key, format());
                try {
                  storage?.setItem("notebook.format." + key, format());
                } catch {
                  /* Keep the selection in memory when storage is full. */
                }
                p.view().focus();
              }}
            >
              <option value="both">
                {tr("Arabic + translation", "العربية والترجمة")}
              </option>
              <option value="arabic">{tr("Arabic only", "العربية فقط")}</option>
              <option value="english">
                {tr("Translation only", "الترجمة فقط")}
              </option>
              <option value="reference">
                {tr("Reference only", "المرجع فقط")}
              </option>
            </select>
          </header>
        </Show>
        <Show when={grid()}>
          {(size) => (
            <SlashTable
              size={size()}
              arabic={arabic()}
              change={setGrid}
              insert={insertTable}
            />
          )}
        </Show>
        <div ref={list} class="slash-list" hidden={!!grid()}>
          <For each={rows()}>
            {(row, i) => (
              <>
                <Show
                  when={
                    row.category && row.category !== rows()[i() - 1]?.category
                  }
                >
                  <div class="slash-category" role="heading" aria-level="3">
                    {row.category}
                  </div>
                </Show>
                <button
                  type="button"
                  classList={{
                    active: index() === i(),
                  }}
                  onClick={() => void choose(row)}
                >
                  <Show when={row.command}>
                    <small>{row.detail}</small>
                  </Show>
                  <bdi>
                    {arabic() && row.ref
                      ? row.title.replace(/^Quran /, "القرآن ")
                      : row.title}
                  </bdi>
                  <Show when={row.example}>
                    {(sample) => (
                      <span>
                        {tr("Try", "جرّب")} {sample()}
                      </span>
                    )}
                  </Show>
                  <Show when={row.ref && row.detail}>
                    <span dir="auto" innerHTML={row.detail} />
                  </Show>
                  <Show when={row.topic}>
                    <span>{row.detail}</span>
                  </Show>
                </button>
              </>
            )}
          </For>
          <Show when={page()?.more}>
            <button
              type="button"
              class="slash-more"
              classList={{ active: index() === rows().length }}
              onClick={more}
              disabled={loadingMore()}
            >
              <small>
                {loadingMore()
                  ? tr("Loading…", "جارٍ التحميل…")
                  : moreLabel(page()!.more)}
              </small>
              {tr(rows().length + " shown", "تم عرض " + rows().length)}
            </button>
          </Show>
        </div>
        <Show when={message()}>
          <div role="status">{translate(message())}</div>
        </Show>
        <footer>
          <Show
            when={!grid()}
            fallback={tr(
              "← ↑ ↓ → Resize　Enter Insert　Esc Close",
              "← ↑ ↓ → الحجم　Enter للإدراج　Esc للإغلاق",
            )}
          >
            {tr("↑ ↓ Navigate　Enter ", "↑ ↓ للتنقل　Enter ")}
            {area() === "help" && index() < 0
              ? tr("Search", "للبحث")
              : tr("Select", "للاختيار")}
            {tr("　Esc Close", "　Esc للإغلاق")}
            <button type="button" onClick={() => help()}>
              <bdi dir="ltr">{tr("/help", "/مساعدة")}</bdi>
            </button>
          </Show>
        </footer>
      </div>
      <dialog
        class="ui-dialog slash-help"
        lang={tr("en", "ar")}
        dir={arabic() ? "rtl" : "ltr"}
        aria-label={tr(
          "Notebook commands and Help",
          "أوامر الملاحظات والمساعدة",
        )}
        ref={dialog}
        onCancel={(event) => {
          event.preventDefault();
          closeHelp();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") {
            e.preventDefault();
            closeHelp();
          }
        }}
      >
        <header>
          <strong>
            {tr("Notebook commands and Help", "أوامر الملاحظات والمساعدة")}
          </strong>
          <button type="button" onClick={closeHelp}>
            {tr("Close", "إغلاق")}
          </button>
        </header>
        <input
          ref={input}
          type="search"
          aria-label={tr("Search Help", "البحث في المساعدة")}
          placeholder={tr(
            "Search all guides and commands",
            "البحث في الأدلة والأوامر",
          )}
          value={query()}
          onInput={(e) => {
            setHelpLimit(suggestionLimit);
            setQuery(e.currentTarget.value);
            setTopic(undefined);
          }}
        />
        <Show
          when={topic()}
          fallback={
            <div class="slash-list">
              <For
                each={results().slice(0, helpLimit())}
                fallback={
                  <p>
                    {translate(partial()) ||
                      tr("No matching topics", "لا توجد مواضيع مطابقة")}
                  </p>
                }
              >
                {(item, i) => (
                  <>
                    <Show
                      when={
                        !query().trim() &&
                        (i() === 0 ||
                          results()[i() - 1]?.category !== item.category)
                      }
                    >
                      <div class="slash-category" role="heading" aria-level="3">
                        {item.category || tr("Help guides", "أدلة المساعدة")}
                      </div>
                    </Show>
                    <button type="button" onClick={() => setTopic(item)}>
                      {item.title}
                      <Show when={query().trim() || !item.category}>
                        <span>{item.guide}</span>
                      </Show>
                    </button>
                  </>
                )}
              </For>
              <Show when={results().length > helpLimit()}>
                <button
                  type="button"
                  class="slash-more"
                  onClick={() => setHelpLimit((n) => n + suggestionLimit)}
                >
                  {moreLabel(
                    Math.min(suggestionLimit, results().length - helpLimit()),
                  )}
                </button>
              </Show>
              <Show when={partial() && results().length}>
                <p>{translate(partial())}</p>
              </Show>
            </div>
          }
        >
          {(item) => (
            <article>
              <button type="button" onClick={() => setTopic(undefined)}>
                {tr("← All matches", "→ جميع النتائج")}
              </button>
              <h2>{item().title}</h2>
              <p dir="auto">{item().body}</p>
              <Show when={item().url}>
                <a href={item().url} target="_blank" rel="noopener">
                  {tr("Open", "فتح")} {item().guide} ↗
                </a>
              </Show>
            </article>
          )}
        </Show>
      </dialog>
    </>
  );
}

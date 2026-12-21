import { createEffect, createMemo, createSignal, For, lazy, onCleanup, onMount, Show, Suspense } from "solid-js";
import { passageTitleLimit, validatePassages, type PassageHeading as Heading, type PassageOutline } from "../../../../shared/quran-passages";
import { shareVerseText, verseScriptBody } from "../../../../shared/verse-script";
import { Icon } from "../../shared/icon";
import { json, type Row } from "../../shared/data";
import type { StudyPage } from "../quran/quran-study-data";
import { editSource } from "./content-editor";
import { editPassages, matchingPassages, passageGroups, passageName as name, passageRef as ref } from "./passage-draft";
import type { ListActions } from "./passage-list-editor";
import { refreshReader } from "./reader-refresh";
import { editNotice, savedNotice } from "./save-notices";
import "./passage-organizer.css";

const ListEditor = lazy(() => import("./passage-list-editor"));
const button = "btn btn-sm btn-outline-secondary";
const plain = "btn btn-sm plain";

function Preview(p: { chapter: number; surah: number; heading: Heading }) {
  const [offset, setOffset] = createSignal(0);
  const [verse, setVerse] = createSignal<Row | null>();
  const range = createMemo(() => [p.heading.id, p.heading.start, p.heading.end].join(":"));
  const ayah = createMemo(() => p.heading.start + offset());
  const count = () => p.heading.end - p.heading.start + 1;
  createEffect(() => {
    range();
    setOffset(0);
  });
  createEffect(() => {
    const path = "/admin/content/preview/" + p.chapter + "/" + ayah() + "/" + ayah();
    let active = true;
    setVerse(undefined);
    json(path).then(rows => {
      if (active) setVerse(rows[0] ?? null);
    }).catch(() => { if (active) setVerse(null); });
    onCleanup(() => { active = false; });
  });
  return <div class="sample">
    <div class="preview-head"><b>Ayah preview</b><span class="ref">{p.surah}:{ayah()}</span>
      <span class="next">
        <button class={plain} aria-label="Previous ayah" disabled={!offset()} onClick={() => setOffset(offset() - 1)}><Icon name="chevron-left"/></button>
        {offset() + 1} of {count()}
        <button class={plain} aria-label="Next ayah" disabled={offset() + 1 >= count()} onClick={() => setOffset(offset() + 1)}><Icon name="chevron-right"/></button>
      </span>
    </div>
    <Show when={verse()} fallback={<span role="status">{verse() === null ? "Preview unavailable" : "Loading…"}</span>}>
      {v => <><div class="quran-study-arabic arab-sample" lang="ar" dir="rtl">{verseScriptBody(v().body || "")}</div>
        <div lang="en">{shareVerseText(v().body_en || "")}</div></>}
    </Show>
  </div>;
}

function differences(original: Heading[], draft: Heading[], surah: number) {
  const previous = new Map(original.map(h => [h.id, h]));
  const before = passageGroups(original);
  const after = passageGroups(draft);
  const changes: {label:string; from:string; to:string}[] = [];
  const moved: string[] = [];
  for (const h of draft) {
    const old = previous.get(h.id);
    previous.delete(h.id);
    const n = after.findIndex(g => g.head === h || g.children.includes(h));
    const label = h.level === 2 ? "Passage " + (n + 1) : "Subsection " + (n + 1) + "." + (after[n].children.indexOf(h) + 1);
    if (h.level === 3 && old?.level === 3) {
      const prior = before.findIndex(g => g.children.includes(old));
      if (before[prior].head.id !== after[n].head.id)
        moved.push(ref(surah, h) + " moved from passage " + (prior + 1) + " to passage " + (n + 1) + ".");
    }
    if (!old || h.level !== old.level || old.start !== h.start || old.end !== h.end)
      changes.push({label, from: old ? (old.level !== h.level ? "H" + old.level + " " : "") + ref(surah, old) : "New", to: ref(surah, h)});
    else if (h.title !== old.title || h.title_en !== old.title_en)
      changes.push({label, from: ref(surah, h), to: "Title edited"});
  }
  for (const h of previous.values()) changes.push({label: "H" + h.level, from: ref(surah, h), to: "Removed"});
  return { changes, moved, removed: [...previous.keys()] };
}

type Draft = { headings: Heading[]; focus: string };
export default function PassageOrganizer(p: { page: StudyPage; focus?: string; close: () => void }) {
  const surah = p.page.address.surah;
  const path = "/admin/content/quran-passages/" + surah;
  const [initial, setInitial] = createSignal<PassageOutline>();
  const [draft, setDraft] = createSignal<Draft>({ headings: [], focus: "" });
  const [history, setHistory] = createSignal<Draft[]>([]);
  const [editing, setEditing] = createSignal(!!p.focus);
  const [filter, setFilter] = createSignal("");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [drag, setDrag] = createSignal("");
  const [drop, setDrop] = createSignal<{ id:string; after:boolean }>();
  const [listRows, setListRows] = createSignal<Heading[]>();
  let listEditor: ListActions | undefined;
  const rows = () => draft().headings;
  const current = () => rows().find(h => h.id === draft().focus)!;
  const groups = createMemo(() => passageGroups(rows()));
  const group = () => groups().find(g => g.head === current() || g.children.includes(current()))!;
  const siblings = () => current().level === 2 ? groups().map(g => g.head) : group().children;
  const neighbor = (d: number) => siblings()[siblings().indexOf(current()) + d];
  const diff = createMemo(() => differences(initial()?.headings || [], rows(), surah));
  const dirty = () => !!(diff().changes.length || diff().moved.length);
  const invalid = () => initial() && validatePassages(rows(), initial()!.first, initial()!.last);
  const matches = createMemo(() => matchingPassages(groups(), filter(), surah));
  const counts = createMemo(() => {
    const headings = listRows() ?? rows();
    const parents = headings.filter(h => h.level === 2).length;
    return parents + " passages · " + (headings.length - parents) + " subsections";
  });

  let dialog!: HTMLDialogElement;
  let lastField = "";
  function reveal() {
    requestAnimationFrame(() => dialog.querySelector(".entry.active")?.scrollIntoView({ block: "nearest" }));
  }
  onMount(async () => {
    dialog.showModal();
    try {
      const original: PassageOutline = await editSource(path);
      const h = original.headings.find(h => h.id === (p.focus || String(p.page.parent.id)));
      setDraft({ headings: original.headings, focus: (h || original.headings[0]).id });
      setInitial(original);
      reveal();
    } catch (e) {
      setError((e as Error).message);
    }
  });
  function close() {
    if (busy() || ((dirty() || listEditor?.changed()) && !window.confirm("Discard unsaved passage changes?"))) return;
    dialog.close();
    p.close();
  }
  function select(h: Heading) {
    lastField = "";
    setError("");
    setDraft({ headings: rows(), focus: h.id });
    setEditing(true);
    dialog.querySelector(".details")?.scrollTo(0, 0);
  }
  function update(next: Draft, field = "") {
    if (!field || lastField !== field) setHistory(h => [...h.slice(-99), draft()]);
    lastField = field;
    setDraft(next);
    setError("");
    if (!field) {
      setFilter("");
      setEditing(true);
      reveal();
    }
  }
  function title(key: "title" | "title_en", value: string) {
    update({ ...draft(), headings: rows().map(h => h === current() ? { ...h, [key]: value } : h) }, key);
  }
  function undo() {
    const prior = history().at(-1);
    if (!prior) return;
    lastField = "";
    setError("");
    setFilter("");
    setDraft(prior);
    setHistory(h => h.slice(0, -1));
    reveal();
  }
  function apply(next: Draft) {
    const retained = new Set(next.headings.map(h => h.id));
    const lost = rows().filter(h => !retained.has(h.id));
    if (lost.length && !window.confirm("Remove these headings? All ayat will be retained.\n\n" +
        lost.map(h => ref(surah, h) + " · " + name(h)).join("\n"))) return false;
    update(next);
    return true;
  }
  function visual(next?: Draft) {
    if (next) {
      const { changes, moved } = differences(rows(), next.headings, surah);
      if ((changes.length || moved.length) && !apply(next)) return;
    }
    setListRows(undefined);
    reveal();
  }
  function change(edit: Parameters<typeof editPassages>[2], id = draft().focus) {
    try {
      apply(editPassages(rows(), id, edit));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function resize(input: HTMLInputElement, edge: "start" | "end") {
    change({ kind: "resize", edge, ayah: input.valueAsNumber });
    input.value = String(current()[edge]);
  }
  function split(level: 2 | 3, add = false) {
    const base = level === 2 ? group().head : current();
    const firstChild = add && level === 3 && !group().children.length;
    if (base.start === base.end) return firstChild ? change({kind:"subdivide"}) : setError("A single ayah cannot be split.");
    const min = firstChild ? base.start : base.start + 1;
    const cut = level === 2 && current().start > base.start ? current().start : min;
    const answer = window.prompt("First ayah of the new H" + level + " (" + min + "–" + base.end + ")", String(cut));
    if (answer === null) return;
    const ayah = answer.trim() ? Number(answer) : NaN;
    if (firstChild && ayah === min) return change({kind:"subdivide"});
    change({kind:"split",level,ayah});
  }
  function dragEnd() {
    setDrag("");
    setDrop(undefined);
  }
  async function save() {
    if (busy() || invalid() || !dirty()) return;
    const subject = { label: "Organize passages", record: "surah " + surah };
    const url = location.href;
    const fallback = p.page.prefix + "/quran:" + p.page.heading.start;
    setBusy(true);
    setError("");
    try {
      const result = await editSource(path, {revision:initial()!.revision, headings:rows(), removed:diff().removed});
      savedNotice(subject, result);
      dialog.close();
      p.close();
      void refreshReader(undefined, result.cacheTags).catch(e => {
        if (location.href === url && [404,416].includes(e.status)) location.replace(fallback);
        else editNotice(subject, "Saved. Reload to refresh the reader.", true);
      });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-label="Organize passages" class="content-editor content-editor-panel content-editor-modal passage-organizer"
    classList={{editing:editing() && !listRows()}} onCancel={e => {e.preventDefault(); if (listEditor) listEditor.cancel(); else close();}}>
    <div class="topline">
      <div class="heading-icon"><Icon name="diagram-3"/></div>
      <div class="heading-main"><strong>Organize passages</strong><span class="sub">{surah}. {p.page.chapter.title_en}
        <Show when={initial()}>{o => <> · {o().last} ayat · {counts()}</>}</Show>
      </span></div>
      <Show when={initial()}>
        <div class="ux-view-selector passage-modes" role="group" aria-label="Editing mode">
          <button class="ux-view-option" aria-pressed={!listRows()} disabled={busy()} onClick={() => listEditor?.review()}>
            <Icon name="diagram-3"/> Visual
          </button>
          <button class="ux-view-option" aria-pressed={!!listRows()} disabled={busy()} onClick={() => {
            if (!listRows()) setListRows(rows());
          }}>Markdown</button>
        </div>
      </Show>
      <Show when={!listRows()}>
        <button class={plain} disabled={busy() || !history().length} onClick={undo}><Icon name="arrow-counterclockwise"/>Undo</button>
      </Show>
      <button class={plain} aria-label="Close" disabled={busy()} onClick={close}><Icon name="x-lg"/></button>
    </div>
    <Show when={listRows()}>
      <Suspense fallback={<div role="status">Loading Markdown editor…</div>}>
        <ListEditor surah={surah} draft={{ first: initial()!.first, last: initial()!.last, headings: rows() }}
          focus={draft().focus} ready={editor => listEditor = editor} preview={setListRows} visual={visual}/>
      </Suspense>
    </Show>
    <Show when={!listRows()}>
    <Show when={initial()} fallback={<Show when={!error()}><div role="status">Loading passages…</div></Show>}>
      <div class="split" inert={busy()}>
        <div class="tree">
          <div class="tools">
            <div class="search"><Icon name="search"/><input type="search" aria-label="Find a title or ayah" placeholder="Find a title or ayah"
              value={filter()} onInput={e => setFilter(e.currentTarget.value)}/></div>
            <button class={button} onClick={() => split(2, true)}><Icon name="plus"/>Add H2</button>
            <button class={button} onClick={() => split(3, true)}><Icon name="plus"/>Add H3</button>
          </div>
          <div class="hierarchy">
            <For each={matches()} fallback={<span>No matching headings</span>}>{h =>
              <button class={"entry lv" + h.level} aria-pressed={h.id === draft().focus} draggable="true"
                classList={{active:h.id === draft().focus,
                  "drop-before":drop()?.id === h.id && !drop()?.after, "drop-after":drop()?.id === h.id && !!drop()?.after}}
                onClick={() => select(h)}
                onDragStart={e => { setDrag(h.id); e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", h.id); }}
                onDragOver={e => {
                  if (!drag() || drag() === h.id) return;
                  e.preventDefault();
                  const box = e.currentTarget.getBoundingClientRect();
                  setDrop({ id:h.id, after:e.clientY >= box.top + box.height / 2 });
                }}
                onDragEnd={dragEnd}
                onDrop={e => {
                  e.preventDefault();
                  if (drag() && drop()?.id === h.id) change({kind:"move", target:h.id, after:drop()!.after}, drag());
                  dragEnd();
                }}>
                <span class="grip"/><span class="level">H{h.level}</span><span class="name" dir="auto">{name(h)}</span>
                <span class="ref" classList={{edit:!initial()!.headings.some(o => o.id === h.id && o.start === h.start && o.end === h.end)}}>{ref(surah,h)}</span>
              </button>}
            </For>
          </div>
        </div>
        <div class="details">
          <div class="edithead">
            <button class={plain+" mobile-back"} aria-label="Back to outline" onClick={() => {setEditing(false); reveal();}}><Icon name="chevron-left"/>Outline</button>
            <strong>Edit {current().level === 2 ? "passage" : "subsection"}</strong>
            <div class="arrows"><For each={[-1,1]}>{d =>
              <button class={plain} aria-label={d === -1 ? "Move up" : "Move down"} disabled={!neighbor(d)}
                onClick={() => change({kind:"move",target:neighbor(d).id,after:d > 0})}><Icon name={d === -1 ? "chevron-up" : "chevron-down"}/></button>}
            </For></div>
          </div>
          <div class="range">
            <label>Level<select value={current().level} onChange={e => {
              change({kind:"level"}); e.currentTarget.value = String(current().level);
            }}><option value="2">H2</option><option value="3">H3</option></select></label>
            <For each={["start","end"] as const}>{edge =>
              <label>{edge === "start" ? "First ayah" : "Last ayah"}
                <input type="number" min={initial()!.first} max={initial()!.last} value={current()[edge]} onChange={e => resize(e.currentTarget, edge)}/>
              </label>}
            </For>
          </div>
          <Show when={current().level === 3}>
            <label>Parent passage<select value={group().head.id} onChange={e => {
              const target = e.currentTarget.value;
              change({kind:"move", target, after:groups().findIndex(g => g.head.id === target) < groups().indexOf(group())});
              e.currentTarget.value = group().head.id;
            }}>
              <For each={groups()}>{(g,i) => <option value={g.head.id}>{i()+1}. {name(g.head)}</option>}</For>
            </select></label>
          </Show>
          <label>English title<input value={current().title_en} maxlength={passageTitleLimit} onInput={e => title("title_en", e.currentTarget.value)}/></label>
          <label>Arabic title<input value={current().title} maxlength={passageTitleLimit} lang="ar" dir="rtl" placeholder="أضف عنوانًا"
            onInput={e => title("title", e.currentTarget.value)}/></label>
          <div class="operations">
            <button class={button} disabled={current().start === current().end} onClick={() => split(current().level)}><Icon name="signpost-split"/>Split</button>
            <button class={button} disabled={siblings().length < 2} onClick={() => change({kind:"merge"})}><Icon name="intersect"/>Merge</button>
            <button class={plain} disabled={current().level === 2 && groups().length < 2} onClick={() => change({kind:"remove"})}><Icon name="trash"/>Remove</button>
          </div>
          <Preview chapter={p.page.chapter.id} surah={surah} heading={current()}/>
        </div>
      </div>
      <Show when={dirty()}>
        <div class="delta" aria-live="polite">
          <Icon name="list-nested"/><span>{diff().moved[0] || diff().changes.length + (diff().changes.length === 1 ? " heading changed" : " headings changed")}</span>
          <For each={diff().changes.slice(0,2)}>{c => <div class="ranger"><b>{c.label}</b><span>{c.from}</span><Icon name="arrow-right"/><b>{c.to}</b></div>}</For>
          <Show when={diff().changes.length > 2 || diff().moved.length > 1}>
            <details><summary>More changes</summary>
              <For each={diff().moved.slice(1)}>{s => <div>{s}</div>}</For>
              <For each={diff().changes.slice(2)}>{c => <div>{c.label} · {c.from} → {c.to}</div>}</For>
            </details>
          </Show>
        </div>
      </Show>
    </Show>
    <Show when={error() || invalid()}>{message => <div role="alert">{message()}</div>}</Show>
    <div class="actions">
      <Show when={initial() && !invalid()}><span class="valid"><Icon name="check-circle-fill"/>All {initial()!.last} ayat covered in order</span></Show>
      <button class={plain} disabled={busy()} onClick={close}>Cancel</button>
      <button class="btn btn-sm btn-primary" disabled={busy() || !dirty() || !!invalid()} onClick={save}><Icon name="check"/>{busy() ? "Saving…" : "Save changes"}</button>
    </div>
    </Show>
  </dialog>;
}

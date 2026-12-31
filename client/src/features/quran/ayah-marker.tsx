import { useFlags, AyahFlagAction } from "./quran-flags";
import { SignInButton } from "../account/sign-in-button";
import {
  createSignal,
  createUniqueId,
  onCleanup,
  createEffect,
  Show,
} from "solid-js";
import { defaultTafsir, selectedTafsir } from "./tafsir-choice";
import type { OpenAyahDialog } from "./ayah-dialog";
import { auth, load } from "../../shared/data";
import { ReminderNote } from "../reader/reading-note";
import { Icon } from "../../shared/icon";
import { useQuranAudio } from "./quran-study-audio";

export function positionAyahMenu(menu: HTMLElement, anchor: HTMLElement) {
    const rect = anchor.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > innerHeight) return menu.hidePopover();
    menu.style.left =
      Math.max(
        8,
        Math.min(
          innerWidth - menu.offsetWidth - 8,
          rect.left + (rect.width - menu.offsetWidth) / 2,
        ),
      ) + "px";
    menu.style.top =
      (rect.bottom + menu.offsetHeight + 6 < innerHeight - 8
        ? rect.bottom + 6
        : Math.max(8, rect.top - menu.offsetHeight - 6)) + "px";
}

export function AyahMarker(p: {
  openDialog: OpenAyahDialog;
  onStudy?: (event: MouseEvent) => void;
  onSelect?:(caret: boolean)=>void;
  reference: string;
  verseId?: number;
  ending: string;
  href: string;
}) {
  const id = "ayah-actions-" + createUniqueId();
  const audio = useQuranAudio();
  const flagged = useFlags();
  const [open, setOpen] = createSignal(false);
  const [tafsir,setTafsir]=createSignal(defaultTafsir);
  const [resolvedId,setResolvedId]=createSignal<number>();
  const [noteError,setNoteError]=createSignal("");
  const [note, setNote] = createSignal(false);
  let menu!: HTMLDivElement, anchor!: HTMLButtonElement;
  let timer: ReturnType<typeof setTimeout>;
  function close() {
    clearTimeout(timer);
    menu.hidePopover();
  }
  function show(button: HTMLButtonElement, focus = false) {
    clearTimeout(timer);
    setTafsir(selectedTafsir());
    anchor = button;
    menu.showPopover();
    position();
    if (focus)
      menu
        .querySelector<HTMLElement>("[role=menuitem]")
        ?.focus({ preventScroll: true });
  }
  function openDialog(event: MouseEvent, view: "translations" | "tafsir") {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    close();
    anchor.focus({preventScroll:true});
    p.openDialog(p.reference, view);
  }
  function position() {
    positionAyahMenu(menu, anchor);
  }
  createEffect(() => {
    if (!open()) return;
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    onCleanup(() => {
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    });
  });
  function scheduleClose() {
    clearTimeout(timer);
    timer = setTimeout(close, 150);
  }
  function trigger(caret: boolean) {
    let expandedOnPress = false;
    return (
      <button
        type="button"
        data-flagged={!caret && flagged(p.reference) || undefined}
        class={caret ? "ayah-marker-caret" : "quran-study-ending"}
        aria-haspopup="menu"
        aria-controls={id}
        aria-expanded={open()}
        aria-label={
          (caret ? "More actions for Quran " : "Ayah actions for Quran ") +
          p.reference
        }
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") {
            const b = e.currentTarget;
            clearTimeout(timer);
            timer = setTimeout(() => show(b), 750);
          }
        }}
        onPointerDown={e => { expandedOnPress = anchor === e.currentTarget && menu.matches(":popover-open"); }}
        onClick={e => {
          p.onSelect?.(caret);
          if (expandedOnPress || (anchor === e.currentTarget && menu.matches(":popover-open"))) close();
          else show(e.currentTarget,true);
          expandedOnPress = false;
        }}
      >
        {caret ? <Icon name="caret-down-square-fill" /> : p.ending}
      </button>
    );
  }
  onCleanup(() => clearTimeout(timer));
  return (
    <span class="ayah-marker" onPointerLeave={scheduleClose}>
      {trigger(false)}
      {trigger(true)}
      <div
        id={id}
        ref={menu}
        popover="auto"
        class="ayah-marker-menu"
        lang="en"
        dir="ltr"
        role="menu"
        aria-label={"Actions for Quran " + p.reference}
        on:toggle={() => setOpen(menu.matches(":popover-open"))}
        onPointerEnter={() => clearTimeout(timer)}
        onFocusIn={() => clearTimeout(timer)}
        onFocusOut={(e) => {
          if (!menu.contains(e.relatedTarget as Node)) scheduleClose();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            close();
            anchor.focus();
            return;
          }
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const items = Array.from(
              menu.querySelectorAll<HTMLElement>("[role=menuitem]"),
            );
            items[
              (items.indexOf(document.activeElement as HTMLElement) +
                (e.key === "ArrowDown" ? 1 : -1) +
                items.length) %
                items.length
            ].focus();
          }
        }}
      >
        <button
          role="menuitem"
          onClick={() => {
            close();
            void audio.start(p.reference);
          }}
        >
          <Icon name="play" /> Play
        </button>
        <a role="menuitem" aria-haspopup="dialog" href={p.href}
          onClick={e => p.onStudy ? p.onStudy(e) : openDialog(e, "translations")}>
          <Icon name="study" /> Study
        </a>
        <a role="menuitem" aria-haspopup="dialog" href={"/quran/translations/quran:" + p.reference} onClick={e => openDialog(e, "translations")}>
          <Icon name="translate" /> Translations
        </a>
        <a role="menuitem" aria-haspopup="dialog" onClick={e => openDialog(e, "tafsir")} href={"/quran/tafsir/"+encodeURIComponent(tafsir())+"/quran:" + p.reference}>
          <Icon name="tafsir" /> Tafsir
        </a>
        <button
          role="menuitem"
          onClick={async () => {
            close();
            if(auth() && !p.verseId && !resolvedId()){
              try {
                const data=await load("/pages/quran:"+p.reference);
                const id=data.items.find((r:{num:string})=>r.num===p.reference)?.id;
                if(!id) throw Error();
                setResolvedId(id);setNoteError("");
              }catch{setNoteError("Couldn’t open the note for Quran "+p.reference);return;}
            }
            setNote(true);
          }}
        >
          <Icon name="sticky" /> Note
        </button>
        <AyahFlagAction reference={p.reference} close={close} />
      </div>
      <Show when={noteError()}><span role="alert">{noteError()}</span></Show>
      <Show when={note()}>
        <Show
          when={auth()}
          fallback={
            <dialog
              ref={(el) => queueMicrotask(() => el.showModal())}
              class="ui-dialog"
              dir="ltr"
              lang="en"
              aria-label="Sign-in required"
              onClose={() => setNote(false)}
            >
              <p>
                Please <SignInButton>sign in</SignInButton> to add a note.
              </p>
              <button onClick={() => setNote(false)}>Close</button>
            </dialog>
          }
        >
          <ReminderNote
            id={p.verseId || resolvedId()!}
            reference={"quran:" + p.reference}
            close={() => setNote(false)}
          />
        </Show>
      </Show>
    </span>
  );
}

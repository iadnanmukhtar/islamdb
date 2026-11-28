import { For, Show, createSignal, onMount } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { auth, type Row } from "./data";
import { Markdown } from "./text";
import { Icon } from "./unlocked-shell";
export function HadithShare(p: { book: Row; item: Row; close: () => void }) {
  const [editing, setEditing] = createSignal(false),
    [ar, setAr] = createSignal(100),
    [en, setEn] = createSignal(100),
    [message, setMessage] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  let dialog!: HTMLDialogElement, card!: HTMLElement;
  const go = useNavigate(),
    ref = () => p.book.alias + ":" + (p.item.displayNumber || p.item.num);
  onMount(() => dialog.showModal());
  async function image() {
    await document.fonts.ready;
    const { toBlob } = await import("html-to-image");
    const blob = await toBlob(card, { backgroundColor: "#fff", pixelRatio: 2 });
    if (!blob) throw Error("Image unavailable.");
    return blob;
  }
  async function exportCard(action: string) {
    if (action === "Edit text") {
      setEditing(!editing());
      return;
    }
    if (busy()) return;
    setBusy(true);
    setMessage("");
    try {
      if (action === "Copy text") {
        await navigator.clipboard.writeText(card.innerText);
        setMessage("Text copied.");
        return;
      }
      if (action === "Post image to Community" && !auth()) {
        setMessage("Please sign in to post to Community.");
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
      const blob = await image(),
        file = new File([blob], ref().replace(":", "-") + ".png", {
          type: "image/png",
        });
      if (action === "Post image to Community") {
        const res = await fetch("/api/v1/community/media", {
          method: "POST",
          headers: {
            "Content-Type": "image/png",
            Authorization: "Bearer " + auth()!.token,
          },
          body: blob,
        });
        const data = await res.json();
        if (!res.ok) throw Error(data.error || "Upload failed");
        p.close();
        go(
          "/community/write?" +
            new URLSearchParams({ image: data.url, ref: ref() }),
        );
        return;
      }
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: ref() });
        return;
      }
      const a = document.createElement("a"),
        url = URL.createObjectURL(blob);
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        setMessage(e instanceof Error ? e.message : "Unable to share image.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label="Share hadith"
      class="surface-dialog hadith-share-dialog"
      onClose={p.close}
    >
      <div class="hadith-share-toolbar">
        <For
          each={[
            ["Edit text", "pencil"],
            ["Copy text", "card-text"],
            ["Copy image", "clipboard"],
            ["Post image to Community", "people"],
            ["Share image", "share"],
          ]}
        >
          {([name, icon]) => (
            <button
              disabled={busy()}
              aria-label={name}
              title={name}
              onClick={() => exportCard(name)}
            >
              <Icon name={icon} />
            </button>
          )}
        </For>
        <button aria-label="Close" onClick={() => dialog.close()}>
          <Icon name="x-lg" />
        </button>
      </div>
      <div class="share-tuning">
        <For each={["Arabic", "Translation"]}>
          {(l, i) => (
            <label>
              {l}
              <input
                aria-label={l + " text size"}
                type="range"
                min="0"
                max="130"
                step="5"
                value={i() ? en() : ar()}
                onInput={(e) =>
                  (i() ? setEn : setAr)(e.currentTarget.valueAsNumber)
                }
              />
            </label>
          )}
        </For>
      </div>
      <article class="hadith-share-card" ref={card}>
        <div class="hadith-share-card-inner">
          <h2 class="hadith-share-title" contentEditable={editing()}>
            {p.item.title_en}
          </h2>
          <For each={["ar", "en"]}>
            {(lang) => (
              <section
                lang={lang}
                dir={lang === "ar" ? "rtl" : "ltr"}
                class="hadith-share-section"
                hidden={!(lang === "ar" ? ar() : en())}
                style={{
                  "font-size": (lang === "ar" ? 1.5 * ar() : en()) + "%",
                }}
              >
                <b>
                  {lang === "ar" ? p.book.shortName : p.book.shortName_en}{" "}
                  {p.item.displayNumber || p.item.num}
                </b>
                <div contentEditable={editing()}>
                  <Markdown
                    arabic={lang === "ar"}
                    text={lang === "ar" ? p.item.body : p.item.body_en}
                  />
                </div>
              </section>
            )}
          </For>
          <footer class="hadith-share-footer">
            <span>hadithunlocked.com</span>
            <img width="34" height="34" alt="" src="/static/img/logo2.svg" />
          </footer>
        </div>
      </article>
      <Show when={message()}>
        <p role="status">
          {message()}{" "}
          <Show when={message().includes("sign in")}>
            <a href="/account">Sign in</a>
          </Show>
        </p>
      </Show>
    </dialog>
  );
}

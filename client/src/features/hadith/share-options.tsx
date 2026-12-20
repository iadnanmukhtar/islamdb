import { containDialogArrowKey, dismissDialogBackdrop } from "../reader/dialog-events";
import { DialogHeading } from "../../shared/dialog-heading";
import { For, Show, createSignal, onMount } from "solid-js";
import { Icon } from "../../shared/icon";
import {
  ShareComposer,
  type ShareDraft,
} from "./share-composer";

export function ShareOptions(p: {
  title: string;
  path: string;
  text: string;
  draft?: ShareDraft;
  community?: {
    author: string;
    handle?: string;
    image?: string;
    excerpt: string;
  };
  image?: () => void;
  print?: () => void;
  close: () => void;
}) {
  let dialog!: HTMLDialogElement;
  const [status, setStatus] = createSignal(""),
    [composing, setComposing] = createSignal(false);
  const url = new URL(p.path, window.location.origin).href;
  const link = encodeURIComponent(url),
    title = encodeURIComponent(p.title),
    message = encodeURIComponent(p.title + "\n" + url);
  const social = [
    [
      "Facebook",
      "facebook",
      "https://www.facebook.com/sharer/sharer.php?u=" + link,
    ],
    ["WhatsApp", "whatsapp", "https://wa.me/?text=" + message],
    [
      "Telegram",
      "telegram",
      "https://t.me/share/url?url=" + link + "&text=" + title,
    ],
    [
      "Threads",
      "threads",
      "https://www.threads.com/intent/post?text=" + message,
    ],
    [
      "X",
      "twitter-x",
      "https://x.com/intent/tweet?url=" + link + "&text=" + title,
    ],
    [
      "Reddit",
      "reddit",
      "https://www.reddit.com/submit?url=" + link + "&title=" + title,
    ],
  ];
  onMount(() => dialog.showModal());
  async function copy(text: string, feedback: string) {
    try {
      if (navigator.clipboard?.writeText)
        await navigator.clipboard.writeText(text);
      else {
        const input = document.createElement("textarea");
        input.value = text;
        dialog.append(input);
        const previous = document.activeElement as HTMLElement;
        try {
          input.select();
          if (!document.execCommand("copy")) throw Error();
        } finally {
          input.remove();
          previous.focus();
        }
      }
      setStatus(feedback);
    } catch {
      setStatus("Clipboard access is unavailable.");
    }
  }
  async function share() {
    if (!navigator.share) {
      setStatus(
        "Native sharing is unavailable in this browser. Use Text or Copy link instead.",
      );
      return;
    }
    try {
      await navigator.share({ title: p.title, url });
    } catch (error) {
      if ((error as Error).name !== "AbortError")
        setStatus("Unable to share. Please try again.");
    }
  }
  return (
    <>
      <dialog
        ref={dialog}
        class="ui-dialog hadith-share-options"
        on:keydown={containDialogArrowKey}
        aria-label="Share"
        onClick={dismissDialogBackdrop}
        onClose={() => {
          if (!composing()) p.close();
        }}
      >
        <DialogHeading onClose={() => dialog.close()}>Share</DialogHeading>
        <Show when={p.community}>
          {(card) => (
            <div class="community-sharing-card">
              <Show when={card().image}>
                <img src={card().image} alt="" referrerpolicy="no-referrer" />
              </Show>
              <div>
                <strong>
                  {card().author}
                  {card().handle && " (@" + card().handle + ")"}
                </strong>
                <p dir="auto">{card().excerpt || p.title}</p>
                <small>{new URL(url).hostname}</small>
              </div>
            </div>
          )}
        </Show>
        <Show when={!p.community}>
          <p class="share-source-title" dir="auto">
            {p.title}
          </p>
          <div
            class="hadith-share-choices"
            style={{ "--share-columns": p.image ? 6 : 5 }}
          >
            <Show when={p.image}>
              <button onClick={p.image}>
                <Icon name="image" />
                Image
              </button>
            </Show>
            <button
              class="share-community-action"
              onClick={() => {
                setComposing(true);
                dialog.close();
              }}
            >
              <Icon name="people" />
              Post
            </button>
            <button onClick={() => copy(p.text, "Text copied")}>
              <Icon name="card-text" />
              Text
            </button>
            <button onClick={() => copy(url, "Link copied")}>
              <Icon name="link-45deg" />
              Copy link
            </button>
            <button
              onClick={() => {
                dialog.close();
                requestAnimationFrame(() => {
                  if (p.print) {
                    p.print();
                    return;
                  }
                  const range = document.getElementById("chapter-print");
                  if (range) range.click();
                  else window.print();
                });
              }}
            >
              <Icon name="printer" />
              Print
            </button>
            <button onClick={share}>
              <Icon name="three-dots" />
              More…
            </button>
          </div>
        </Show>
        <div
          class="hadith-share-social"
          classList={{ "community-sharing-options": !!p.community }}
        >
          <For each={social}>
            {([name, icon, href]) => (
              <a href={href} target="_blank" rel="noopener noreferrer">
                <Icon name={icon} />
                {name}
              </a>
            )}
          </For>
          <Show when={p.community}>
            <button onClick={() => copy(url, "Link copied")}>
              <Icon name="link-45deg" />
              Copy link
            </button>
            <Show when={typeof navigator.share === "function"}>
              <button onClick={share}>
                <Icon name="three-dots" />
                More…
              </button>
            </Show>
          </Show>
        </div>
        <p role="status">{status()}</p>
      </dialog>
      <Show when={composing()}>
        <ShareComposer
          draft={
            p.draft || {
              path: p.path,
              title: p.title,
              english: "",
              arabic: "",
              description: p.text,
            }
          }
          close={p.close}
        />
      </Show>
    </>
  );
}

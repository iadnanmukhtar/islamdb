import { textColorStyles } from "../../../../shared/markdown-color";
import {
  createEffect,
  createSignal,
  For,
  onCleanup,
  Show,
  type JSX,
} from "solid-js";
import sanitize from "sanitize-html";
import { accountHeaders, auth } from "../../shared/data";
import { html } from "../../shared/text";
import { Icon } from "../../shared/icon";
import { mediaUrl } from "./wall-controls";

type Slide = { image?: string; video?: string; embed?: string; alt: string };
function videoSlide(value: string): Slide | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return;
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    return;
  if (
    ["youtu.be", "youtube.com", "www.youtube.com", "m.youtube.com"].includes(
      url.hostname,
    )
  ) {
    const id =
      url.hostname === "youtu.be"
        ? url.pathname.slice(1)
        : url.searchParams.get("v") ||
          url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1];
    if (id && /^[\w-]{11}$/.test(id))
      return {
        alt: "YouTube video",
        image: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg",
        embed: "https://www.youtube-nocookie.com/embed/" + id,
      };
  }
  if (
    ["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(url.hostname)
  ) {
    const id = url.pathname.match(/\/(\d+)(?:\/|$)/)?.[1];
    if (id)
      return {
        alt: "Vimeo video",
        embed: "https://player.vimeo.com/video/" + id,
      };
  }
  if (url.protocol === "https:" && /\.(mp4|webm|ogv)$/i.test(url.pathname))
    return { alt: "Video", video: url.href };
}

export function wallMedia(cover: string, markup: string) {
  const slides: Slide[] = [],
    seen = new Set<string>();
  const add = (slide: Slide) => {
    const key = slide.embed || slide.video || slide.image;
    if (key && !seen.has(key)) {
      slides.push(slide);
      seen.add(key);
    }
  };
  if (cover) add({ image: mediaUrl(cover), alt: "Article cover" });
  let previewDepth = 0;
  const rest = sanitize(markup || "", {
    allowedTags: ["p", "div", "a", "span", "strong", "small", "img"],
    allowedStyles: textColorStyles,
    allowedAttributes: {
      span: ["style"],
      a: ["href", "data-preview-url"],
      div: ["data-preview-url", { name: "class", values: ["community-link-preview"] }],
      img: ["src", "alt"],
    },
    onOpenTag: (name, attrs) => {
      if (previewDepth) {
        previewDepth++;
        return;
      }
      if (attrs["data-preview-url"]) {
        previewDepth = 1;
        const slide = videoSlide(attrs["data-preview-url"]);
        if (slide) add(slide);
        return;
      }
      if (name === "video" || name === "source") {
        const slide = videoSlide(attrs.src || "");
        if (slide) add(slide);
      }
      if (
        name === "img" &&
        cover &&
        /^(https?:\/\/|\/(?!\/))/.test(attrs.src || "")
      )
        add({ image: mediaUrl(attrs.src), alt: attrs.alt || "Image" });
    },
    onCloseTag: () => {
      if (previewDepth) previewDepth--;
    },
    exclusiveFilter: (frame) =>
      (frame.tag === "img" && seen.has(mediaUrl(frame.attribs.src) || "")) ||
      !!videoSlide(frame.attribs["data-preview-url"] || "") ||
      (frame.tag === "p" && !frame.text.trim() && !frame.mediaChildren.length),
  });
  return { slides, rest: html(rest, true) };
}

export function CommunityImage(p: {
  src?: string;
  alt: string;
  private?: boolean;
}) {
  const [blob, setBlob] = createSignal("");
  createEffect(() => {
    const src = p.src;
    setBlob("");
    if (
      !p.private ||
      !src ||
      !/^\/(?:quran\/)?api\/v1\/community\/media\/[a-f0-9]{32}$/.test(src)
    )
      return;
    const account = auth();
    if (!account) return;
    const controller = new AbortController();
    let objectUrl = "";
    void fetch(src, {
      headers: accountHeaders(account),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.blob();
        if (!controller.signal.aborted) {
          objectUrl = URL.createObjectURL(data);
          setBlob(objectUrl);
        }
      })
      .catch(() => {});
    onCleanup(() => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    });
  });
  return (
    <img
      src={
        blob() ||
        (p.private && /^\/(?:quran\/)?api\/v1\/community\/media\//.test(p.src || "")
          ? undefined
          : p.src)
      }
      alt={p.alt}
      loading="lazy"
    />
  );
}

export function EntryCover(p: {
  slides: Slide[];
  private: boolean;
  children: JSX.Element;
  href: string;
}) {
  const [index, setIndex] = createSignal(0),
    [playing, setPlaying] = createSignal(false);
  let startX = 0,
    startY = 0;
  const slide = () => p.slides[index()];
  function select(i: number) {
    setPlaying(false);
    setIndex(Math.max(0, Math.min(p.slides.length - 1, i)));
  }
  return (
    <div
      class="community-entry-gallery"
      aria-label="Article media"
      onTouchStart={(e) => {
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
      }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - startX;
        if (
          Math.abs(dx) > 60 &&
          Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - startY)
        )
          select(index() + (dx < 0 ? 1 : -1));
      }}
      onKeyDown={(e) => {
        if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
          e.preventDefault();
          select(index() + (e.key === "ArrowLeft" ? -1 : 1));
        }
      }}
      tabindex={p.slides.length > 1 ? 0 : undefined}
    >
      <div class="community-entry-cover">
        <Show when={slide()?.image}>
          <CommunityImage src={slide().image} alt="" private={p.private} />
        </Show>
        <Show when={!index()} fallback={<a href={p.href}>{slide().alt}</a>}>
          {p.children}
        </Show>
        <Show when={slide()?.video || slide()?.embed}>
          <Show
            when={playing()}
            fallback={
              <button class="btn btn-light" onClick={() => setPlaying(true)}>
                <Icon name="play-circle" /> Play video
              </button>
            }
          >
            <Show
              when={slide().embed}
              fallback={<video controls src={slide().video} />}
            >
              {(src) => (
                <iframe title={slide().alt} src={src()} allowfullscreen />
              )}
            </Show>
          </Show>
        </Show>
      </div>
      <Show when={p.slides.length > 1}>
        <div class="community-gallery-controls">
          <button
            disabled={!index()}
            aria-label="Previous media"
            onClick={() => select(index() - 1)}
          >
            <Icon name="chevron-left" />
          </button>
          <For each={p.slides}>
            {(_, i) => (
              <button
                aria-label={"Show media " + (i() + 1)}
                aria-pressed={index() === i()}
                onClick={() => select(i())}
              >
                •
              </button>
            )}
          </For>
          <button
            disabled={index() === p.slides.length - 1}
            aria-label="Next media"
            onClick={() => select(index() + 1)}
          >
            <Icon name="chevron-right" />
          </button>
        </div>
      </Show>
    </div>
  );
}

import { BrowserTitle, type TitleParts } from "./browser-title";
import { bookCoverPath, type CoverBook } from "../../../shared/book-cover";
import { installTextColor } from "../../../shared/markdown-color.js";
import { BelowContentAd } from "./below-content-ad";
import { isQuranPath, siteBrand } from "./site-brand";
import { serializePage, type Entity } from "./structured-data";
import { Link, Meta, useHead } from "@solidjs/meta";
import { useLocation } from "@solidjs/router";
import { Show, createMemo, createUniqueId } from "solid-js";
import { getRequestEvent, isServer } from "solid-js/web";
import MarkdownIt from "markdown-it";
import sanitize from "sanitize-html";

const markdown = new MarkdownIt({ html: true }).use(installTextColor);
export function renderedText(markup: string, onImage?: (src: string) => void) {
  return sanitize(markup.replace(/<\/(p|div|li|h[1-6])>|<br\s*\/?>/gi, " "), {
    allowedTags: [], allowedAttributes: {},
    ...(onImage && { transformTags: { img: (tagName, attribs) => {
      if (attribs.src) onImage(attribs.src);
      return { tagName, attribs };
    } } }),
  }).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

export function excerpt(value: string, limit = 360) {
  const markup = markdown.render(value.replace(/^\[\^[^\]]+\]:.*(?:\n[ \t]+.*)*/gm, "").replace(/\[\^[^\]]+\]/g, ""));
  const plain = renderedText(markup);
  const chars = Array.from(plain);
  return chars.length > limit ? chars.slice(0, limit).join("").replace(/\s+\S*$/, "") + "…" : plain;
}

export function latestRevision(values: unknown[]) {
  const times = values.map(v => typeof v === "string" ? Date.parse(v) : NaN)
    .filter(t => t > 0 && t <= Date.now());
  return times.length ? new Date(Math.max(...times)).toISOString() : undefined;
}

export function PageUpdated(p: { date?: string }) {
  return <Show when={p.date}>{date => <p class="page-updated">
    Last updated <time datetime={date()}>{new Date(date()).toLocaleString("en-US", {
      timeZone: "UTC", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
    })}</time>
  </p>}</Show>;
}

function StructuredData(p: { json: string }) {
  useHead({ tag: "script", id: createUniqueId(), setting: { close: true, escape: false },
    props: { type: "application/ld+json", get children() { return p.json; } } });
  return null;
}

export function PageMetadata(p: {
  browserTitle?: TitleParts; browserBrand?: string;
  title: string; description: string; path?: string; image?: string; imageAlt?: string; coverBook?: CoverBook; largeImage?: boolean;
  robots?: string; article?: boolean; modified?: string; published?: string;
  previous?: string; next?: string; entity?: Entity; pageType?: string;
}) {
  const loc = useLocation();
  const origin = isServer ? new URL(getRequestEvent()!.request.url).origin : location.origin;
  // Only the owning route supplies query parameters that identify distinct content.
  const canonical = () => origin + (p.path || loc.pathname);
  const site = () => siteBrand(loc.pathname);
  const brand = () => /^\/blog(?:\/|$)/.test(loc.pathname) ? "Pearls of the Deep" : site().name;
  const image = () => {
    const fallback = bookCoverPath(p.coverBook) || site().image;
    try {
      const url = new URL(p.image || fallback, origin);
      if (["https:", "http:"].includes(url.protocol)) return url.href;
    } catch { /* Use the site image for malformed covers. */ }
    return origin + fallback;
  };
  const description = createMemo(() => excerpt(p.description || p.title));
  return <>
    <Show when={!p.robots?.includes("noindex")}>
      <Show when={isQuranPath(loc.pathname) && loc.pathname !== "/quran/review" && canonical()} keyed>
        {_url => <BelowContentAd />}
      </Show>
      <StructuredData json={serializePage({ site: site(), url: canonical(), title: p.title, description: description(),
        image: image(), modified: p.modified, published: p.published, entity: p.entity, pageType: p.pageType })} />
    </Show>
    <BrowserTitle value={p.browserTitle ?? p.title} brand={p.browserBrand} />
    <Meta name="description" content={description()} />
    <Link rel="canonical" href={canonical()} />
    <Show when={p.previous}><Link rel="prev" href={p.previous} /></Show>
    <Show when={p.next}><Link rel="next" href={p.next} /></Show>
    <Show when={p.robots}><Meta name="robots" content={p.robots!} /></Show>
    <Meta property="og:site_name" content={brand()} />
    <Meta property="og:locale" content="en_US" />
    <Meta property="og:url" content={canonical()} />
    <Meta property="og:title" content={p.title} />
    <Meta property="og:description" content={description()} />
    <Meta property="og:type" content={p.article ? "article" : "website"} />
    <Meta property="og:image" content={image()} />
    <Meta property="og:image:alt" content={p.imageAlt || (p.coverBook?.alias ? p.title : brand())} />
    <Show when={!p.image}>
      <Meta property="og:image:type" content="image/png" />
      <Meta property="og:image:width" content="512" />
      <Meta property="og:image:height" content="512" />
    </Show>
    <Show when={p.modified}><Meta property="og:updated_time" content={p.modified!} />
      <Show when={p.article}><Meta property="article:modified_time" content={p.modified!} /></Show>
    </Show>
    <Show when={p.article && p.published}><Meta property="article:published_time" content={p.published!} /></Show>
    <Meta name="twitter:card" content={p.largeImage ? "summary_large_image" : "summary"} />
    <Meta name="twitter:image" content={image()} />
    <Meta name="twitter:image:alt" content={p.imageAlt || (p.coverBook?.alias ? p.title : brand())} />
    <Meta name="twitter:title" content={p.title} />
    <Meta name="twitter:description" content={description()} />
  </>;
}

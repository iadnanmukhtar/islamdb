import { For, Show, createResource } from "solid-js";
import { Marked, marked } from "marked";
import sanitize from "sanitize-html";
import { load } from "./data";
export function html(value: string, article = false) {
  return sanitize(value, {
    allowedTags: [
      ...sanitize.defaults.allowedTags,
      "img",
      "mark",
      "sup",
      "sub",
      "details",
      "summary",
    ],
    transformTags: {
      img: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...attribs,
          src: (attribs.src || "").replace(
            /^\/community\/(media|profile-photo)\//,
            "/api/v1/community/$1/",
          ),
          loading: "lazy",
        },
      }),
    },
    allowedAttributes: {
      aside: article ? ["aria-label"] : [],
      a: article ? ["href", "title", "rel", {name:"target",values:["_blank"]}] : ["href", "title"],
      img: ["src", "alt", "loading"],
      "*": article ? ["dir", "lang", "class", "id"] : ["dir", "lang"],
    },
  });
}
// The source uses * for speech and _ for ordinary italics in book descriptions.
const bookDescriptionMarkdown = new Marked({
  renderer: {
    em({ raw, tokens }) {
      const tag = raw.startsWith("_") ? "i" : "em";
      return `<${tag}>${this.parser.parseInline(tokens)}</${tag}>`;
    },
  },
});
export function Markdown(p: { text?: string; arabic?: boolean; bookDescription?: boolean; preserveLines?: boolean }) {
  return (
    <Show when={p.text}>
      <div
        class={p.arabic ? "arabic prose" : "prose"}
        dir={p.arabic ? "rtl" : "auto"}
        innerHTML={html((p.bookDescription ? bookDescriptionMarkdown : marked).parse(p.text!, { async: false, breaks: p.preserveLines }) as string)}
      />
    </Show>
  );
}
export function isCitation(ref: string) {
  return /^\/?(?:[\w.-]+:[\w.:-]+|(?:sharh|quran)\/[\w.:/-]+)$/.test(ref);
}
export function citationUrl(ref: string) {
  return "/" + ref.replace(/^\//, "");
}
function Embed(p: { ref: string }) {
  const [data] = createResource(
    () => p.ref,
    async (ref) => {
      try {
        return await load("/pages" + citationUrl(ref));
      } catch {
        return {};
      }
    },
  );
  const item = () => data()?.item || data()?.items?.[0];
  return (
    <blockquote>
      <a href={citationUrl(p.ref)}>{p.ref}</a>
      <Markdown arabic text={item()?.body || item()?.text} />
      <Markdown text={item()?.body_en || item()?.text_en} />
    </blockquote>
  );
}
export function LinkedText(p: { text: string }) {
  return (
    <For each={p.text.split(/(!?\[\[[^\]\n]+\]\])/g)}>
      {(part) => {
        const m = part.match(/^(!?)\[\[(.+)\]\]$/);
        if (!m) return <Markdown text={part} />;
        const ref = m[2];
        if (isCitation(ref))
          return m[1] ? (
            <Embed ref={ref} />
          ) : (
            <a href={citationUrl(ref)}>{ref}</a>
          );
        return <a href={"/notebook?title=" + encodeURIComponent(ref)}>{ref}</a>;
      }}
    </For>
  );
}

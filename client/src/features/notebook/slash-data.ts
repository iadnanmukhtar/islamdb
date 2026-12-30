import { normalizeCommand, normalizeDigits } from "./slash-arabic";
import { helpGuides } from "../../../../shared/help-guides";
import { notebookJson } from "./notebook-request";
import { suggestionHtml } from "../search/suggestion-html";

export type Topic = {
  category?: string;
  title: string;
  guide: string;
  body: string;
  url?: string;
  keywords?: string;
};
export type Choice = {
  category?: string;
  title: string;
  detail?: string;
  command?: string;
  example?: string;
  ref?: string;
  topic?: Topic;
  note?: string;
};
const guides = new Map<string, Promise<Topic[]>>();
export async function helpIndex() {
  const results = await Promise.allSettled(
    Object.values(helpGuides).map(({ path, title }) => {
      if (!guides.has(path))
        guides.set(
          path,
          fetch(path, { signal: AbortSignal.timeout(15000) })
            .then(async (response) => {
              if (!response.ok) throw Error(path);
              const template = document.createElement("template");
              template.innerHTML = await response.text();
              const content = template.content.querySelector(".help-content");
              if (!content) throw Error(path);
              content
                .querySelectorAll("script,style,svg,button")
                .forEach((el) => el.remove());
              const sections = Array.from(
                content.querySelectorAll("section"),
              ).filter((section) => section.querySelector(":scope > h2"));
              return (sections.length ? sections : [content]).map((section) => {
                const heading = section.querySelector("h2");
                const body = Array.from(
                  section.querySelectorAll("p,li,pre,tr,summary,dd,h3"),
                )
                  .map((el) => el.textContent?.trim())
                  .filter(Boolean)
                  .join("\n\n");
                return {
                  guide: title,
                  title: heading?.textContent?.trim() || title,
                  body: body || section.textContent || "",
                  url: path + (heading?.id ? "#" + heading.id : ""),
                };
              });
            })
            .catch((error) => {
              guides.delete(path);
              throw error;
            }),
        );
      return guides.get(path)!;
    }),
  );
  return {
    topics: results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
    partial: results.some((r) => r.status === "rejected"),
  };
}
export function matches(topics: Topic[], query: string) {
  const words = normalizeCommand(query.trim()).split(/\s+/);
  const contains = (text: string) => {
    const normalized = normalizeCommand(text);
    return words.every((word) => normalized.includes(word));
  };
  return topics
    .filter((t) =>
      contains(
        t.title + " " + t.guide + " " + t.body + " " + (t.keywords || ""),
      ),
    )
    .sort((a, b) => Number(contains(b.title)) - Number(contains(a.title)));
}

export function ayahReference(query: string): Choice | undefined {
  const q = normalizeDigits(query);
  const range = /^(?:quran:)?(\d{1,3}:\d{1,3}(?:-\d{1,3})?)$/i.exec(
    q.replace(/\s*[–—-]\s*/g, "-").replace(/\s*:\s*/g, ":"),
  );
  if (range) return { title: "Quran " + range[1], ref: "quran:" + range[1] };
}

export async function sources(area: string, query: string, offset: number) {
  const q = normalizeDigits(query);
  const { items, next, more } = await notebookJson(
    "/search/suggestions?" +
      new URLSearchParams({
        area,
        b: area,
        corpus: area,
        q,
        part: "notebook",
        offset: String(offset),
      }),
  );
  const rows = new Map<string, Choice>();
  for (const item of items) {
    const ref = item.ref || item.url?.slice(1);
    if (
      !ref ||
      rows.has(ref) ||
      !(area === "quran"
        ? item.type === "Ayah" && /^quran:\d+:\d+$/.test(ref)
        : /^[a-z][\w-]*:\d+[a-z]?$/i.test(ref) && /^hadith$/i.test(item.type))
    )
      continue;
    const fragment = suggestionHtml(
      item.lang === "en" &&
        !item.fragment?.includes("<mark>") &&
        item.label?.toLowerCase().includes(q.toLowerCase())
        ? item.label
        : item.fragment || "",
    );
    const book = item.metadata_en?.split(" · ").at(-1);
    const label =
      book && !book.includes(":")
        ? book + " " + ref.split(":")[1]
        : ref.replace(":", " ");
    const hit = fragment.indexOf("<mark>");
    const start = hit > 90 ? fragment.lastIndexOf(" ", hit - 65) : 0;
    rows.set(ref, {
      title: item.is_reference || area === "quran" ? item.label : label,
      detail: start > 0 ? "…" + fragment.slice(start) : fragment,
      ref,
    });
  }
  return { items: [...rows.values()], next, more };
}

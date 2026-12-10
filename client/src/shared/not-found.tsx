import { Meta, Title } from "@solidjs/meta";
import { useLocation } from "@solidjs/router";
import { HttpStatusCode } from "@solidjs/start";
import { createResource, Show } from "solid-js";
import { collections } from "../features/library/collections";
import { load } from "./data";
import { Icon } from "./icon";
import "./not-found.css";

import { books, bookSuggestion, page, quran, siteSuggestion, type Link, type Recovery } from "./route-suggestions";

function missing(kind: string, reference: string, book: Link & { name: string }, secondary: Link): Recovery {
  const subject = kind.toLowerCase() + (reference ? " " + reference : "");
  return { title: kind + " not found", message: `We couldn’t find ${subject} in ${book.name}.`,
    primary: book, secondary };
}

async function recover(path: string): Promise<Recovery> {
  const [scope, ...parts] = path.slice(1).split(/[/:]/);
  const categories: string[] = collections.map(([key]) => key);
  const looseBook = /^(?:\/books|\/(tafsir|hadith))\/([\w-]+)(.*)$/.exec(path);
  if (looseBook && !categories.includes(looseBook[2])) {
    const suggestion = await bookSuggestion(looseBook[2], looseBook[3], looseBook[1] ? [looseBook[1]] : categories);
    if (suggestion) return suggestion;
  }
  const site = await siteSuggestion(path);
  if (site) return site;
  if (scope === "epub")
    return await bookSuggestion(parts[0] || "", "", collections.filter(([key]) => key !== "mushaf").map(([key]) => key), true)
      || page(books, "This EPUB could not be found.");
  if (scope === "community" || scope === "blog")
    return page({ label: scope === "blog" ? "Browse articles" : "Open Community", href: "/" + scope }, "This page could not be found.");
  if (scope === "sharh") {
    const book = parts[0] && parts.length > 1 && await knownBook("/sharh/" + parts[0]);
    if (book) {
      if (parts.length === 3 && path.includes(":")) return missing("Item", parts.slice(1).join(":"), book, books);
      return page(book, `This page could not be found in ${book.name}.`, books);
    }
    const correction = await bookSuggestion(parts[0] || "", path.slice(("/sharh/" + (parts[0] || "")).length), ["sharh"]);
    if (correction) return correction;
    return page({ label: "Browse hadith explanations", href: "/books?sharh" }, "This commentary could not be found.");
  }
  if (["quran", "passage"].includes(scope)) {
    if (parts[0] === "page")
      return page({ label: "Open the Mushaf", href: "/quran/page" }, `We couldn’t find Mushaf page ${parts[1] || ""}. Choose a page from 1 to 604.`, quran);
    const tafsir = parts[0] === "tafsir";
    const workBase = tafsir ? "/quran/tafsir/" + parts[1] : "/quran/" + parts[0];
    const scoped = tafsir ? parts.length > 2 : scope === "quran" && /^[a-z][\w-]*$/.test(parts[0]) && parts.length > 1;
    const work = scoped && await knownBook(workBase);
    const alias = parts[tafsir ? 1 : 0] || "";
    if (!work && /^[a-z]/i.test(alias) && !["juz", "manzil", "translations"].includes(alias)) {
      const correction = await bookSuggestion(alias, path.slice(workBase.length), tafsir ? ["tafsir"] : ["translation", "tafsir", "mushaf"]);
      if (correction) return correction;
    }
    const division = parts.find(part => part === "juz" || part === "manzil");
    if (division) return page(work || quran, "This " + division + " could not be found.", work ? quran : undefined);
    // A slash address denotes a study section, but readers also paste ayah
    // numbers there. Offer the ayah only after the section has failed.
    const verse = /^\/quran\/(?:([a-z][\w-]*)\/)?(\d+)[:/](\d+)$/.exec(path);
    if (verse && (!verse[1] || work || verse[1] === "translations")) {
      const prefix = work ? work.href + "/" : verse[1] === "translations" ? "/quran/translations/" : "/";
      const href = prefix + "quran:" + verse[2] + ":" + verse[3];
      const entry = await load("/pages" + href + "?limit=1").catch(() => undefined);
      if (entry?.items?.some((row: {num?: string}) => row.num === verse[2] + ":" + verse[3]))
        return page({ label: "Open Quran " + verse[2] + ":" + verse[3] + (work ? " in " + work.name : ""), href }, "Did you mean this ayah?", work || quran);
    }
    const surah = /(?:^\/(?:quran|passage):|\/(?:quran|passage):|^\/quran\/(?:tafsir\/)?(?:[a-z][\w-]*\/)?)(\d+)(?:[:/]|$)/.exec(path)?.[1];
    if (surah && +surah > 0 && +surah <= 114) {
      const href = (work ? work.href : "/quran") + "/" + Number(surah) + (tafsir && work ? "" : "/1");
      if (href !== path && (!tafsir || !work || (await load("/pages" + href + "?limit=1").catch(() => undefined))?.book))
        return page({ label: "Open surah " + Number(surah) + (work ? " in " + work.name : ""), href }, "This passage could not be found at the requested address.", work || quran);
    }
    if (work) return surah ? missing("Chapter", surah, work, quran)
      : page(work, `This page could not be found in ${work.name}.`, quran);
    if (tafsir) return page({ label: "Browse tafsir books", href: "/books?tafsir" }, "This tafsir page could not be found.", quran);
    return page(quran, "This Quran page could not be found.", { label: "Browse translations", href: "/books?translation" });
  }

  if (/^[a-z][\w-]*$/i.test(scope) && parts.length) {
    const base = "/" + scope;
    const numericChapter = /^\d+(?:\.\d+)?$/.test(parts[0]);
    const item = path.startsWith(base + ":");
    if (!item && parts.length >= 2 && numericChapter) {
      const chapterPath = base + "/" + parts[0];
      const chapter = await load("/pages" + chapterPath + "?limit=1").catch(() => undefined);
      if (chapter?.heading && chapter.book) {
        const name = chapter.book.shortName_en || chapter.book.name_en || scope;
        return { title: "Section not found", message: /^\d+$/.test(parts[1]) && parts.length === 2
          ? `We couldn’t find section ${parts[1]} in chapter ${parts[0]} of ${name}.`
          : `We couldn’t find this passage in chapter ${parts[0]} of ${name}.`,
          primary: { label: `Open ${name}, chapter ${parts[0]}`, href: chapterPath },
          detail: chapter.heading.title_en, secondary: { label: "Browse " + name, href: base } };
      }
    }
    const book = await knownBook(base);
    if (book) {
      if (item) return missing("Item", path.slice(base.length + 1), book, books);
      if (numericChapter) return missing("Chapter", parts[0], book, books);
      return page(book, `This page could not be found in ${book.name}.`, books);
    }
  }
  const correction = await bookSuggestion(scope, path.slice(scope.length + 1), categories);
  if (correction) return correction;
  const term = scope.replace(/[-_]+/g, " ").trim();
  return page(/^[\p{L}\d ]{2,80}$/u.test(term)
    ? { label: `Search for “${term}”`, href: "/?q=" + encodeURIComponent(term) } : books,
    "We couldn’t find a page at this address.", books);
}

async function knownBook(path: string): Promise<(Link & { name: string }) | undefined> {
  if (!/^\/(?:[\w-]+\/)*[\w-]+$/.test(path)) return;
  const data = await load("/pages" + path + "?limit=1").catch(() => undefined);
  if (data?.book) {
    const name = data.book.shortName_en || data.book.name_en || data.book.alias;
    return { name, label: "Browse " + name, href: path };
  }
}

export function NotFound(p: { status?: number }) {
  const loc = useLocation();
  const [result] = createResource(() => loc.pathname, recover);
  return <main class="reader-not-found">
    <HttpStatusCode code={p.status || 404}/><Meta name="robots" content="noindex,follow"/>
    <Show when={result()}>{r => <>
      <Title>{r().title}</Title>
      <div class="missing-copy"><small>{p.status || 404}　/　PAGE NOT FOUND</small>
        <h1>{r().title}</h1><p>{r().message}</p>
      </div>
      <nav aria-label="Suggested destination" class="missing-destination">
        <a class="missing-primary" href={r().primary.href}><Icon name="book"/>
          <span><strong>{r().primary.label}</strong><Show when={r().detail}>{detail => <span>{detail()}</span>}</Show></span>
          <Icon name="arrow-right"/></a>
        <Show when={r().secondary}>{link =>
          <a class="missing-secondary" href={link().href}>{link().label}</a>}</Show>
      </nav>
    </>}</Show>
  </main>;
}

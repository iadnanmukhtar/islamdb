import { SearchResults } from "../features/search/search-results";
import { Settings } from "../features/settings/settings";
import { Bookmarks } from "../features/account/bookmarks";
import { EmailUnsubscribe } from "../features/account/email-unsubscribe";
import { EmailPreferences } from "../features/account/personal";
import { PublicPage } from "../features/public-pages/public-pages";
import { Navigate, useLocation } from "@solidjs/router";
import { ErrorBoundary, Switch, Match, Show, createResource } from "solid-js";
import { HttpHeader, HttpStatusCode } from "@solidjs/start";
import { getRequestEvent, isServer } from "solid-js/web";
import { Meta } from "@solidjs/meta";
import Notebook from "../features/notebook/notebook";
import Community from "../features/community/community";
import Memorizer from "../features/memorization/memorizer";
import { Library } from "../features/library/library";
import { QuranBookContents } from "../features/quran/quran-book-contents";
import { SharhContents } from "../features/sharh/sharh-contents";
import { QuranTranslations } from "../features/quran/quran-translations";
import { QuranStudyPage } from "../features/quran/quran-study";
import { studyAddress } from "../features/quran/quran-study-data";
import { Reader } from "../features/reader/reader";
import { json } from "../shared/data";
import { FormattedBody } from "../shared/formatted-body";
function resumeMushafPage() {
  const cookies = isServer ? getRequestEvent()?.request.headers.get("cookie") : document.cookie;
  const page = Number(cookies?.match(/(?:^|;\s*)quranMushafPage=(\d{1,3})(?:;|$)/)?.[1]);
  return page >= 1 && page <= 604 ? page : 1;
}

function Shared() {
  const loc = useLocation();
  const [note] = createResource(
    () => loc.pathname.replace(/^\/quran/, ""),
    jsonRead,
  );
  return (
    <section class="ui-narrow-page">
      <Meta name="robots" content="noindex,nofollow" />
      <Meta name="referrer" content="no-referrer" />
      <h1>{note()?.title}</h1>
      <FormattedBody rendered={note()?.html} />
    </section>
  );
}
function jsonRead(path: string) {
  return json(path);
}
export default function Page() {
  const loc = useLocation(),
    path = () => loc.pathname;
  const catalogHref = (type: string) => "/books?" + type + (loc.search ? "&" + loc.search.slice(1) : "");
  return (
    <ErrorBoundary
      fallback={(e, reset) => (
        <section>
          <h1>Unable to open this page</h1>
          <p>{e.message}</p>
          <button onClick={reset}>Try again</button>
        </section>
      )}
    >
      <Switch fallback={<Show when={new URLSearchParams(loc.search).get("q")} fallback={<Reader/>}>
        <Navigate href={"/" + loc.search}/>
      </Show>}>
        <Match when={path().length > 1 && path() !== "/blog/" && path().endsWith("/") && !path().startsWith("//")}>
          {isServer ? <>
            <HttpStatusCode code={301} /><HttpHeader name="Location" value={path().replace(/\/+$/, "") + loc.search} />
          </> : <Navigate href={path().replace(/\/+$/, "") + loc.search + loc.hash} />}
        </Match>
        <Match when={/^\/quran\/?$/.test(path()) && new URLSearchParams(loc.search).has("q")}><SearchResults/></Match>
        <Match when={path() === "/quran/translations" && !new URLSearchParams(loc.search).has("q")}>
          <Navigate href={catalogHref("translation")}/>
        </Match>
        <Match when={!new URLSearchParams(loc.search).has("q") && path().match(/^\/quran\/translations\/(?:quran:|passage:)?(\d+)[:/](\d+)\/?$/)}>
          {match => <QuranTranslations reference={match()[1] + ":" + match()[2]}/>}
        </Match>
        <Match when={path().match(/^\/quran\/(?:(?!page\/|juz\/|manzil\/|tafsir\/|translations\/)([a-z][a-z0-9_-]*)\/)?(\d+)$/)}>
          {match => {
            const chapter = Number(match()[2]);
            if (chapter < 1 || chapter > 114)
              return <section><HttpStatusCode code={404} /><h1>Unknown Quran chapter</h1></section>;
            const target = "/quran/" + (match()[1] ? match()[1] + "/" : "") + chapter + "/1" + loc.search;
            return isServer ? <>
              <HttpStatusCode code={301} /><HttpHeader name="Location" value={target} />
            </> : <Navigate href={target + loc.hash} />;
          }}
        </Match>
        <Match when={studyAddress(path()) && !new URLSearchParams(loc.search).has("q")}><QuranStudyPage/></Match>
        <Match when={path() === "/quran/page"}>
          <HttpHeader name="Cache-Control" value="private, no-store" />
          <Navigate href={"/quran/page/" + resumeMushafPage() + loc.search + loc.hash} />
        </Match>
        <Match when={["/settings", "/quran/settings"].includes(path())}>
          <Settings />
        </Match>
        <Match when={path() === "/bookmarks"}>
          <Bookmarks />
        </Match>
        <Match when={/^\/community\/(?:unsubscribe\/[^/]+|email-unsubscribe\/[^/]+\/[^/]+)\/?$/.test(path())}>
          <EmailUnsubscribe />
        </Match>
        <Match when={path() === "/community/email-preferences"}>
          <EmailPreferences />
        </Match>
        <Match
          when={[
            "/about",
            "/terms",
            "/html/terms.html",
            "/html/privacy.html",
          ].includes(path())}
        >
          <PublicPage path={path()} />
        </Match>
        <Match when={path() === "/sharh" && !new URLSearchParams(loc.search).has("q")}>
          <Navigate href={catalogHref("sharh")} />
        </Match>
        <Match when={/^\/sharh\/[^/]+\/?$/.test(path()) && !new URLSearchParams(loc.search).has("q")}>
          <SharhContents />
        </Match>
        <Match when={/^\/quran\/tafsir\/?$/.test(path()) && !new URLSearchParams(loc.search).has("q")}>
          {isServer ? <>
            <HttpStatusCode code={301} />
            <HttpHeader name="Location" value={catalogHref("tafsir")} />
          </> : <Navigate href={catalogHref("tafsir") + loc.hash} />}
        </Match>
        <Match when={/^\/quran\/tafsir\/[^/]+\/?$/.test(path()) && !new URLSearchParams(loc.search).has("q")}>
          <QuranBookContents />
        </Match>
        <Match when={path() === "/books"}>
          <Library catalog />
        </Match>
        <Match
          when={
            path() === "/quran" && !new URLSearchParams(loc.search).has("q")
          }
        >
          <Library quran />
        </Match>
        <Match when={/^\/(quran\/)?notebook\/shared\//.test(path())}>
          <Shared />
        </Match>
        <Match when={/^\/(quran\/)?notebook$/.test(path())}>
          <Notebook />
        </Match>
        <Match when={["/mudhakkir", "/quran/review"].includes(path()) && new URLSearchParams(loc.search).has("help")}><Navigate href={"/help/mudhakkir" + loc.hash} /></Match>
        <Match when={path() === "/mudhakkir"}><Navigate href={"/quran/review" + loc.search + loc.hash} /></Match>
        <Match when={path() === "/quran/review"}>
          <Memorizer />
        </Match>
        <Match when={/^\/quran\/(?!introduction$)[a-z][a-z0-9_-]*$/.test(path()) && !new URLSearchParams(loc.search).has("q")}>
          <QuranBookContents />
        </Match>
        <Match when={/^\/(community|blog)(\/|$)/.test(path())}>
          <Community />
        </Match>
        <Match when={["/account", "/signin", "/sign-in", "/signout", "/sign-out", "/logout"].includes(path().replace(/\/$/, ""))}>
          <Navigate href="/" />
        </Match>
      </Switch>
    </ErrorBoundary>
  );
}

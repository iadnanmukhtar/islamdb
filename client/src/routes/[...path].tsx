import { Settings } from "../settings";
import { Bookmarks, EmailPreferences } from "../personal";
import { PublicPage } from "../public-pages";
import { Navigate, useLocation } from "@solidjs/router";
import { ErrorBoundary, Switch, Match, createResource } from "solid-js";
import { Meta } from "@solidjs/meta";
import Notebook from "../notebook";
import Community from "../community";
import Memorizer from "../memorizer";
import Account from "../account";
import { Library } from "../library";
import { SharhContents } from "../sharh-contents";
import { Reader } from "../reader";
import { json } from "../data";
import { html } from "../text";
function Shared() {
  const loc = useLocation();
  const [note] = createResource(
    () => loc.pathname.replace(/^\/quran/, ""),
    jsonRead,
  );
  return (
    <section class="narrow">
      <Meta name="robots" content="noindex,nofollow" />
      <Meta name="referrer" content="no-referrer" />
      <h1>{note()?.title}</h1>
      <div class="prose" innerHTML={html(note()?.html || "")} />
    </section>
  );
}
function jsonRead(path: string) {
  return json(path);
}
export default function Page() {
  const loc = useLocation(),
    path = () => loc.pathname;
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
      <Switch fallback={<Reader />}>
        <Match when={path() === "/quran/page"}>
          <Navigate href={"/quran/page/1" + loc.search} />
        </Match>
        <Match when={["/settings", "/quran/settings"].includes(path())}>
          <Settings />
        </Match>
        <Match when={path() === "/bookmarks"}>
          <Bookmarks />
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
          <Navigate href={"/books?sharh" + (loc.search ? "&" + loc.search.slice(1) : "")} />
        </Match>
        <Match when={/^\/sharh\/[^/]+\/?$/.test(path()) && !new URLSearchParams(loc.search).has("q")}>
          <SharhContents />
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
        <Match when={["/quran/review", "/mudhakkir"].includes(path())}>
          <Memorizer />
        </Match>
        <Match when={/^\/(community|blog)(\/|$)/.test(path())}>
          <Community />
        </Match>
        <Match when={path() === "/account"}>
          <Account />
        </Match>
      </Switch>
    </ErrorBoundary>
  );
}

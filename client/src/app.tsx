import { isNotebookApp, notebookBase, notebookPath } from "./shared/notebook-path";
import { isFilteredCommunityWall } from "../../shared/community-access";
import { auth } from "./shared/data";
import { agentPolicy } from "./shared/agent-policy";
import { AdminSaveNotices } from "./features/admin/save-notices";
import { copyQuranSelection } from "./features/quran/quran-selection-copy";
import { PageFlush } from "./features/admin/page-flush";
import { PagePending } from "./shared/page-pending";
import { useGoogleAnalytics } from "./shared/google-analytics";
import { readerHostRedirect, siteBrand } from "./shared/site-brand";
import { Router, useBeforeLeave, useLocation } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { PageHeadProvider } from "./shared/page-head-provider";
import { Link, Meta, Title } from "@solidjs/meta";
import { HttpHeader } from "@solidjs/start";
import { installFootnotePreview } from "./shared/footnote-preview";
import { installIconFocus } from "./shared/icon-focus";
import { type ParentProps, Show, Suspense, createEffect, onCleanup, onMount } from "solid-js";
import "./shared/icons.css";
import "./shared/base.css";
import "./shared/interface.css";
import "./shell/site-shell.css";
import "./features/library/book-library.css";
import "./features/memorization/memorization.css";
import "./features/notebook/notebook.css";
import { NoteHost } from "./features/notebook/note-host";
import "./features/markdown-editor/markdown-editor.css";
import "./features/community/community.css";
import "./shared/markdown-tables.css";
import "./shared/markdown-subtext.css";
import "./shared/markdown-inline-code.css";
import "./shared/markdown-typography.css";
import "./features/reader/passage-reader.css";
import "./features/hadith/hadith-reader.css";
import "./features/hadith/hadith-share.css";
import "./features/hadith/share-options.css";
import "./features/reader/reading-actions.css";
import "./features/reader/reading-print.css";
import "./features/hadith/book-print.css";
import "./features/quran/quran-reader.css";
import "./features/quran/quran-contents.css";
import "./features/public-pages/public-pages.css";
import "./features/settings/settings.css";
import "./features/account/bookmarks.css";
import "./features/sharh/sharh-reader.css";
import "./features/reader/reader-commentary.css";
import "./shared/responsive-columns.css";
import "./features/library/home-articles.css";
import "./features/library/home-reminder.css";
import "./features/discussion/discussion.css";
import "./features/hadith/hadith-details.css";
import "./features/hadith/hadith-card.css";
import "./features/hadith/section-passage.css";
import "./features/reader/book-page.css";
import "./features/hadith/chapter-navigation.css";
import "./shared/body-icons.css";
import { ReadingCatalogProvider } from "./features/quran/reading-catalog";
import { QuranAudioProvider } from "./features/quran/quran-study-audio";
import { BookPaginationProvider } from "./features/reader/book-pagination";
import { Shell, Footer } from "./shell/unlocked-shell";
function SiteHead() {
  const location = useLocation();
  const brand = () => siteBrand(location.pathname);
  const app = () => isNotebookApp(location.pathname);
  const manifest = () => notebookPath.test(location.pathname)
    ? notebookBase(location.pathname) + "/manifest.webmanifest" : brand().manifest;
  useBeforeLeave(event => {
    if (event.defaultPrevented || typeof event.to !== "string") return;
    const url = new URL(event.to, window.location.href);
    const target = readerHostRedirect(url) ||
      (url.origin === window.location.origin && isFilteredCommunityWall(url) && !auth()?.uid ? url.href : undefined);
    if (!target) return;
    event.preventDefault();
    if (event.options?.replace) window.location.replace(target);
    else window.location.assign(target);
  });
  // Also handle browser history navigation, which can arrive as a numeric delta.
  createEffect(() => {
    const target = readerHostRedirect(new URL(location.pathname + location.search + location.hash, window.location.origin));
    if (target) window.location.replace(target);
  });
  useGoogleAnalytics();
  return <>
    <Title>{app() ? "Notebook" : brand().websiteName}</Title>
    <Link rel="icon" type="image/svg+xml" href={app() ? "/static/img/notebook.svg" : brand().logo} />
    <Link rel="apple-touch-icon" href={app() ? "/static/img/pwa/notebook-192.png" : brand().touchIcon} />
    <Link rel="manifest" href={manifest()} />
    <Meta name="ai-agent-instructions" content={agentPolicy} />
    <Meta name="application-name" content={app() ? "Notebook" : brand().name} />
  </>;
}

function ReaderFrame(p: ParentProps) {
  const loc = useLocation();
  const app = () => isNotebookApp(loc.pathname);
  return <>
    <Show when={!app()}><Shell /><PageFlush /><AdminSaveNotices /></Show>
    <div class="page-body" classList={{"notebook-app": app()}}>
      <Suspense fallback={<PagePending />}>{p.children}</Suspense>
      <Show when={!app()}><div id="below-content-ad" /></Show>
    </div>
    <Show when={!app()}><Footer /></Show>
  </>;
}

export default function App() {
  onMount(() => {
    document.documentElement.removeAttribute("data-reader-starting");
    onCleanup(installFootnotePreview());
    onCleanup(installIconFocus());
    document.addEventListener("copy", copyQuranSelection);
    onCleanup(() => document.removeEventListener("copy", copyQuranSelection));
  });
  return (
    <Router
      root={(p) => (
        <PageHeadProvider>
          <HttpHeader name="Cache-Control" value="private, no-store" />
          <SiteHead />
          <ReadingCatalogProvider><BookPaginationProvider><QuranAudioProvider><NoteHost>
            <ReaderFrame>{p.children}</ReaderFrame>
          </NoteHost></QuranAudioProvider></BookPaginationProvider></ReadingCatalogProvider>
        </PageHeadProvider>
      )}
    >
      <FileRoutes />
    </Router>
  );
}

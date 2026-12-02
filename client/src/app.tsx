import { PagePending } from "./shared/page-pending";
import { Router } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { PageHeadProvider } from "./shared/page-head-provider";
import { Title } from "@solidjs/meta";
import { HttpHeader } from "@solidjs/start";
import { installFootnotePreview } from "./shared/footnote-preview";
import { Suspense, onCleanup, onMount } from "solid-js";
import "./shared/icons.css";
import "./shared/base.css";
import "./shared/interface.css";
import "./shell/site-shell.css";
import "./features/library/book-library.css";
import "./features/memorization/memorization.css";
import "./features/notebook/notebook.css";
import "./features/community/community.css";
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
import { QuranAudioProvider } from "./features/quran/quran-study-audio";
import { BookPaginationProvider } from "./features/reader/book-pagination";
import { Shell, Footer } from "./shell/unlocked-shell";
export default function App() {
  onMount(() => onCleanup(installFootnotePreview()));
  return (
    <Router
      root={(p) => (
        <PageHeadProvider>
          <HttpHeader name="Cache-Control" value="private, no-store" />
          <Title>IslamDB</Title>
          <BookPaginationProvider><QuranAudioProvider>
            <Shell />
            <div class="page-body">
              <Suspense fallback={<PagePending />}>
                {p.children}
              </Suspense>
            </div>
            <Footer />
          </QuranAudioProvider></BookPaginationProvider>
        </PageHeadProvider>
      )}
    >
      <FileRoutes />
    </Router>
  );
}

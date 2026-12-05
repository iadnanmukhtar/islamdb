import { createEffect, createSignal, Show } from "solid-js";
import { googleSignIn, promptGoogleSignIn } from "../account/google-sign-in";
import { HelpLink } from "../../shared/help-link";
import "../quran/quran-study.css";

export function MudhakkirLanding(props: { signed: boolean }) {
  let googleButton: HTMLDivElement | undefined;
  const [googleRendered, setGoogleRendered] = createSignal(false);
  createEffect(() => {
    if (props.signed || !googleButton) return;
    const host = googleButton;
    void googleSignIn()
      .then((id) => {
        if (!host.isConnected || !id.renderButton) return;
        id.renderButton(host, {
          type: "standard",
          theme: "filled_blue",
          shape: "pill",
          size: "large",
          text: "signin_with",
        });
        setGoogleRendered(host.childElementCount > 0);
      })
      .catch(() => {});
  });
  return (
    <section
      class="container col-lg-8 mx-auto quran-memorization-welcome"
      id="quran-memorization-welcome"
    >
      <section class="quran-memorization-welcome-hero text-center mx-auto">
        <img
          class="quran-memorization-welcome-logo"
          src="/static/img/quran/mudhakkir.svg"
          width="96"
          height="96"
          alt="Mudhakkir"
        />
        <h1 class="ux-page-title mb-1">Mudhakkir</h1>
        <p class="fs-5 fw-semibold mb-3">A daily review for your hifz</p>
        <p class="lead text-muted mx-auto mb-4">
          Recite an ayah from memory, then check it in the Mushaf. Tell Mudhakkir how it went. It brings back the ayat you find difficult sooner.
        </p>
        <div class="d-flex justify-content-center gap-2 flex-wrap">
          <Show
            when={!props.signed}
            fallback={
              <a class="btn btn-primary" href="/quran/review">
                <i class="bi bi-bar-chart-line me-1" aria-hidden="true" />
                Open my memorization progress
              </a>
            }
          >
            <button
              type="button"
              class="btn btn-primary"
              hidden={googleRendered()}
              onClick={promptGoogleSignIn}
            >
              <i class="bi bi-person-circle me-1" aria-hidden="true" /> Sign in
              to begin memorizing
            </button>
            <div ref={googleButton} hidden={!googleRendered()} />
          </Show>
          <a class="btn btn-outline-secondary" href="/quran/page">
            Explore the Mushaf
          </a>
        </div>
        <p class="small text-muted mt-3 mb-0">
          Sign in on another device to pick up where you left off.
        </p>
      </section>
      <section
        class="row g-3 quran-memorization-welcome-features"
        aria-label="How Quran memorization works"
      >
        <div class="col-md-4">
          <article class="quran-memorization-welcome-feature h-100">
            <i
              class="bi bi-journal-bookmark text-primary"
              aria-hidden="true"
            ></i>
            <h2 class="fs-6">Learn at your pace</h2>
            <p>
              Choose an ayah or a whole surah. Start by marking how well you already know it.
            </p>
          </article>
        </div>
        <div class="col-md-4">
          <article class="quran-memorization-welcome-feature h-100">
            <i class="bi bi-arrow-repeat text-success" aria-hidden="true"></i>
            <h2 class="fs-6">Review what’s due</h2>
            <p>
              Start with the ayat you’re learning, then go over the ones due for review.
            </p>
          </article>
        </div>
        <div class="col-md-4">
          <article class="quran-memorization-welcome-feature h-100">
            <i class="bi bi-bar-chart-line text-primary" aria-hidden="true"></i>
            <h2 class="fs-6">See your progress</h2>
            <p>
              See which ayat you know well and which need more practice, by surah or Mushaf page.
            </p>
          </article>
        </div>
      </section>
      <section
        class="quran-memorization-preview-section"
        aria-labelledby="quran-memorization-preview-title"
      >
        <article class="reader-passage quran-study-hero quran-memorization-preview-ayah">
          <div class="arabic" lang="ar" dir="rtl">
            بَلْ هُوَ ءَايَٰتُۢ بَيِّنَٰتࣱ فِي صُدُورِ ٱلَّذِينَ أُوتُوا۟ ٱلْعِلْمَۚ
          </div>
          <div class="quran-study-hero-translation" lang="en">
            <sup>29:49</sup>
            {" "}But this ˹Quran˺ is ˹a set of˺ clear revelations preserved in
            the hearts of those gifted with knowledge.{" "}
            <span class="quran-study-attribution">
              — Dr. Mustafa Khattab, The Clear Quran
            </span>
          </div>
          <aside
            class="tags quran-ayah-hero-toolbar col-12"
            aria-label="Quran 29:49 links"
          >
            <a
              href="/quran:29:49#comments"
              title="View reflections for Quran 29:49"
              class="reflection-count-link quran-ayah-action text-accent text-decoration-none"
            >
              <span class="bi bi-chat-right-text" aria-hidden="true"></span>
              <span class="quran-ayah-action-label">Reflections</span>
            </a>
            <a
              href="/quran/tafsir/ibn-kathir/quran:29:49"
              title="View tafsir for Quran 29:49"
              class="quran-ayah-action text-accent text-decoration-none"
            >
              <span class="bi bi-tafsir" aria-hidden="true"></span>
              <span class="quran-ayah-action-label">Tafsir</span>
            </a>
            <a
              href="/quran/translations/quran:29:49"
              title="View translations for Quran 29:49"
              class="quran-ayah-action text-accent text-decoration-none"
            >
              <span class="bi bi-translate" aria-hidden="true"></span>
              <span class="quran-ayah-action-label">Translations</span>
            </a>
            <a
              href="/quran:29:49"
              title="Study Quran 29:49"
              class="quran-ayah-action icon text-accent text-decoration-none"
            >
              <span class="bi bi-study" aria-hidden="true"></span>
              <span class="quran-ayah-action-label">Study</span>
            </a>
          </aside>
        </article>
        <header class="quran-memorization-preview-header text-center mx-auto">
          <h2 class="fs-4 mb-2" id="quran-memorization-preview-title">
            Inside Mudhakkir
          </h2>
          <p class="text-muted mb-0">
            See how to practice an ayah, review it, and find it on your progress page.
          </p>
        </header>
        <div
          class="quran-memorization-preview-gallery"
          role="list"
          aria-label="Quran memorization screen previews"
        >
          <figure class="quran-memorization-preview-card" role="listitem">
            <div class="quran-memorization-preview-visual quran-memorization-preview-visual-memorize">
              <div class="quran-memorization-preview-concept">
                <span class="quran-memorization-preview-kicker">Practice</span>
                <strong>Hide the words</strong>
                <span>
                  Try reciting the ayah, then reveal the words to check.
                </span>
              </div>
              <div class="quran-memorization-preview-screenshot">
                <img
                  src="/static/img/quran/memorization-memorize-preview.png"
                  width="640"
                  height="960"
                  loading="lazy"
                  alt="Cropped Practice mode screenshot of Mushaf page 600, with the original surah headings, basmalahs, Easy controls, hidden word placeholders, and page controls"
                />
              </div>
            </div>
            <figcaption>
              <strong>Choose a starting point</strong>
              <span>Mark a new ayah as Learn, Hard, Good, or Easy.</span>
            </figcaption>
          </figure>
          <figure class="quran-memorization-preview-card" role="listitem">
            <div class="quran-memorization-preview-visual quran-memorization-preview-visual-review">
              <div class="quran-memorization-preview-concept">
                <span class="quran-memorization-preview-kicker">Mudhakkir</span>
                <strong>Recite from memory</strong>
                <span>Use the words before the ayah to help you begin.</span>
              </div>
              <div class="quran-memorization-preview-screenshot">
                <img
                  src="/static/img/quran/memorization-review-preview.png"
                  width="640"
                  height="960"
                  loading="lazy"
                  alt="Mudhakkir mode using the original Mushaf page 599 screenshot, with earlier Quran context visible, the current āyah concealed in place, later text faded, and sticky Again, Hard, Good, Easy, and Skip grading buttons"
                />
              </div>
            </div>
            <figcaption>
              <strong>Mark how it went</strong>
              <span>
                Your grade helps Mudhakkir choose when to show you the ayah again.
              </span>
            </figcaption>
          </figure>
          <figure class="quran-memorization-preview-card" role="listitem">
            <div class="quran-memorization-preview-visual quran-memorization-preview-visual-progress">
              <div class="quran-memorization-preview-concept">
                <span class="quran-memorization-preview-kicker">Progress</span>
                <strong>Know what to review next</strong>
                <span>See how many ayat are due today.</span>
              </div>
              <div class="quran-memorization-preview-screenshot">
                <img
                  src="/static/img/quran/memorization-progress-preview.svg"
                  width="640"
                  height="960"
                  loading="lazy"
                  alt="Memorization Progress showing review activity, Hard, Good, and Easy state totals, and pages grouped by surah"
                />
              </div>
            </div>
            <figcaption>
              <strong>Review by surah</strong>
              <span>
                Open a surah to see your progress page by page.
              </span>
            </figcaption>
          </figure>
        </div>
      </section>
      <HelpLink guide="mudhakkir" label="How it works" text class="btn btn-sm btn-outline-secondary" />
    </section>
  );
}

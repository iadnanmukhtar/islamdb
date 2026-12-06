import { formatActivityTime } from "../../../../shared/activity-time.js";
import { reflectionWidget } from "./reflectionWidget.js";
import nodeCrypto from "node:crypto";

const { randomBytes } = nodeCrypto;
const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]!);
export default function contentActionMarkup(item: { id: number | string; source_key: string; title: string; url: string }) {
  const id = escape(item.id), key = escape(item.source_key), title = escape(item.title), url = escape(item.url);
  const isTafsir = key.startsWith('tafsir:');
  const bookmarkAttribute = isTafsir ? `data-tafsir-bookmark-key="${key.slice(7)}"` : `data-content-bookmark-id="${id}"`;
  const widgetId = 'content-comments-' + Number(item.id) + '-' + randomBytes(4).toString('hex');
  return `<aside class="tags reader-social-actions content-item-actions" data-content-item-id="${id}" lang="en" dir="ltr">
  <button type="button" class="${isTafsir ? 'tafsir-bookmark-btn' : 'content-item-bookmark'} btn btn-sm p-0 border-0 bg-transparent d-inline-flex align-items-center" ${bookmarkAttribute} data-note-key="${key}" data-note-title="${title}" data-note-url="${url}" title="Bookmark this item" aria-label="Bookmark this item"><span class="${isTafsir ? 'tafsir-bookmark-icon ' : ''}bi bi-bookmark text-accent"${isTafsir ? ' ' + bookmarkAttribute : ''} aria-hidden="true"></span></button>
  <button type="button" class="hadith-like-btn btn btn-sm p-0 border-0 bg-transparent d-inline-flex align-items-center" data-hadith-id="${id}" data-like-type="content" title="Like this item" aria-label="Like this item"><span class="hadith-like-icon bi bi-heart text-danger" data-hadith-id="${id}" data-like-type="content" aria-hidden="true"></span><span class="hadith-like-count fw-semibold text-danger" data-hadith-id="${id}" data-like-type="content">0</span></button>
  <a href="#${widgetId}-disclosure" class="reflection-count-link text-decoration-none" data-reflection-disclosure-trigger="${widgetId}-disclosure" title="View reflections" aria-label="View reflections"><span class="bi bi-chat-right-text text-accent" aria-hidden="true"></span><span class="hadith-comment-count fw-semibold text-accent" data-hadith-id="${id}" data-comment-type="content">0</span></a>
  <button type="button" class="btn btn-sm icon content-translate-button hadith-share-action-link content-item-share" data-share-url="${url}" data-share-title="${title}" title="Share this item" aria-label="Share this item"><span class="bi bi-share content-translate-button-icon" aria-hidden="true"></span><span class="content-translate-button-label">Share</span></button>
</aside>

  <details class="reflection-disclosure" id="${widgetId}-disclosure" data-reflection-disclosure>
    <summary class="reflection-disclosure-summary">
      <span class="reflection-disclosure-title fs-5">Reflect on this item</span>
      <span class="reflection-disclosure-meta">
        <span class="reflection-count-link text-decoration-none" title="View reflections">
          <span class="bi bi-chat-right-text text-accent" aria-hidden="true"></span><span class="comment-widget-count fw-semibold text-accent" id="${widgetId}-count" title="0 reflections">0</span>
        </span>
        <span class="reflection-disclosure-chevron bi bi-chevron-down" aria-hidden="true"></span>
      </span>
    </summary>
  
  <section class="mt-3 comment-feed" id="${widgetId}" data-ref="${url}" data-reflection-note-key="${key}" data-target-id="${id}" data-target-type="content" data-endpoint="/comments" data-ping-url="" data-subject-label="reflection" data-lazy-load="1">
    <div class="comment-feed-shell">
      <div id="${widgetId}-thread" class="comment-thread"></div>
      <div class="comment-composer mt-3" id="${widgetId}-auth">
        <div class="comment-composer-body">
          <div class="comment-avatar comment-avatar-composer" id="${widgetId}-avatar" aria-hidden="true">
            <i class="bi bi-person-fill"></i>
          </div>
          <div class="comment-composer-panel">
            <p class="comment-auth-hint text-muted small mb-2" id="${widgetId}-hint">Sign in from the top menu to add or reply to reflections.</p>
            <div class="comment-current-user d-none" id="${widgetId}-user"></div>
            <form class="comment-form" id="${widgetId}-form">
              <div class="community-reply-context" id="${widgetId}-reply-context" hidden></div>
              <div class="mb-2">
                <label class="visually-hidden" for="${widgetId}-text">Your reflection</label>
                <textarea data-short-editor dir="auto" class="form-control comment-input" id="${widgetId}-text" rows="3" placeholder="Write a reflection…" maxlength="10000" required disabled></textarea>
              </div>
              <input type="hidden" id="${widgetId}-parent">
              <div class="comment-form-toolbar">
                <div class="comment-form-status text-muted small d-none" id="${widgetId}-status"></div>
                <div class="comment-form-buttons">
                  <button type="button" class="ux-text-action d-none" id="${widgetId}-cancel-reply">Cancel reply</button>
                  <button type="button" class="ux-text-action d-none" id="${widgetId}-cancel-edit">Cancel edit</button>
                  <button type="submit" class="btn btn-sm comment-submit-btn" disabled title="Post reflection">
                    Post
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
<script>(${reflectionWidget})(${JSON.stringify(widgetId)}, ${formatActivityTime})</script></section></details>`;
};

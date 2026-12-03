interface WidgetUser {
  displayName?: string;
  email?: string;
  photoURL?: string;
  providerData?: { providerId: string }[];
  getIdToken(): Promise<string>;
}
interface Reflection {
  id: number;
  parentId?: number;
  deleted?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  upVote?: number;
  downVote?: number;
  userVote?: string;
  user?: { name?: string; photo?: string; handle?: string; avatarFallback?: string };
  ts?: Date | number | string;
  html?: string;
  text: string;
}
declare global {
  interface Window {
    hadithAuth?: { getUser?(): Promise<WidgetUser | null>; getToken?(): Promise<string> };
    CommunityReplyContext?: { show(node: HTMLElement | null, user: Reflection["user"], html: string, text?: string): void };
  }
  interface DocumentEventMap {
    hadithCommentWidgetLoad: CustomEvent<{ type: string; widgetId: string; hadithId: string | number }>;
  }
}
declare function onAuth(user: { username?: string }, options: { silent: boolean; reload: boolean }): Promise<void>;

export function reflectionWidget(widgetId: string) {
        const container = document.getElementById(widgetId);
        if (!container) return;
        const disclosure = document.getElementById(widgetId + '-disclosure') as HTMLDetailsElement | null;
        const authHint = document.getElementById(widgetId + '-hint')!;
        const composerAvatar = document.getElementById(widgetId + '-avatar')!;
        const targetId = container.dataset.targetId!;
        const targetType = ['toc', 'content'].includes(container.dataset.targetType || '') ? container.dataset.targetType! : 'hadith';
        const quranApiPath = (path: string) => {
          path = String(path || '');
          if (/^https?:\/\//i.test(path)) return path;
          if (path.charAt(0) !== '/') path = `/${path}`;
          const hostname = (window.location.hostname || '').toLowerCase();
          const isQuran = hostname.split('.')[0] === 'quran' || window.location.pathname === '/quran' || window.location.pathname.startsWith('/quran/');
          if (path === '/quran') path = '/';
          else if (path.startsWith('/quran/')) path = path.substring('/quran'.length);
          return `${isQuran ? '/quran/api' : '/api'}${path}`;
        };
        const endpoint = quranApiPath(container.dataset.endpoint || '/comments').replace(/\/$/, '');
        const rawPingUrl = container.dataset.pingUrl || '';
        const pingUrl = rawPingUrl ? quranApiPath(rawPingUrl) : '';
        const subjectLabel = container.dataset.subjectLabel || 'reflection';
        const commentPrefix = '';
        const lazyLoad = container.dataset.lazyLoad === '1';
        const countBadge = document.getElementById(widgetId + '-count')!;
        const threadEl = document.getElementById(widgetId + '-thread')!;
        const form = document.getElementById(widgetId + '-form') as HTMLFormElement;
        const textarea = document.getElementById(widgetId + '-text') as HTMLTextAreaElement;
        const parentInput = document.getElementById(widgetId + '-parent') as HTMLInputElement;
        const cancelReply = document.getElementById(widgetId + '-cancel-reply')!;
        const cancelEdit = document.getElementById(widgetId + '-cancel-edit')!;
        const formStatus = document.getElementById(widgetId + '-status')!;
        const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        const userBox = document.getElementById(widgetId + '-user')!;
        let currentUser: WidgetUser | null = null;
        let comments: Reflection[] = [];
        let editingId: number | null = null;
        let loaded = false;

        if (!targetId) return;

        const escapeHtml = (value: unknown) => String(value || '').replace(/[&<>"']/g, (ch) => ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;'
        }[ch] || ch));

        const getInitials = (name: string) => {
          const parts = String(name || 'User').trim().split(/\s+/).filter(Boolean).slice(0, 2);
          if (!parts.length) return 'U';
          return parts.map((part) => part.charAt(0).toUpperCase()).join('');
        };

        const avatarRoot = container;
        avatarRoot.addEventListener('error', event => {
          const img=event.target;
          if (!(img instanceof HTMLImageElement)) return;
          if (!img.matches?.('img[data-avatar-fallback]')) return;
          const fallback=img.dataset.avatarFallback || 'https://www.gravatar.com/avatar/?d=mp&s=96';
          if (img.src !== fallback) img.src=fallback;
          else img.replaceWith(document.createTextNode('◦'));
        }, true);
        const renderAvatarMarkup = (name: string, photoUrl = '', fallback = 'https://www.gravatar.com/avatar/?d=mp&s=96') => {
          if (photoUrl) {
            return `<img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(name)} avatar" loading="lazy" referrerpolicy="no-referrer" data-avatar-fallback="${escapeHtml(fallback)}">`;
          }
          return `<span>${escapeHtml(getInitials(name))}</span>`;
        };

        const setFormStatus = (message = '') => {
          formStatus.textContent = message;
          formStatus.classList.toggle('d-none', !message);
        };

        const setSubmitButton = (mode = 'post') => {
          const label = mode === 'edit' ? `Update ${subjectLabel}` : `Post ${subjectLabel}`;
          submitBtn.title = label;
          submitBtn.textContent = mode === 'edit' ? 'Save' : 'Post';
          submitBtn.setAttribute('aria-label', label);
        };

        const waitForHadithAuth = (timeoutMs = 5000) => new Promise(resolve => {
          const start = Date.now();
          const check = () => {
            if (window.hadithAuth && window.hadithAuth.getUser && window.hadithAuth.getToken) return resolve(window.hadithAuth);
            if (Date.now() - start > timeoutMs) return resolve(false);
            setTimeout(check, 50);
          };
          check();
        });

        const getActiveUser = async () => {
          if (window.hadithAuth && window.hadithAuth.getUser) {
            return await window.hadithAuth.getUser();
          }
          return null;
        };

        const authHeaders = async (user: WidgetUser | null, extra: Record<string, string> = {}) => {
          const token = user && user.getIdToken ? await user.getIdToken() : null;
          return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
        };

        const renderUser = async () => {
          currentUser = await getActiveUser();
          if (!currentUser) {
            userBox.classList.add('d-none');
            userBox.innerHTML = '';
            authHint.classList.remove('d-none');
            composerAvatar.innerHTML = '<i class="bi bi-person-fill"></i>';
            textarea.disabled = true;
            submitBtn.disabled = true;
            setSubmitButton('post');
            return;
          }
          const providerId = currentUser.providerData && currentUser.providerData[0] ? currentUser.providerData[0].providerId : 'google.com';
          const isFirstGoogleLogin = providerId === 'google.com' && !sessionStorage.getItem('hadithdb_google_login');
          if (isFirstGoogleLogin) {
            console.log('Google sign-in detected');
            await onAuth({ username: currentUser.email }, { silent: true, reload: false });
          }
          const name = currentUser.displayName || currentUser.email || 'User';
          const photo = currentUser.photoURL || 'https://www.gravatar.com/avatar/?d=mp&s=64';
          userBox.classList.remove('d-none');
          authHint.classList.add('d-none');
          composerAvatar.innerHTML = renderAvatarMarkup(name, photo);
          userBox.textContent = 'Posting as ' + name;
          textarea.disabled = false;
          submitBtn.disabled = false;
          setSubmitButton(editingId ? 'edit' : 'post');

        };

        const formatDate = (ts: Reflection["ts"]) => {
          const d = (typeof ts === 'string' || typeof ts === 'number') ? new Date(ts) : ts;
          if (!(d instanceof Date) || Number.isNaN(d.getTime())) {
            return { shortLabel: '', fullLabel: '' };
          }
          const shortLabel = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
          return {
            shortLabel,
            fullLabel: d.toLocaleString()
          };
        };

        const resetFormState = (clearText = false) => {
          document.getElementById(widgetId + '-reply-context')!.hidden = true;
          editingId = null;
          parentInput.value = '';
          setSubmitButton('post');
          cancelReply.classList.add('d-none');
          cancelEdit.classList.add('d-none');
          setFormStatus('');
          if (clearText) textarea.value = '';
        };

        const renderComments = () => {
          const commentCount = comments.filter((comment) => !comment.deleted).length;
          countBadge.textContent = String(commentCount);
          countBadge.title = `${commentCount} reflection${commentCount === 1 ? '' : 's'}`;
          document.dispatchEvent(new CustomEvent('hadithCommentCountChanged', {
            detail: { hadithId: targetId, type: targetType, count: commentCount }
          }));
          threadEl.innerHTML = '';
          if (!comments.length) {
            threadEl.innerHTML = '<div class="comment-empty-state small">No reflections yet. Be the first to share.</div>';
            return;
          }
          const byParent: Record<string, Reflection[]> = {};
          comments.forEach((c) => {
            const key = c.parentId || 'root';
            if (!byParent[key]) byParent[key] = [];
            byParent[key].push(c);
          });
          const build = (parentId: number | null, depth: number) => {
            (byParent[parentId || 'root'] || []).forEach((c) => {
              const item = document.createElement('div');
              item.className = `comment-thread-item${depth ? ' comment-thread-reply' : ''}`;
              item.style.setProperty('--comment-depth', String(depth));
              const deleted = !!c.deleted;
              const upVote = typeof c.upVote === 'number' ? c.upVote : 0;
              const downVote = typeof c.downVote === 'number' ? c.downVote : 0;
              const userVote = c.userVote || null;
              const userName = c.user && c.user.name ? c.user.name : 'Community Member';
              const userPhoto = c.user && c.user.photo ? c.user.photo : '';
              const dateMeta = formatDate(c.ts);
              const voteControls = deleted ? '' : `
                <button type="button" class="comment-action comment-vote${userVote === 'up' ? ' is-active' : ''}" data-id="${c.id}" data-direction="up" aria-pressed="${userVote === 'up' ? 'true' : 'false'}" aria-label="${userVote === 'up' ? 'Undo like' : 'Like'}" title="${userVote === 'up' ? 'Undo like' : 'Like'}">
                  <i class="bi ${userVote === 'up' ? 'bi-heart-fill' : 'bi-heart'}" aria-hidden="true"></i>${upVote ? ` <span>${upVote}</span>` : ''}
                </button>
                <button type="button" class="comment-action comment-vote comment-action-negative${userVote === 'down' ? ' is-active' : ''}" data-id="${c.id}" data-direction="down" aria-pressed="${userVote === 'down' ? 'true' : 'false'}" aria-label="${userVote === 'down' ? 'Undo dislike' : 'Dislike'}" title="${userVote === 'down' ? 'Undo dislike' : 'Dislike'}">
                  <i class="bi ${userVote === 'down' ? 'bi-hand-thumbs-down-fill' : 'bi-hand-thumbs-down'}" aria-hidden="true"></i>${downVote ? ` <span>${downVote}</span>` : ''}
                </button>
              `;
              const editControls = deleted ? '' : (c.canEdit ? `<button type="button" class="comment-action comment-edit" data-id="${c.id}" aria-label="Edit" title="Edit"><i class="bi bi-pencil" aria-hidden="true"></i></button>` : '');
              const noteControls = !deleted && c.canEdit && container.dataset.endpoint === '/comments' ? `<button type="button" class="comment-action comment-save-note" data-id="${c.id}" aria-label="Save as note" title="Save as note"><i class="bi bi-sticky" aria-hidden="true"></i></button>` : '';
              const deleteControls = deleted ? '' : (c.canDelete ? `<button type="button" class="comment-action comment-delete comment-action-delete" data-id="${c.id}" aria-label="Delete" title="Delete"><i class="bi bi-trash" aria-hidden="true"></i></button>` : '');
              const replyControls = deleted ? '' : `<button type="button" class="comment-action comment-reply" data-id="${c.id}" aria-label="Reply" title="Reply"><i class="bi bi-chat-right-text" aria-hidden="true"></i></button>`;
              item.innerHTML = `
                <div class="comment-row">
                  <div class="comment-avatar">${renderAvatarMarkup(userName, userPhoto, c.user && c.user.avatarFallback)}</div>
                  <div class="comment-entry">
                    <div class="comment-bubble-wrap">
                      <div class="comment-bubble">
                        <div class="comment-meta">
                          <div class="comment-author-wrap">
                            ${c.user?.handle ? `<a class="comment-author" dir="auto" href="/community/@${encodeURIComponent(c.user.handle)}">${escapeHtml(userName)}</a>` : `<span class="comment-author" dir="auto">${escapeHtml(userName)}</span>`}
                          </div>
                        </div>
                        ${deleted ? '<p class="comment-deleted">This reflection was deleted.</p>' : '<div class="comment-text notebook-markdown" dir="auto"></div>'}
                      </div>
                    </div>
                    ${deleted ? '' : `<div class="comment-actions">
                      <span class="comment-time" title="${escapeHtml(dateMeta.fullLabel)}">${escapeHtml(dateMeta.shortLabel)}</span>
                      ${voteControls}
                      ${replyControls}
                      ${noteControls}
                      ${editControls}
                      ${deleteControls}
                    </div>`}
                  </div>
                </div>
              `;
              if (!deleted) {
                item.querySelector('.comment-text')!.innerHTML = c.html || c.text;
              }
              threadEl.appendChild(item);
              build(c.id, depth + 1);
            });
          };
          build(null, 0);
          threadEl.querySelectorAll<HTMLButtonElement>('.comment-vote').forEach((btn) => {
            btn.onclick = () => {
              const commentId = parseInt(btn.dataset.id || "");
              const direction = btn.dataset.direction;
              if (!Number.isNaN(commentId) && (direction === 'up' || direction === 'down')) {
                submitVote(commentId, direction);
              }
            };
          });
          threadEl.querySelectorAll<HTMLButtonElement>('.comment-reply').forEach((btn) => {
            btn.onclick = () => {
              resetFormState();
              parentInput.value = btn.dataset.id || "";
              const parentComment = comments.find((c) => String(c.id) === btn.dataset.id);
              cancelReply.classList.remove('d-none');
              setFormStatus(`Replying to ${parentComment && parentComment.user && parentComment.user.name ? parentComment.user.name : 'this reflection'}`);
              window.CommunityReplyContext?.show(document.getElementById(widgetId + '-reply-context'), parentComment?.user, parentComment?.html || '', parentComment?.text);
              textarea.focus();
              form.scrollIntoView({block: 'center', behavior: 'smooth'});
            };
          });
          threadEl.querySelectorAll<HTMLButtonElement>('.comment-save-note').forEach((btn) => {
            btn.onclick = () => {
              const comment = comments.find(c => String(c.id) === btn.dataset.id);
              if (!comment || !comment.canEdit || comment.deleted) return;
              const reference = container.dataset.ref || '';
              document.dispatchEvent(new CustomEvent('notebookSaveReflection', { detail: {
                source_key: container.dataset.reflectionNoteKey || `${targetType === 'toc' ? 'heading' : 'item'}:${targetId}`,
                source_title: reference || 'Reflection',
                source_url: targetType === 'content' ? reference : reference ? '/' + reference.replace(/^\//, '') : location.pathname,
                markdown: '', version: 0, reflectionMarkdown: comment.text
              } }));
            };
          });
          threadEl.querySelectorAll<HTMLButtonElement>('.comment-edit').forEach((btn) => {
            btn.onclick = () => {
              const commentId = parseInt(btn.dataset.id || "");
              const comment = comments.find((c) => c.id === commentId);
              if (!comment) return;
              resetFormState();
              editingId = comment.id;
              textarea.value = comment.text;
              setSubmitButton('edit');
              cancelEdit.classList.remove('d-none');
              setFormStatus('Editing your reflection');
              textarea.focus();
            };
          });
          threadEl.querySelectorAll<HTMLButtonElement>('.comment-delete').forEach((btn) => {
            btn.onclick = () => {
              const commentId = parseInt(btn.dataset.id || "");
              if (Number.isNaN(commentId)) return;
              deleteComment(commentId);
            };
          });
        };

        const typedTargetParam = `type=${encodeURIComponent(targetType)}`;
        const listUrl = `${endpoint}/${encodeURIComponent(targetId)}?${typedTargetParam}`;

        const fetchComments = async (authToken: string | null = null) => {
          try {
            const res = await fetch(listUrl, {
              cache: 'no-store',
              credentials: 'same-origin',
              headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
            });
            if (!res.ok) throw new Error('Unable to load comments');
            const data = await res.json();
            comments = data.map((c: Reflection) => ({
              ...c,
              upVote: typeof c.upVote === 'number' ? c.upVote : 0,
              downVote: typeof c.downVote === 'number' ? c.downVote : 0,
              userVote: c.userVote || null,
              canEdit: !!c.canEdit,
              canDelete: !!c.canDelete,
              deleted: !!c.deleted
            }));
          } catch (e) {
            threadEl.innerHTML = '<div class="comment-error-state small">Failed to load comments. Please try again later.</div>';
            return;
          }
          renderComments();
        };

        cancelReply.onclick = () => {
          document.getElementById(widgetId + '-reply-context')!.hidden = true;
          parentInput.value = '';
          cancelReply.classList.add('d-none');
          if (!editingId) setFormStatus('');
        };

        cancelEdit.onclick = () => {
          resetFormState(true);
        };

        const deleteComment = async (commentId: number) => {
          const user = currentUser;
          if (!user) { renderUser(); return; }
          if (!window.confirm(`Delete this ${subjectLabel}? This cannot be undone.`)) return;
          try {
            const res = await fetch(`${endpoint}/${commentId}`, {
              method: 'DELETE',
              cache: 'no-store',
              credentials: 'same-origin',
              headers: await authHeaders(user)
            });
            if (!res.ok) throw new Error('Unable to delete comment');
            const data = await res.json();
            const idx = comments.findIndex((c) => c.id === data.id);
            if (idx >= 0) {
              comments[idx] = { ...comments[idx], ...data, deleted: true, canEdit: false, canDelete: false };
            }
            if (editingId === commentId) resetFormState(true);
            renderComments();
          } catch (err) {
            console.error('Could not delete comment', err);
            alert('Could not delete comment right now. Please try again.');
          }
        };

        const submitVote = async (commentId: number, direction: string) => {
          const user = currentUser;
          if (!user) { renderUser(); return; }
          const comment = comments.find((c) => c.id === commentId);
          if (!comment || comment.deleted) return;
          try {
            const res = await fetch(`${endpoint}/${commentId}/vote`, {
              method: 'POST',
              cache: 'no-store',
              credentials: 'same-origin',
              headers: await authHeaders(user, { 'Content-Type': 'application/json' }),
              body: JSON.stringify({ direction })
            });
            if (!res.ok) throw new Error('Unable to record vote');
            const data = await res.json();
            const idx = comments.findIndex((c) => c.id === data.id);
            if (idx >= 0) {
              comments[idx].upVote = data.upVote;
              comments[idx].downVote = data.downVote;
              comments[idx].userVote = data.userVote || direction;
            }
            renderComments();
          } catch (err) {
            alert('Could not record your vote right now. Please try again.');
            console.error(err);
          }
        };

        form.onsubmit = async (e) => {
          e.preventDefault();
          if (submitBtn.disabled) return;
          const user = currentUser;
          if (!user) { renderUser(); return; }
          const text = textarea.value.trim();
          if (!text) return;
          submitBtn.disabled = true;
          const isEditing = !!editingId;
          const submittedText = !isEditing && commentPrefix ? `${commentPrefix}\n\n${text}` : text;
          try {
            const errorMsg = isEditing ? `Unable to update ${subjectLabel}` : `Unable to post ${subjectLabel}`;
            const res = await fetch(isEditing ? `${endpoint}/${editingId}` : listUrl, {
              method: isEditing ? 'PUT' : 'POST',
              cache: 'no-store',
              credentials: 'same-origin',
              headers: await authHeaders(user, { 'Content-Type': 'application/json' }),
              body: JSON.stringify({
                type: targetType,
                text: submittedText,
                parentId: isEditing ? null : (parentInput.value || null)
              })
            });
            if (!res.ok) throw new Error(errorMsg);
            const data = await res.json();
            if (isEditing) {
              const idx = comments.findIndex((c) => c.id === data.id);
              if (idx >= 0) {
                comments[idx] = { ...comments[idx], ...data, canEdit: true };
              } else {
                comments.push({ ...data, canEdit: true });
              }
            } else {
              comments.push(data);
              if (pingUrl) {
                fetch(pingUrl, { method: 'GET', keepalive: true }).catch(() => {});
              }
            }
            resetFormState(true);
            renderComments();
          } catch (err) {
            console.error('Could not submit comment', err);
            alert(isEditing ? `Could not update ${subjectLabel} right now. Please try again.` : `Could not post ${subjectLabel} right now. Please try again.`);
          } finally {
            submitBtn.disabled = !currentUser;
          }
        };

        const loadWidget = async () => {
          if (loaded) return;
          loaded = true;
          container.dataset.commentWidgetLoading = '1';
          await waitForHadithAuth();
          const user = await getActiveUser();
          await renderUser();
          if (user) {
            try {
              const token = await user.getIdToken();
              await fetchComments(token);
            } catch (err) {
              console.warn('Could not fetch comments with auth token', err);
              await fetchComments();
            }
          } else {
            await fetchComments();
          }
          container.dataset.commentWidgetLoaded = '1';
        };

        document.addEventListener('hadithAuthChanged', async () => {
          if (!loaded) return;
          await renderUser();
          const user = await getActiveUser();
          if (!user) {
            fetchComments();
            return;
          }
          try {
            fetchComments(await user.getIdToken());
          } catch (err) {
            fetchComments();
          }
        });

        document.addEventListener('hadithCommentWidgetLoad', event => {
          if (!event.detail) return;
          const eventType = ['toc', 'content'].includes(event.detail.type) ? event.detail.type : 'hadith';
          if (event.detail.widgetId === widgetId || (String(event.detail.hadithId) === String(targetId) && eventType === targetType)) {
            loadWidget();
          }
        });

        if (disclosure) {
          disclosure.addEventListener('toggle', () => {
            if (disclosure.open) loadWidget();
          });
        }

        if (!lazyLoad) {
          loadWidget();
        } else if (window.location.hash === `#${widgetId}`) {
          loadWidget();
        } else if ('IntersectionObserver' in window) {
          const observer = new IntersectionObserver((entries) => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            observer.disconnect();
            loadWidget();
          }, { rootMargin: '300px 0px' });
          observer.observe(disclosure || container);
        } else {
          setTimeout(loadWidget, 250);
        }
      }

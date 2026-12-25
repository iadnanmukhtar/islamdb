import { introductionPath } from "../../../../shared/book-path";
// Drawer interactions shared with the published Quran reader.
import { json } from "../../shared/data";
import { loadBookNavigation } from "./quran-navigation-data";
export function attachQuranNavigation(rail: HTMLElement) {
  const content = rail.querySelector<HTMLElement>('.quran-navigation-content')!;
  const status = rail.querySelector<HTMLElement>('[role="status"]')!;
  var tabs = Array.from(rail.querySelectorAll<HTMLButtonElement>('[data-navigation-tab]'));
  type Navigation = Awaited<ReturnType<typeof loadBookNavigation>>;
  let data: Navigation | undefined;
  let tafsir: string | undefined, request = 0;
  let tab = 'surah', surah = 1, currentRef = '', currentPage = 0, currentJuz = 0;

  function normalize(value: unknown) {
    return String(value || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/[ى]/g, 'ي').replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[\u06f0-\u06f9]/g, d => String(d.charCodeAt(0) - 0x6f0))
      .replace(/[^a-z0-9\u0621-\u063a\u0641-\u064a]/g, '').replace(/([aeiou])\1+/g, '$1');
  }
  const pagesByRef = new Map<string, Promise<number | null>>();
  function lookupCurrentPage() {
    const ref = currentRef;
    if (currentPage || !/^\d+:\d+$/.test(ref)) return;
    if (!pagesByRef.has(ref)) {
      pagesByRef.set(ref, json('/reader/quran/page-for-ref/' + ref.replace(':', '/'))
        .then(result => result.page).catch(() => { pagesByRef.delete(ref); return null; }));
    }
    pagesByRef.get(ref)!.then(page => {
      if (!page || currentRef !== ref || currentPage) return;
      currentPage = page;
      if (tab !== 'page') return;
      const item = content.querySelector('[data-page-number="' + page + '"]');
      if (item) {
        item.classList.add('is-current'); item.setAttribute('aria-current', 'location');
        if (!content.querySelector('input')?.value) centerCurrent();
      }
    });
  }
  function context() {
    currentJuz = 0;
    var marker = document.querySelector<HTMLElement>('[data-reader-quran-ref]');
    var params = new URLSearchParams(location.search);
    currentRef = params.get('ayah') || params.get('review') || params.get('reviewRef') ||
      (location.pathname.match(/quran:(\d+:\d+)/) || [])[1] ||
      marker?.dataset.readerQuranRef || '';
    surah = Number(currentRef.split(':')[0]) || 1;
    currentPage = Number((location.pathname.match(/\/page\/(\d+)/) || [])[1]) || Number(marker?.dataset.readerQuranPage) || 0;
  }
  function href(ref: string, page?: number) {
    if (tafsir) return '/quran/tafsir/' + encodeURIComponent(tafsir) + '/quran:' + ref +
      (new URLSearchParams(location.search).has('ayat') ? '?ayat' : '');
    var url = new URL(rail.dataset.navigationJump!, window.location.origin);
    url.searchParams.set(page ? 'page' : 'ref', String(page || ref));
    url.searchParams.set('mode', rail.dataset.navigationMode!);
    if (tab !== 'ayah') url.searchParams.set('destination', 'passage');
    if (rail.dataset.navigationBook) url.searchParams.set('book', rail.dataset.navigationBook);
    var query = new URLSearchParams(window.location.search);
    ['memorize', 'ayat'].forEach(key => { if (query.has(key)) url.searchParams.set(key, ''); });
    const script = query.get('script');
    if (script && script !== 'uthmani') url.searchParams.set('script', script);
    return url.href;
  }
  function link(label: string, destination: string, active: boolean, arabic?: string) {
    const a: HTMLAnchorElement & { navigationSearchNames?: string[], intro?: HTMLAnchorElement } = document.createElement('a');
    a.rel = 'external'; a.className = 'quran-navigation-item'; a.href = destination;
    var name = document.createElement('span'); name.textContent = label; a.append(name);
    if (arabic) { var ar = document.createElement('span'); ar.lang = 'ar'; ar.dir = 'rtl'; ar.textContent = arabic; a.append(ar); }
    if (active) { a.classList.add('is-current'); a.setAttribute('aria-current', 'location'); }
    return a;
  }
  function column(label: string, items: ReturnType<typeof link>[], groups: HTMLElement[] = []) {
    var col = document.createElement('div'); col.className = 'quran-navigation-column';
    var input = document.createElement('input'); input.type = 'search'; input.placeholder = label === 'Search Ayah' ? 'Ayah' : label; input.setAttribute('aria-label', label);
    var filter = document.createElement('div'); filter.className = 'ux-rail-search quran-navigation-filter';
    var icon = document.createElement('span'); icon.className = 'bi bi-funnel'; icon.setAttribute('aria-hidden', 'true');
    var clear = document.createElement('button'); clear.type = 'button'; clear.setAttribute('aria-label', 'Clear ' + label.toLowerCase());
    clear.innerHTML = '<i class="bi bi-x-lg" aria-hidden="true"></i>';
    function clearSearch() { input.value = ''; input.dispatchEvent(new Event('input')); input.focus(); }
    clear.addEventListener('click', clearSearch);
    filter.append(icon, input, clear);
    var list = document.createElement('nav'); list.className = 'quran-navigation-list ux-menu-list'; list.setAttribute('aria-label', label.replace('Search ', ''));
    var empty = document.createElement('p'); empty.className = 'ux-rail-status p-2'; empty.textContent = 'No matches'; empty.hidden = items.length > 0;
    if (groups.length) list.append(...groups);
    else for (const item of items) {
      if (!item.intro) { list.append(item); continue; }
      const row = document.createElement('div');
      row.className = 'quran-surah-row';
      row.append(item, item.intro);
      list.append(row);
    }
    list.append(empty);
    input.addEventListener('input', function () {
      var term = normalize(input.value), count = 0;
      items.forEach(item => {
        const names = groups.length && /^\d+$/.test(term) ? [item.textContent] : item.navigationSearchNames || [item.textContent];
        item.hidden = !names.some(name => normalize(name).includes(term));
        if (!item.hidden) count++;
      });
      groups.forEach(group => { group.hidden = !group.querySelector('a:not([hidden])'); });
      empty.hidden = count > 0;
    });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && input.value) { event.stopPropagation(); event.preventDefault(); clearSearch(); return; }
      if (event.key === 'Enter') { var first = items.find(item => !item.hidden); if (first) { event.preventDefault(); first.click(); } }
      if (event.key === 'ArrowDown') { var first = items.find(item => !item.hidden); if (first) { event.preventDefault(); first.focus(); } }
    });
    col.append(filter, list); return col;
  }
  function centerCurrent() {
    content.querySelectorAll('.quran-navigation-list').forEach(list => {
      var active = list.querySelector<HTMLElement>('.is-current');
      if (active && !active.hidden) list.scrollTop += active.getBoundingClientRect().top - list.getBoundingClientRect().top - (list.clientHeight - active.offsetHeight) / 2;
    });
  }
  function render() {
    if (!data) return;
    if (tafsir && data.surahs.length && !data.surahs.some(row => row.num === surah))
      surah = data.surahs[0].num;
    content.replaceChildren(); content.classList.toggle('has-ayahs', tab === 'ayah');
    content.setAttribute('aria-labelledby', 'quran-navigation-tab-' + tab);
    tabs.forEach(button => { var selected = button.dataset.navigationTab === tab; button.classList.toggle('active', selected); button.setAttribute('aria-selected', String(selected)); button.tabIndex = selected ? 0 : -1; });
    if (tab === 'surah' || tab === 'ayah') {
      content.append(column('Search Surah', data.surahs.map(s => {
        var a = link(s.num + '. ' + s.name, href(s.num + ':' + (s.coveredAyahs?.[0] ?? 1)), s.num === surah, s.arabic);
        a.navigationSearchNames = [String(s.num), s.name, s.arabic].concat(s.aliases || []);
        if (tab === 'surah') {
          const intro = document.createElement('a');
          intro.className = 'quran-surah-intro bi bi-info-circle';
          intro.rel = 'external';
          intro.href = introductionPath("/quran", s.num);
          intro.title = 'Introduction to ' + s.name;
          intro.setAttribute('aria-label', intro.title);
          a.intro = intro;
        } else {
          a.setAttribute('role', 'button'); a.setAttribute('aria-label', 'Select ' + s.name + ' ayahs');
          a.addEventListener('click', event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault(); surah = s.num;
            content.querySelectorAll('.quran-navigation-column:first-child .quran-navigation-item').forEach(item => { item.classList.remove('is-current'); item.removeAttribute('aria-current'); });
            a.classList.add('is-current'); a.setAttribute('aria-current', 'location'); renderAyahs();
          });
          a.addEventListener('keydown', event => { if (event.key === ' ') { event.preventDefault(); a.click(); } });
        }
        return a;
      })));
      if (tab === 'ayah') renderAyahs();
    } else if (tab === 'juz' || tab === 'manzil') {
      var rows = data[tab] || [], label = tab === 'manzil' ? 'Manzil' : 'Juz';
      // Division membership uses Quran boundaries even when the choices follow a different book order.
      const [chapter, ayah] = currentRef.split(':').map(Number);
      const activeSubdivision = rows.filter(row => {
        const [s, a] = row.ref.split(':').map(Number);
        return s < chapter || s === chapter && a <= ayah;
      }).sort((a, b) => b.num - a.num)[0];
      content.append(column('Search ' + label, rows.map(row => link(row.title_en || label + ' ' + row.num, href(row.target || row.ref), tab === 'juz' && currentJuz ? row.num === currentJuz : row === activeSubdivision, row.title))));
    } else {
      content.append(pageColumn(data));
    }
    centerCurrent();
  }
  function pageColumn(data: Navigation) {
    const targets = data.pageTargets;
    const pages = Array.from({length: targets?.length ?? data.pages}, (_, index) => {
      const target = targets?.[index];
      const page = target?.num ?? index + 1;
      const item = link('Page ' + page, target ? href(target.ref) : href('', page), page === currentPage);
      item.dataset.pageNumber = String(page);
      return item;
    });
    const divisions = data.juz || [];
    const grouped = targets
      ? targets.every(t => divisions.some(d => d.num === t.juz))
      : divisions[0]?.startPage === 1 && divisions.every((juz, i) =>
          Number.isInteger(juz.startPage) && Number(juz.startPage) <= pages.length &&
          (!i || Number(juz.startPage) > Number(divisions[i - 1].startPage)));
    if (!grouped) return column('Search Page', pages);

    const groups = divisions.map((juz, index) => {
      const group = document.createElement('section');
      const heading = document.createElement('h3');
      heading.className = 'quran-page-group-title';
      heading.id = 'quran-page-juz-' + juz.num;
      group.setAttribute('aria-labelledby', heading.id);
      const label = 'Juz ' + juz.num;
      const name = document.createElement('span');
      name.lang = 'ar'; name.dir = 'rtl'; name.textContent = juz.title;
      heading.append(label, name);
      const grid = document.createElement('div');
      grid.className = 'quran-page-grid';
      const next = divisions[index + 1];
      const end = next ? Number(next.startPage) - 1 : pages.length;
      const groupPages = targets ? pages.filter((_, i) => targets[i].juz === juz.num) : pages.slice(Number(juz.startPage) - 1, end);
      for (const page of groupPages) {
        page.navigationSearchNames = [page.textContent || '', label, juz.title];
        grid.append(page);
      }
      group.append(heading, grid);
      return group;
    });
    return column('Search Page', pages, groups);
  }
  function renderAyahs() {
    var old = content.querySelectorAll('.quran-navigation-column')[1]; if (old) old.remove();
    var selected = data?.surahs.find(s => s.num === surah); if (!selected) return;
    const ayahs = selected.coveredAyahs ?? Array.from({length: selected.ayahs}, (_, i) => i + 1);
    var col = column('Search Ayah', ayahs.map(ayah => link(String(ayah), href(surah + ':' + ayah), currentRef === surah + ':' + ayah)));
    col.classList.add('quran-navigation-ayahs'); content.append(col); centerCurrent();
  }
  tabs.forEach((button, index) => {
    button.addEventListener('click', () => { tab = button.dataset.navigationTab || 'surah'; render(); });
    button.addEventListener('keydown', event => {
      var next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
      if (next >= 0) { event.preventDefault(); tabs[next].click(); tabs[next].focus(); }
    });
  });
  let pendingOpener: HTMLElement | undefined;
  function reopenAfterClose() {
    const trigger = pendingOpener;
    pendingOpener = undefined;
    if (trigger?.isConnected) trigger.click();
  }
  rail.addEventListener('hidden.bs.offcanvas', reopenAfterClose);
  rail.addEventListener('show.bs.offcanvas', function (event) {
    const trigger = "relatedTarget" in event && event.relatedTarget instanceof HTMLElement ? event.relatedTarget : undefined;
    // Bootstrap's outgoing transition removes the dialog role and focus trap.
    if (trigger && rail.classList.contains('hiding')) {
      event.preventDefault();
      pendingOpener = trigger;
      return;
    }
    context();
    tab = trigger && (trigger.dataset.navigationOpenTab === 'page' || trigger.dataset.navigationOpenTab === 'juz') ? trigger.dataset.navigationOpenTab : 'surah';
    if (trigger && trigger.dataset.navigationOpenTab) {
      if (trigger.dataset.navigationPage) currentPage = Number(trigger.dataset.navigationPage);
      if (trigger.dataset.navigationJuz) currentJuz = Number(trigger.dataset.navigationJuz);
      if (trigger.dataset.navigationSurah) {
        surah = Number(trigger.dataset.navigationSurah);
        if (Number(currentRef.split(':')[0]) !== surah) currentRef = surah + ':1';
      }
    }
    lookupCurrentPage();
    const slug = document.querySelector<HTMLElement>('[data-tafsir-navigation]')?.dataset.tafsirNavigation;
    if (tafsir !== slug) {
      tafsir = slug;
      data = undefined;
      content.replaceChildren();
    }
    if (data) render();
    if (!data) status.textContent = 'Loading Quran navigation…';
    const id = ++request;
    void loadBookNavigation(tafsir)
      .then(result => {
        if (id !== request) return;
        data = result;
        status.textContent = '';
        render();
      })
      .catch(() => {
        if (id !== request) return;
        status.textContent = 'Could not load navigation. ';
        var retry = document.createElement('button'); retry.className = 'ux-text-action'; retry.textContent = 'Retry';
        retry.addEventListener('click', () => rail.dispatchEvent(new Event('show.bs.offcanvas'))); status.append(retry);
      });
  });
  rail.addEventListener('shown.bs.offcanvas', centerCurrent);
  function onResize() { if (rail.classList.contains('show')) centerCurrent(); }
  window.addEventListener('resize', onResize);
  return () => { window.removeEventListener('resize', onResize); rail.removeEventListener('hidden.bs.offcanvas', reopenAfterClose); };
}

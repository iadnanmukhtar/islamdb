import runtime from "../../../runtime.js";

function title(heading: Record<string, unknown> = {}, book: Record<string, unknown> = {}) {
  const level = Number(heading.level || (heading.h4 ? 4 : heading.h3 ? 3 : heading.h2 ? 2 : 1));
  const name = book.shortName_en || book.name_en || book.shortName || book.name
    || heading.book_shortName_en || heading.book_name_en || heading.book_shortName || heading.book_alias || book.alias;
  const headingTitle = heading.title_en || heading.title || heading[`h${level}_title_en`] || heading[`h${level}_title`];
  const numbers = [heading.h1, heading.h2, heading.h3, heading.h4].slice(0, level);
  const number = numbers.filter(value => value !== null && value !== undefined && value !== '').join('.');
  const context = number ? `${level === 1 ? 'Chapter' : level === 4 ? 'Topic' : level === 3 ? 'Subsection' : 'Section'} ${number}` : heading.path;
  return ['Introduction', name, [context, headingTitle].filter(Boolean).join(' — ')].filter(Boolean).join(' — ').slice(0, 500);
}

async function resolve<T extends {source_key: string}>(notes: T[]) {
  const ids = [...new Set(notes.map(note => /^intro:(\d+)$/.exec(note?.source_key || '')?.[1]).filter(Boolean))];
  if (!ids.length) return notes;
  const rows = await runtime.query(`SELECT * FROM v_toc WHERE id IN (${ids.map(Number).join(',')})`);
  const titles = new Map(rows.map(row => [`intro:${row.id}`, title(row)]));
  return notes.map(note => titles.has(note?.source_key) ? { ...note, source_title: titles.get(note.source_key) } : note);
}

export default { title, resolve };

import crypto from "crypto";
import createError from "http-errors";
import { editTransaction, type EditQueries } from "../../../editTransaction.js";
import type { RowDataPacket } from "mysql2";
type Position = { h1: number | null; h2: number | null; h3: number | null; h4?: number | null };
type Heading = Position & { id: number; ordinal: number; level: number; title: string; title_en: string };
type Entry = Position & { id: number; ordinal: number; tocId: number; num: string; num0: number; numInChapter: number; hadithId?: number; ref_num?: string };
type Command = { action: string; id?: unknown; revision?: string; level?: number; parentId?: number; headingId?: number; title?: string; title_en?: string; direction?: string };
const fields = 'id,ordinal,tocId,h1,h2,h3,num,num0,numInChapter';
function id(value: unknown) {
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value))) throw createError(400, 'Invalid ID');
  return Number(value);
}
const coordinates = ["h1", "h2", "h3", "h4"] as const;
function samePrefix(a: Position, b: Position, depth: number) {
  for (let i = 0; i < depth; i++) {
    const field = coordinates[i];
    if (a[field] == null || b[field] == null || Number(a[field]) !== Number(b[field])) return false;
  }
  return true;
}
export function contains(parent: Position & {level: number}, child: Position) {
  return samePrefix(parent, child, parent.level);
}
function siblings(a: Heading, b: Heading) {
  return a.level === b.level && samePrefix(a, b, a.level - 1);
}
function revision(state: {headings: Heading[]; items: Entry[]}) { return crypto.createHash('sha256').update(JSON.stringify([state.headings,state.items])).digest('hex'); }
async function read(query: EditQueries["rows"], bookId: unknown, lock = false) {
  const [book] = await query('SELECT id,alias,type,books.virtual FROM books WHERE id=?' + (lock ? ' FOR UPDATE' : ''), [id(bookId)]);
  if (!book) throw createError(404, 'Book not found');
  if (book.alias === 'quran' || !['hadith','sirah'].includes(book.type)) throw createError(400, 'Use the Quran or commentary heading editor for this book');
  const headings = await query<RowDataPacket & Heading>('SELECT id,ordinal,level,h1,h2,h3,h4,title,title_en,lastmod,count,start,end,start0,end0 FROM toc WHERE bookId=? ORDER BY ordinal,id' + (lock ? ' FOR UPDATE' : ''), [book.id]);
  const table = Number(book.virtual) === 1 ? 'hadiths_virtual' : 'hadiths';
  const items = await query<RowDataPacket & Entry>(`SELECT ${fields}${table === 'hadiths_virtual' ? ',hadithId,ref_num' : ''} FROM ${table} WHERE bookId=? ORDER BY ordinal,id${lock ? ' FOR UPDATE' : ''}`, [book.id]);
  if (!book.virtual && book.type === "hadith") {
    // Negative IDs are local to the TOC plan. The two tables can share an ID.
    const links = await query<RowDataPacket & Entry>(`SELECT ${fields},hadithId,ref_num FROM hadiths_virtual WHERE bookId=? ORDER BY ordinal,id${lock ? ' FOR UPDATE' : ''}`, [book.id]);
    for (const link of links) items.push({...link, id: -link.id});
    if (links.length) items.sort((a,b) => a.ordinal-b.ordinal || a.id-b.id);
  }
  const topics = new Map(headings.filter(h => h.level === 4).map(h => [h.id,h.h4]));
  for (const item of items) item.h4 = topics.get(item.tocId) ?? null;
  const state = { book, headings, items };
  return {...state, revision:revision(state)};
}
async function list(bookId: unknown) {
  return editTransaction(({rows}) => read(rows, bookId));
}
function plan(state: Awaited<ReturnType<typeof read>>, command: Command) {
  const headings: Heading[] = state.headings.map(h => ({ ...h })), items = state.items.map(i => ({ ...i }));
  const virtual = Number(state.book.virtual) === 1;
  const find = <T extends {id: number}>(rows: T[], value: unknown, linked = false) => {
    const key = linked && /^v[1-9]\d*$/.test(String(value)) ? -id(String(value).slice(1)) : id(value);
    const row = rows.find(r => Number(r.id) === key);
    if (!row) throw createError(404, 'Item or heading does not belong to this book');
    return row;
  };
  let deleted: Heading | null = null, added: Heading | null = null;
  if (command.action === 'add') {
    const level = Number(command.level);
    if (![1,2,3,4].includes(level)) throw createError(400, 'Choose H1, H2, H3 or H4');
    const parent = level > 1 ? find(headings, command.parentId) : null;
    if (parent && parent.level !== level - 1) throw createError(400, 'Choose a parent one level above the new heading');
    const title = String(command.title || '').trim(), title_en = String(command.title_en || '').trim();
    if ((!title && !title_en) || title.length > 4000 || title_en.length > 4000) throw createError(400, 'Enter an Arabic or English heading title (up to 4000 characters)');
    added = { id: -1, ordinal: 0, level, h1: parent ? parent.h1 : null, h2: level >= 3 ? parent!.h2 : null, h3: level === 4 ? parent!.h3 : null, h4: null, title, title_en };
    const field = coordinates[level - 1];
    added[field] = Math.floor(Math.max(0,...headings.filter(h => siblings(h,added!)).map(h => Number(h[field])))) + 1;
    let position = headings.length;
    if (parent) position = Math.max(...headings.map((h,i) => contains(parent,h) ? i : -1)) + 1;
    headings.splice(position,0,added);
  } else if (command.action === 'delete') {
    deleted = find(headings,command.id);
    if (headings.some(h => h.id !== deleted!.id && h.level > deleted!.level && contains(deleted!,h)) || items.some(i => Number(i.tocId) === deleted!.id || contains(deleted!,i)))
      throw createError(409, 'Move the items and delete the child headings first');
    headings.splice(headings.indexOf(deleted),1);
  } else if (command.action === 'assign') {
    const item = find(items,command.id,true), heading = find(headings,command.headingId);
    Object.assign(item,{tocId:heading.id,h1:heading.h1,h2:heading.h2,h3:heading.h3,h4:heading.h4});
    if (!virtual) {
      items.splice(items.indexOf(item),1);
      let position = items.reduce((last,row,i) => contains(heading,row) ? i + 1 : last, -1);
      if (position < 0) {
        const following = new Set(headings.slice(headings.indexOf(heading)+1).map(h=>h.id));
        position = items.findIndex(row=>following.has(row.tocId));
        if (position < 0) position = items.length;
      }
      items.splice(position,0,item);
    }
  } else if (command.action === 'moveItem' || command.action === 'moveHeading') {
    if (virtual) throw createError(400, 'Virtual books keep their reference-number order');
    if (!['up','down'].includes(command.direction || '')) throw createError(400, 'Invalid direction');
    const delta = command.direction === 'up' ? -1 : 1;
    if (command.action === 'moveItem') {
      const item = find(items,command.id,true), position = items.indexOf(item), neighbor = items[position+delta];
      if (!neighbor || neighbor.tocId !== item.tocId) throw createError(409, 'End of this heading; use Move to heading to change its heading');
      [items[position],items[position+delta]] = [neighbor,item];
    } else {
      const heading = find(headings,command.id), peers = headings.filter(h=>siblings(h,heading));
      const neighbor = peers[peers.indexOf(heading)+delta];
      if (!neighbor) throw createError(409, 'End of this group of headings');
      const first = delta < 0 ? neighbor : heading, second = delta < 0 ? heading : neighbor;
      const block1 = headings.filter(h=>contains(first,h) && h.level >= first.level), block2 = headings.filter(h=>contains(second,h) && h.level >= second.level);
      const start = headings.indexOf(block1[0]);
      headings.splice(start,block1.length+block2.length,...block2,...block1);
      const group1 = items.filter(i=>contains(first,i)), group2 = items.filter(i=>contains(second,i));
      const positions = items.map((i,n)=>contains(first,i)||contains(second,i) ? n : -1).filter(n=>n>=0);
      const ordered = [...group2,...group1];
      positions.forEach((p,i)=>{items[p]=ordered[i];});
    }
  } else throw createError(400, 'Unknown TOC action');
  // Reuse existing ordinal slots so a small edit does not rewrite the whole book.
  if (command.action === 'moveHeading') headings.forEach((h,i)=>{h.ordinal=Number(state.headings[i].ordinal); if(i && h.ordinal<=headings[i-1].ordinal) h.ordinal=headings[i-1].ordinal+1;});
  if (added) {
    const position=headings.indexOf(added);
    added.ordinal=position ? Number(headings[position-1].ordinal)+1 : Number(state.headings[0]?.ordinal || 0);
    for(let i=position+1;i<headings.length;i++) headings[i].ordinal=Math.max(Number(headings[i].ordinal),Number(headings[i-1].ordinal)+1);
  }
  if (!virtual && ['assign','moveItem','moveHeading'].includes(command.action)) {
    const changedChapters = new Set();
    items.forEach((item,i)=>{
      item.ordinal=Number(state.items[i].ordinal);
      if(i && item.ordinal<=items[i-1].ordinal) item.ordinal=items[i-1].ordinal+1;
      if(item.id!==state.items[i].id) { changedChapters.add(String(item.h1)); changedChapters.add(String(state.items[i].h1)); }
    });
    if(command.action==='assign') {
      const assignedId = find(items,command.id,true).id;
      changedChapters.add(String(state.items.find(i=>i.id===assignedId)!.h1));
      changedChapters.add(String(items.find(i=>i.id===assignedId)!.h1));
    }
    const chapters=new Map();
    items.forEach(item=>{const key=String(item.h1); const n=(chapters.get(key)||0)+1; chapters.set(key,n); if(changedChapters.has(key)) item.numInChapter=n;});
  }
  return { headings,items,deleted,added };
}
async function mutate(bookId: unknown, command: Command, userId: string) {
  if (!command || typeof command !== 'object' || Array.isArray(command)) throw createError(400, 'Invalid TOC command');
  return editTransaction(async ({rows: query, write}) => {
    const state = await read(query, bookId, true);
    if (command.revision !== state.revision) throw createError(409, 'The TOC changed. Reload the page before trying again.');
    const change = plan(state,command), virtual = Number(state.book.virtual) === 1;
    if (change.deleted) {
      const attached = await query('SELECT id FROM hdith_toc_sharh WHERE toc_id=? LIMIT 1', [change.deleted.id]);
      if (attached.length) throw createError(409, 'This heading has commentary attached; move or remove its commentary before deleting it');
      await write('DELETE FROM toc WHERE id=? AND bookId=?', [change.deleted.id,state.book.id]);
    }
    if (change.added) {
      const h=change.added;
      const result=await write('INSERT INTO toc (bookId,ordinal,level,h1,h2,h3,h4,title,title_en,lastmod_user,lastfixed) VALUES (?,?,?,?,?,?,?,?,?,?,NOW())',[state.book.id,h.ordinal,h.level,h.h1,h.h2,h.h3,h.h4,h.title,h.title_en,userId]);
      h.id=result.insertId;
    }
    const oldItems=new Map(state.items.map(i=>[i.id,i]));
    const updated=change.items.filter(i=>['ordinal','tocId','h1','h2','h3','numInChapter'].some(k=>i[k]!==oldItems.get(i.id)![k]));
    // Virtual-row triggers recalculate memberships; preserve the source's exact metadata.
    const sourceIds=[...new Set(updated.map(i=>virtual || i.id<0 ? i.hadithId : i.id).filter((id): id is number => !!id))].sort((a,b)=>a-b);
    const links = updated.filter(item => virtual || item.id < 0);
    const originals=links.length && sourceIds.length ? await query('SELECT id,books FROM hadiths WHERE id IN (?) ORDER BY id FOR UPDATE',[sourceIds]) : [];
    if (links.length) {
      for (const item of links) {
        if (!item.hadithId) throw createError(409, 'This virtual entry has no original item; repair its source before moving it');
        if (!item.ref_num) continue;
        const [source] = await query("SELECT h.id FROM hadiths h JOIN books b ON b.id=h.bookId WHERE CONCAT(b.alias,':',h.num)=?", [item.ref_num]);
        if (!source || Number(source.id)!==Number(item.hadithId)) throw createError(409, 'This virtual reference needs repair before moving it');
      }
    }
    for (const item of updated) await write(`UPDATE ${virtual || item.id < 0 ? "hadiths_virtual" : "hadiths"} SET ordinal=?,tocId=?,h1=?,h2=?,h3=?,numInChapter=?,lastmod_user=?,lastfixed=NOW() WHERE id=? AND bookId=?`,[item.ordinal,item.tocId,item.h1,item.h2,item.h3,item.numInChapter,userId,Math.abs(item.id),state.book.id]);
    for (const original of originals) await write('UPDATE hadiths SET books=? WHERE id=? AND NOT (books <=> ?)',[original.books,original.id,original.books]);
    for (const h of change.headings) {
      const members=change.items.filter(i=>contains(h,i));
      if (virtual) members.sort((a,b)=>Number(a.num0)-Number(b.num0) || a.ordinal-b.ordinal || a.id-b.id);
      const first=members[0],last=members[members.length-1];
      const old=state.headings.find(row=>row.id===h.id);
      const values=[h.ordinal,members.length,first?.num||null,last?.num||null,first?.num0??null,last?.num0??null];
      if (old && ['ordinal','count','start','end','start0','end0'].every((key,index)=>old[key]===values[index])) continue;
      await write('UPDATE toc SET ordinal=?,count=?,start=?,end=?,start0=?,end0=?,lastmod_user=?,lastfixed=NOW() WHERE id=? AND bookId=?',[h.ordinal,members.length,first?.num||null,last?.num||null,first?.num0??null,last?.num0??null,userId,h.id,state.book.id]);
    }
    return { book:state.book, deletedId:change.deleted?.id, hadithIds:sourceIds };
  });
}
export default {list,mutate,plan,contains,revision};

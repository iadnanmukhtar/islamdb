import debugModule from "../../reader/services/Debug.js";
import utils from "../../reader/services/Utils.js";
import runtime from "../../../runtime.js";

const debug = debugModule('hadithdb:VirtualHadithSnapshot');

var pendingBookIds = new Set<number>();
var pendingHeadingIds = new Set<number>();
var scheduled = false;
var running = false;

function schedule() {
  if (scheduled)
    return;
  scheduled = true;
  setImmediate(processQueue);
}

function queueBook(value: number | string) {
  const bookId = Number(value);
  if (!Number.isInteger(bookId))
    return;
  pendingBookIds.add(bookId);
  schedule();
}

function queueHeading(value: number | string) {
  const headingId = Number(value);
  if (!Number.isInteger(headingId))
    return;
  pendingHeadingIds.add(headingId);
  schedule();
}

async function processQueue() {
  scheduled = false;
  if (running)
    return;
  running = true;
  try {
    while (pendingBookIds.size || pendingHeadingIds.size) {
      var bookIds = pendingBookIds;
      var headingIds = pendingHeadingIds;
      pendingBookIds = new Set<number>();
      pendingHeadingIds = new Set<number>();

      await addBooksForHeadings(bookIds, headingIds);

      for (const bookId of bookIds) {
        debug(`refresh queued snapshot bookId=${bookId}`);
        await refreshQueuedBook(bookId);
      }
    }
  } catch (err) {
    debug.error(`snapshot refresh failed: ${err instanceof Error ? err.stack : err}`);
  } finally {
    running = false;
    if (pendingBookIds.size || pendingHeadingIds.size)
      schedule();
  }
}

async function refreshQueuedBook(bookId: number) {
  for (;;) {
    try {
      return await refreshBook(bookId);
    } catch (err) {
      if (!(err instanceof Error) || !('code' in err) || err.code !== 'ER_SIGNAL_EXCEPTION' || !('sqlMessage' in err) ||
          err.sqlMessage !== 'Unable to acquire v_hadiths_virtual_snapshot refresh lock')
        throw err;
      debug(`snapshot refresh lock busy for bookId=${bookId}, retrying in 5s`);
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}

async function refreshBook(value: number | string) {
  const bookId = Number(value);
  if (!Number.isSafeInteger(bookId) || bookId <= 0)
    throw new TypeError('Invalid virtual snapshot book ID');
  await runtime.query(`CALL refresh_v_hadiths_virtual_snapshot(${bookId})`);
  // The save path invalidates before this asynchronous refresh. A reader may
  // rebuild a page from the previous snapshot while the refresh runs. Invalidate
  // again after COMMIT, including empty pages with no indexed hadith references.
  const [book] = await runtime.query(`SELECT alias FROM books WHERE id=${bookId}`);
  if (!book || !book.alias) throw new Error(`Snapshot book ${bookId} not found`);
  await utils.flushBookDiskCache(book.alias, { strict: true });
}

async function refreshHadith(value: number | string) {
  const hadithId = Number(value);
  if (!Number.isSafeInteger(hadithId) || hadithId <= 0)
    throw new TypeError('Invalid hadith ID');
  const bookIds = new Set<number>();
  await addBooksForHadiths(bookIds, new Set([hadithId]));
  for (const bookId of bookIds)
    await refreshBook(bookId);
}

async function addBooksForHadiths(bookIds: Set<number>, hadithIds: Set<number>) {
  if (!hadithIds.size)
    return;
  var ids = Array.from(hadithIds).join(',');
  var rows = await runtime.query(`SELECT DISTINCT bookId FROM hadiths_virtual WHERE hadithId IN (${ids})`);
  for (const row of rows)
    bookIds.add(Number(row.bookId));
}

async function addBooksForHeadings(bookIds: Set<number>, headingIds: Set<number>) {
  if (!headingIds.size)
    return;
  var ids = Array.from(headingIds).join(',');
  var rows = await runtime.query(`SELECT DISTINCT book_id FROM v_toc WHERE book_virtual=1 AND hId IN (${ids})`);
  for (const row of rows)
    bookIds.add(Number(row.book_id));
}

export default {
  refreshHadith,
  refreshBook,
  queueBook,
  queueHeading
};

export interface VirtualReference { virtualId: number; book_alias: string; book_name: string; book_name_en: string; book_shortName_en: string; book_shortName: string; num: string; referencePath: string }
interface LinkedItem { id?: number; hId?: number; actual?: Record<string, unknown>; book_alias?: string; num?: unknown; virtualReferences?: VirtualReference[] }
import Utils from "../../reader/services/Utils.js";
import runtime from "../../../runtime.js";

async function addVirtualReferences(items: LinkedItem[]) {
    const sourceId = (item: LinkedItem) => Number(item.actual ? item.actual.id : item.hId || item.id);
    const ids = [...new Set(items.map(sourceId).filter(id => Number.isSafeInteger(id) && id > 0))];
    if (!ids.length) return;
    const rows = await runtime.query(`
        SELECT DISTINCT hv.id, hv.hadithId AS hId_ref, hv.num, hv.ordinal,
            b.id AS book_id, b.alias AS book_alias, b.hidden AS book_hidden,
            b.name AS book_name, b.name_en AS book_name_en, b.shortName_en AS book_shortName_en, b.shortName AS book_shortName,
            hv.h1, hv.h2
        FROM hadiths_virtual hv
        JOIN books b ON b.id=hv.bookId
        WHERE hv.hadithId IN (${ids.join(',')})
        ORDER BY b.id, hv.ordinal, hv.id`);
    const byId = new Map<number, VirtualReference[]>();
    const seen = new Set();
    for (const row of rows) {
        if (Number(row.book_hidden) === 1 || seen.has(row.id)) continue;
        seen.add(row.id);
        const parts = [row.book_alias, Utils.formatHadithHeadingNumber(String(row.h1 ?? ''))];
        if (row.h2 !== null && row.h2 !== undefined && Number(row.h2) !== 0)
            parts.push(Utils.formatHadithHeadingNumber(String(row.h2 ?? '')));
        const ref = {
            virtualId: row.id,
            book_name: row.book_name, book_name_en: row.book_name_en,
            book_alias: row.book_alias, book_shortName_en: row.book_shortName_en,
            book_shortName: row.book_shortName, num: row.num,
            referencePath: `${parts.join('/')}#${encodeURIComponent(String(row.num).replace(/:/g, '-'))}`
        };
        if (!byId.has(Number(row.hId_ref))) byId.set(Number(row.hId_ref), []);
        byId.get(Number(row.hId_ref))!.push(ref);
    }
    for (const item of items) {
        item.virtualReferences = (byId.get(sourceId(item)) || []).filter(ref =>
            !(item.book_alias === ref.book_alias && String(item.num) === String(ref.num)));
    }
}
export default { addVirtualReferences };

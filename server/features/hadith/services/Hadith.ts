import {pool} from "../../../db.js";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
import Arabic from "../../reader/services/Arabic.js";
import Utils from "../../reader/services/Utils.js";
import Commentaries from "../../quran/services/Commentaries.js";
import QuranTocSubdivisions from "../../quran/services/QuranTocSubdivisions.js";
import debugModule from "../../reader/services/Debug.js";

import translationRecords from "./translationRecords.js";
import tafsir from "../../quran/services/Tafsir.js";
import paymentConfig from "../../account/services/PaymentConfig.js";
import runtime from "../../../runtime.js";

/* jslint node:true, esversion:9 */

const debug = debugModule('hadithdb:Hadith');

import { Library } from "../../library/services/Model.js";

import { Item } from "../../library/services/Model.js";

class Hadith {
    private static similarSuppressionTableReady = false;
    static async a_dbGetSimilarCandidates(hadith: Item) {
        await Hadith.a_ensureSimilarSuppressionTable();
        const documents: RowDataPacket[] = [];
        var hasPart = Utils.isTruthy(hadith.part) && String(hadith.part).trim().toLowerCase() !== 'null';
        var directSimilarParts = [];
        if (hasPart)
            directSimilarParts.push(`
                SELECT id, 1 AS rating, 0 AS is_candidate, 0 AS is_actual, 1 AS is_part, 1 AS is_direct, NULL AS remove_id1, NULL AS remove_id2, bookId, ordinal, part
                FROM hadiths WHERE part = "${Utils.escSQL(Utils.sql(hadith.part))}"`);
        directSimilarParts.push(`
                SELECT hadithId2 AS id, 1 AS rating, 0 AS is_candidate, 1 AS is_actual, 0 AS is_part, 1 AS is_direct, hadithId1 AS remove_id1, hadithId2 AS remove_id2, h.bookId, h.ordinal, h.part FROM hadiths_sim, hadiths h
                WHERE hadithId1 = ${hadith.id} AND hadithId2=h.id
                UNION
                SELECT hadithId1 AS id, 1 AS rating, 0 AS is_candidate, 1 AS is_actual, 0 AS is_part, 1 AS is_direct, hadithId1 AS remove_id1, hadithId2 AS remove_id2, h.bookId, h.ordinal, h.part FROM hadiths_sim, hadiths h
                WHERE hadithId2 = ${hadith.id} AND hadithId1=h.id
                UNION
                SELECT hadithId2 AS id, rating, 1 AS is_candidate, 0 AS is_actual, 0 AS is_part, 1 AS is_direct, hadithId1 AS remove_id1, hadithId2 AS remove_id2, h.bookId, h.ordinal, h.part FROM hadiths_sim_candidates, hadiths h
                WHERE hadithId1 = ${hadith.id} AND rating >= 0.6 AND hadithId2=h.id
                UNION
                SELECT hadithId1 AS id, rating, 1 AS is_candidate, 0 AS is_actual, 0 AS is_part, 1 AS is_direct, hadithId1 AS remove_id1, hadithId2 AS remove_id2, h.bookId, h.ordinal, h.part FROM hadiths_sim_candidates, hadiths h
                WHERE hadithId2 = ${hadith.id} AND rating >= 0.6 AND hadithId1=h.id`);
        var directSimilarSql = directSimilarParts.join('\nUNION\n');
        // Similarity is reciprocal, but not transitive: only load direct links.
        var rows = await runtime.query(`
            WITH direct AS (
                ${directSimilarSql}
            )
            SELECT * FROM direct x
            WHERE id != ${hadith.id}
              AND (
                x.is_actual=1
                OR (x.is_candidate=1 AND x.is_direct=1)
                OR NOT EXISTS (
                    SELECT 1 FROM hadiths_sim_suppressed s
                    WHERE (s.hadithId1 = ${hadith.id} AND s.hadithId2 = x.id)
                       OR (s.hadithId2 = ${hadith.id} AND s.hadithId1 = x.id)
                )
              )`);
        var rowMap = new Map();
        rows.forEach(row => {
            var existing = rowMap.get(row.id) || {
                rating: 0,
                is_candidate: 0,
                is_actual: 0,
                is_part: 0,
                is_direct: 0,
                remove_id1: null,
                remove_id2: null,
                remove_is_actual: 0,
                remove_is_direct: 0
            };
            existing.rating = Math.max(existing.rating, row.rating || 0);
            existing.is_candidate = Math.max(existing.is_candidate, row.is_candidate || 0);
            existing.is_actual = Math.max(existing.is_actual, row.is_actual || 0);
            existing.is_part = Math.max(existing.is_part, row.is_part || 0);
            existing.is_direct = Math.max(existing.is_direct, row.is_direct || 0);
            var preferRemovePair = row.remove_id1 && row.remove_id2 && (
                !existing.remove_id1 ||
                (row.is_direct === 1 && existing.remove_is_direct !== 1) ||
                (row.is_actual === 1 && existing.remove_is_actual !== 1)
            );
            if (preferRemovePair) {
                existing.remove_id1 = row.remove_id1;
                existing.remove_id2 = row.remove_id2;
                existing.remove_is_actual = row.is_actual || 0;
                existing.remove_is_direct = row.is_direct || 0;
            }
            rowMap.set(row.id, existing);
        });
        const ids = Array.from(rowMap.keys());
        // Similar relationships are not paginated. Fetch every ID in bounded
        // batches instead of inheriting the search results page-size limit.
        for (var offset = 0; offset < ids.length; offset += 500) {
            const batch = ids.slice(offset, offset + 500);
            documents.push(...await translationRecords.byIds(batch));
        }
        const results = documents.map(rowData => {
            const item = new Item(rowData);
            var row = rowMap.get(item.id);
            if (row) {
                item.rating = row.rating;
                item.similarCandidate = row.is_candidate === 1 && row.is_actual !== 1 && row.is_part !== 1;
                item.similarActual = row.is_actual === 1 || row.is_part === 1;
                item.similarDemotable = row.is_actual === 1 || row.is_part === 1;
                item.similarSecondHopCandidate = row.is_candidate === 1 && row.is_direct !== 1 && row.is_actual !== 1 && row.is_part !== 1;
                item.similarRemovable = true;
                item.similarRemoveId1 = row.remove_id1;
                item.similarRemoveId2 = row.remove_id2;
            }
            return item;
        });
        results.sort((a, b) => {
            var bookOrdinalA = Hadith.bookOrdinalForItem(a);
            var bookOrdinalB = Hadith.bookOrdinalForItem(b);
            if (bookOrdinalA != bookOrdinalB)
                return bookOrdinalA - bookOrdinalB;
            if (a.ordinal != b.ordinal)
                return Number(a.ordinal ?? Number.MAX_SAFE_INTEGER) - Number(b.ordinal ?? Number.MAX_SAFE_INTEGER);
            return a.id - b.id;
        });
        return results;
    }

    static async a_ensureSimilarSuppressionTable() {
        if (Hadith.similarSuppressionTableReady)
            return;
        await runtime.query(`
            CREATE TABLE IF NOT EXISTS hadiths_sim_suppressed (
                hadithId1 INT NOT NULL,
                hadithId2 INT NOT NULL,
                created TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (hadithId1, hadithId2),
                KEY hadiths_sim_suppressed_hadithId2 (hadithId2)
            )`);
        Hadith.similarSuppressionTableReady = true;
    }

    static async a_suppressSimilarCandidate(parentValue: unknown, visibleValue: unknown) {
        const parentId = parseInt(String(parentValue), 10);
        const visibleId = parseInt(String(visibleValue), 10);
        if (!Number.isInteger(parentId) || parentId <= 0 || !Number.isInteger(visibleId) || visibleId <= 0 || parentId === visibleId)
            return null;
        return await Hadith.a_suppressSimilarCandidates(parentId, [visibleId]);
    }

    static async a_suppressSimilarCandidates(parentValue: unknown, visibleIds: unknown[]) {
        const parentId = parseInt(String(parentValue), 10);
        if (!Number.isInteger(parentId) || parentId <= 0 || !Array.isArray(visibleIds))
            return null;
        var ids = visibleIds
            .map(id => parseInt(String(id), 10))
            .filter(id => Number.isInteger(id) && id > 0 && id !== parentId);
        ids = Array.from(new Set(ids));
        if (ids.length < 1)
            return null;
        await Hadith.a_ensureSimilarSuppressionTable();
        return (await pool.query<ResultSetHeader>(`INSERT IGNORE INTO hadiths_sim_suppressed (hadithId1, hadithId2) VALUES ${ids.map(id => `(${parentId}, ${id})`).join(',')}`))[0];;
    }

    static bookOrdinalForItem(item: Item) {
        if (Number.isFinite(item?.book_ordinal))
            return Number(item.book_ordinal);
        var book = Library.instance.findBook(item?.book_id ?? item?.bookId ?? item?.book_alias);
        return book && Number.isFinite(book.ordinal) ? Number(book.ordinal) : Number.MAX_SAFE_INTEGER;
    }

    static async a_reinit() {
        debug('loading library...');
        QuranTocSubdivisions.invalidateAll();
        runtime.library = await Library.init(true);
        debug('loading tags...');
        runtime.tags = await runtime.query('SELECT * FROM tags');
        debug('loading commentaries...');
        await Commentaries.loadCommentaries();
        debug('rebuilding in-memory caches...');
        const Tafsir = tafsir;
        const PaymentConfig = paymentConfig;
        const tafsirs = await Tafsir.visibleTafsirs();
        await Promise.all([
            QuranTocSubdivisions.preload(),
            PaymentConfig.loadLanguages({ force: true }),
            Tafsir.withFirstPassages(tafsirs)
        ]);
        debug('done loading hadith data');
    }

    static parseNarrators(chain_ar: string) {
        chain_ar = Arabic.removeDelimeters(chain_ar);
        chain_ar = Arabic.normalizeArabicDiacritics(chain_ar);
        var narrators = [];
        var chains = chain_ar.split(/ ح /);
        for (var i = 0; i < chains.length; i++) {
            var ch = chain_ar;
            if (i > 1)
                ch = ' (الإسناد) ' + ch;
            ch = ch.replace(/(^| )(و\u064e)?حَدَّثَنَاهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?حَدَّثَنَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?حَدَّثَنِي/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?حَدَّثَهَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?حَدَّثَهُمْ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?حَدَّثَهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?ثَنَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?ثنا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَخْبَرَنَاهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَخْبَرَنَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَخْبَرَنِي/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَخْبَرَهَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَخْبَرَهُمْ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَخْبَرَهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْبَأَنَاهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْبَأَنَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْبَأَنِي/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْبَأَهَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْبَأَهُمْ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْبَأَهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أنبأ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أنا/g, ' {} ');

            ch = ch.replace(/(^| )(و\u064e)?حَدَّثَتْنَاهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?حَدَّثَتْنَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?حَدَّثَتْنِي/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?حَدَّثَتْهَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?حَدَّثَتْهُ/g, ' {} ');
            ch = ch.replace(/(^| )([وف]\u064e)?أَخْبَرَتْنَاهُ/g, ' {} ');
            ch = ch.replace(/(^| )([وف]\u064e)?أَخْبَرَتْنَا/g, ' {} ');
            ch = ch.replace(/(^| )([وف]\u064e)?أَخْبَرَتْنِي/g, ' {} ');
            ch = ch.replace(/(^| )([وف]\u064e)?أَخْبَرَتْهَا/g, ' {} ');
            ch = ch.replace(/(^| )([وف]\u064e)?أَخْبَتْرَهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْبَأَتْنَاهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْبَأَتْنَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْبَأَتْنِي/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْبَأَتْهَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْبَأَتْهُ/g, ' {} ');

            ch = ch.replace(/(^| )(و\u064e)?سَمِعْتُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?سَمِعْنَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?سَمِعَتْ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?سَمِعَ/g, ' {} ');

            ch = ch.replace(/(^| )(و\u064e)?إِلَى/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?عَلَى/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?عَنْهُمَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?عَنْهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?عَنْهَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?عَنْ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?عَنِ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?عَن/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنَّهُمَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنَّهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنَّهَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنَّ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?أَنْ/g, ' {} ');

            ch = ch.replace(/(^| )([وف]\u064e)?قَالَتْ/g, ' {} ');
            ch = ch.replace(/(^| )([وف]\u064e)?قَالَا/g, ' {} ');
            ch = ch.replace(/(^| )([وف]\u064e)?قَالَ/g, ' {} ');
            ch = ch.replace(/(^| )([وف]\u064e)?قُلْتُ/g, ' {} ');
            ch = ch.replace(/(^| )([وف]\u064e)?يَقُولُ/g, ' {} ');
            ch = ch.replace(/(^| )([وف]\u064e)?تَقُولُ/g, ' {} ');

            ch = ch.replace(/(^| )(و\u064e)?كِلَاهُمَا/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?نَحْوَهُ/g, ' {} ');
            ch = ch.replace(/(^| )(و\u064e)?مِثْلَهُ/g, ' {} ');

            ch = ch.replace(/ +/g, ' ');

            var matches = ch.matchAll(/\}(.+?)(\{|$)/g);
            var narr = [];
            for (var match of matches) {
                if (!match[1].match(/^\s+$/)) {
                    var name = match[1].trim();
                    name = name.replace(/[\ufdfa\u0610-\u0613]/g, '');
                    narr.push(name.trim());
                }
            }
            narrators.push(narr);
        }

        return narrators;
    }

}

export default Hadith;



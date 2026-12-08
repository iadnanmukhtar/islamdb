import type { RowDataPacket } from "mysql2";
import Arabic from "../../reader/services/Arabic.js";
import Utils from "../../reader/services/Utils.js";
import runtime from "../../../runtime.js";
interface Profile {sourceText: string; text: string; tokens: string[]}
interface SimilarReport {body: string; part?: string; _arabicSimilarityProfile?: Profile}
const ARABIC_SIMILARITY_STOP_WORDS = new Set([
    'عن', 'قل', 'قله', 'قلا', 'حدثن', 'ءخبرن', 'خبرن', 'سمعت',
    'رسول', 'رسل', 'نبي', 'نب', 'لله', 'الله', 'كن', 'ف', 'من', 'عل',
    'ءل', 'هذ', 'هذه', 'ذلك', 'تلك', 'هو', 'هي', 'هم', 'هن', 'ثم'
]);
const MIN_ARABIC_CONTENT_TOKENS = 4;
const ARABIC_SHINGLE_SIZE = 3;

// Sørensen–Dice similarity over adjacent UTF-16 pairs, ignoring whitespace.
function characterMatch(source: string, target: string) {
    const left = source.replace(/\s+/g, "");
    const right = target.replace(/\s+/g, "");
    let rating = 0;
    if (left === right) {
        rating = 1;
    } else if (left.length > 1 && right.length > 1) {
        const pairs = (text: string) => Array.from(
            { length: text.length - 1 }, (_, index) => text.slice(index, index + 2)
        );
        rating = 2 * multisetOverlap(pairs(left), pairs(right)) / (left.length + right.length - 2);
    }
    const bestMatch = { target, rating };
    return { ratings: [bestMatch], bestMatch, bestMatchIndex: 0 };
}

function findBestMatch(hadith1: SimilarReport, hadith2: SimilarReport) {
        if (Utils.isFalsey(hadith1.body) || Utils.isFalsey(hadith2.body))
            return {
                isMatch: false,
                bestMatch: {
                    rating: 0
                }
            }
        var sourceHadith = (hadith1.body.length >= hadith2.body.length) ? hadith2 : hadith1;
        var targetHadith = (hadith1.body.length >= hadith2.body.length) ? hadith1 : hadith2;
        var source = sourceHadith.body;
        source = Arabic.removeDelimeters(source);
        var target = targetHadith.body;
        target = Arabic.removeDelimeters(target);
        var sourceCnt = Utils.wordCount(source);
        var targetCnt = Utils.wordCount(target);
        const match = Arabic.isArabic(source) || Arabic.isArabic(target)
          ? findBestArabicMatch(arabicSimilarityProfile(sourceHadith, source), arabicSimilarityProfile(targetHadith, target))
          : { ...characterMatch(source, target), isMatch: false };
        match.isMatch = match.bestMatch.rating >= (sourceCnt > 5 && targetCnt / sourceCnt >= 2 ? 0.55 : 0.60);
        if (!match.isMatch || match.bestMatch.rating < 0.55) {
            if (Utils.isTruthy(hadith1.part) && hadith1.part === hadith2.part)
                return {
                    isMatch: true,
                    bestMatch: {
                        rating: 0.8
                    }
                }
        }
        return match;
    }

function findBestArabicMatch(sourceProfile: Profile, targetProfile: Profile) {
        var charMatch = characterMatch(sourceProfile.text, targetProfile.text);
        var tokenRating = tokenSimilarityRating(sourceProfile.tokens, targetProfile.tokens);
        var shingleRating = shingleSimilarityRating(sourceProfile.tokens, targetProfile.tokens, ARABIC_SHINGLE_SIZE);
        var containmentRating = normalizedContainmentRating(sourceProfile, targetProfile);
        var rating = Math.max(charMatch.bestMatch.rating, tokenRating, shingleRating, containmentRating);
        return {
            isMatch: false,
            bestMatch: {
                target: targetProfile.text,
                rating: rating
            },
            ratings: charMatch.ratings
        };
    }

function arabicSimilarityProfile(hadith: SimilarReport, text: string): Profile {
        if (hadith && hadith._arabicSimilarityProfile && hadith._arabicSimilarityProfile.sourceText === text)
            return hadith._arabicSimilarityProfile;
        var normalizedText = normalizedArabicSimilarityText(text);
        var profile = {
            sourceText: text,
            text: normalizedText,
            tokens: contentSimilarityTokens(normalizedText)
        };
        if (hadith) {
            Object.defineProperty(hadith, '_arabicSimilarityProfile', {
                configurable: true,
                enumerable: false,
                writable: true,
                value: profile
            });
        }
        return profile;
    }

function normalizedArabicSimilarityText(text: string) {
        if (!text)
            return '';
        text = Arabic.disemvowelArabic(text);
        text = Arabic.removeDelimeters(text);
        text = text.replace(/\s+/g, ' ').trim();
        return text;
    }

function contentSimilarityTokens(text: string) {
        text = normalizedArabicSimilarityText(text);
        if (!text)
            return [];
        return text.split(/\s+/g).filter(function (token) {
            return token.length > 1 && !ARABIC_SIMILARITY_STOP_WORDS.has(token);
        });
    }

function tokenSimilarityRating(sourceTokens: string[], targetTokens: string[]) {
        if (sourceTokens.length < MIN_ARABIC_CONTENT_TOKENS || targetTokens.length < MIN_ARABIC_CONTENT_TOKENS)
            return 0;
        var shorter = sourceTokens.length <= targetTokens.length ? sourceTokens : targetTokens;
        var longer = sourceTokens.length <= targetTokens.length ? targetTokens : sourceTokens;
        var overlap = multisetOverlap(shorter, longer);
        var containment = overlap / shorter.length;
        var dice = (2 * overlap) / (shorter.length + longer.length);
        var ordered = orderedTokenCoverage(shorter, longer);
        return (0.50 * dice) + (0.35 * containment) + (0.15 * ordered);
    }

function shingleSimilarityRating(sourceTokens: string[], targetTokens: string[], size: number) {
        if (sourceTokens.length < size || targetTokens.length < size)
            return 0;
        var shorter = sourceTokens.length <= targetTokens.length ? sourceTokens : targetTokens;
        var longer = sourceTokens.length <= targetTokens.length ? targetTokens : sourceTokens;
        var shorterShingles = tokenShingles(shorter, size);
        var longerShingles = tokenShingles(longer, size);
        if (shorterShingles.length < 1 || longerShingles.length < 1)
            return 0;
        var overlap = setOverlap(shorterShingles, longerShingles);
        var containment = overlap / shorterShingles.length;
        var dice = (2 * overlap) / (shorterShingles.length + longerShingles.length);
        return (0.75 * containment) + (0.25 * dice);
    }

function normalizedContainmentRating(sourceProfile: Profile, targetProfile: Profile) {
        var normalizedSource = sourceProfile.text;
        var normalizedTarget = targetProfile.text;
        if (!normalizedSource || !normalizedTarget)
            return 0;
        var shorter = normalizedSource.length <= normalizedTarget.length ? normalizedSource : normalizedTarget;
        var longer = normalizedSource.length <= normalizedTarget.length ? normalizedTarget : normalizedSource;
        if (Utils.wordCount(shorter) < 6 || shorter.length < 24)
            return 0;
        if (longer.includes(shorter))
            return 0.97;
        return 0;
    }

function multisetOverlap(tokens1: string[], tokens2: string[]) {
        var counts = new Map();
        for (var i = 0; i < tokens2.length; i++)
            counts.set(tokens2[i], (counts.get(tokens2[i]) || 0) + 1);
        var overlap = 0;
        for (i = 0; i < tokens1.length; i++) {
            var count = counts.get(tokens1[i]) || 0;
            if (count > 0) {
                overlap++;
                counts.set(tokens1[i], count - 1);
            }
        }
        return overlap;
    }

function setOverlap(values1: string[], values2: string[]) {
        var set2 = new Set(values2);
        var overlap = 0;
        for (var i = 0; i < values1.length; i++) {
            if (set2.has(values1[i]))
                overlap++;
        }
        return overlap;
    }

function orderedTokenCoverage(shorter: string[], longer: string[]) {
        var matched = 0;
        var longerIndex = 0;
        for (var i = 0; i < shorter.length; i++) {
            while (longerIndex < longer.length && longer[longerIndex] !== shorter[i])
                longerIndex++;
            if (longerIndex < longer.length) {
                matched++;
                longerIndex++;
            }
        }
        return matched / shorter.length;
    }

function tokenShingles(tokens: string[], size: number) {
        var shingles = [];
        for (var i = 0; i <= tokens.length - size; i++)
            shingles.push(tokens.slice(i, i + size).join(' '));
        return shingles;
    }

async function a_dbGetDisemvoweledHadiths(sql?: string) {
        if (!sql)
            sql = `SELECT id, bookId, num0, body, back_ref, lastmod FROM hadiths ORDER BY bookId, h1, num0`;
        var rows = await runtime.query<RowDataPacket & SimilarReport>(sql);
        rows = rows.map((row) => {
            return disemvoweledHadith(row);
        });
        return rows;
    }

function disemvoweledHadith<T extends SimilarReport>(hadith: T) {
        if (hadith.body)
            hadith.body = Arabic.disemvowelArabic(hadith.body);
        return hadith;
    }

export { findBestMatch, a_dbGetDisemvoweledHadiths };

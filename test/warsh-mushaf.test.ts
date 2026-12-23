import { strict as assert } from "node:assert";
import test from "node:test";
import { warshPage, warshSlots } from "../shared/warsh-mushaf.js";

test("Warsh joins, splits and omissions keep subsequent anchors in place", () => {
  assert.deepEqual(warshSlots("15:7", "لَّوْمَا تَاتِينَا", 3), ["لَّوْمَا", "", "تَاتِينَا"]);
  assert.deepEqual(warshSlots("72:16", "وَأَن لَّوِ اِ۪سْتَقَٰمُواْ", 2), ["وَأَن لَّوِ", "اِ۪سْتَقَٰمُواْ"]);
  const body = "اِ۬لذِينَ يَبْخَلُونَ وَيَامُرُونَ اَ۬لنَّاسَ بِالْبُخْلِۖ وَمَنْ يَّتَوَلَّ فَإِنَّ اَ۬للَّهَ اَ۬لْغَنِيُّ اُ۬لْحَمِيدُۖ";
  assert.deepEqual(warshSlots("57:24", body, 12)?.slice(-3), ["", "اَ۬لْغَنِيُّ", "اُ۬لْحَمِيدُۖ"]);
});

test("Warsh refuses an incomplete page or dropped content", () => {
  const refs = new Map([["1:4", [12,13,14]], ["1:5", [15,16,17,18]]]);
  assert.equal(warshPage(refs, {"1:4": "مَلِكِ يَوْمِ اِ۬لدِّينِۖ"}), undefined);
  assert.equal(warshSlots("1:4", "مَلِكِ يَوْمِ", 3), undefined);
  assert.equal(warshSlots("1:4", "مَلِكِ يَوْمِ اِ۬لدِّينِ ۖ", 3), undefined);
});

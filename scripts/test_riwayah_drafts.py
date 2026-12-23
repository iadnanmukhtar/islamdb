"""Run with python3 -B scripts/test_riwayah_drafts.py."""
import unittest
from riwayah_explanations import edition_spelling, reviewed_note, section_rules, contextual_rule, align_nasal_pair, connected_note
from riwayah_review import check_connected_forms, check_word_rule, decisions, unresolved
from riwayah_marks import anchored_forms, sad_reading, connected_marks, common_signs, second_hamzah, REPLACE_YA
from riwayah_drafts import idgham_without_ghunnah, assimilation, join_consonants, attribution, lexical, merge_marks

class DraftTests(unittest.TestCase):
    def test_combined_reading_rules(self):
        section = {"lines": ["ابن وردان عن أبي جعفر وَرويس عن يعقوب: قراءة", "باقي الرواة: أخرى"]}
        for strict in (False, True):
            self.assertEqual(set(attribution(section, strict=strict)[0]), {"ibn-wardan", "ruways"})
        with self.assertRaisesRegex(ValueError, "Initial letter"):
            check_word_rule("ibn-wardan", "3:13:15", "يَرَوْنَهُم", "يَرَوْنَهُمُۥ", "قرأ بتاء الخطاب.")
        with self.assertRaisesRegex(ValueError, "Missing case"):
            check_word_rule("ibn-jammaz", "17:69:12", "ٱلرِّيحِ", "ٱلرِّيَاح", "قرأ على الجمع.")
        with self.assertRaisesRegex(ValueError, "Quoted vowel"):
            check_word_rule("idris", "35:9:4", "ٱلرِّيَٰحَ", "ٱلرِّيحُ", "قرأ (الرِّيحَ).")
        check_word_rule("ibn-wardan", "3:13:15", "يَرَوْنَهُم", "تَرَوْنَهُمُۥ", "قرأ (تَرَوْنَهُمْ) بتاء الخطاب.")

    def test_connected_forms_check_both_sides_of_a_changed_boundary(self):
        after = {"42:30:5": ["فَبِمَا", "بِمَا"]}
        for form in ("مُّصِيبَةࣲ", "مُّصِيبَةٍۭ"):
            with self.assertRaisesRegex(ValueError, "iqlab"):
                check_connected_forms("hisham", [{"42:30:4": [form]}, after], {})
        check_connected_forms("hisham", [{"42:30:4": ["مُّصِيبَةࣲ", "مُّصِيبَةِۭ"]}, after], {})
        rules = {("idris", "35:9:4"): ["بلا ألف بعد الياء"]}
        with self.assertRaisesRegex(ValueError, "dagger alif"):
            check_connected_forms("idris", [{"35:9:4": ["ٱلرِّيَٰحَ"]}], rules)
        check_connected_forms("idris", [{"35:9:4": ["ٱلرِّيَٰحَ", "ٱلرِّيحَ"]}], rules)

    def test_reviewed_spellings_and_marks(self):
        self.assertTrue(edition_spelling("إِبْرَٰهِـۧمَ", "إِبْرَٰهِيمَ"))
        self.assertTrue(edition_spelling("وَٱعْلَمُوٓا۟", "وَاَعْلَمُوٓاْ"))
        self.assertFalse(edition_spelling("وَٱعْلَمُوٓا۟", "وَاَعْلَمُواْ"))
        self.assertFalse(edition_spelling("أَمْرُنَا", "امْرُنَا"))
        self.assertEqual(anchored_forms("warsh", "20:135:11", ["ٱهْتَدَىٰ", "ٱهْتَدَى"]),
                         ["ٱهْتَدَىٰ", "ٱهْتَدٜىٰ", "التقليل"])
        self.assertEqual(anchored_forms("susi", "13:43:15", ["ٱلْكِتَٰبِ", "ٱلْكِتَٰب"]), ["ٱلْكِتَٰبِ"])
        self.assertEqual(reviewed_note("susi", "2:142:19", ["إِلَىٰ", "اِٜلَىٰ"], ["يَشَآءُ"]),
                         "تسهيل الهمزة الثانية مع الكسر")
        self.assertIsNone(reviewed_note("warsh", "4:5:4", ["أَمْرُنَا", "امْرُنَا"], ["مِنْ"]))

    def test_explanation_scope(self):
        section = dict(label="الحالة العامة", lines=[
            "ابن وردان عن أبي جعفر وَابن كثير: قراءة", "باقي الرواة: أخرى"])
        self.assertEqual(set(section_rules(section)), {"ibn-wardan", "bazzi", "qunbul"})
        section["label"] = "عند الوقف"
        self.assertFalse(section_rules(section))
        section["label"] = "الحالة العامة"
        section["lines"].insert(0, "مجهول: قراءة")
        self.assertFalse(section_rules(section))

    def test_explanation_context(self):
        rule = ["أدغم الدال في الجيم."]
        self.assertEqual(contextual_rule("hisham", ["جَآءَ", "جَّآءَ"], ["قَدْ"], rule), rule)
        self.assertFalse(contextual_rule("hisham", ["جَآءَ", "جَّآءَ"], None, rule))
        self.assertFalse(contextual_rule("qalun", ["جَآءَ", "جَاءَ"], None, []))
        self.assertTrue(contextual_rule("qalun", ["يَٰٓأَيُّهَا", "يَٰأَيُّهَا"], None, []))
        self.assertFalse(contextual_rule("warsh", ["مَآ", "مَا"], None, []))

    def test_shared_assimilation(self):
        self.assertTrue(align_nasal_pair(["أَن", "أَنْ"], ["يُنَزَّلَ", "يُّنَزَّلَ"]))
        left = ["أَن", "اَ۬نْ", REPLACE_YA]
        right = ["يُنَزَّلَ", "يُّنْزَلَ"]
        self.assertTrue(align_nasal_pair(left, right))
        self.assertEqual(left, ["أَن", "اَ۬ن", REPLACE_YA])
        self.assertEqual(right, ["يُنَزَّلَ", "يُنْزَلَ"])
        self.assertFalse(connected_note("قرأ بصلة ميم الجمع وصلاً بخلف عنه.", "هُمْ"))
        self.assertFalse(connected_note("قرأ بالتقليل بخلف عنه وقفا.", "هُدࣰى"))

    def test_word_boundaries_and_overlapping_marks(self):
        self.assertEqual(anchored_forms("bazzi", "75:1:2", ["أُقْسِمُ", "اْقْسِمُ"]), ["أُقْسِمُ"])
        self.assertEqual(anchored_forms("bazzi", "10:16:9",
                         ["أَدْرَىٰكُم", "اْدْرَىٰكُمُۥ", "صلة ميم الجمع"])[1], "أَدْرَىٰكُمُۥ")
        self.assertEqual(anchored_forms("warsh", "37:11:12", ["لَّازِبِۭ", "لَّٰزِبِۢ"]), ["لَّازِبِۭ"])
        self.assertEqual(anchored_forms("qalun", "69:28:4", ["مَالِيَهْ͏ۜ", "مَالِيَهۜ"])[1], "مَالِيَه")

    def test_joined_hamzah(self):
        self.assertEqual(second_hamzah("67:17:6", "ٱلسَّمَآءِ", "أَن", [REPLACE_YA]),
                         ("اَ۬ن", REPLACE_YA))
        self.assertIsNone(second_hamzah("67:17:6", "مِنْ", "أَن", [REPLACE_YA]))
        self.assertIsNone(second_hamzah("67:17:6", "ٱلسَّمَآءِ", "اَ۬ن", [REPLACE_YA]))
        self.assertEqual(second_hamzah("80:22:4", "شَآءَ", "أَنشَرَهُۥ", [])[0], "ا۬نشَرَهُۥ")

    def test_shared_signs_preserve_other_changes(self):
        self.assertEqual(common_signs("59:1:2", "لِلَّهِ", "لِلهِ"), "لِلَّهِ")
        self.assertEqual(common_signs("6:96:4", "ٱلَّيْلَ", "ٱليْلِ"), "ٱلَّيْلِ")
        self.assertEqual(common_signs("70:11:8", "يَوْمِئِذِۭ", "يَوْمَئِذِۢ"), "يَوْمَئِذِۭ")

    def test_connected_marks(self):
        def marked(word, rule):
            return connected_marks("ruways", "36:19:4", [word, word, rule], {})
        self.assertEqual(marked("قِيلَ", "إشمام")[1], "ق۬يلَ")
        self.assertEqual(marked("أَئِن", "تسهيل الهمزة الثانية بلا إدخال")[1], "أَىٜن")
        self.assertEqual(marked("قِيلَ", "قرأ بتسهيل الهمزة الثانية وقفا."), ["قِيلَ"])
        self.assertEqual(marked("قِيلَ", "السكت · السكت")[2], "السكت")

    def test_review_requires_exact_rule_and_correct_neighbor(self):
        table = decisions()
        rule = "قرؤوا بفتح اللام، وتشديد القاف."
        issue = dict(page=164, ref="7:117:8", reading="ruways", rule=rule)
        words = {"7:117:8":["هِيَ"], "7:117:9":["تَلْقَفُ","تَلَقَّفُ"]}
        compiled = {"ruways":{164:words}}
        self.assertEqual(unresolved([issue], table, compiled), [])
        self.assertEqual(unresolved([issue,issue], table, compiled), [issue])
        changed = dict(issue,rule=rule+" اختلاف")
        self.assertEqual(unresolved([changed], table, compiled), [changed])
        words["7:117:9"].pop()
        self.assertEqual(unresolved([issue], table, compiled), [issue])

    def test_review_preserves_independent_vowel_and_joining_rule(self):
        table = decisions()
        issue = dict(page=264, ref="15:45:5", reading="duri-kisai", rule="قرؤوا بضم التنوين وصلا.")
        pair = ["وَعُيُونٍ","وَعِيُونٍ","ضم التنوين وصلاً"]
        compiled = {"duri-kisai":{264:{"15:45:5":pair}}}
        self.assertEqual(unresolved([issue],table,compiled), [])
        pair.pop()
        self.assertEqual(unresolved([issue],table,compiled), [issue])

    def test_idgham_without_ghunnah_checks_both_words(self):
        join = idgham_without_ghunnah
        self.assertEqual(join("مَن", "يَشَآءُ"), "يَّشَآءُ")
        self.assertEqual(join("عَلِيمࣱۚ", "وَمَن"), "وَّمَن")
        self.assertEqual(join("عِشَآءࣰ", "يَّبْكُونَ"), "يَّبْكُونَ")
        self.assertIsNone(join("يَشَآءُۗ", "وَمَا"))
        self.assertIsNone(join("مَن", "قَالَ"))

    def test_sin_keeps_the_rasm_and_is_local_to_the_reading(self):
        for slug in ("qunbul", "ruways"):
            self.assertEqual(sad_reading(slug, "2:142:20", "صِرَٰطࣲ"), ("صِۜرَٰطࣲ", "بالسين"))
        self.assertIsNone(sad_reading("rawh", "2:142:20", "صِرَٰطࣲ"))
        self.assertIsNone(sad_reading("warsh", "36:52:6", "مَرْقَدِنَاۜ"))
        self.assertEqual(sad_reading("shubah", "7:69:22", "بَصْۜطَةࣰۖ")[0], "بَصْطَةࣰۖ")

    def test_connected_form_precedes_a_conflicting_quotation(self):
        word = "فَكَأَيِّن"
        line = "قرأ (فكَآئِنْ) بهمزة محققة بعد الكاف، وبعدها ياء مكسورة مشددة، مع تسهيل الهمزة وقفا."
        self.assertEqual(lexical(word, line, "", [], "22:45:1"), word)

    def test_narrators_do_not_leak_to_their_teacher_or_namesake(self):
        explicit, default = attribution({"lines":[
            "خلف عن حمزة وَالدوري عن الكسائي: أ",
            "خلف العاشر: ب", "باقي الرواة: ج"]})
        self.assertEqual(explicit, {"khalaf-hamzah":"أ","duri-kisai":"أ","ishaq":"ب","idris":"ب"})
        self.assertEqual(default,"ج")

    def test_quoted_marks_preserve_missing_vowels(self):
        self.assertEqual(merge_marks("ٱلْبِرَّ","البرُّ"),"ٱلْبِرُّ")
        self.assertEqual(merge_marks("تُرْجَعُ","تَرْجِع"),"تَرْجِعُ")
        self.assertEqual(merge_marks("مَيْسَرَةࣲ","ميسَرة"),"مَيْسَرَةࣲ")

    def test_stopping_example_is_not_a_substitute(self):
        self.assertEqual(lexical("ٱلَّٰٓـِٔي","قرأ بالهمزة وحذف الياء، ولهم في الوقف عليه ما لهم في الوقف على نحو: (السماءِ) المكسورة.",
                                 "قرأ بإثبات الياء",[],"33:4:12"),"ٱلَّٰٓـِٔ")

    def test_assimilation_preserves_other_marks_and_requires_both_letters(self):
        pair = assimilation("أدغم الدال في الجيم.")
        self.assertEqual(join_consonants("وَقَدْ","جٜآءَ",pair),("وَقَد","جّٜآءَ"))
        for left, right in [("وَقَدْ","قَالَ"),("بَلْ","جَاءَ"),("قَدْۖ","جَاءَ"),("قَد","جَّاءَ")]:
            self.assertEqual(join_consonants(left,right,pair),(left,right))
        self.assertIsNone(assimilation("قرأ بإدغام الذال في التاء وقفا."))

    def test_omission_has_a_specific_anchor(self):
        self.assertEqual(lexical("هُوَ","قرأ بحذف كلمة (هو)","",[],"57:24:10"),"")
        self.assertIsNone(lexical("هُوَ","قرأ بحذف كلمة (هو)","",[],"2:1:1"))

if __name__ == "__main__":
    unittest.main()

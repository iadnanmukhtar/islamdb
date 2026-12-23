"""Run with python3 -B scripts/test_riwayah_drafts.py."""
import unittest
from riwayah_marks import sad_reading
from riwayah_drafts import idgham_without_ghunnah, assimilation, join_consonants, attribution, lexical, merge_marks

class DraftTests(unittest.TestCase):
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

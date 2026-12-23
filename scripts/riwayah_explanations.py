"""Enrich prepared pages after both text compilers, before import-riwayat.ts."""
import subprocess
import unicodedata
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from riwayah_marks import anchored_forms, second_hamzah, REPLACE_WAW, REPLACE_YA, CHECKED_SECOND
from riwayah_drafts import TEACHERS, attribution, normal

READINGS = tuple(s for pair in TEACHERS.values() for s in pair if s != "hafs")


def section_rules(section):
    if not section["label"].startswith(("الحالة العامة", "عند متابعة القراءة")):
        return {}
    explicit, default = attribution(section, strict=True)
    hafs = explicit.get("hafs", default)
    if not hafs:
        return {}
    result = {}
    for slug in READINGS:
        line = explicit.get(slug, default)
        if line and line != hafs and not line.startswith(("وقف", "يقف")):
            result[slug] = line
    return result


def rule_index(directory):
    rules = defaultdict(list)
    nasal = set()
    previous = {}
    last = None
    for page in range(3, 605):
        for word in json.loads((directory / f"{page}.json").read_text())["entries"]:
            ref = word["ref"]
            if last and last.split(":")[0] == ref.split(":")[0]:
                previous[ref] = last
            for section in word.get("rule", {}).get("sections", []):
                if section["label"].startswith("عند متابعة القراءة") and section["lines"] == [
                    "خلف عن حمزة: قرأ بالإدغام مع ترك الغنة.",
                    "باقي الرواة: قرؤوا بالإدغام مع الغنة.",
                ]:
                    nasal.add(ref)
                for slug, rule in section_rules(section).items():
                    key = slug, ref
                    if rule not in rules[key]:
                        rules[key].append(rule)
            last = ref
    return rules, previous, nasal


def align_nasal_pair(left, right):
    # The two editions mark assimilation on both sides of a word boundary.
    # Preserve independent changes such as the softened hamzah at 67:17.
    if len(left) < 2 or len(right) < 2:
        return False
    if not (left[0].endswith("ن") and left[1].endswith("نْ")
            and right[0].startswith(("ي", "و")) and right[1].startswith(right[0][0] + "ّ")
            and not normal(right[0]).startswith(right[0][0] + "ّ")):
        return False
    left[1] = left[1][:-1]
    right[1] = right[1].replace("ّ", "", 1)
    for row in (left, right):
        if len(row) == 2 and normal(row[0]) == normal(row[1]):
            row.pop()
    return True


def connected_note(rule, text):
    if rule in {"قرأ بالتقليل بخلف عنه وقفا.", "قرأ بالإمالة بلا خلاف عنه وقفا.",
                "قرأ بإمالة هاء التأنيث بخلف عنه وقفا.", "قرأ بإمالة هاء التأنيث وقفا."}:
        return False
    if "بصلة ميم الجمع" in rule and "بخلف" in rule:
        return "مُۥ" in text
    return True


def contextual_rule(slug, row, prior, prior_rules):
    base, text = map(normal, row)
    if prior:
        first = normal(prior[1] if len(prior) > 1 else prior[0])
        if text == base[:1] + "ّ" + base[1:]:
            if text.startswith("تّ") and any("بتشديد التاء" in n for n in prior_rules):
                return [n for n in prior_rules if "بتشديد التاء" in n]
            if "قرؤوا بترك السكت على الأصل." in prior_rules:
                return ["قرؤوا بترك السكت على الأصل."]
            return [n for n in prior_rules if "أدغم" in n or "بالإدغام" in n or "بإدغام" in n]
        if base.startswith(("أَ", "إِ", "أُ")) and text.startswith(("ٱ", "ࡳ")):
            return [n for n in prior_rules if "النقل" in n or "بنقل" in n]
        if base == text[:1] + "ّ" + text[1:] and first.endswith("مُۥ"):
            return [n for n in prior_rules if "بصلة ميم الجمع" in n]
        if base.startswith(("أَ", "إِ", "أُ")) and ("ٜ" in text[:3] or "۬" in text[:3]):
            return [n for n in prior_rules if "الثانية" in n and
                    any(k in n for k in ("تسهيل", "التسهيل", "إبدال الهمزة الثانية"))]
    # Only the short separated madd represented by these particular editions.
    # Preserve connected madd, initial letters and unrelated vowel changes.
    if slug in ("bazzi", "qunbul", "susi", "qalun"):
        def plain(v):
            v = v.replace("ـ", "").replace("واْ", "وا۟").replace("ٱ", "ا")
            return unicodedata.normalize("NFD", v)
        a, b = map(plain, row)
        short = re.sub(r"(?<=[ايوىٰۦۥ])ٓ(?=(?:ا۟)?[ۖ-ۛ۩]*$)", "", a)
        # Vocative yā and demonstrative hā can be joined in the rasm.
        short = re.sub(r"([يه]َٰ)ٓ(?=[او][َُِ]?ٔ)", r"\1", short)
        if a != b and short == b:
            return ["قصر المد المنفصل في هذا الوجه"]
    return []


def position_notes(slug, ref, text, prior):
    if ref == "74:30:3" and text == "عْشَرَ":
        return ["إسكان العين وصلاً ووقفا"]
    if ref == "76:16:2" and text == "مِّن" and prior and len(prior) > 1 and "ࣰ" in prior[1]:
        return ["إدغام تنوين قوارير في الميم عند الوصل"]
    if ref == "79:45:4" and text == "مَّن" and slug in TEACHERS["أبو جعفر"]:
        return ["إدغام تنوين منذر في الميم عند الوصل"]
    if ref == "14:28:1" and text.startswith("اَ۬"):
        return ["عند وصل الآيتين، " + REPLACE_WAW]
    if ref == "80:22:3" and text in ("شَا", "شَآ"):
        return ["إسقاط الهمزة الأولى عند الوصل" + (" مع المد" if "ٓ" in text else " مع القصر")]
    if ref in ("63:11:7", "80:22:4") and slug in ("warsh", "qunbul"):
        return ["إبدال الهمزة الثانية ألفاً" if slug == "warsh" else "تسهيل الهمزة الثانية"]
    if ref == "63:10:20" and text == "مِنَ":
        return ["ترك الإدغام لفتح نون الكلمة السابقة"]
    if ref == "60:10:28" and text == "مَا":
        return ["صلة ميم الجمع في الكلمة السابقة مع قصر المنفصل"]
    if ref == "88:26:4" and text == "حِسَابَهُمُۥ":
        return ["صلة ميم الجمع عند الوصل"]
    return []


def edition_spelling(base, text):
    """Compare only equivalent carriers in the unannotated Unicode imports."""
    def spelling(word):
        word = normal(word).replace("ـۧ", "ي").replace("ـَٔا", "آ").replace("أٓ", "آ")
        word = word.replace("ـِٕ", "ـِٔ").replace("ـ", "")
        return re.sub("اْ(?=[ۖ-ۛ۩]*$)", "ا۟", word)
    a, b = spelling(base), spelling(text)
    # Match a plain alif only at the corresponding waṣlah in Hafs.
    if "ٱ" in a:
        pattern = re.escape(a).replace("ٱ", "[اٱ]َ?")
        return bool(re.fullmatch(pattern, b))
    return a == b


def reviewed_note(slug, ref, row, prior):
    base, text = map(normal, row)
    first = normal(prior[1] if len(prior) > 1 else prior[0]).rstrip("ۖۗۘۙۚۛ۩") if prior else ""
    if ref in CHECKED_SECOND and any(mark in text[:3] for mark in "ٜ۬ࢇ"):
        return CHECKED_SECOND[ref]
    if ref == "11:87:17" and text.startswith(("اِٜ", "اِٜ")):
        return "تسهيل الهمزة الثانية مع الكسر"
    if ref in ("21:99:4", "26:4:7") and text.startswith(("اَ۬", "اَ۬", "ࢇَ")):
        return REPLACE_YA
    if ref in ("19:12:1", "20:135:11", "39:56:4") and slug in TEACHERS["أبو عمرو"] and (
            "ۭى" in text or "ٜى" in text):
        return "التقليل"
    if slug == "warsh" and ref in ("19:12:1", "39:56:4") and "ٜى" in text:
        return "التقليل"
    if ref == "55:56:5" and text == "يَطْمُثْهُنَّ":
        return "ضم الميم في هذا الوجه"
    if ref == "19:2:5" and text.endswith("آءَ"):
        return "مد زكرياء مع همزة مفتوحة"
    if ref == "53:50:4" and slug == "qalun" and "ؤْ" in text:
        return "نقل الحركة وإدغام التنوين في اللام مع همز الواو"
    if slug == "susi":
        if ref == "7:143:11" and text == "إِلَيْكۚ":
            return "إدغام الكاف في القاف عند الوصل"
        if ref == "4:94:17" and text.startswith("مُو"):
            return "إبدال الهمزة الساكنة واوا"
        if ref in ("20:40:2", "39:32:10", "46:29:2") and text[1:2] == "ّ":
            return "إدغام ذال إذ في الحرف التالي"
        if ref == "6:146:17" and text.startswith("ظّ"):
            return "إدغام تاء التأنيث في الظاء"
        if ref == "66:8:40" and text.startswith("لّ"):
            return "إدغام الراء في اللام عند الوصل"
    if ref == "32:20:17" and text == "ٱلنّٜارِ":
        return "الإمالة"
    if slug == "warsh" and prior and text.startswith("ا") and base[:2] in ("إِ", "أَ", "أُ"):
        # The selected Warsh text uses a bare alif for the substitution
        # face. Do not confuse identical adjacent hamzahs with naql.
        end = normal(prior[0]).rstrip("ۖۗۘۙۚۛ")
        if end.endswith("ء" + base[1]) and text[1:] == base[2:]:
            return "إبدال الهمزة الثانية حرف مد من جنس حركة الأولى عند الوصل"
    if ref in ("25:57:9", "33:24:8") and text in ("شَا", "شَآ"):
        return "إسقاط الهمزة الأولى عند الوصل" + (" مع المد" if text == "شَآ" else " مع القصر")
    if ref in ("9:36:7", "12:4:9") and text == "عْشَرَ":
        return "إسكان العين"
    if ref in ("28:61:13", "2:282:48") and text == "هْوَ":
        return "إسكان الهاء"
    if ref == "9:83:16" and text == "مَعِي":
        return "إسكان ياء الإضافة"
    if ref == "27:66:1" and text == "بَلْ":
        return "إسكان اللام قبل همزة القطع في الكلمة التالية"
    if ref == "19:7:1" and text.endswith("آءُ"):
        return "مد زكرياء مع الهمز"
    if ref == "2:189:16" and text == "وَلَٰكِنِ":
        return "تخفيف نون لكن وكسرها وصلا"
    if ref == "25:10:16" and text == "لَكَ" and first.endswith("لُ"):
        return "ترك الإدغام لرفع اللام في الكلمة السابقة"
    if ref == "12:56:9" and text.startswith("نَشَ"):
        return "بالنون بدل الياء"
    if ref == "30:52:6" and text == "يَسْمَعُ":
        return "بفتح الياء والميم ورفع الصم"
    if ref == "3:160:12" and text == "يَنصُرْكُم":
        return "إسكان الراء في هذا الوجه"
    if ref == "57:14:13" and text.endswith("نِي"):
        return "تخفيف الياء وإسكانها"
    if ref == "53:55:4" and text.startswith("تّ"):
        return "إدغام التاء في التاء وصلا"
    if ref == "27:40:16" and text.endswith("هُۥ"):
        return "صلة هاء الكناية"
    if ref == "28:32:21" and text.endswith("هِۦۚ"):
        return "قصر المد المنفصل في هذا الوجه"
    if slug == "duri-abu-amr" and text == "ٱلنّٜاسِ":
        return "الإمالة"
    if ref == "2:284:19" and text.startswith("لّ"):
        return "إدغام الراء في اللام عند الوصل"
    if ref == "26:56:3" and text == "حَذِرُونَ":
        return "حذف الألف بعد الحاء"
    if ref == "39:7:13":
        return {"يَرْضَهُۥ": "صلة هاء الكناية", "يَرْضَهْ": "إسكان هاء الكناية"}.get(text)
    if ref == "27:25:2" and text == "يَا ٱسْجُدُوا۟":
        return "ياء النداء ثم فعل الأمر اسجدوا"
    if ref == "40:26:14" and text == "وَأَن":
        return "الواو بدلا من أو في هذا الموضع"
    if ref in ("2:102:12", "2:177:10", "8:17:11", "10:44:8") and first.endswith("كِنِ") and text.endswith("ُ"):
        return "الرفع بعد تخفيف نون لكن"
    if "ئْ" in base and base.replace("ئْ", "ي") == text:
        return "إبدال الهمزة الساكنة ياء"
    if "أْ" in base and base.replace("أْ", "ا") == text:
        return "إبدال الهمزة الساكنة ألفا"
    if text == base + "ُۥ" and base.endswith("كُم"):
        return "صلة ميم الجمع عند الوصل"
    if ref in ("21:67:2", "46:17:5", "6:83:9", "12:76:27") and "ّ" in base[:2] and "ّ" not in text[:2]:
        return "ترك الإدغام لحذف تنوين الكلمة السابقة"
    if ref in ("11:42:15", "7:176:21") and "ّ" not in text[:2]:
        return "إظهار الباء عند الميم" if ref == "11:42:15" else "إظهار الثاء عند الذال"
    if ref in ("2:284:22", "21:112:2") and "ّ" in text[:2]:
        return "إدغام الباء في الميم" if ref == "2:284:22" else "إدغام اللام في الراء"
    if first.endswith("مُۥ") and base.startswith("مّ") and text.startswith(("مَ", "مِ", "مُ")):
        return "ترك الإدغام لصلة ميم الجمع في الكلمة السابقة"
    if slug == "susi" and prior and "الإدغام الكبير" in " ".join(prior[2:]) and text[1:2] == "ّ":
        return "الإدغام الكبير عند الوصل"
    if slug in ("qalun", "bazzi", "qunbul", "susi") and "ٓ" in base:
        short = base.replace("ٓ", "")
        if edition_spelling(short, text) and (base.startswith(("يَٰٓ", "وَيَٰٓ")) or
                re.search("[ايوىٰۦۥ]ٓ(?:ا۟)?[ۖ-ۛ۩]*$", base)):
            return "قصر المد المنفصل في هذا الوجه"


def enrich(directory):
    # Use the reader itself to exclude equivalent spellings. Adding a rule
    # to a suppressed pair would otherwise re-enable its highlight.
    output = subprocess.check_output(
        ["node", "--import", "tsx", "scripts/check-riwayah-pages.ts", "--missing-rules"],
        cwd=directory.parents[1], text=True)
    missing = set(output.splitlines())
    rules, previous, nasal = rule_index(directory)
    counts = Counter()
    for slug in READINGS:
        path = directory / f"{slug}.json"
        data = json.loads(path.read_text())
        rows = {r: row for words in data["pages"].values() for r, row in words.items()}
        pairs = 0
        if slug in ("qalun", "warsh"):
            for ref, prior in previous.items():
                if prior in nasal and align_nasal_pair(rows[prior], rows[ref]):
                    pairs += 1
        corrections = 0
        for ref, row in rows.items():
            prior = previous.get(ref)
            if slug in ("ibn-wardan", "ibn-jammaz", "ruways") and prior:
                change = second_hamzah(ref, rows[prior][0], row[1] if len(row)>1 else row[0],
                                       rules.get((slug, prior), []))
                if change:
                    text, rule = change
                    row[1:] = [text, " · ".join(dict.fromkeys([*row[2:], rule]))]
                    corrections += 1
            # A rounded zero excludes the pronounced alif. Only suppress
            # this spelling difference after checking the reading's rule.
            if (len(row) == 2 and row[0].endswith("أَنَا۠")
                    and normal(row[0]) == normal(row[1]) + "۠"
                    and not rules.get((slug, ref))):
                row.pop()
                corrections += 1
                continue
            corrected = anchored_forms(slug, ref, row)
            if corrected != row:
                row[:] = corrected
                corrections += 1
                if len(row) == 2 and normal(row[0]) == normal(row[1]):
                    row.pop()
            if len(row) != 2 or f"{slug} {ref}" not in missing:
                continue
            notes = [rule for rule in rules.get((slug, ref), [])
                     if connected_note(rule, row[1])]
            notes = position_notes(slug, ref, row[1], rows.get(prior)) or notes
            if not notes:
                notes = contextual_rule(slug, row, rows.get(prior), rules.get((slug, prior), []))
                if notes and ref.endswith(":1") and notes[0] in rules.get((slug, prior), []):
                    notes = ["عند وصل الآيتين، " + n for n in notes]
            if not notes:
                note = reviewed_note(slug, ref, row, rows.get(prior))
                if note:
                    notes = [note]
                elif slug in ("qalun", "warsh", "susi", "duri-abu-amr", "bazzi") and edition_spelling(*row):
                    row.pop()
                    corrections += 1
            if notes:
                row.append(" · ".join(notes))
                counts[slug] += 1
        counts["paired spellings"] += pairs
        counts["signs"] += corrections
        if counts[slug] or pairs or corrections:
            path.write_text(json.dumps(data, ensure_ascii=False))
    return counts


if __name__ == "__main__":
    counts = enrich(Path(__file__).resolve().parents[1] / "var/qiraat-review")
    print(sum(counts[s] for s in READINGS), "word explanations", counts)

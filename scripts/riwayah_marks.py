"""Rasm and reading signs shared by both Uthmani importers."""
import re

def sad_reading(slug, ref, base):
    # NQuran prints a small sīn over ṣād. U+06DC also marks sakt elsewhere.
    if slug in ("qunbul", "ruways") and re.search("صّ?ِرَٰط", base):
        return base.replace("ِرَٰط", "ِۜرَٰط"), "بالسين"
    if ref in ("2:245:14", "7:69:22"):
        if slug in ("qalun", "warsh", "shubah", "bazzi", "abu-al-harith",
                    "duri-kisai", "ibn-wardan", "ibn-jammaz", "rawh") or (
                    ref == "7:69:22" and slug == "ibn-dhakwan"):
            return base.replace("صۜ", "ص"), "بالصاد"
        return base, ""
    if ref in ("52:37:7", "88:22:3"):
        plain = base.replace("صۣ", "ص")
        if slug == "hisham" or (ref == "52:37:7" and slug == "qunbul"):
            return plain.replace("ص", "صۜ"), "بالسين"
        if slug in ("khallad", "khalaf-hamzah"):
            return plain, "قرأ بإشمام الصاد صوت الزاي."
        if ref == "52:37:7":
            return plain, "بالصاد"
    return None


# The displayed route follows the comparison edition when two faces are
# transmitted. Preserve unrelated changes on the same word.
OPEN_VOWEL = {
    "ibn-dhakwan": frozenset("""
        3:33:9 3:35:4 66:12:3 9:109:17 24:33:46 55:27:6 55:78:6
        10:16:9 69:3:2 74:27:2 77:14:2
    """.split()),
}


def connected_marks(slug, ref, row, positions):
    """Apply reviewed signs once, after lexical and cross-word changes."""
    if len(row) < 3:
        return row
    base, text, explanation = row
    notes = list(dict.fromkeys(explanation.split(" · ")))
    # At a stop these words can have a different sound. Keep the reading
    # notes available in Study without changing the continuous Mushaf text.
    notes = [n for n in notes if n != "قرأ بتسهيل الهمزة الثانية وقفا."]
    if "الإمالة" in notes:
        if (ref in OPEN_VOWEL.get(slug, ()) or ref in
                ("20:12:9", "9:32:7", "53:31:16", "20:7:7")):
            notes.remove("الإمالة")
            if text.replace("ٜ", "َ") == base:
                text = base
        elif ref == "19:1:1":
            notes.remove("الإمالة")
        else:
            stem = text.rstrip("ۖۗۘۙۚۛ۩")
            if stem in positions:
                text = positions[stem] + text[len(stem):]
    if "إمالة الراء" in notes and ref.endswith(":1:1") and text.rstrip("ۚ") in ("الٓر","الٓمٓر"):
        text = text.replace("ر", "رٜ")
    if ref == "19:1:1":
        if "إمالة الهاء والياء" in notes:
            text = text.replace("هي","هٜيٜ")
        elif "إمالة الياء" in notes:
            text = text.replace("هي","هيٜ")

    # Išmām of a kasrah is the high filled dot, unlike the sound of
    # ṣād approaching zāy. Do not change the latter's consonant.
    if "إشمام" in explanation and re.match(r"^(?:وَ)?[قغحسج]ِ", text):
        text = text.replace("ِ","۬",1)
    if "تسهيل الهمزة الثانية" in explanation and "وقفا" not in explanation:
        insertion = "ٰ" if "مع الإدخال" in explanation else ""
        if text.startswith("ءَأَ"):
            text = "ءَ" + insertion + "ا۬" + text[len("ءَأَ"):]
        elif text.startswith(("أَئِ","أَءِ")):
            text = re.sub("^أَ(?:ئ|ء)ِ", "أَ" + insertion + "ىٜ", text)
        elif text.startswith(("أَؤُ","أَءُ")):
            text = re.sub("^أَ(?:ؤ|ء)ُ", "أَ" + insertion + "ࢇ", text)
        elif slug in ("ibn-wardan","ibn-jammaz"):
            text = text.replace("رَءَيْ", "رَا۬يْ", 1)
    if notes:
        return [base,text," · ".join(notes)]
    return [base] if text == base else [base,text]


def common_signs(ref, base, text):
    """Retain the shared rasm for equivalent signs, including in changed words."""
    if base.startswith("ٱ"):
        text = re.sub("^ا[َُِ]۟", "ٱ", text)
    if base.startswith("وَّٱ"):
        text = re.sub("^وَّاَ?", "وَّٱ", text)
    if "ِۭ" in base and "ِۢ" in text:
        text = text.replace("ِۢ", "ِۭ")
    if "لَّهِ" in base:
        text = re.sub("(?<=ِ)لهِ", "لَّهِ", text)
    if "لَّيْل" in base:
        text = re.sub("[اٱ]ليْل", "ٱلَّيْل", text)
    if "أُو۟" in base.replace("أ", "أ"):
        text = text.replace("أُوْ", "أُو۟")
    if "وا۟" in base or "وْا۟" in base:
        text = re.sub(r"و(ْ?)اْ(?=[ۖ-ۛ۩]*$)", r"و\1ا۟", text)
    if base.startswith("لَبِٱ") and text.startswith("لَبِا"):
        text = base[:5] + text[5:]
    if ref in ("9:47:8", "27:21:5", "59:13:1") and "أَاْ" in text:
        # The silent alif is part of the common rasm at 27:21 only
        # among the three positions in these imports.
        text = text.replace("أَاْ", "أَا۟" if "أَا۟" in base else "أَ")
    return text


EASE_SECOND = "قرأ بتحقيق الهمزة الأولى وتسهيل الهمزة الثانية."
REPLACE_WAW = "قرأ بتحقيق الهمزة الأولى وإبدال الهمزة الثانية واوا مفتوحة."
REPLACE_YA = "قرأ بتحقيق الهمزة الأولى، وإبدال الهمزة الثانية ياء مفتوحة."


# The ayah index sometimes describes the first word only. These are
# the second words independently checked in the NQuran comparison scans.
CHECKED_SECOND = {
    **dict.fromkeys("9:28:24 12:24:16 25:57:10 33:24:9 80:22:4".split(), EASE_SECOND),
    **dict.fromkeys("7:100:12 7:155:34 14:28:1".split(), REPLACE_WAW),
    "7:28:17": REPLACE_YA,
    **dict.fromkeys("""
        2:142:19 2:213:47 3:13:24 10:25:9 12:100:43 22:5:32 24:45:26
        24:46:9 35:1:19 42:27:14 42:49:11
    """.split(), "تسهيل الهمزة الثانية مع الكسر"),
}


def second_hamzah(ref, previous, text, rules):
    """NQuran marks the second hamzah on the following word."""
    end = previous.rstrip("ۖۗۘۙۚۛ")[-2:]
    if end not in ("ءَ", "ءُ", "ءِ"):
        return None
    fallback = CHECKED_SECOND.get(ref)
    for rule in ([fallback] if fallback else rules):
        if rule == EASE_SECOND:
            forms = {"أَ": "ا۬", "إِ": "اٜ", "أُ": "ا۬", "ءَا": "ࢇا"}
        elif (end, rule) in (("ءُ", REPLACE_WAW), ("ءِ", REPLACE_YA)):
            forms = {"أَ": "اَ۬", "ءَا": "ࢇَا"}
        elif end == "ءُ" and rule == "تسهيل الهمزة الثانية مع الكسر":
            forms = {"إِ": "اِٜ"}
        else:
            continue
        for prefix, sign in forms.items():
            if text.startswith(prefix):
                if ref.endswith(":1"):
                    rule = "عند وصل الآيتين، " + rule
                return sign + text[len(prefix):], rule
    return None


def anchored_forms(slug, ref, row):
    """Keep word boundaries and signs separate from edition typography."""
    if len(row) < 2:
        return row
    base, text, *notes = row
    text = common_signs(ref, base, text)
    # NQuran retains the final kasrah before the next surah. Warsh
    # marks the last word of Ta Ha with the edition's filled low dot.
    if not notes and slug == "susi" and (ref, text) in (
            ("13:43:15", "ٱلْكِتَٰب"), ("14:52:13", "ٱلْأَلْبَٰب")):
        return [base]
    if not notes and slug == "warsh" and ref == "20:135:11" and text == "ٱهْتَدَى":
        return [base, "ٱهْتَدٜىٰ", "التقليل"]
    if slug in ("qalun", "warsh") and not notes:
        if "َّٰ" in base + text and base.replace("َّٰ", "َّا") == re.sub(
                "اࣰ$", "ࣰا", text.replace("َّٰ", "َّا")):
            return [base]
        if "ـِٕ" in text and base == text.replace("ـِٕ", "ـِٔ").replace("الْ", "ٱلْ"):
            return [base]
        if ref == "89:23:1" and text == "وَجِيٓءَ":
            return [base]
    if ref == "68:1:1" and text in ("نُٓۚ", "نُّٓۚ"):
        # Both comparison scans have an unvowelled isolated nūn.
        return [base]
    if ref == "72:16:1" and text == "وَأَن لَّوِ":
        return [base]
    if ref in ("73:20:21", "73:20:22") and slug in ("susi", "duri-abu-amr"):
        if (ref, text) in (("73:20:21", "أَلَّن"), ("73:20:22", "")):
            return [base]
    if slug in ("bazzi", "qunbul"):
        # The consonantal alif is silent. Keep the hamzah on its own word.
        if ref == "75:1:1" and text in ("لَأُ", "لَاْ"):
            text = "لَا۟"
        if ref == "10:16:8" and text in ("وَلَأَ", "وَلَا"):
            text = "وَلَا۟"
        if ref == "75:1:2" and text == "اْقْسِمُ":
            return [base]
        if ref == "10:16:9" and text == "اْدْرَىٰكُمُۥ":
            text = "أَدْرَىٰكُمُۥ"
    if ref in ("69:28:4", "69:29:1") and slug in ("qalun", "warsh", "susi", "duri-abu-amr"):
        # Joining the two hāʾs excludes a simultaneous sakt.
        if text in ("مَالِيَهۜ", "هَّلَكَ"):
            return [base, text.removesuffix("ۜ"), "إدغام الهاء في الهاء عند وصل الآيتين"]
    return [base, text, *notes]

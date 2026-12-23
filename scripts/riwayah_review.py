"""Replay exact source decisions after all interacting word rules have run."""
import csv
import re
from collections import Counter
from pathlib import Path

from riwayah_drafts import key, normal


def decisions(path=Path(__file__).with_name("riwayah-reviewed-rules.tsv")):
    table = {}
    with path.open(encoding="utf-8") as source:
        for row in csv.DictReader(source, delimiter="\t"):
            for slug in row["readings"].split(","):
                key = (slug, row["reference"], row["rule"])
                table.setdefault(key, []).append(row)
    return table


def matches(row, words):
    def displayed(ref):
        word = words.get(ref, [])
        return word[min(1, len(word)-1)] if word else None

    ref = row["reference"]
    if displayed(ref) != row["expected"] or words[ref][0] != row["source"]:
        return False
    if row["target"] and displayed(row["target"]) != row["target_form"]:
        return False
    required = {"tasheel":"تسهيل الهمزة الثانية", "joining-vowel":"ضم التنوين"}
    note = required.get(row["decision"])
    return not note or any(note in value for value in words[ref][2:])


def unresolved(issues, table, readings):
    # Preserve duplicate rule occurrences and never hide an unseen instruction
    # just because the same narrator and word were reviewed for another rule.
    seen = Counter()
    remaining = []
    for issue in issues:
        key = issue["reading"], issue["ref"], issue["rule"]
        rows = table.get(key, [])
        index = seen[key]
        seen[key] += 1
        if index >= len(rows) or not matches(rows[index], readings[key[0]][issue["page"]]):
            remaining.append(issue)
    return remaining

def check_connected_forms(slug, pages, indexed_rules):
    """Check final forms across page boundaries, independently of highlights."""
    previous = None
    for words in pages:
        for ref, row in words.items():
            text = row[1] if len(row) > 1 else row[0]
            if previous and text.startswith("ب"):
                prior, form = previous
                # Tanwin before ba uses a single case vowel and the small mim.
                if re.search(r"[ًࣰٌࣱٍࣲ][ۭۢ]?[اى]?[ۖ-ۛ]*$", form):
                    raise ValueError(("Missing or doubled iqlab", slug, prior, form))
            previous = ref, text
            for rule in indexed_rules.get((slug, ref), ()):
                check_word_rule(slug, ref, row[0], text, rule)


def check_word_rule(slug, ref, base, text, rule):
    """Validate the final form after pronunciation and spelling rules interact."""
    if "ٰ" in text and re.search("بلا ألف|بحذف الألف|من غير ألف|دون ألف", rule):
        raise ValueError(("Check retained dagger alif", slug, ref, text, rule))

    # Some transmissions allow both forms. Only enforce a unique initial.
    onset = re.search(r"ب(?:ال)?([تي])اء (?:الخطاب|الغيب|التأنيث|التذكير)", rule)
    initial = re.sub("^[وف]َ", "", text)[:1]
    if onset and "بخلف" not in rule and initial in ("ت", "ي", "ن") and initial != onset[1]:
        raise ValueError(("Initial letter", slug, ref, text, rule))

    # A quotation can name an inflected noun without giving the final vowel.
    if "على الجمع" in rule and re.search("[َُِ][ۖ-ۛ]*$", base) and re.search("[ء-غف-نه][ۖ-ۛ]*$", text):
        raise ValueError(("Missing case", slug, ref, text, rule))

    for quote in re.findall(r"\(([^()]+)\)", rule):
        if len(key(quote)) < 2 or key(text) != key(quote):
            continue
        actual, expected = vowel_slots(text), vowel_slots(quote)
        if len(actual) != len(expected):
            continue
        for index, (a, b) in enumerate(zip(actual, expected)):
            if not a or not b or a == b:
                continue
            if index == len(actual) - 1 and text.endswith("مُۥ") and b == "ْ":
                continue  # connected plural mim
            raise ValueError(("Quoted vowel", slug, ref, text, quote))


def vowel_slots(text):
    text = normal(text).translate(str.maketrans("ًࣰٌࣱٍࣲ", "ََُُِِ"))
    return [mark[0] if (mark := re.search("[َُِْ]", part)) else ""
            for part in re.findall("[ء-غف-يٱ][^ء-غف-يٱ]*", text)]

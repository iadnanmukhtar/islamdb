"""Compile the reviewed Islamweb sections using local word anchors, offline.
Run after index-qiraat-variations.ts and build-riwayah-fonts.py.
The middle pages use the separate draft compiler and review report.
"""
from riwayah_review import decisions, unresolved
from riwayah_marks import common_signs, connected_marks, sad_reading
from riwayah_drafts import prepare, DRAFT, join_consonants, idgham_without_ghunnah
import json
import re
import shlex
import unicodedata
from pathlib import Path
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[1]
review = root / "var/qiraat-review"
groups = {
    "amir": ["hisham", "ibn-dhakwan"], "hamzah": ["khalaf-hamzah", "khallad"],
    "kisai": ["abu-al-harith", "duri-kisai"], "jafar": ["ibn-wardan", "ibn-jammaz"],
    "yaqub": ["ruways", "rawh"], "khalaf": ["ishaq", "idris"],
}
slugs = [slug for pair in groups.values() for slug in pair]
groups["all"] = slugs
glyphs = TTFont(root / "client/public/static/fonts/riwayah.otf").getBestCmap()
entries = {}
pages = {}
for page in range(3,605):
    sheet = json.loads((review / f"{page}.json").read_text())
    pages[page] = [w["ref"] for w in sheet["entries"]]
    for w in sheet["entries"]:
        if w["ref"] in entries: raise ValueError(w["ref"])
        entries[w["ref"]] = w["text"]

def manifest(name):
    for line in (root / f"scripts/riwayah-{name}.txt").read_text().splitlines():
        if line and not line.startswith("#"): yield shlex.split(line)

def expand(names):
    for name in names.split(","):
        if name not in groups and name not in slugs: raise ValueError(name)
        yield from groups.get(name,[name])

def skeleton(word):
    return re.sub("[^ء-غف-يٱ]", "", unicodedata.normalize("NFC",word))

positions = dict(manifest("imala"))
assert all(value.replace("ٜ","َ")==word for word,value in positions.items())
checked = {(slug,r) for refs,_,_,readers,*_ in manifest("readings")
           for slug in expand(readers) for r in refs.split(",")}
drafts, derived, issues = prepare(review, glyphs, checked)

def rule_sets(slug):
    for kind,readers,*refs in manifest("rules"):
        if slug in expand(readers):
            yield kind,refs
    for kind in ("silah","qasr","imala","ikhfa","idgham","sakt"):
        yield kind,sorted(derived[kind,slug])

def compile_reading(slug):
    result = {r:[word] for r,word in entries.items()}
    def put(r, value, rule=""):
        row = result[r]
        old = row[2] if len(row)>2 else ""
        label = " · ".join(filter(None,[old,rule]))
        result[r] = [row[0], value, label] if label else [row[0], value]
    def current(r):
        return result[r][1] if len(result[r])>1 else entries[r]
    for refs,source,form,readers,*note in manifest("readings"):
        if slug not in expand(readers): continue
        for r in refs.split(","):
            base = entries[r]
            if skeleton(base)!=skeleton(source) or len(result[r])!=1:
                raise ValueError((slug,r,source,base))
            if not form and r != "40:26:13": raise ValueError((r,"unexpected omission"))
            end = re.search("[ۖ-ۛ]*$",base)[0]
            put(r,base if form=="-" else form+end," ".join(note))
    for r,form in drafts[slug].items():
        if len(result[r]) > 1: continue  # A checked form takes precedence over inference.
        put(r,form+re.search("[ۖ-ۛ۩]*$",entries[r])[0] if form else "")
    for r in entries:
        printed = sad_reading(slug, r, entries[r])
        if printed:
            value, rule = printed
            result[r] = [entries[r]]
            if value != entries[r] or rule: put(r, value, rule)
    for r,label in sorted(derived["note",slug]):
        if r == "52:37:7" and slug in groups["hamzah"]:
            result[r] = result[r][:2]  # keep the more specific indexed ishmām below
        # Use the same baseline facilitation mark as the reviewed opening
        # pages, preserving the case vowel and any existing rule text.
        value = current(r)
        if slug in groups["jafar"] and "بتسهيل الهمزة" in label:
            value = value.replace("سْرَٰٓءِيل", "سْرَٰٓࢇِيل")
        put(r,value,label)
    for kind,refs in rule_sets(slug):
        for r in refs:
            value = current(r)
            chapter,verse,pos = map(int,r.split(":"))
            following = f"{chapter}:{verse}:{pos+1}"
            if following not in entries:
                following = f"{chapter}:{verse+1}:1"
            if kind=="silah":
                if not re.search("مْ?[ۖ-ۛ]*$",value): raise ValueError((r,value))
                put(r,re.sub("مْ?(?=[ۖ-ۛ]*$)","مُۥ",value),"صلة ميم الجمع")
                if following in entries and current(following).startswith("مّ"):
                    put(following,current(following).replace("مّ","م",1))
            elif kind=="ha":
                if "عَلَيْهِم" not in value: raise ValueError(r)
                put(r,value.replace("عَلَيْهِم","عَلَيْهُم"),"ضم الهاء")
            elif kind=="ibdal":
                changed = re.sub("([أئؤ])ْ",lambda m:{"أ":"ا","ئ":"ي","ؤ":"و"}[m[1]],
                                 unicodedata.normalize("NFC",value))
                if changed == unicodedata.normalize("NFC",value): raise ValueError((r,value))
                put(r,changed,"إبدال الهمزة")
            elif kind=="qasr":
                changed = re.sub("ٓ(?=[ۖ-ۚ۟]*$)","",value)
                if changed!=value: put(r,changed,"قصر المنفصل")
            elif kind in ("ikhfa","idgham"):
                rule = "الإخفاء عند الغين والخاء" if kind=="ikhfa" else "الإدغام بلا غنة"
                if following not in entries: continue
                right = current(following)
                if kind == "idgham":
                    right = idgham_without_ghunnah(value, right)
                    if right is None: continue
                put(r,value,rule)
                put(following,right,rule)
            elif kind=="imala":
                # The index sometimes matches past شاء inside present verbs
                # or الفحشاء. Neither takes this imala. Keep independent rules.
                if re.match(r"^(?:[ينتأ]شآء|[وب]?ٱلفحشآء)", skeleton(entries[r])):
                    continue
                # Use the same low dot as the full Digital Khatt editions.
                # Other contexts retain an explicit rule without guessing a position.
                if slug == "duri-kisai" and r in derived["imala",slug] and "لنَّارِ" in value:
                    value = value.replace("لنَّارِ", "لنّٜارِ")
                elif "َى" in value:
                    value = value.replace("َى","ٜى",1)
                elif "َآءَ" in value:
                    value = value.replace("َآءَ","ٜآءَ",1)
                elif "َٰفِرِينَ" in value or "َٰرِهِم" in value:
                    value = re.sub("َٰ(?=فِرِينَ|رِهِم)", "ٰٜ", value)
                put(r,value,"الإمالة")
            elif kind=="sakt":
                put(r,value,"السكت")
            else: raise ValueError(kind)
    for r,pair in sorted(derived["join",slug]):
        prefix, index = r.rsplit(":",1)
        following = f"{prefix}:{int(index)+1}"
        if following not in entries: continue
        left, right = current(r), current(following)
        joined = join_consonants(left,right,pair)
        if joined != (left,right):
            put(r,joined[0])
            put(following,joined[1])
    for r in ("2:181:5","8:6:6","13:37:10"):
        assert entries[r].startswith("مَا ")
        put(r,current(r).removeprefix("مَا "))
    for r,row in result.items():
        if len(row)==1: continue
        result[r] = row = connected_marks(slug, r, row, positions)
        if len(row)==1: continue
        row[1] = common_signs(r, row[0], row[1])
        unsupported = [hex(ord(ch)) for ch in row[1] if ord(ch) not in glyphs]
        if unsupported: raise ValueError((r,row,unsupported))
    return {page:{r:result[r] for r in refs} for page,refs in pages.items()}

compiled = {}
for slug in slugs:
    data = compiled[slug] = compile_reading(slug)
    (review / f"{slug}.json").write_text(json.dumps(dict(version="2026-12-22",slug=slug,pages=data,draftPages=list(DRAFT)),
                                                    ensure_ascii=False))
    print(slug,len(data),sum(len(row)>1 for page in data.values() for row in page.values()))

pending = unresolved(issues, decisions(), compiled)
(review/"draft-review.json").write_text(json.dumps(pending, ensure_ascii=False, indent=1))
print("Unresolved source rules", len(pending))

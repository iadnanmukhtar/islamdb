"""Build the local import after index-qiraat-variations.ts. Requires fontTools.
Download https://quranpedia.net/dumps/mushafs-{1,4,5,6,7,8,9,10}.json.gz
into a directory and pass that directory as the only argument.
"""
from riwayah_marks import sad_reading
import collections
import gzip
import json
import re
import sys
from pathlib import Path
from fontTools.ttLib import TTFont

directory = Path(sys.argv[1])
review = Path("var/qiraat-review")
glyphs = TTFont(Path(__file__).resolve().parents[1] / "client/public/static/fonts/riwayah.otf").getBestCmap()
editions = {1:"hafs", 9:"shubah", 5:"bazzi", 8:"qunbul", 6:"duri-abu-amr", 10:"susi", 7:"qalun", 4:"warsh"}
names = {1:"حفص", 9:"شعبة", 5:"البزي", 8:"قنبل", 6:"الدوري", 10:"السوسي", 7:"قالون", 4:"ورش"}
anchors = collections.defaultdict(list)
for page in range(1, 605):
    for item in json.loads((review / f"{page}.json").read_text())["entries"]:
        anchors[int(item["ref"].split(":")[0])].append((page, item["ref"], item["text"]))

def skeleton(word):
    word = re.sub("[ٱࡰ-ࡹ]", "ا", word).replace("ے", "ي")
    return re.sub("[^ء-غف-ي]", "", word).translate(str.maketrans("أإآؤئى", "اااويي"))

def align(edition, surah, source):
    # Offsets are zero-based in each source surah, independent of verse divisions.
    # Require the expected spelling at each exceptional boundary before moving it.
    words = source.copy()
    def replace(offset, expected, replacement):
        old = words[offset:offset+len(expected)]
        if [skeleton(w) for w in old] != expected:
            raise ValueError((edition, surah, offset, old, expected))
        words[offset:offset+len(old)] = replacement(old)
    def join(offset, a, b):
        replace(offset,[a,b],lambda w:[" ".join(w)])
    if surah == 15:
        replace(43,["لوما"],lambda w:[w[0][:5],w[0][5:]])
    if surah == 37:
        if edition == 8:
            join(83,"او","ءاباونا")
        join(637,"ءال" if edition in (4,7) else "ال","ياسين")
    if edition in (5,8) and surah == 9:
        join(1902,"من","تحتها")
    if edition == 8:
        if surah == 7: join(1590,"او","امن")
        if surah == 27: replace(237,["مالي"],lambda w:[w[0][:3],w[0][3:]])
        if surah == 41:
            for start, left, right in [(674,"ما","منا"),(737,"ونا","بجانبه")]:
                offset = next(k for k in range(start,min(start+12,len(words))) if skeleton(words[k]) == left+right)
                replace(offset,[left+right],lambda w:[w[0][:w[0].index(right[0],3)],w[0][w[0].index(right[0],3):]])
        if surah == 97: replace(0,["بسم","الله","الرحمن","الرحيم"],lambda w:[])
    if edition in (4,5,6,7,8,10) and surah == 40:
        replace(352,["وان"],lambda w:["",w[0]])
    if edition in (4,7) and surah == 57:
        replace(447,["الغني"],lambda w:["",w[0]])
    if edition in (4,6,7,10) and surah == 72:
        join(151,"وان","لو")
    if edition in (6,10) and surah == 73:
        replace(141,["الن"],lambda w:[w[0],""])
    if len(words) != len(anchors[surah]):
        raise ValueError((edition,surah,len(words),len(anchors[surah])))
    return words

# Preserve the site's pause signs. Convert parallel tanwin, sukun and wasla
# encodings to the common Uthmani font. Reject unknown signs page by page.
def normalize(word):
    word = re.sub("[ۖ-۞ۤ۩࣌\u200f\u200d]", "", word)
    word = word.translate(str.maketrans("ٖۡٗٞے", "ࣰࣱࣲْي"))
    word = re.sub("[ࡰࡱࡲࡴࡵ][ٜ۬࢈]?", "ٱ", word)
    word = re.sub("ا[َُِ][۪۬]", "ٱ", word)
    # In these sources the lower round dot is encoded with either 06EA
    # or 065C. The reader restores outlined taqlil by reading and rule.
    word = word.replace("۪", "ٜ").replace("ࡹ", "اٜ").replace("ࡶ", "ا۬")
    word = word.replace("أَٮٜنَّكُمُۥ", "أَىٜنَّكُمُۥ")
    word = re.sub("(?<!ـ)(?<!ـِٕ)ۑ", "ـۧ", word)
    # Digital Khatt uses a dotless alif maqsurah beneath the dagger alif,
    # including medial forms such as ذِكْرَىٰهَا. Preserve the vowel and madd.
    word = re.sub(r"(?<=[َٜۭ])يٰ", "ىٰ", word)
    return word.replace("ۑ", "ۧ").replace("ࣉ", "ۦ")

# The two Nāfiʿ sources leave the doubled lām bare in these relative
# pronouns. Restore Uthmani marks without copying the conjunction (9:107).
def relative_pronoun(word):
    return re.sub(r"[اٱ]?ل(?=(?:ذِي(?:نَ)?|تِي|ذَيْنِ)ٓ?$)",
                  lambda m: m[0].replace("ا", "ٱ") + "َّ", word)

def read(edition):
    with gzip.open(directory / f"mushafs-{edition}.json.gz") as stream:
        blob = json.load(stream)
    data = blob["data"]
    if data["id"] != edition or data["name"] != "مصحف "+names[edition] or blob["license"]["source"] != "https://quranpedia.net":
        raise ValueError(edition)
    result = {}
    for s in data["surahs"]:
        n = s["id"]
        if n < 2: continue
        source = [w for v in s["ayahs"] for w in v["text"].split() if skeleton(w)]
        result[n] = align(edition,n,source)
    if set(result) != set(range(2,115)): raise ValueError(edition)
    return blob["license"]["version"], result

version, hafs = read(1)
for edition, slug in editions.items():
    if edition == 1: continue
    stamp, text = read(edition)
    if stamp != version: raise ValueError(stamp)
    pages = collections.defaultdict(dict)
    errors = collections.defaultdict(list)
    for n in text:
        for (page,ref,base), original, word in zip(anchors[n],hafs[n],text[n],strict=True):
            a,b = normalize(original),normalize(word)
            # The printed small ظ above ض is a reading instruction, not
            # two consecutive consonants. Retain al-Susi's initial shadda.
            if ref == "81:24:5" and edition in (5, 8, 6, 10):
                b = b.replace("ضظ", "ظ")
            if edition in (4, 7) and re.search("لَّ(?:ذِي|تِي|ذَيْنِ)", a):
                b = relative_pronoun(b)
            pages[page][ref] = [base]
            # Three joined corpus entries repeat the preceding independent ما.
            # The same anchor on 2:72 uses a combining hamza in Digital Khatt.
            comparable = base
            if ref in ("2:181:5", "8:6:6", "13:37:10"):
                comparable = base.removeprefix("مَا ")
            if ref == "2:72:4":
                comparable = base.replace("\u034fٔ", "ء")
            if skeleton(original) != skeleton(comparable):
                errors[page].append([ref,base,original,"anchor"])
            # The base text carries the Hafs sakt at Marqadina. It is
            # absent in these seven readings, even when the source words agree.
            printed = sad_reading(slug, ref, base)
            if printed:
                value, rule = printed
                if value != base or rule: pages[page][ref].extend([value, rule])
                continue
            if ref == "36:52:6":
                assert "ۜ" in base
                pages[page][ref].append(base.replace("ۜ",""))
                continue
            if a == b:
                if comparable != base and ref != "2:72:4": pages[page][ref].append(comparable)
                continue
            if b and not set(skeleton(original)).intersection(skeleton(word)):
                errors[page].append([ref,original,word,"alignment"])
            if any(ord(ch) not in glyphs for ch in b):
                errors[page].append([ref,original,word,"glyph"])
            signs = "".join(re.findall("[ۖ-۞۩]",base))
            # Do not reattach a Hafs sakt to a connected reading. The same
            # code point also marks sin above sad, so never strip it globally.
            if ref in ("18:1:11","75:27:2","83:14:2"):
                signs = signs.replace("ۜ","")
            pages[page][ref].append(b+signs if b else "")
    valid = {p:v for p,v in pages.items() if p not in errors}
    print(slug,len(valid),collections.Counter(x[-1] for v in errors.values() for x in v),[x for v in errors.values() for x in v][:2])
    (review / (slug+".json")).write_text(json.dumps(dict(version=version,edition=edition,pages=valid,errors=errors),ensure_ascii=False))

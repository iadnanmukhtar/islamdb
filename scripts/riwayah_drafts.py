"""Offline draft layer for the twelve readings without complete Unicode editions.

Apply word rules only at their indexed position. Resolve named narrators and
the remainder of each rule independently. Keep ambiguous items in the review
report. Never assign a new form from a fuzzy search or an unmatched quote.
"""
from collections import Counter, defaultdict
import json
import re
import unicodedata

TEACHERS = {
    "نافع": ("qalun", "warsh"), "ابن كثير": ("bazzi", "qunbul"),
    "أبو عمرو": ("duri-abu-amr", "susi"), "ابن عامر": ("hisham", "ibn-dhakwan"),
    "عاصم": ("shubah", "hafs"), "حمزة": ("khalaf-hamzah", "khallad"),
    "الكسائي": ("abu-al-harith", "duri-kisai"), "أبو جعفر": ("ibn-wardan", "ibn-jammaz"),
    "يعقوب": ("ruways", "rawh"), "خلف العاشر": ("ishaq", "idris"),
}
NAMES = [
    ("قالون عن نافع","ورش عن نافع"), ("البزي عن ابن كثير","قنبل عن ابن كثير"),
    ("الدوري عن أبي عمرو","السوسي عن أبي عمرو"), ("هشام عن ابن عامر","ابن ذكوان عن ابن عامر"),
    ("شعبة عن عاصم","حفص عن عاصم"), ("خلف عن حمزة","خلاد عن حمزة"),
    ("أبو الحارث عن الكسائي","الدوري عن الكسائي"), ("ابن وردان عن أبي جعفر","ابن جماز عن أبي جعفر"),
    ("رويس عن يعقوب","روح عن يعقوب"), ("إسحاق عن خلف العاشر","إدريس عن خلف العاشر"),
]
LOOKUP = dict(TEACHERS)
for pair, names in zip(TEACHERS.values(), NAMES, strict=True):
    for name, slug in zip(names, pair):
        LOOKUP[name] = (slug,)
        if name.split()[0] in ("حفص","شعبة","ورش","قالون"):
            LOOKUP[name.split()[0]] = (slug,)
DONORS = ("shubah","bazzi","qunbul","duri-abu-amr","qalun","susi","warsh")
DRAFT = range(22,582)

def normal(word):
    return unicodedata.normalize("NFC",word).replace("َّ","َّ").replace("ِّ","ِّ").replace("ُّ","ُّ")

def key(word):
    return re.sub("[^ء-غف-ي]", "", normal(word).replace("ٱ","ا").replace("ٰ","ا").replace("ۧ","ي").replace("آ","ا")).replace("ى","ي")

def attribution(section, *, strict=False):
    explicit = {}
    default = None
    for line in section["lines"]:
        who, sep, value = line.partition(": ")
        if not sep:
            if strict:
                return {}, None
            continue
        if who == "باقي الرواة":
            if strict and default is not None:
                return {}, None
            default = value
            continue
        # The initial waw in Wardān belongs to the name in both passes.
        who = who.replace("أبوعمرو", "أبو عمرو").replace("أبوجعفر", "أبو جعفر")
        for name in re.split(r" وَ?(?!ردان)(?=\S)", who):
            if strict and name not in LOOKUP:
                return {}, None
            for slug in LOOKUP.get(name, ()):
                if strict and slug in explicit and explicit[slug] != value:
                    return {}, None
                explicit[slug] = value
    return explicit, default

def forms(line, base):
    """Select one fully vocalized word, anchored inside a short quotation."""
    choices = []
    for quote in re.findall(r"\(([^()]+)\)",line):
        words = re.sub(r"\s+(?=[ً-ْ])","",quote.strip()).split()
        if not words or len(words)>5 or "،" in quote:
            continue
        # A single quoted letter is often a description of a mark.
        for word in words:
            if len(words)>1 and key(word)!=key(base):
                continue
            if not re.fullmatch("[ء-ْٰٱ۟ۥۦٓ]+",word) or len(key(word))<2:
                continue
            if not re.search("[ً-ْ]",word) or abs(len(key(word))-len(key(base)))>2:
                continue
            if not set(key(word)).intersection(key(base)):
                continue
            choices.append(normal(word))
    return choices[0] if len(set(choices))==1 else None

def clean(value):
    return re.sub("[ۖ-ۛ۩]+$","",value)

def merge_marks(value, target):
    # Quotations can omit vowels, madd or a final case ending. Overlay
    # only explicit marks on the same letters, keeping the Uthmani rasm.
    def split(s):
        return re.findall(r"[ء-غف-يٱ][^ء-غف-يٱ]*",normal(s))
    original, replacement = split(value),split(target)
    if len(original)!=len(replacement) or any(a[0].replace("ٱ","ا")!=b[0].replace("ٱ","ا")
                                              for a,b in zip(original,replacement)):
        return None
    out=[]
    for a,b in zip(original,replacement):
        vowel=re.search("[ً-ِْ]",b)
        if not vowel:
            out.append(a)
            continue
        marks=vowel[0]
        if marks in "ًٌٍ" and any(c in a for c in "ࣰࣱࣲ"):
            marks=marks.translate(str.maketrans("ًٌٍ","ࣰࣱࣲ"))
        extra=re.sub("[ً-ࣰࣱࣲْ]","",a[1:])
        if "ٰ" in extra and ("ّ" in b and "ّ" not in a or marks!="َ"):
            extra=extra.replace("ٰ","")
        if marks=="ْ" and extra=="۟":
            out.append(a)
            continue
        if marks not in "ُِ":
            extra=extra.replace("ۥ","").replace("ۦ","")
        out.append(a[0]+("ّ" if "ّ" in b else "")+marks+extra)
    return "".join(out)

LETTERS=dict(zip("الهمزة الباء التاء الثاء الجيم الحاء الخاء الدال الذال الراء الزاي السين الشين الصاد الضاد الطاء الظاء العين الغين الفاء القاف الكاف اللام الميم النون الهاء الواو الياء".split(),
                 "أبتثجحخدذرزسشصضطظعغفقكلمنهوي",strict=True))

def assimilation(line):
    """Accept only instructions naming both consonants in continuous reading."""
    match = re.fullmatch(r"(?:أدغم|(?:قرأ|قرؤوا) بإدغام) (\w+) في (\w+)(?: مع الغنة)?\.?", line)
    if match and match[1] in LETTERS and match[2] in LETTERS:
        return LETTERS[match[1]], LETTERS[match[2]]

def join_consonants(left, right, pair):
    # Use the final, already vowelled forms. Leave stops and other contexts alone.
    first, second = pair
    if left.endswith(first+"ْ") and right.startswith(second) and not right.startswith(second+"ّ"):
        return left[:-1], right[0]+"ّ"+right[1:]
    return left, right

def idgham_without_ghunnah(left, right):
    """Return the joined onset only for a matching nūn or tanwīn boundary."""
    if not re.search(r"[نًࣰٌࣱٍࣲ][اىۖ-ۛ]*$", left) or not right.startswith(("ي", "و")):
        return None
    return right if right.startswith(("يّ", "وّ")) else right[0] + "ّ" + right[1:]

def vowel_rule(value,line,hafs):
    # Require a unique named letter and a simple contrast with the base.
    m=re.fullmatch(r"(?:قرأ|قرؤوا) ب(فتح|ضم|كسر|إسكان) (\w+)\.?",line)
    if not m or m[2] not in LETTERS or m[2] not in hafs:
        return None
    ch=LETTERS[m[2]]
    mark={"فتح":"َ","ضم":"ُ","كسر":"ِ","إسكان":"ْ"}[m[1]]
    text=normal(value)
    if text.count(ch)==1 and ch!="أ":
        return re.sub("("+ch+"ّ?)[َُِْ]",r"\1"+mark,text)
    return None

# The target must agree with both the rule and the written anchor.
CONTRASTS = (
    ("بفتح اللام، وتشديد القاف", "تَلْقَف","تَلَقَّف"),
    ("بضم الواو، وسكون اللام","وَلَد","وُلْد"),
    ("بضم الثاء والميم","ثَمَر","ثُمُر"),
    ("بفتح النون وكسر العين","نِعِمَّا","نَعِمَّا"),
    ("بكسر النون وإسكان العين","نِعِمَّا","نِعْمَّا"),
    ("بفتح الباء والخاء","بُخْل","بَخَل"),
    ("بضم الياء وفتح الميم وكسر الياء الثانية مشددة","يَمِيز","يُمَيِّز"),
    ("بتخفيف النون وكسرها، مع رفع لفظ الجلالة","وَلَٰكِنَّ","وَلَٰكِنِ"),
    ("بفتح الياء، وإسكان الباء، وشين مخففة مضمومة","يُبَشِّر","يَبْشُر"),
    ("بالياء المضمومة، مع فتح الحاء","نُّوحِي","يُوحَىٰ"),
    ("بفتح الياء والهاء، مع تشديد الظاء","يُظَٰهِرُونَ","يَظَّٰهَرُونَ"),
    ("بإسكان هاء الضمير","هِۦ","هْ"),
    ("بتشديد التاء","فَتَح","فَتَّح"),
    ("بتشديد التاء","فُتِح","فُتِّح"),
)

def lexical(value, line, baseline, peers, ref):
    # The second part describes a stop only. The connected form already
    # carries the requested fatḥah, even if the preceding wāw assimilates.
    if line == "قرأ بفتح الهمزة، مع التحقيق والتسهيل وقفا." and normal(value).startswith("وَأَن"):
        return value
    # At 22:45 the quoted example contradicts the vocalization described
    # in the same note. Hamzah retains the doubled yāʾ throughout.
    if "كَأَيِّن" in value and "ياء مكسورة مشددة" in line:
        return value
    if "وقفا" in line and "وصلا" not in line and "وصلاً" not in line and "الحالين" not in line:
        line = re.split("،| مع ",line)[0]
        if "وقفا" in line: return value
    for description, old, new in CONTRASTS:
        if description in line and old in value:
            return value.replace(old,new,1)
    if line.endswith(("بالياء على التذكير.","بالياء.")):
        return re.sub("^([وف]َ)?[نت](?=[َُ])",lambda m:(m[1] or "")+"ي",value)
    if "بالرفع" in line and value.endswith(("ً","ࣰ")):
        return value[:-1]+("ٌ" if value.endswith("ً") else "ࣱ")
    if "بحذف الهاء وصلاً" in line and value.endswith("هْ"):
        return value[:-2]
    if "بحذف الهمزة مع ضم ما قبلها" in line:
        return re.sub("ِ(?:ء|ـٔ)ُو","ُو",value)
    if "بحذف الهمزة في الحالين" in line and "ـِٔي" in value:
        return value.replace("ـِٔي","ي")
    if "بتخفيف الجيم وإسكان النون" in line:
        return value.replace("نَجّ","نْج")
    if "بكسر الهمزة" in line and normal(value).startswith(("أَنّ","وَأَنّ","فَأَنّ")):
        return normal(value).replace("أَنّ","إِنّ",1)
    if "بفتح الهمزة" in line and normal(value).startswith(("إِنّ","وَإِنّ","فَإِنّ")):
        return normal(value).replace("إِنّ","أَنّ",1)
    if "بالرفع" in line and "منونا" in line and value.endswith("َ"):
        return value[:-1]+"ٌ"
    if "بالخفض" in line and value.endswith(("ٌ","ࣱ")):
        return value[:-1]+("ٍ" if value.endswith("ٌ") else "ࣲ")
    if "بالخفض" in line and value.endswith(("ًا","ࣰا")):
        return value[:-2]+("ٍ" if value.endswith("ًا") else "ࣲ")
    if "بفتح التاء، وضم الراء" in line and value.startswith("تُخْرَ"):
        return value.replace("تُخْرَ","تَخْرُ")
    if "بالياء المضمومة، مع فتح الحاء" in line and "نُوحِي" in value:
        return value.replace("نُوحِي","يُوحَىٰ")
    if ref=="57:24:10" and "بحذف كلمة" in line:
        return ""
    if "بحذف الواو الأولى" in line and value.startswith("وَ"):
        return value[2:]
    if "بالسين بدلا من الصاد" in line and "رَٰط" in value:
        return value  # handled by sad_reading in both compilers
    if "بفتح الهاء وألف بعدها" in line and "بْرَٰهِ" in value:
        return value.replace("هِـۧ","هَٰ").replace("هِي","هَٰ")
    if "حذف الياء" in line and "ـِٔي" in value and "لَّٰ" in value:
        shortened = value.removesuffix("ي")
        return shortened.replace("ـِٔ","ࢇِ") if "المسهلة" in line else shortened
    if "النسيُّ" in line and ref=="9:37:2":
        return "ٱلنَّسِيُّ"
    for case,mark in (("بالخفض","ِ"),("بالجر","ِ"),("بالرفع","ُ"),("بالنصب","َ")):
        if case in line and re.search("بالخفض|بالجر|بالنصب|بالرفع",baseline) and value[-1:] in ("َ","ُ","ِ"):
            return value[:-1]+mark
    if "بكسر الراء" in line and value.startswith("غَيْرُهُۥ"):
        return value.replace("رُهُۥ","رِهِۦ")
    simple=vowel_rule(value,line,baseline)
    if simple is not None:
        return simple
    if "بإسكان الهاء" in line and re.search("ه[ُِ][وي]َ$",value):
        return re.sub("ه[ُِ]","هْ",value)
    if "بضم الهاء والميم" in line:
        return value.replace("هِمُ","هُمُ")
    if "بكسر الهاء والميم" in line:
        return value.replace("هِمُ","هِمِ")
    if "بضم هاء الضمير" in line or "بضم الهاء" in line:
        return re.sub("هِ(?=م|نّ|$)","هُ",value)
    if "بفتح ياء الإضافة" in line:
        return re.sub("ي[ْٓ]?$","يَ",value)
    if "بإسكان ياء الإضافة" in line:
        return re.sub("يَ$","ي",value)
    if "بإثبات الياء الزائدة" in line and ("وقفا" not in line or "وصلاً" in line) and value.endswith("ِ"):
        return value+"ي"
    if re.search("بإبدال الهمزة|بإبدال الهمز الساكن",line) and "تحقيق الهمزة" not in line:
        return re.sub("([أئؤ])ْ",lambda m:{"أ":"ا","ئ":"ي","ؤ":"و"}[m[1]],normal(value))
    target = forms(re.split("نحو|مثل|الوقف|وقفا|وقفاً",line)[0],value)
    if target:
        merged=merge_marks(value,target)
        if merged is not None:
            return merged
    # Prefer a matching digital edition for the same rule, retaining
    # Uthmani spelling. Do not borrow another narrator's unrelated marks.
    if target and key(target)!=key(value):
        for other in peers:
            if key(other)==key(target) and normal(other)==target:
                return other
    if target and normal(target)!=normal(value):
        original = forms(baseline,value)
        if original and key(original)!=key(value) and key(original.replace("ا",""))!=key(value.replace("ا","")):
            return None
        if "حذف" in line and key(target)==key(value):
            return None
        if value.startswith("ٱ") and target.startswith("ا"):
            target="ٱ"+target[1:]
        if not original or "نحو" in line or "مثل" in line:
            return None
        if len(re.findall("[ًٌٍَُِْ]",target)) < max(1,len(re.findall("[ًٌٍَُِْ]",value))-1):
            return None
        return target.replace("واْ","وا۟").replace("ـ","")
    if re.search("بالنون|بالياء|بالتاء|بالرفع|بالنصب|بالجر|بفتح|بكسر|بضم|بتشديد|بتخفيف|بإسكان|بحذف|بزيادة",line):
        # Only reuse an aligned word from a co-reader of the exact rule.
        candidates = Counter(v for v in peers if v and v!=value and " " not in v and
                             "ۥ" not in v and "ۦ" not in v and "ٜ" not in v)
        if candidates and len(candidates)==1 and (len(peers)==1 or max(candidates.values())>=2):
            return next(iter(candidates))
    return None

def instructions(word):
    for section in word.get("rule",{}).get("sections",[]):
        if not section["label"].startswith(("الحالة العامة","عند متابعة القراءة")):
            continue
        explicit,default=attribution(section)
        hafs = explicit.get("hafs",default)
        if not hafs:
            continue
        for slug in TARGETS:
            line = explicit.get(slug,default)
            if not line or line==hafs or line.startswith(("وقف","يقف")):
                continue
            connected = re.split("،? (?:ووقف|ويقف|مع الوقف|وعند الوقف)",line)[0]
            yield slug,connected,hafs,[s for s in DONORS if explicit.get(s,default)==line]

TARGETS = [s for pair in TEACHERS.values() for s in pair if s not in (*DONORS,"hafs")]

def prepare(review, glyphs, checked):
    donors={}
    for slug in DONORS:
        pages=json.loads((review/f"{slug}.json").read_text())["pages"]
        donors[slug]={r:clean(pair[1]) for p in DRAFT for r,pair in pages[str(p)].items() if len(pair)>1}
    changes=defaultdict(dict)
    rules=defaultdict(set)
    issues=[]
    stats=Counter()
    def flag(p,r,slug,line):
        if (slug,r) not in checked:
            issues.append(dict(page=p,ref=r,reading=slug,rule=line))
    for p in DRAFT:
        sheet=json.loads((review/f"{p}.json").read_text())
        for word in sheet["entries"]:
            r,base=word["ref"],clean(word["text"])
            for slug,line,hafs,others in instructions(word):
                def add(kind):
                    rules[kind,slug].add(r)
                if r in ("2:245:14", "7:69:22") and line == "قرأ بالسين والصاد.":
                    continue  # the comparison edition selects sīn in sad_reading
                # A joining vowel resolves two consecutive sukūns. It does
                # not replace the noun's case ending or its lexical reading.
                if "بضم التنوين وصلا" in line and base.endswith("ٍ"):
                    note = "ضم التنوين وصلاً" + (" بخلف عنه" if "بخلف" in line else "")
                    rules["note",slug].add((r,note))
                    continue
                pair = assimilation(line)
                if pair:
                    rules["join",slug].add((r,pair))
                    continue
                if "بصلة ميم الجمع" in line or ("بضم ميم الجمع" in line and "بواو" in line):
                    if re.search("مْ?$",base): add("silah")
                    else: flag(p,r,slug,line)
                    continue
                if "ترك الغنة" in line: add("idgham"); continue
                if "بالإخفاء عند الغين" in line: add("ikhfa"); continue
                if "بالسكت" in line and "بترك السكت" not in line: add("sakt")
                if not re.search("بالإمالة وقف|بإمالة هاء التأنيث",line) and re.search("بالإمالة|مع الإمالة|بإمالة (?:الألف|الياء|الهاء)",line) and not ("وقفا" in line and "وصل" not in line):
                    # 32:20 repeats النار. The indexed instruction belongs
                    # to the genitive occurrence after عذاب, not the subject.
                    if r == "32:20:5" and slug == "duri-kisai":
                        rules["imala",slug].add("32:20:17")
                    else:
                        add("imala")
                if re.search("بإشمام|بتسهيل|بالإدغام الكبير|بالإدغام الصغير",line):
                    rules["note",slug].add((r,line))
                if not re.search("[(]|بالسين|بالخفض|بإسكان|بفتح|بكسر|بضم|بإبدال|بإثبات الياء|بحذف|حذف الياء|بالنون|بالياء|بالتاء|بالرفع|بالنصب|بالجر|بتشديد|بتخفيف|بزيادة",line):
                    continue
                if "بالإمالة في الحالين مع السكت على (أل)" in line:
                    add("sakt")
                    continue
                if "بفتح هاء التأنيث" in line or "بإمالة هاء التأنيث" in line or "بضم ميم الجمع" in line:
                    continue
                value=lexical(base,line,hafs,[donors[s].get(r,base) for s in others],r)
                if value is None or (value=="" and r!="57:24:10") or (value and not all(ord(c) in glyphs for c in value)):
                    flag(p,r,slug,line)
                    continue
                if normal(value)==normal(base): continue
                if r in changes[slug] and changes[slug][r]!=value:
                    flag(p,r,slug,line)
                    continue
                changes[slug][r]=value
            # A final madd on an isolated opening letter is not madd munfasil.
            if re.search("[ايوىٰۦۥ]ٓ۟?$",base):
                for slug in (*TEACHERS["أبو جعفر"],*TEACHERS["يعقوب"]):
                    rules["qasr",slug].add(r)
    for (kind,slug),refs in rules.items():
        stats[kind]+=len(refs)
    print("Draft word forms",sum(map(len,changes.values())),dict(stats),"review",len(issues))
    return changes,rules,issues

"""Verify middle-page Islamweb source segmentation and alternate NQuran scans.

Usage: python3 scripts/verify-riwayah-scans.py SVG_ROOT NQURAN_ROOT
SVG_ROOT/<page>/<edition>.svg and NQURAN_ROOT/<page>-<slug>-<strip>.jpg
are the original sources, never reader assets. Requires Pillow.
"""
import argparse
import html
import json
import re
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

from PIL import Image
from riwayah_drafts import DRAFT, TARGETS, instructions
from riwayah_review import check_connected_forms, decisions, matches

HERE = Path(__file__).resolve().parent
REVIEW = HERE.parent / "var/qiraat-review"
# Signed number of trailing blocks carried to the next leaf. Negative
# values move initial blocks back to the preceding canonical page.
CARRY = {
    "ibn-wardan": {34:-9, 85:9, 120:-23, 258:12, 354:19, 355:10},
    "ruways": {34:26, 85:9, 259:15},
    "khalaf-hamzah": {536:-5, 562:-14},
}
CARRY["ibn-jammaz"] = CARRY["ibn-wardan"]
CARRY["rawh"] = {**CARRY["ruways"], 144:10}


def runs(path):
    data = path.read_text()
    styles = {key:(font,color) for key,font,color in re.findall(
        r"\.(s\w+)\{[^}]*?font-family: HQPB(\d)[^;]*;\s*fill: #(\w+)", data)}
    groups = []
    for x,y,key,text in re.findall(r'<text x="(\d+)" y="(\d+)"[^>]*class="(.*?)">(.*?)</text>', data):
        if key not in styles or ("∩" in text and "∪" in text):
            continue
        x,y = int(x),int(y)
        if not groups or x < last_x or abs(y-last_y)>6:
            groups.append([])
        last_x,last_y = x,y
        font,color = styles[key]
        groups[-1].append((font,html.unescape(text),color))
    for group in groups:
        word = "".join(t for _,t,_ in group)
        if word.startswith("∩") or word=="ijk" or not any(f in "123" for f,_,_ in group):
            continue
        yield word, "".join(t for _,t,c in group if c!="000000")


def combine(parts):
    return tuple("".join(items) for items in zip(*parts))


def normalize(pages, slug):
    if slug == "duri-kisai":
        # Last line of 9:68 is stored one glyph at a time, including the ornament.
        tail = pages[197][101:]
        assert [t for t,_ in tail[31:]] == ["∪","∇","∉"]
        edges = [0,4,6,11,17,19,23,27,31]
        pages[197][101:] = [combine(tail[i:j]) for i,j in zip(edges,edges[1:])]
    for p,count in CARRY.get(slug,{}).items():
        boundary = len(pages[p])-count
        both = pages[p]+pages[p+1]
        pages[p], pages[p+1] = both[:boundary], both[boundary:]
    if slug == "rawh":
        assert "∩" in pages[451][73][0]
        del pages[451][73]


def manifest(name):
    result = defaultdict(dict)
    for line in (HERE/f"riwayah-scan-{name}.txt").read_text().splitlines():
        if not line or line.startswith("#"):
            continue
        ref,kind,slugs,*expected = line.split(maxsplit=3)
        if kind == "joined":
            expected = expected[0].split()
        for slug in slugs.split(","):
            assert slug in TARGETS and ref not in result[slug]
            result[slug][ref] = (kind,expected)
    return result


def verify(svg, nquran):
    names = dict(re.findall(r'\[\d+, "([a-z-]+)".*?"miw-([a-z-]+)"', (HERE.parent/"shared/riwayat.ts").read_text()))
    anchors = {p:[e["ref"] for e in json.loads((REVIEW/f"{p}.json").read_text())["entries"]] for p in DRAFT}
    exceptions = manifest("spans")
    agreements = manifest("agreements")
    checked = decisions()
    page_for = {r:p for p,items in anchors.items() for r in items}
    assert sum(map(len,checked.values())) == 405
    assert len({r for _,r,_ in checked}) == 148
    indexed = Counter()
    rules = defaultdict(list)
    for p in DRAFT:
        for e in json.loads((REVIEW/f"{p}.json").read_text())["entries"]:
            for slug,line,*_ in instructions(e):
                indexed[slug,e["ref"],line] += 1
                rules[slug,e["ref"]].append(line)
    assert all(indexed[key]>=len(rows) for key,rows in checked.items())
    assert not json.loads((REVIEW/"draft-review.json").read_text())
    aligned = defaultdict(list)
    colors = {}
    supplemental = set()
    for slug in TARGETS:
        pages = {p:list(runs(svg/str(p)/(names[slug]+".svg"))) for p in DRAFT}
        normalize(pages,slug)
        prepared = json.loads((REVIEW/f"{slug}.json").read_text())["pages"]
        check_connected_forms(slug, (prepared[str(p)] for p in DRAFT), rules)
        for (reading,ref,_),rows in checked.items():
            if reading == slug:
                p = page_for[ref]
                assert all(matches(row,prepared[str(p)]) for row in rows), (slug,ref)
                supplemental.add((p,slug))
        overrides = exceptions[slug]
        for p,refs in anchors.items():
            words = pages[p]
            for i,ref in enumerate(refs):
                if ref not in overrides:
                    continue
                kind, expected = overrides.pop(ref)
                assert len(expected) == (2 if kind == "joined" else 1)
                for offset,form in enumerate(expected):
                    value = prepared[str(p)][refs[i+offset]]
                    actual = value[1] if len(value)>1 else value[0]
                    assert actual == ("" if form == "-" else form), (slug,ref,actual,form)
                if kind == "split":
                    words[i:i+2] = [combine(words[i:i+2])]
                elif kind == "joined":
                    words.insert(i+1,("JOIN",""))
                    supplemental.add((p,slug))
                elif kind == "alternate":
                    words.insert(i,("ALT",""))
                    supplemental.add((p,slug))
                else:
                    raise ValueError(kind)
            assert len(words)==len(refs), (slug,p,len(words),len(refs))
            aligned[p].append([t for t,c in words])
            result = prepared[str(p)]
            assert list(result)==refs
            for ref,(_,color) in zip(refs,words):
                if color:
                    colors[slug,ref] = color
                    if len(result[ref]) == 1:
                        reason,_ = agreements[slug].pop(ref,(None,[]))
                        assert reason, ("Unreviewed source color",slug,p,ref)
                        if reason == "verse-marker":
                            assert "∩" in color and "∪" in color
                        supplemental.add((p,slug))
        assert not agreements[slug], agreements[slug]
        assert not overrides, overrides

    # Equal totals can conceal a split followed by a missing block.
    for p,rows in aligned.items():
        consensus = [Counter(col).most_common(1)[0][0] for col in zip(*rows)]
        for slug,row in zip(TARGETS,rows):
            for _,i,k,x,y in SequenceMatcher(None,consensus,row,autojunk=False).get_opcodes():
                if k-i==y-x:
                    continue
                # 13:4 has repeated صِنْوَان and a different case ending.
                # Verify each of the six runs rather than matching the repeat.
                if p==249 and slug in ("hisham","ibn-dhakwan"):
                    assert row[72:78]==["íö‘y—uρ","<≅ŠÏƒwΥuρ<","5β#uθ÷ΖÏ¹","Î\uf08eö\uf08dxîuρ","5β#uθ÷ΖÏ¹","4’s+ó¡ç„"]
                    assert 72<=i<k<=78
                    continue
                raise ValueError((slug,p,anchors[p][i:k],x,y))
    for p,slug in supplemental:
        for strip in range(3):
            with Image.open(nquran/f"{p}-{slug}-{strip}.jpg") as image:
                assert image.format=="JPEG" and image.width==450
                image.verify()
    print(len(aligned)*len(TARGETS),"leaves,",sum(map(len,anchors.values()))*len(TARGETS),
          "anchors,",len(colors),"colored runs,",len(supplemental),"supplemental scans")


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("svg",type=Path)
    parser.add_argument("nquran",type=Path)
    verify(**vars(parser.parse_args()))

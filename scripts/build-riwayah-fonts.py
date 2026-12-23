"""Run from the project root with fonttools installed. See hafs-OFL.txt."""
from pathlib import Path
from copy import copy, deepcopy
from fontTools import subset
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.colorLib.builder import buildCOLR, buildCPAL

from fontTools.otlLib.builder import MarkMarkPosBuilder, buildAnchor, buildLookup, buildSingleSubstSubtable
from fontTools.ttLib.tables import otTables as ot

directory = Path("client/public/static/fonts")


def build():
    font = TTFont(directory / "DigitalKhattV1.otf", recalcTimestamp=False)
    options = subset.Options()
    options.layout_features = ["*"]
    options.glyph_names = True
    options.name_IDs = ["*"]
    sub = subset.Subsetter(options)
    sub.populate(unicodes=font.getBestCmap().keys())
    sub.subset(font)
    for name in font["name"].names:
        if name.nameID in (1, 3, 4, 6, 16, 25):
            name.string = "Riwayah".encode(name.getEncoding())
    # U+0887 is a spacing baseline dot. Reuse Digital Khatt's dot
    # outline with its own advance, separate from combining dots.
    cff = font["CFF2"].cff.topDictIndex[0]
    chars = cff.CharStrings
    order = font.getGlyphOrder()[:]
    def add(name, original, dx, dy, width, code=None):
        glyph = copy(chars[original])
        glyph.decompile()
        glyph.program = [dx, dy, "rmoveto"] + glyph.program
        chars.charStrings[name] = len(order)
        chars.charStringsIndex.append(glyph)
        if hasattr(cff, "FDSelect"):
            cff.FDSelect.append(cff.FDSelect[order.index(original)])
        order.append(name)
        font["hmtx"][name] = (width, dx)
        if code:
            for table in font["cmap"].tables:
                if table.isUnicode() and table.format in (4,12):
                    table.cmap[code] = name
    add("baselineRoundDot", "roundedfilledhigh", 65, 0, 260, 0x887)
    # These two alifs occur only initially in the imported material.
    add("leftDot", "roundedfilledhigh", 26, 240, 400)
    add("leftStroke", "fatha", 5, 240, 400)
    for name, code in [("alefLeftDot", 0x878), ("alefLeftStroke", 0x873)]:
        add(name, "alef.isol", 240, 0, 400, code)
        font["GDEF"].table.GlyphClassDef.classDefs[name] = 1
        for lookup in font["GPOS"].table.LookupList.Lookup:
            for subtable in lookup.SubTable:
                st = getattr(subtable, "ExtSubTable", subtable)
                if not hasattr(st,"BaseCoverage") or "alef.isol" not in st.BaseCoverage.glyphs:
                    continue
                bases = st.BaseCoverage.glyphs
                record = deepcopy(st.BaseArray.BaseRecord[bases.index("alef.isol")])
                for anchor in record.BaseAnchor:
                    if anchor: anchor.XCoordinate += 240
                bases.append(name)
                st.BaseArray.BaseRecord.append(record)
                st.BaseArray.BaseCount += 1
    # Substitute styled alternates after joining. Share identical outlines and
    # colors between styles, retaining the original glyph for ordinary text.
    colors = {"alefLeftDot": [("alefLeftDot",0), ("leftDot",1)],
              "alefLeftStroke": [("alefLeftStroke",0), ("leftStroke",1)]}
    # Taqlil shares the low dot's anchor. Reverse the inner contour so the
    # page background shows through at any zoom and in either theme.
    add("roundedemptylow", "roundedfilledlow", 0, 0, 0, 0x6EA)
    pen = T2CharStringPen(None, None, CFF2=True)
    for radius, direction in [(75, 1), (44, -1)]:
        x, y = radius, 0
        pen.moveTo((75 + x, 75 + y))
        for _ in range(4):
            u, v = -direction * y, direction * x
            pen.curveTo((75 + x + .552285*u, 75 + y + .552285*v),
                        (75 + u + .552285*x, 75 + v + .552285*y),
                        (75 + u, 75 + v))
            x, y = u, v
        pen.closePath()
    chars["roundedemptylow"].program = pen.getCharString().program
    alternates = {"roundedemptylow": "roundedfilledlow"}
    # The stock high sin has anchors only for a few specific bases.
    # A pause can follow any consonant. Reuse sukun placement and lift
    # the smaller sin clear of the existing vowel, sukun or maddah.
    add("sin.pause", "smallhighseen", 0, 0, 0)
    pen = T2CharStringPen(None, None, CFF2=True)
    font.getGlyphSet()["smallhighseen"].draw(TransformPen(pen, (.62, 0, 0, .62, -42, 265)))
    chars["sin.pause"].program = pen.getCharString().program
    font["hmtx"]["sin.pause"] = (0, -42)
    alternates["sin.pause"] = "sukun"
    colors["sin.pause"] = [("sin.pause", 1)]
    gsub = font["GSUB"].table
    for index, (style, letters, marks) in enumerate(styles, 1):
        mapping = {"smallhighseen": "sin.pause"} if style == "pause" else {}
        for palette, group in enumerate((letters, marks)):
            for original in group:
                offset = shifts.get((style,original),(0,0))
                name = original + (".shift" if any(offset) else ".color")
                if name not in alternates:
                    add(name, original, *offset, font["hmtx"][original][0])
                    font["hmtx"][name] = font["hmtx"][original]
                    alternates[name] = alternates.get(original, original)
                    colors[name] = [(name,palette)]
                mapping[original] = name
        feature = ot.FeatureRecord()
        feature.FeatureTag = f"ss{index:02}"
        feature.Feature = ot.Feature()
        feature.Feature.FeatureParams = None
        feature.Feature.LookupListIndex = [len(gsub.LookupList.Lookup)]
        feature.Feature.LookupCount = 1
        gsub.LookupList.Lookup.append(buildLookup([buildSingleSubstSubtable(mapping)]))
        for script in gsub.ScriptList.ScriptRecord:
            lang = script.Script.DefaultLangSys
            lang.FeatureIndex.append(len(gsub.FeatureList.FeatureRecord))
            lang.FeatureCount = len(lang.FeatureIndex)
        gsub.FeatureList.FeatureRecord.append(feature)
    gsub.FeatureList.FeatureCount = len(gsub.FeatureList.FeatureRecord)
    gsub.LookupList.LookupCount = len(gsub.LookupList.Lookup)
    font.setGlyphOrder(order)
    font["maxp"].numGlyphs = len(order)
    position_alternates(font, alternates)
    position_pauses(font)
    font["COLR"] = buildCOLR(colors, version=0, glyphMap=font.getReverseGlyphMap())
    font["CPAL"] = buildCPAL([[(.70, .03, .31, 1), (.02, .29, .87, 1)]])
    font.save(directory / "riwayah.otf")


def position_pauses(font):
    # Attach the sin to the actual mark, including on the hamzah of
    # شيئًا where two pause signs can share one joining cluster.
    gpos = font["GPOS"].table
    glyphs = font.getGlyphSet()
    chars = font["CFF2"].cff.topDictIndex[0].CharStrings

    def anchor(name, above):
        left, bottom, right, top = chars[name].calcBounds(glyphs)
        return buildAnchor(round((left + right) / 2), round(top + 65 if above else bottom))

    for bases, marks in [
        (["sukun.color", "dammatan.color", "fathatan.color", "maddahabove.color"], ["sin.pause"]),
        (["sin.pause"], [name for name in font.getGlyphOrder() if name.startswith("waqf.")]),
    ]:
        builder = MarkMarkPosBuilder(font, None)
        builder.marks = {name: ("pause", anchor(name, False)) for name in marks}
        builder.baseMarks = {name: {"pause": anchor(name, True)} for name in bases}
        for feature in gpos.FeatureList.FeatureRecord:
            if feature.FeatureTag == "mkmk":
                feature.Feature.LookupListIndex.append(len(gpos.LookupList.Lookup))
                feature.Feature.LookupCount += 1
        gpos.LookupList.Lookup.append(builder.build())
        gpos.LookupList.LookupCount += 1


def position_alternates(font, alternates):
    # GPOS follows GSUB. Extend each coverage and its parallel anchor/position
    # records in glyph-ID order so colored letters join and take marks normally.
    def extend(coverage, records=None):
        indices = {name:i for i,name in enumerate(coverage.glyphs)}
        for name, base in alternates.items():
            if base in indices:
                coverage.glyphs.append(name)
                if records is not None:
                    records.append(records[indices[base]])

    gdef = font["GDEF"].table
    for table in (gdef.GlyphClassDef, gdef.MarkAttachClassDef):
        if table:
            for name, base in alternates.items():
                if base in table.classDefs:
                    table.classDefs[name] = table.classDefs[base]
    if gdef.MarkGlyphSetsDef:
        for coverage in gdef.MarkGlyphSetsDef.Coverage:
            extend(coverage)
    for lookup in font["GPOS"].table.LookupList.Lookup:
        for sub in lookup.SubTable:
            st = getattr(sub, "ExtSubTable", sub)
            if isinstance(st, ot.ChainContextPos) and st.Format == 3:
                for coverage in st.InputCoverage + st.BacktrackCoverage + st.LookAheadCoverage:
                    extend(coverage)
            elif isinstance(st, ot.SinglePos):
                extend(st.Coverage, st.Value if st.Format == 2 else None)
            elif isinstance(st, ot.CursivePos):
                extend(st.Coverage, st.EntryExitRecord)
            elif isinstance(st, ot.MarkBasePos):
                extend(st.MarkCoverage, st.MarkArray.MarkRecord)
                extend(st.BaseCoverage, st.BaseArray.BaseRecord)
            elif isinstance(st, ot.MarkMarkPos):
                extend(st.Mark1Coverage, st.Mark1Array.MarkRecord)
                extend(st.Mark2Coverage, st.Mark2Array.Mark2Record)
            else:
                raise ValueError(type(st))


shifts = {("stacked", "roundedfilledlow"): (0,-160), ("initial", "smallhighseen"): (180,480)}
# Imported differences have word-level attribution. Keep the joining and
# letter dots in the foreground color, with vowel/recitation marks in blue.
variant_marks = [
    "fathatan", "dammatan", "kasratan", "fatha", "damma", "kasra", "shadda",
    "sukun", "maddahabove", "roundedfilledlow", "roundedemptylow", "smallalef", "smallhighseen",
    "smallhighroundedzero", "smallwaw", "smallyeh", "smallhighyeh", "smallhighnoon",
    "baselineRoundDot", "roundedfilledhigh", "fathatanidgham", "dammatanidgham", "kasratanidgham",
    "smallalef.joined", "smallalef.replacement",
]
# Keep these feature numbers in sync with mushaf-reader.css (ss01–ss11).
styles = [
    ('mim', ['meem.init', 'meem.fina.ii'], ['shadda', 'smallwaw', 'damma']),
    ('end', ['meem.fina.ii'], []),
    ('ha', ['heh.medi'], ['damma']),
    ('medial', ['sad.medi.beforereh'], ['smallhighseen']),
    ('initial', ['sad.init.beforereh'], ['smallhighseen']),
    ('silah', ['heh.fina', 'meem.fina.ii'], ['smallyeh', 'smallwaw', 'damma']),
    ('assimilation', ['heh.fina', 'heh.init'], ['shadda']),
    ('lam', ['lam.medi.5_0_58493', 'lam.init.lamalef', 'alef.fina.lamalef'], []),
    ('variant', [], variant_marks),
    ('stacked', [], ['roundedfilledlow', 'kasra', 'fatha', 'shadda', 'damma', 'sukun']),
    ('pause', [], [mark for mark in variant_marks if mark != "smallhighseen"]),
]

build()

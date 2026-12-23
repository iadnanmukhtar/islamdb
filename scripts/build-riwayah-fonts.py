"""Run from the project root with fonttools installed. See hafs-OFL.txt."""
from pathlib import Path
from copy import copy, deepcopy
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.colorLib.builder import buildCOLR, buildCPAL

from fontTools.otlLib.builder import buildLookup, buildSingleSubstSubtable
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
    alternates = {}
    gsub = font["GSUB"].table
    for index, (style, letters, marks) in enumerate(styles, 1):
        mapping = {}
        for palette, group in enumerate((letters, marks)):
            for original in group:
                offset = shifts.get((style,original),(0,0))
                name = original + (".shift" if any(offset) else ".color")
                if name not in alternates:
                    add(name, original, *offset, font["hmtx"][original][0])
                    font["hmtx"][name] = font["hmtx"][original]
                    alternates[name] = original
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
    font["COLR"] = buildCOLR(colors, version=0, glyphMap=font.getReverseGlyphMap())
    font["CPAL"] = buildCPAL([[(.70, .03, .31, 1), (.02, .29, .87, 1)]])
    font.save(directory / "riwayah.otf")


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
    "sukun", "maddahabove", "roundedfilledlow", "smallalef", "smallhighseen",
    "smallhighroundedzero", "smallwaw", "smallyeh", "smallhighyeh", "smallhighnoon",
    "baselineRoundDot", "roundedfilledhigh", "fathatanidgham", "dammatanidgham", "kasratanidgham",
    "smallalef.joined", "smallalef.replacement",
]
# Keep these feature numbers in sync with mushaf-reader.css (ss01–ss10).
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
]

build()

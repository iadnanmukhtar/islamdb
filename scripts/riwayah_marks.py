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

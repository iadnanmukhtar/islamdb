"""Create an offline spot-check list from the draft build without changing MySQL."""
import csv
import json
from pathlib import Path
from collections import defaultdict

directory = Path(__file__).resolve().parents[1] / "var/qiraat-review"
def load(key):
    return json.loads((directory / f"{key}.json").read_text())

issues = load("draft-review")
grouped = defaultdict(list)
for issue in issues:
    grouped[issue["reading"]].append(issue)
rows = []
for reading, items in sorted(grouped.items()):
    data = load(reading)
    for item in items:
        page, ref = item["page"], item["ref"]
        assert page in data["draftPages"]
        values = data["pages"][str(page)][ref]
        displayed = values[1] if len(values)>1 else values[0]
        url = f"http://127.0.0.1:3006/quran/page/{page}?riwayah={reading}&script=uthmani"
        rows.append((page, *map(int,ref.split(":")), reading, values[0], displayed, item["rule"], url))
with (directory/"spot-checks.csv").open("w",encoding="utf-8-sig",newline="") as output:
    writer=csv.writer(output)
    writer.writerow(("Page","Surah","Ayah","Word","Reading","Base","Displayed","Arabic rule","Local reader"))
    writer.writerows(sorted(rows))
print(len(rows),"items,",len(set(r[1:4] for r in rows)),"distinct words")

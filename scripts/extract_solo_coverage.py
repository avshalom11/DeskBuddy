"""Extract the Solo transport coverage sheet ("שינועים סולו") into JSON.

Usage: python3 -I scripts/extract_solo_coverage.py <path-to-xls> <out.json>

The sheet has two blocks, each starting with a header row of regions.
Block 1 = cities Solo covers. Block 2 = pending clarification (see "block" field).
"""
import json
import re
import sys

import xlrd

SHEET = "שינועים סולו"
RADIUS_RE = re.compile(r"(\d+)\s*ק\"?מ")


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", str(text).replace("\xa0", " ")).strip()


def parse_entry(raw: str) -> dict:
    text = clean(raw)
    radius = None
    m = RADIUS_RE.search(text)
    if m:
        radius = int(m.group(1))
    # Name = text before the radius phrase / notes
    name = RADIUS_RE.split(text)[0] if m else text
    name = re.sub(r"\b(בלבד|והסביבה)\b", "", name).strip(" -")
    if name in MANUAL:
        names, radius = MANUAL[name]
    else:
        names = [a.strip() for a in name.split("/") if a.strip()]
    return {"raw": text, "names": names, "radiusKm": radius, "withSurroundings": "והסביבה" in text}


# Cells that need a manual reading (confirmed with the operations team).
# value = (place names, radius in km or None)
MANUAL = {
    "אזור - בית דגן": (["אזור", "בית דגן"], None),
    "רמלה באר יעקב": (["רמלה", "באר יעקב"], None),
    # Moshavim and kibbutzim up to 10 km around these cities
    "מושבים קיבוצים מחוץ לאשקלון אשדוד קריית גת": (["אשקלון", "אשדוד", "קריית גת"], 10),
    "כב": ([], None),  # typo in the sheet, ignored
    # "מחוץ לבית שמש" - settlements up to 10 km outside Beit Shemesh
    "מחות לבית שמש מעל": (["בית שמש"], 10),
}


def main(xls_path: str, out_path: str) -> None:
    book = xlrd.open_workbook(xls_path)
    sheet = book.sheet_by_name(SHEET)
    entries, block, regions = [], 0, []
    for r in range(sheet.nrows):
        row = [clean(v) for v in sheet.row_values(r)]
        if row and row[0] == "דרום":  # header row starts a new block
            block += 1
            regions = row
            continue
        for c, cell in enumerate(row):
            if cell:
                entries.append({"block": block, "region": regions[c], **parse_entry(cell)})
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False, indent=2)
    print(f"wrote {len(entries)} entries ({block} blocks) to {out_path}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

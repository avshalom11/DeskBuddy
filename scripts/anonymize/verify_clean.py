"""Check the anonymized workbook for anything real that survived.

Usage: python3 -I verify_clean.py <original.xlsx> <fake.xlsx>

Reports: real mobiles, real emails, and every real person word (from the original's person cells and
from names found next to phones) that still appears in the fake file, with its cell, for review.
"""
import re
import sys

import openpyxl

sys.path.insert(0, __file__.rsplit("/", 1)[0])
import anonymize as A  # noqa: E402


def real_people_words(wb):
    words = set()
    for ws in wb.worksheets:
        pcols = A.person_columns(ws)
        for row in ws.iter_rows():
            for c in row:
                if not isinstance(c.value, str):
                    continue
                v = c.value.replace("\xa0", " ")
                if c.column in pcols and c.row > pcols[c.column]:
                    words.update(w for w in re.findall(rf"[{A.HEB}][{A.HEB}'׳]+", v) if w not in A.NOT_NAMES)
                for m in A.NAME_BEFORE_PHONE.finditer(v):
                    last = m.group(1).split(" ")[-1]
                    if last not in A.NOT_NAMES:
                        words.add(last)
    return words


def main(orig, fake):
    wo, wf = openpyxl.load_workbook(orig), openpyxl.load_workbook(fake)
    people = real_people_words(wo)
    real_mobiles = set()
    for ws in wo.worksheets:
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str):
                    real_mobiles.update(re.sub(r"\D", "", m) for m in A.MOBILE.findall(c.value.replace("‎", "").replace("‏", "")))
    issues = {"mobile": [], "email": [], "name": []}
    for ws in wf.worksheets:
        for row in ws.iter_rows():
            for c in row:
                if not isinstance(c.value, str):
                    continue
                v = c.value
                for m in A.MOBILE.findall(v):
                    if re.sub(r"\D", "", m) in real_mobiles:
                        issues["mobile"].append((ws.title.strip(), c.coordinate, m))
                for e in A.EMAIL.findall(v):
                    if not e.endswith("@example.com"):
                        issues["email"].append((ws.title.strip(), c.coordinate, e))
                for w in re.findall(rf"[{A.HEB}][{A.HEB}'׳]+", v):
                    if w in people:
                        issues["name"].append((ws.title.strip(), c.coordinate, w, v.replace("\n", " ⏎ ")[:90]))
    for k, lst in issues.items():
        print(f"== {k}: {len(lst)}")
        for item in lst:
            print("  ", " | ".join(map(str, item)))


if __name__ == "__main__":
    main(*sys.argv[1:3])

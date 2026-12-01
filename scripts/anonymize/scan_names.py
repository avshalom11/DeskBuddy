"""List candidate person names in the workbook, for review before anonymizing.

Usage: python3 -I scan_names.py <file.xlsx>
"""
import re
import sys
from collections import Counter

import openpyxl

PERSON_HEADERS = ["איש קשר", "שם עובד", "מנהל", "נציג", "מתאם", "מפקח", "שם הניידת", "אחראי", "אנשי קשר"]
PHONE = r"(?:0\d{1,2}[- ]?\d{3}[- ]?\d{4}|05\d[- ]?\d{7}|0\d{8,9})"
BEFORE_PHONE = re.compile(r"([֐-׿][֐-׿'\"]+(?: [֐-׿][֐-׿'\"]+){0,2})\s*[-–:]?\s*(?:נייד[- :]*)?" + PHONE)


def main(path):
    wb = openpyxl.load_workbook(path)
    from_columns, before_phone = Counter(), Counter()
    for ws in wb.worksheets:
        # header detection: any row cell matching a person header marks that column
        person_cols = set()
        for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 25)):
            for c in row:
                if isinstance(c.value, str) and any(h in c.value for h in PERSON_HEADERS) and len(c.value) < 40:
                    person_cols.add(c.column)
        for row in ws.iter_rows():
            for c in row:
                if not isinstance(c.value, str):
                    continue
                v = c.value.strip()
                if c.column in person_cols and v and len(v) < 60:
                    from_columns[(ws.title, v)] += 1
                for m in BEFORE_PHONE.finditer(v):
                    before_phone[(ws.title, m.group(1))] += 1
    print("=== from person columns")
    for (s, v), n in sorted(from_columns.items()):
        print(f"{s.strip()} | {v!r}")
    print("\n=== word(s) before a phone number")
    for (s, v), n in sorted(before_phone.items()):
        print(f"{s.strip()} | {v!r}")


if __name__ == "__main__":
    main(sys.argv[1])

"""Extract every useful sheet of the operations Excel into one searchable JSON file.

Usage: python3 -I scripts/extract_directory.py <path-to-xls> <out.json>

The output contains real names, phones and emails, so it goes to data/raw/ (gitignored).

Three sheet layouts are supported:
- table:   a header row, then one record per row. Rows with a single short cell are section labels
           (a region, a brand group). Rows with an empty key column continue the previous record.
- lines:   free-form sheets (procedures, supplier lists). Each row becomes one line of text.
- columns: wide sheets where each column is a list (a provider and the cities it covers).
- wide:    one column per manufacturer, with region label rows across all columns.
"""
import json
import re
import sys

import xlrd

COL = {c: i for i, c in enumerate("ABCDEFGHIJKLMNOPQRSTUVWXYZ")}


def clean(v) -> str:
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    s = str(v).replace("\xa0", " ").replace("‎", "").replace("‏", "")
    return re.sub(r"[ \t]+", " ", s).strip()


# --- sheet specs (rows are 0-based, columns are letters) ---------------------------------
SPECS = [
    {"sheet": "מורשים ", "title": "מוסכים מורשים", "kind": "wide",
     "about": "MAIN list of authorized dealer garages: one row per garage with manufacturer, region (צפון/שרון/מרכז/ירושלים/דרום) and a text with name, city, phone, address, notes (+ חשמלי = also handles EVs, בתיאום מראש = book ahead). Use this first.",
     "header": 1, "regions": ["צפון", "שרון", "מרכז", "ירושלים", "דרום"], "notes": [0]},
    {"sheet": "מורשים", "title": "מוסכים מורשים - טבלה מפורטת", "kind": "table",
     "about": "Second, detailed table of authorized garages: brand, region, name, street, city, phone, email, garage number, importer. Use it for emails and garage numbers. If it disagrees with the main list, prefer the main list.",
     "tables": [{"header": 2, "cols": "B:K", "key": "D", "drop": ["נציג טכני מטפל"]}]},
    {"sheet": "כלליים + סולו ", "title": "מוסכים כלליים ומוסכי סולו", "kind": "table",
     "about": "Two lists: general garages (not authorized, not Solo) with branch, supplier number, whether they transport, contacts; and the Solo network garages with address.",
     "tables": [{"header": 0, "cols": "A:F", "key": "B", "end": 27, "section": "מוסכים כלליים"},
                {"header": 31, "cols": "A:B", "key": "A", "section": "מוסכי סולו"}],
     "notes": [28, 30]},
    {"sheet": "מסחריות ", "title": "מוסכים למסחריות ומשאיות", "kind": "table",
     "about": "Garages for commercial vehicles and trucks: supplier number, name, parent supplier, address, city, phone, email, region.",
     "tables": [{"header": 4, "cols": "C:K", "key": "D", "drop": ["נציג טכני"]}]},
    {"sheet": "תאונות", "title": "מוסכי תאונות", "kind": "table",
     "about": "Accident garages in three sections: the company's accident centers (third party at fault AND their details known) with assigned branches; garages for self damage / customer at fault / third party at fault without details, with assigned branch, whether towing in is allowed, and damage level (טיב נזק); heavy damage (suspected total loss). Always call classify_accident first to know which section.",
     "tables": [{"header": 4, "cols": "D:H", "key": "D", "end": 15, "section": "מוסכי החברה: צד ג' אשם ויש פרטי צד ג'"},
                {"header": 18, "cols": "C:I", "key": "C", "section": "נזק עצמי, לקוח אשם, או צד ג' אשם בלי פרטי צד ג'"},
                {"header": 21, "cols": "K:N", "key": "K", "section": "נזק כבד - חשד לטוטאל לוס"}],
     "notes": [3, 6, 7, 8, 16, 17]},
    {"sheet": "רשימת תקריות ", "title": "פנצ'ריות (תקריות) ויעדי גרירה", "kind": "table",
     "about": "Preferred tyre shops and towing destinations by region and city: contact, address, phones, front alignment, TPMS, magnesium rims, inflation kit refill, hours (weekdays, Friday, Saturday), notes.",
     "tables": [{"header": 3, "cols": "A:O", "key": "B"}]},
    {"sheet": "רשימת מכוני פרונט", "title": "מכוני פרונט", "kind": "table",
     "about": "Wheel alignment shops by region and city: contact, address, phones, hours Sun-Thu and Friday, notes.",
     "tables": [{"header": 5, "cols": "A:J", "key": "B"}]},
    {"sheet": "סניפים", "title": "סניפים", "kind": "table",
     "about": "Company branches: name, branch code, services, address, desk phone, branch manager, operations and rental contacts, internal email.",
     "tables": [{"header": 1, "cols": "A:I", "key": "A", "names": {"I": "מייל"}}]},
    {"sheet": "מחלקה טכנית", "title": "המחלקה הטכנית", "kind": "lines",
     "about": "Technical department teams (צפון / מרכז / דרום): group email, area of extra responsibility, and each member's role, name, mobile and email; purchasing rep.",
     "section_marker": "צוות"},
    {"sheet": "חלוקת מוסכים מחלקה טכנית", "title": "שיוך מוסכים לנציגי המחלקה הטכנית", "kind": "table",
     "about": "THE ONLY source for which technical department people handle a garage: coordinator (שם מתאם) and inspector (שם מפקח). 'לפי אזור' = the inspector is set by the garage's region. A garage can have several rows (importer, accidents, trucks).",
     "tables": [{"header": 0, "cols": "A:E", "key": "A"}]},
    {"sheet": "ניידת שירות", "title": "ניידות שירות", "kind": "table",
     "about": "Service vans: driver name, mobile, email. Manager in the notes.",
     "tables": [{"header": 1, "cols": "A:C", "key": "A"}], "notes": [0]},
    {"sheet": "שלוחות", "title": "שלוחות אצל לקוחות", "kind": "table",
     "about": "On-site branches at client companies: employee, client, phone, email, address, responsible manager, client contact and phone. 'השלוחה נסגרה' means closed: refer to the call center.",
     "tables": [{"header": 0, "cols": "A:H", "key": "B", "names": {"C": "טלפון עובד", "H": "טלפון איש קשר מטעם הלקוח"}}]},
    {"sheet": "ספקים", "title": "ספקים חיצוניים", "kind": "lines",
     "about": "External suppliers and call centers: multimedia, trackers, dashcams, glass, locksmiths/keys, with phones and how to book."},
    {"sheet": "ספקי מולטימדיה", "title": "ספקי מולטימדיה לפי יצרן", "kind": "lines",
     "about": "Which supplier handles multimedia per manufacturer and year, Mobileye notes."},
    {"sheet": "זכאות לצמיגים משודרגים", "title": "זכאות לצמיגים משודרגים", "kind": "lines",
     "about": "Leasing clients entitled to upgraded tyres, tyre sizes in stock, and clients entitled to authorized garages."},
    {"sheet": "שינועים טסטים", "title": "מכוני רישוי (טסטים) ושינועים", "kind": "columns",
     "about": "Vehicle test (טסט) stations: each column is a station with contact/booking note and the cities it transports from. 'עצמי' = customer arrives alone.",
     "header": 2, "notes": [1, 3]},
    {"sheet": "שינועים סולו", "title": "אזורי שינוע של סולו", "kind": "columns",
     "about": "Cities Solo transports from, by region. '10 קמ מחוץ' = up to 10 km around the city.", "header": 0},
    {"sheet": "נוהל בזק תחזוקה", "title": "נוהל בזק תחזוקה", "kind": "lines",
     "about": "Bezeq maintenance client procedure: what the customer is entitled to (✅) or not (❌) per service."},
    {"sheet": 'נוהל צה"ל אגף התכנון ', "title": 'נוהל צה"ל אגף התכנון והלוגיסטיקה', "kind": "lines",
     "about": "IDF planning & logistics client procedure: services, faults, replacement cars, tests, scheduling window."},
]


def col_range(spec: str):
    a, b = spec.split(":")
    return list(range(COL[a], COL[b] + 1))


def row_cells(sheet, r, cols):
    vals = sheet.row_values(r)
    return {c: clean(vals[c]) for c in cols if c < len(vals) and clean(vals[c])}


def parse_table(sheet, t):
    cols = col_range(t["cols"])
    hdr = row_cells(sheet, t["header"], cols)
    overrides = t.get("names", {})
    names, used = {}, set()
    for c in cols:
        letter = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[c]
        n = overrides.get(letter) or hdr.get(c) or f"עמודה {c + 1}"
        while n in used:  # duplicate header names would overwrite each other
            n += " (2)"
        used.add(n)
        names[c] = n
    key = COL[t["key"]]
    end = t.get("end", sheet.nrows)
    section = t.get("section")
    base_section = section
    records = []
    for r in range(t["header"] + 1, min(end, sheet.nrows)):
        cells = row_cells(sheet, r, cols)
        if not cells:
            continue
        if cells == hdr:  # repeated header
            continue
        first_col = cols[0]
        if len(cells) == 1 and first_col in cells and key not in cells and len(cells[first_col]) <= 40:
            # a lone short value in the table's FIRST column = section label (a region, a brand group).
            # A lone value in any other column continues the previous record (a second contact person).
            # Position, not text, decides, so real and anonymized files are read the same way.
            label = cells[first_col]
            section = f"{base_section} · {label}" if base_section else label
            continue
        if len(cells) == 1 and key in cells and len(cols) > 3 and t["key"] == t["cols"][0]:
            # a lone value in the first column of a wide table = section label
            label = cells[key]
            section = f"{base_section} · {label}" if base_section else label
            continue
        # "0" is an empty placeholder in the sheet; dropped columns are answered from another sheet only
        fields = {names[c]: v for c, v in cells.items() if v != "0" and names[c] not in t.get("drop", [])}
        if not fields:
            continue
        if key not in cells and records:
            prev = records[-1]["fields"]
            for k, v in fields.items():
                prev[k] = f"{prev[k]} / {v}" if k in prev else v
            continue
        rec = {"fields": fields}
        if section:
            rec["section"] = section
        records.append(rec)
    return records


def parse_lines(sheet, marker=None):
    lines, section = [], None
    for r in range(sheet.nrows):
        cells = [clean(v) for v in sheet.row_values(r) if clean(v)]
        if not cells:
            continue
        text = " | ".join(cells)
        if marker and any(c.startswith(marker) for c in cells):
            section = next(c for c in cells if c.startswith(marker))
        lines.append({"section": section, "text": text} if section else {"text": text})
    return lines


def parse_columns(sheet, header):
    out = []
    for c in range(sheet.ncols):
        title = clean(sheet.cell_value(header, c))
        items = [clean(sheet.cell_value(r, c)) for r in range(header + 1, sheet.nrows)]
        items = [i for i in items if i and i != title]
        if title or items:
            out.append({"fields": {"כותרת": title or f"עמודה {c + 1}", "רשימה": ", ".join(items)}})
    return out


def parse_wide(sheet, header, regions):
    """One column per manufacturer; region label rows run across all columns."""
    out = []
    for c in range(sheet.ncols):
        brand = clean(sheet.cell_value(header, c))
        if not brand:
            continue
        region = None
        for r in range(header + 1, sheet.nrows):
            v = clean(sheet.cell_value(r, c))
            if not v:
                continue
            if v in regions:
                region = v
                continue
            out.append({"fields": {"יצרן": brand, "אזור": region or "", "מוסך": v}})
    return out


def notes_of(sheet, rows):
    return [" | ".join(clean(v) for v in sheet.row_values(r) if clean(v)) for r in rows if r < sheet.nrows]


def main(xls_path, out_path):
    book = xlrd.open_workbook(xls_path)
    out = []
    for spec in SPECS:
        sh = book.sheet_by_name(spec["sheet"])
        entry = {"id": spec["title"], "about": spec["about"], "kind": spec["kind"]}
        if spec["kind"] == "table":
            entry["records"] = [rec for t in spec["tables"] for rec in parse_table(sh, t)]
        elif spec["kind"] == "wide":
            entry["records"] = parse_wide(sh, spec["header"], spec["regions"])
        elif spec["kind"] == "lines":
            entry["records"] = parse_lines(sh, spec.get("section_marker"))
        else:
            entry["records"] = parse_columns(sh, spec["header"])
        if spec.get("notes"):
            entry["notes"] = [n for n in notes_of(sh, spec["notes"]) if n]
        out.append(entry)
        print(f"{spec['title']}: {len(entry['records'])} records")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

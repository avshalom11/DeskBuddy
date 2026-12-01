"""Make a parallel copy of the operations workbook with every real person replaced by a made-up one.

Usage: python3 -I anonymize.py <in.xlsx> <out.xlsx> <changes.xlsx>

Only cell VALUES change. Sheet names, order, hidden state, rows, columns and formatting stay
exactly the same, so the bot reads the real file and the fake file the same way.

What changes:
- people's names: in person columns (contact, technical rep, coordinator, van driver, employee...),
  next to a phone number in any cell, and full names found that way anywhere else
- mobile numbers (05x): replaced with fake ones
- every email address: replaced with a fake one
The same real value always maps to the same fake value, so links between sheets survive
(the technical rep on a garage row is still the same person as in the technical team list).
Landlines and star numbers of businesses are kept.
"""
import re
import sys

import openpyxl

HEB = "֐-׿"
WORD = rf"[{HEB}][{HEB}'\"״׳]*"
MOBILE = re.compile(r"(?<!\d)05\d[- ]?\d{3}[- ]?\d{4}(?!\d)|(?<!\d)05\d[- ]?\d{5,7}(?!\d)")
ANY_PHONE = r"(?:05\d[- ]?\d{3}[- ]?\d{3,4}|05\d\d{6,7}|0[2-4689][- ]?\d{3}[- ]?\d{4}|0[2-4689]\d{7}|07\d[- ]?\d{7})"
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# A name of 1-3 words right before a phone number, e.g. "סיון 0535926002", "חן לוי 053-4710485"
NAME_BEFORE_PHONE = re.compile(rf"((?:{WORD})(?: (?:{WORD})){{0,2}})(\s*[-–:]?\s*(?:נייד[- :]*)?)(?={ANY_PHONE})")
# A name right after a phone number, e.g. "050-8530179 אחיקם"
NAME_AFTER_PHONE = re.compile(rf"(?<=\d)(\s+)((?:{WORD})(?: (?:{WORD}))?)(?=\s*(?:/|\\|$|\n))")

# Words that are not names, even when they sit next to a phone number
NOT_NAMES = set("""
משרד מוקד נייד פקס טל טלפון טל' מס' מספר סניף השכרה תפעול רפאל סולו מקרים דחופים בלבד ו מנהל מנהלת
נציג נציגה נציגת טכני טכנית מפקח קצין בטיחות רכש מרחבים אסקלציות שרות שירות לקוחות מכון תיאום בתיאום
מראש או גם עד ל ב של עם ימי ימים א ה ו' שישי אזור ת"א לתאם עצמי הזמנה ההזמנה מייל קבוצתי גזרת אחראית
אחראי על רק כולל וחשמליות חשמלי מורשה יבואן כן לא סגור פתוח שעות פעילות הערות צוות צפון מרכז דרום
ירושלים שרון שפלה משרדי ראשי מטה מחלקת מחלקה ניידת ניידות השלוחה נסגרה פונים למוקד ללא שלוחה לפי
להזמנות הזמנות לבירורים בירורים וואטסאפ ווטסאפ whatsapp
איש קשר יועצת יועץ מזכירה הבעלים בעלים הפקידה פקידה מנהלת הנה"ח קב"ט הקב"ט אח הבן העבודה עבודה מנהל
""".split())

# Region words: not names in free text ("צוות צפון"), but inside a person cell they can be a surname ("רז שרון")
REGION_WORDS = {"צפון", "מרכז", "דרום", "ירושלים", "שרון", "שפלה"}

# Cities and business words that contain common first names: never touch these phrases
PROTECTED = ["אור יהודה", "אור עקיבא", "בן גוריון", "בני ברק", "בני עי\"ש", "רמת גן", "גבעת שמואל", "בית שאן",
             "בית שמש", "כפר סבא", "נס ציונה", "באר יעקב", "באר שבע", "גן יבנה", "רמת השרון", "הוד השרון",
             "ראש פינה", "ראש העין", "קרית שמונה", "קריית שמונה", "קרית גת", "קריית גת", "נווה אילן",
             "מבשרת ציון", "ביתר עלית", "נוף הגליל", "נצרת עילית", "מגדל העמק", "זכרון יעקב", "טירת כרמל",
             "שדה תעופה", "אבן יהודה", "בית דגן", "כפר יונה", "פרדס חנה", "חוף שמן", "דרך בן צבי", "בן צבי"]

# Column headers that hold only people
PERSON_HEADERS = ["איש קשר", "שם עובד", "מנהל אחראי", "נציג טכני", "שם מתאם", "שם מפקח", "שם הניידת",
                  "מנהל סניף", "אחראיי תפעול", "אחראיי השכרה", "מנהלי אזור", "אנשי קשר"]
NOT_PERSON_VALUES = {"לפי אזור", "השלוחה נסגרה - פונים למוקד", "בתפעול ב\"ש"}

FAKE_FIRST = """אביגיל אדוה אהובה אורנית אילנה אלונה אמנון אסנת ארבל אריאלה בועז בתיה גאולה גבריאלה גדעון גילה
גליה דבורה דגנית דוריאן הדרה הודיה הלל ורדית זהבה זיוה חגית חוה טובה טליה יהלי יוכבד ימית יפעת יקיר ירדנה
כנרת לבנה לימור מאשה מלכה מנחם מרגלית נאוה נחמה נטע ניצן נירית סיגל סמדר עדנה עופרה עזרא פנינה צביה צופיה
קרן רבקה רחל רינה רמי שולמית שושנה שמשון תהילה תקוה אביבה אבנר אודליה אוריה אחינועם איתנה אלישבע אמציה
בלומה ברכה גבי גלית דליה דפנה הדסה הילה ורד זמירה חנה טל יגאל יהודית יונית יעלה יראון כרמית לאה מיכאלה
מירב נגה נורית סוניה עדי עמליה פזית צילה קורל רוחמה רונה שמחה שפרה תמר אלעזר אפרת בתאל גפנה דנה הגר זיו
חיה יערית כליל לוטם מעיינה נועה סהרה ענבל פרחיה צליל רוני שקמה תמנע אילון ברק גלעד דביר הראל זבולון חנוך
יואב ישי כפיר לביא מתתיהו נבו עידו פלג צבי ראובן שאול תבור אהרון בנימין גרשון דן הושע זאב חזקיה יחזקאל
יפתח כלב מרדכי נחום עובדיה פנחס צפניה רפאל שמעון תובל אחיה ברזילי גמליאל דותן הוד זרח חושי ירמי כרמי
מיכה נתן עמוס פלטי קהת רחביה שילה תמיר אליאב בצלאל אביהוד אדר אוהביה אורלי אחיעד איתיאל אלדד אלימלך
אסא ארנון בניה גאון גבעון גדי דוביה דורון הדר הוגו ובל זאבי זכריה חגלה חלמיש טובי טוביה ידידיה יהונתן
יוחאי יונה יוסיפון יחיעם יעבץ ירוחם כוכבה לבונה מאירה מיטל מלאכי נדיה נחמיה נריה סביונה סלעית עדיאל עזריה
עמיחי עמיעד ענת פועה פרלה צוריאל צרויה קטורה רביב רגב רוית רעיה שאנן שובל שוש שלומית שמואלה שראל תאיר
תלמה תמימה אביעד אגמית אוריאל אילנית אלקנה אמונה אסנה אריאן בילה ברוריה גבורה גילת דבי דניה הודיה זהבית
חנית טלמור ידידה יוספה יחל ינון יעלי ירון כספית לירון מאיר מעין נהורה ניב סיני עוז עינת פדיה צחי קדמה
רביבה רונית שגב שחרית שמרית תהלה תום אבישג אדמונית אופיר אחווה אליה אמיה אראל בשמת גאלה גנית דרורה הלה
זוהרה חרות ידיד ימימה יעקובה כרמלה לוטמה מגל נוי נעמית סלעה עוזיה ערגה פרימה צוף קשת רוי שגיא שירן תמרה""".split()
FAKE_FIRST = list(dict.fromkeys(FAKE_FIRST))
FAKE_LAST = """אלמוג ברוש גפני דקל הדרי ורדי זיתוני חרובי טללי יערי כרמי לבני מורן נחלי סלעי עמיר פרחי צוקי קציר
רימון שקדי תמרי אגמי בקעתי גלילי דשא הררי וילון זמירי חצבי יונתי כוכבי לוטמי מגדלי נוריתי סביון ערבה
פלגי צבר קשתי רקפת שלגי תבורי אורני ברקני גבעוני דולב שחרי זהבי חרמוני ינשופי כלנית לילך אבני בשמת
גורני דבורי הלוי ורדון זכאי חבצלת טופז יהלום כספי לוטן מרגלית נוף סנונית עפרוני פז צפריר קדרון רעננה
שושני תכלת אשל בזלת גרנית דודאי הדס וזאן זוהר חלמיש טרשי יסמין כחלון לשם מעיין נחליאלי סגלי עגור
פרג ציפורי קורנית רותמי שיטה תאנה אורן בלוט גולן דרור הרדוף ותיק זית חרצית יעלון כליל לבונה מלכי נרקיס
סחלב עינב פרדס צאלון קנה רבידי שחף תפוח""".split()


class Faker:
    def __init__(self, real_tokens):
        self.first, self.last, self.mobile, self.email = {}, {}, {}, {}
        self.banned = set(real_tokens)
        self.fi = self.li = 0

    def _next(self, pool, attr):
        """Next unused fake name. After one pass over the pool, compound names (שירה-לי) keep it one-to-one."""
        i = getattr(self, attr)
        used = set(getattr(self, "first" if pool is FAKE_FIRST else "last").values())
        suffixes = ["", "-לי", "-אל", "-חן", "-טל", "-אור"]
        while True:
            base = pool[i % len(pool)]
            cand = base + suffixes[min(i // len(pool), len(suffixes) - 1)]
            i += 1
            if (base not in self.banned and cand not in used) or i > 6 * len(pool):
                setattr(self, attr, i)
                return cand

    def first_name(self, w):
        if w not in self.first:
            self.first[w] = self._next(FAKE_FIRST, "fi")
        return self.first[w]

    def last_name(self, w):
        if w not in self.last:
            self.last[w] = self._next(FAKE_LAST, "li")
        return self.last[w]

    def acceptable(self, w, blocked):
        return bool(w) and re.fullmatch(rf"[{HEB}][{HEB}'׳]*", w) is not None and w not in NOT_NAMES and w not in blocked

    def name(self, text, person=False):
        """Replace a 1-3 word name, keeping spacing. Words in NOT_NAMES are kept
        (except region words inside a person cell, where they are surnames)."""
        words = text.split(" ")
        out, seen_first = [], False
        for w in words:
            if "-" in w and all(re.match(rf"[{HEB}]", x) for x in w.split("-") if x):
                parts = w.split("-")
                out.append("-".join(self.last_name(x) if (seen_first or k) else self.first_name(x) for k, x in enumerate(parts)))
                seen_first = True
                continue
            if not w or not re.match(rf"[{HEB}]", w) or (w in NOT_NAMES and not (person and w in REGION_WORDS)):
                out.append(w)
                continue
            out.append(self.last_name(w) if seen_first else self.first_name(w))
            seen_first = True
        return " ".join(out)

    def fake_mobile(self, m):
        digits = re.sub(r"\D", "", m)
        if digits not in self.mobile:
            self.mobile[digits] = f"050-000{len(self.mobile) + 1:04d}"
        return self.mobile[digits]

    def fake_email(self, e):
        key = e.lower()
        if key not in self.email:
            self.email[key] = f"contact{len(self.email) + 1}@example.com"
        return self.email[key]


def is_protected(text, start, end):
    for p in PROTECTED:
        for m in re.finditer(re.escape(p), text):
            if m.start() < end and start < m.end():
                return True
    return False


# Extra columns that hold only people, where the header does not say so
EXTRA_PERSON_COLUMNS = {"מחלקה טכנית": ["C"]}
# Cells where free text holds contact names next to phones (name heuristics run only here and in person columns)
CONTACT_AREAS = {
    "כלליים + סולו": ["D29"],
    "רשימת תקריות": ["F", "G"],
    "רשימת מכוני פרונט": ["F", "G"],
    "סניפים": ["B", "C", "D", "E", "F", "G", "H", "I"],
    "מחלקה טכנית": ["C", "D", "E", "F"],
    "שינועים טסטים": ["*"],
    "ניידת שירות": ["*"],
    "שלוחות": ["*"],
    "תאונות": ["*"],
    "ספקים": ["*"],
}


# Columns the header detection would mark as people, but that hold roles
NOT_PERSON_COLUMNS = {"מחלקה טכנית": ["B"]}


def in_area(ws, c):
    spec = CONTACT_AREAS.get(ws.title.strip(), [])
    return "*" in spec or c.column_letter in spec or c.coordinate in spec


def person_columns(ws):
    cols = {}
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 25)):
        for c in row:
            if isinstance(c.value, str) and len(c.value) < 40 and any(h in c.value for h in PERSON_HEADERS):
                cols.setdefault(c.column, c.row)
    for letter in EXTRA_PERSON_COLUMNS.get(ws.title.strip(), []):
        cols.setdefault(openpyxl.utils.column_index_from_string(letter), 1)
    for letter in NOT_PERSON_COLUMNS.get(ws.title.strip(), []):
        cols.pop(openpyxl.utils.column_index_from_string(letter), None)
    return cols


def anonymize_person_cell(v, fk):
    """A cell that holds only people (and maybe their phones/roles). Notes in parentheses are kept."""
    if v.strip() in NOT_PERSON_VALUES or v.strip() in PERSON_HEADERS:
        return v
    notes = []

    def keep(m):
        notes.append(m.group(0))
        return f"\u0001{len(notes) - 1}\u0001"

    v = re.sub(r"\([^()]*\)", keep, v)
    out = _anonymize_person_parts(v, fk)
    return re.sub("\u0001(\\d+)\u0001", lambda m: notes[int(m.group(1))], out)


def _anonymize_person_parts(v, fk):
    parts = re.split(r"(\s*[/\\\n,]\s*|\s+-\s+)", v)
    out = []
    for i, p in enumerate(parts):
        if i % 2 == 1:  # separator
            out.append(p)
            continue
        # keep a role description that follows a name ("רחלי זקן - מנהלת שרות"): only the leading name words change
        m = re.match(rf"^\s*((?:{WORD}(?:-{WORD})?)(?: (?:{WORD}(?:-{WORD})?)){{0,2}})(.*)$", p, re.S)
        if m and not any(w in NOT_NAMES for w in m.group(1).split()[:1]):
            prev_sep = parts[i - 1] if i > 0 else ""
            if " - " in prev_sep and re.search(rf"[{HEB}]", m.group(1)) and len(m.group(1).split()) > 1 and any(
                    w in NOT_NAMES for w in m.group(1).split()):
                out.append(p)  # role text after a dash
                continue
            out.append(fk.name(m.group(1), person=True) + m.group(2))
        else:
            out.append(p)
    return "".join(out)


def anonymize_text(v, fk, full_names, contact=False, blocked=frozenset()):
    v = EMAIL.sub(lambda m: fk.fake_email(m.group(0)), v)

    if contact:
        def before(m):
            words = m.group(1).split(" ")
            keep = []
            for w in reversed(words):  # walk back from the phone, at most 2 name words
                if len(keep) == 2 or not fk.acceptable(w, blocked):
                    break
                keep.insert(0, w)
            if not keep:
                return m.group(0)
            name = " ".join(keep)
            head = m.group(1)[: len(m.group(1)) - len(name)]
            start = m.start(1) + len(head)
            if is_protected(v, start, start + len(name)):
                return m.group(0)
            return head + fk.name(name) + m.group(2)

        def after(m):
            words = [w for w in m.group(2).split(" ")]
            if not all(fk.acceptable(w, blocked) for w in words):
                return m.group(0)
            return m.group(1) + fk.name(m.group(2))

        v = NAME_BEFORE_PHONE.sub(before, v)
        v = NAME_AFTER_PHONE.sub(after, v)
    v = MOBILE.sub(lambda m: fk.fake_mobile(m.group(0)), v)
    # full names (2+ words) learned from person cells, anywhere in the text
    for real in full_names:
        if real in v and not is_protected(v, v.find(real), v.find(real) + len(real)):
            v = v.replace(real, fk.name(real))
    return v


PLACE_HEADERS = ["עיר", "סניף", "גזרה", "איזור", "אזור"]


def collect_place_words(wb):
    words = set()
    for ws in wb.worksheets:
        cols = {}
        for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 25)):
            for c in row:
                if isinstance(c.value, str) and c.value.strip() in PLACE_HEADERS:
                    cols.setdefault(c.column, c.row)
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.column in cols and c.row > cols[c.column]:
                    words.update(re.findall(rf"[{HEB}]+", c.value))
        if ws.title.strip() in ("שינועים סולו", "שינועים טסטים"):
            for row in ws.iter_rows(min_row=4 if ws.title.strip() == "שינועים טסטים" else 1):
                for c in row:
                    if isinstance(c.value, str):
                        for part in re.split(r"[,\n]", c.value):
                            ws_ = re.findall(rf"[{HEB}]+", part)
                            if len(ws_) <= 3 and not MOBILE.search(part):
                                words.update(ws_)
    return words


def collect_real_tokens(wb):
    tokens, full = set(), set()
    for ws in wb.worksheets:
        pcols = person_columns(ws)
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.column in pcols and c.row > pcols[c.column]:
                    plain = re.sub(r"\([^()]*\)", " ", c.value.replace("\xa0", " "))  # notes in parentheses are not names
                    for name in re.findall(rf"(?:{WORD})(?: (?:{WORD})){{0,2}}", plain):
                        ws_ = [w for w in name.split() if w not in NOT_NAMES]
                        tokens.update(ws_)
                        if len(ws_) >= 2:
                            full.add(" ".join(ws_))
    return tokens, sorted(full, key=len, reverse=True)


MIXED_HEADERS = ["אנשי קשר", "מנהל סניף", "אחראיי תפעול", "אחראיי השכרה", "מנהלי אזור"]


# Leftovers the rules cannot tell apart (a name next to a role word, a garage manager's name that looks
# like a title). Keys are exact substrings of the original cell; checked by hand.
# Exact fixes for leftovers the rules cannot tell apart (a name next to a role word, a name inside a procedure).
# They contain real names, so they live in a private file that is never committed:
#   data/raw/anonymize_manual.json  ->  {"manual": {"<exact real text>": "<template>"}, "manual_cells": [["<sheet>", "<cell>"]]}
# Template placeholders: {first:<real word>} and {last:<real word>} map through the same fake-name tables.
import json as _json
import os as _os

_MANUAL_PATH = _os.environ.get("ANONYMIZE_MANUAL", _os.path.join(_os.path.dirname(__file__), "..", "..", "data", "raw", "anonymize_manual.json"))
_private = _json.load(open(_MANUAL_PATH, encoding="utf-8")) if _os.path.exists(_MANUAL_PATH) else {}
MANUAL = _private.get("manual", {})
# Whole cells that hold only a person's name, in columns that are not person columns
MANUAL_CELLS = {tuple(x) for x in _private.get("manual_cells", [])}


def apply_manual(v, fk):
    for real, tpl in MANUAL.items():
        if real in v:
            fake = re.sub(r"\{(first|last):([^}]+)\}",
                          lambda m: fk.first_name(m.group(2)) if m.group(1) == "first" else fk.last_name(m.group(2)), tpl)
            v = v.replace(real, fake)
    return v


def sheet_label(ws):
    t = ws.title.strip()
    return f"{t} (גיליון מוסתר)" if ws.sheet_state == "hidden" else t


def main(src, dst, changes_path):
    wb = openpyxl.load_workbook(src)
    tokens, full_names = collect_real_tokens(wb)
    places = collect_place_words(wb)
    full_names = [n for n in full_names if not any(w in places or w in NOT_NAMES for w in n.split())]
    blocked = frozenset(places)
    near_phone = set()
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str):
                    for m in NAME_BEFORE_PHONE.finditer(c.value.replace("\xa0", " ")):
                        near_phone.update(m.group(1).split(" ")[-2:])
    fk = Faker(tokens | near_phone)  # never hand out a fake name that is also a real one
    changes = []
    for ws in wb.worksheets:
        pcols = person_columns(ws)
        for row in ws.iter_rows():
            for c in row:
                if not isinstance(c.value, str) or not c.value.strip():
                    continue
                old = c.value
                v = old.replace("\xa0", " ").replace("‎", "").replace("‏", "")
                is_person = c.column in pcols and c.row > pcols[c.column]
                if is_person:
                    v = anonymize_person_cell(v, fk)
                v = apply_manual(v, fk)
                if (ws.title.strip(), c.coordinate) in MANUAL_CELLS:
                    v = fk.name(v.strip()) + (" " if v.endswith(" ") else "")
                v = anonymize_text(v, fk, full_names, contact=is_person or in_area(ws, c), blocked=blocked)
                if v != old.replace("\xa0", " ").replace("‎", "").replace("‏", ""):
                    c.value = v
                    kind = []
                    if EMAIL.search(old):
                        kind.append("מייל")
                    if MOBILE.search(old.replace("‎", "").replace("‏", "")):
                        kind.append("נייד")
                    heb = lambda t: re.findall(rf"[{HEB}]+", EMAIL.sub("", t))
                    if heb(old.replace("\xa0", " ")) != heb(v):
                        kind.append("שם")
                    changes.append((sheet_label(ws), c.coordinate, ", ".join(kind) or "אחר", old, v))
    wb.save(dst)

    out = openpyxl.Workbook()
    sh = out.active
    sh.title = "שינויים"
    sh.sheet_view.rightToLeft = True
    sh.append(["גיליון", "תא", "מה הוחלף", "ערך מקורי", "ערך חדש"])
    for ch in changes:
        sh.append(list(ch))
    for col, w in zip("ABCDE", (26, 8, 14, 60, 60)):
        sh.column_dimensions[col].width = w

    # summary per sheet
    from collections import Counter, defaultdict
    per = defaultdict(Counter)
    for sheet, _, kind, _, _ in changes:
        for k in kind.split(", "):
            per[sheet][k] += 1
    sm = out.create_sheet("סיכום לפי גיליון", 0)
    sm.sheet_view.rightToLeft = True
    sm.append(["גיליון", "תאים ששונו", "שמות", "ניידים", "מיילים"])
    for ws in wb.worksheets:
        t = sheet_label(ws)
        c = per.get(t, Counter())
        sm.append([t, sum(1 for ch in changes if ch[0] == t), c["שם"], c["נייד"], c["מייל"]])
    sm.column_dimensions["A"].width = 30

    # real -> fake maps, so the owner can check answers against the real file
    for title, mapping in (("מיפוי שמות פרטיים", fk.first), ("מיפוי שמות משפחה", fk.last),
                           ("מיפוי ניידים", fk.mobile), ("מיפוי מיילים", fk.email)):
        ms = out.create_sheet(title)
        ms.sheet_view.rightToLeft = True
        ms.append(["ערך מקורי", "ערך פיקטיבי"])
        for real, fake in mapping.items():
            ms.append([real, fake])
        ms.column_dimensions["A"].width = 34
        ms.column_dimensions["B"].width = 34
    out.save(changes_path)
    print(f"{len(changes)} cells changed; {len(fk.first)} first names, {len(fk.last)} last names, "
          f"{len(fk.mobile)} mobiles, {len(fk.email)} emails")
    from collections import Counter
    dup = [n for n, k in Counter(fk.first.values()).items() if k > 1]
    print(f"fake first names shared by more than one real name: {len(dup)} {dup[:10]}")


if __name__ == "__main__":
    main(*sys.argv[1:4])

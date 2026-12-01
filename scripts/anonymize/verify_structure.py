"""Check that two workbooks have the same structure, so the bot reads both the same way.

Usage: python3 -I verify_structure.py <real.xls> <fake.xls>
Compares sheet names, order, hidden state, size, and which cells are filled.
Then runs the bot's extractor on both and compares what it produces.
"""
import json
import subprocess
import sys
import tempfile

import xlrd


def shape(path):
    b = xlrd.open_workbook(path)
    out = []
    for s in b.sheets():
        filled = {(r, c) for r in range(s.nrows) for c in range(s.ncols) if str(s.cell_value(r, c)).strip()}
        out.append((s.name, s.visibility, s.nrows, s.ncols, filled))
    return out


def main(real, fake, extractor):
    a, b = shape(real), shape(fake)
    ok = True
    if [x[:4] for x in a] != [x[:4] for x in b]:
        ok = False
        print("sheet list differs")
        for x, y in zip(a, b):
            if x[:4] != y[:4]:
                print("  ", x[:4], "vs", y[:4])
    for x, y in zip(a, b):
        if x[4] != y[4]:
            ok = False
            print(f"filled cells differ in {x[0]!r}: {len(x[4] ^ y[4])} cells")
    print("workbook structure:", "SAME" if ok else "DIFFERENT")

    outs = []
    for path in (real, fake):
        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as f:
            subprocess.run([sys.executable, "-I", extractor, path, f.name], check=True, capture_output=True)
            outs.append(json.load(open(f.name, encoding="utf-8")))
    same = True
    for x, y in zip(*outs):
        fx = [sorted((r.get("fields") or {}).keys()) for r in x["records"]]
        fy = [sorted((r.get("fields") or {}).keys()) for r in y["records"]]
        sx = [r.get("section") for r in x["records"]]
        sy = [r.get("section") for r in y["records"]]
        line = f"{x['id']}: {len(x['records'])} vs {len(y['records'])} records"
        if x["id"] != y["id"] or len(x["records"]) != len(y["records"]) or fx != fy or sx != sy:
            same = False
            line += "  <-- DIFFERENT"
        print(line)
    print("bot extraction:", "SAME" if same else "DIFFERENT")
    sys.exit(0 if ok and same else 1)


if __name__ == "__main__":
    main(*sys.argv[1:4])

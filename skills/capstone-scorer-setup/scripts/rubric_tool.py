#!/usr/bin/env python3
"""Read, validate and apply the RUBRIC block in the Capstone Scorer's Code.gs.

  rubric_tool.py extract  CODE_GS               > rubric.json   # print the current rubric as JSON
  rubric_tool.py summary  RUBRIC_JSON_OR_CODE_GS                # plain-language table of the rubric
  rubric_tool.py apply    CODE_GS RUBRIC_JSON OUT_GS            # validate, then write a new Code.gs

The RUBRIC block sits between `// ===== RUBRIC START =====` and `// ===== RUBRIC END =====` and is
`var RUBRIC = { ...strict JSON... };`.
"""
import json
import re
import sys

START = "// ===== RUBRIC START ====="
END = "// ===== RUBRIC END ====="
ID_RE = re.compile(r"^[A-Za-z][A-Za-z0-9]{0,39}$")
EVIDENCE_SOURCES = {"transcript", "screenshots", "both"}


def read_block(code):
    if START not in code or END not in code:
        sys.exit("Could not find the RUBRIC START/END markers in Code.gs.")
    block = code.split(START, 1)[1].split(END, 1)[0].strip()
    m = re.match(r"^var\s+RUBRIC\s*=\s*(\{.*\})\s*;?\s*$", block, re.S)
    if not m:
        sys.exit("The RUBRIC block is not in the expected `var RUBRIC = {...};` form.")
    return json.loads(m.group(1))


def load(path):
    text = open(path, encoding="utf-8").read()
    return read_block(text) if START in text else json.loads(text)


def validate(r):
    errors = []
    if not str(r.get("title", "")).strip():
        errors.append("title is empty (for example: 'Dialpad SMB Contact Center capstone demo').")
    sections = r.get("sections") or []
    if not sections:
        errors.append("there must be at least one section.")
    seen = set()

    def check_item(c, where):
        cid = c.get("id", "")
        if not ID_RE.match(str(cid)):
            errors.append(f"{where}: id '{cid}' must start with a letter and use only letters and digits (max 40).")
        elif cid in seen:
            errors.append(f"{where}: id '{cid}' is used twice.")
        seen.add(cid)
        if not str(c.get("label", "")).strip():
            errors.append(f"{where}: label is empty.")
        pts = c.get("points")
        if not isinstance(pts, int) or isinstance(pts, bool) or pts < 1 or pts > 100:
            errors.append(f"{where}: points must be a whole number from 1 to 100 (got {pts!r}).")

    for si, s in enumerate(sections, 1):
        if not str(s.get("name", "")).strip():
            errors.append(f"section {si}: name is empty.")
        if s.get("source") not in EVIDENCE_SOURCES:
            errors.append(f"section '{s.get('name')}': source must be one of transcript, screenshots, both.")
        if not s.get("criteria"):
            errors.append(f"section '{s.get('name')}': needs at least one criterion.")
        for c in s.get("criteria") or []:
            check_item(c, f"section '{s.get('name')}'")
    for c in r.get("extraCredit") or []:
        check_item(c, "extra credit")
    if len(seen) > 60:
        errors.append(f"{len(seen)} criteria is too many to score reliably; keep it to 60 or fewer.")
    bands = r.get("resultBands") or []
    if not bands:
        errors.append("resultBands needs at least one band.")
    for b in bands:
        if not str(b.get("label", "")).strip():
            errors.append("a result band has no label.")
        mp = b.get("minPercent")
        if not isinstance(mp, (int, float)) or not 0 <= mp <= 100:
            errors.append(f"band '{b.get('label')}': minPercent must be 0-100.")
    if bands and not any(b.get("minPercent") == 0 for b in bands):
        errors.append("one result band must have minPercent 0, so every score gets a result.")
    return errors


def summary(r):
    req = sum(c["points"] for s in r["sections"] for c in s["criteria"])
    ec = sum(c["points"] for c in r.get("extraCredit") or [])
    out = [f"Rubric: {r['title']}", f"Required: {req} points   Extra credit: up to {ec} points", ""]
    for s in r["sections"]:
        tot = sum(c["points"] for c in s["criteria"])
        out.append(f"{s['name']} ({tot} pts, judged from {s['source']})")
        for c in s["criteria"]:
            out.append(f"  - {c['label']}: {c['points']} pts. {c.get('lookFor', '')}".rstrip())
        out.append("")
    if r.get("extraCredit"):
        out.append("Extra credit")
        for c in r["extraCredit"]:
            out.append(f"  - {c['label']}: {c['points']} pts. {c.get('lookFor', '')}".rstrip())
        out.append("")
    bands = sorted(r["resultBands"], key=lambda b: -b["minPercent"])
    out.append("Results: " + ", ".join(f"{b['label']} ({b['minPercent']}%+)" for b in bands))
    if r.get("scoringNotes"):
        out.append(f"Scoring notes: {r['scoringNotes']}")
    return "\n".join(out)


def main(argv):
    if len(argv) < 3:
        sys.exit(__doc__)
    cmd = argv[1]
    if cmd == "extract":
        print(json.dumps(load(argv[2]), indent=2, ensure_ascii=False))
    elif cmd == "summary":
        r = load(argv[2])
        errs = validate(r)
        print(summary(r))
        if errs:
            print("\nProblems:\n- " + "\n- ".join(errs))
            sys.exit(1)
    elif cmd == "apply":
        if len(argv) != 5:
            sys.exit(__doc__)
        code = open(argv[2], encoding="utf-8").read()
        read_block(code)  # make sure markers exist and parse
        r = load(argv[3])
        errs = validate(r)
        if errs:
            sys.exit("Rubric not applied. Problems:\n- " + "\n- ".join(errs))
        body = json.dumps(r, indent=2, ensure_ascii=False)
        before, rest = code.split(START, 1)
        after = rest.split(END, 1)[1]
        open(argv[4], "w", encoding="utf-8").write(f"{before}{START}\nvar RUBRIC = {body};\n{END}{after}")
        print(summary(r))
        print(f"\nWrote {argv[4]}")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv)

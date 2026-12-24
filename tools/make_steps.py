"""Rebuild assets/steps.json from a checkout of the Daedalus repo.
    python3 tools/make_steps.py /path/to/Daedalus
Reads tools/assembly/steps.py (moves), guide.py (which moves make each step), screws.json, and portal/src/data/assembly.json (text and screws per step)."""
import json, struct, sys
from collections import defaultdict
from pathlib import Path

repo = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(repo / "tools" / "assembly"))
from steps import MOVES          # noqa: E402
from guide import STEPS          # noqa: E402

here = Path(__file__).resolve().parent.parent
glb = (here / "assets" / "humanoid_streamlined.glb").read_bytes()
n = struct.unpack("<I", glb[12:16])[0]
names = {nd.get("name") for nd in json.loads(glb[20:20 + n])["nodes"]}
guide = json.loads((repo / "portal" / "src" / "data" / "assembly.json").read_text())["steps"]
side = lambda s: s.replace("_left", "_right")
first = lambda what: what + "*" if isinstance(what, str) else what[0].replace("_left", "")

units, k, out = {}, 0, []
def take(mv):
    global k
    unit, what, path = MOVES[k]
    parts = units.pop(what) if isinstance(what, str) else list(what)
    units.setdefault(unit, [])
    both = list(dict.fromkeys(parts + [side(p) for p in parts if "_left" in p]))
    mv.append(dict(unit=unit, parts=both, path=None if path in (None, "flexible") else [list(v) for v in path], joined=isinstance(what, str)))
    units[unit] = units[unit] + both
    k += 1

for si, (chapter, title, nms, view, text, check, times) in enumerate(STEPS):
    mv = []
    for nm in nms:
        while first(MOVES[k][1]) != nm: take(mv)       # moves added upstream after guide.py was written
        take(mv)
    nxt = next((s[2][0] for s in STEPS[si + 1:] if s[2]), None)   # wiring-only steps move no parts
    if nms or nxt is None:
        while k < len(MOVES) and first(MOVES[k][1]) != nxt: take(mv)
    w = guide[si]
    out.append(dict(n=si + 1, chapter=chapter, title=title, text=text, check=check, times=times, view=view,
                    screws=w["screws"], note=w.get("note"), start=w["start"], moves=mv))
assert k == len(MOVES)

STANDARD = (6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 30, 35)
by = defaultdict(list)
for s in json.loads((repo / "tools" / "assembly" / "screws.json").read_text()): by[(s["under"], s["thread"])].append(s)
units = defaultdict(list)
for st in out:
    st["scr"] = []
    for mi, m in enumerate(st["moves"]):
        have = [p for p in units[m["unit"]] if p not in m["parts"]]
        for a in m["parts"]:
            for b in have + m["parts"]:
                for q in {(a, b), (b, a)}:
                    for s in by.pop(q, []):
                        ln = max([x for x in STANDARD if x <= s["grip"] + s["deep"] + 0.01], default=6)
                        st["scr"].append([round(v, 2) for v in s["at"]] + [round(v, 4) for v in s["dir"]] + [s["size"], ln, int(s["csk"]), s["under"], mi])
        for u in list(units):
            if u != m["unit"]: units[u] = [p for p in units[u] if p not in m["parts"]]
        units[m["unit"]] = list(dict.fromkeys(units[m["unit"]] + m["parts"]))

missing = {p for st in out for m in st["moves"] for p in m["parts"]} - names
print(f"{len(out)} steps, {sum(len(s['scr']) for s in out)} screws, {len(by)} screw pairs left; parts not in the model: {len(missing)}")
(here / "assets" / "steps.json").write_text(json.dumps(out, separators=(",", ":")))

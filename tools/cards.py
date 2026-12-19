# -*- coding: utf-8 -*-
"""data/type_cards.txt 를 읽어 따라 치기 카드 목록으로 바꾼다(build_site.py 와 check_cards.py 가 함께 쓴다)."""
import hashlib
import io
import os
import re

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(SITE, "data", "type_cards.txt")
SEP = re.compile(r"\s+##(?=\s|$)")          # 앞뒤가 공백인 ## 만 구분 기호다(₩#,##0 의 ## 는 건드리지 않음)
KINDS = {"t": "용어", "c": "수식·SQL", "m": "명령어", "k": "단축키"}


def load(path=SRC):
    sets, cur, seen = [], None, {}
    for no, raw in enumerate(io.open(path, encoding="utf-8"), 1):
        line = raw.rstrip("\n").rstrip()
        if not line or line.startswith("# ") or line == "#":
            continue
        if line.startswith("==="):
            sid, track, name, scope = [x.strip() for x in line.strip("= ").split("|")]
            cur = dict(id=sid, track=track, name=name, scope=scope, cards=[])
            sets.append(cur)
            continue
        sec, flag, rest = line.split(" | ", 2)
        parts = [x.strip() for x in SEP.split(rest)]
        if len(parts) != 4 or not parts[0] or not parts[1] or flag.strip("*") not in KINDS:
            raise ValueError(f"{no}행 형식 오류: {line}")
        q, a, alt, note = parts
        key = f"{cur['id']}|{q}|{a}"
        cid = cur["id"] + "-" + hashlib.sha1(key.encode("utf-8")).hexdigest()[:7]   # 순서를 바꿔도 기록이 유지된다
        if cid in seen:
            raise ValueError(f"{no}행 카드 중복: {q}")
        seen[cid] = no
        card = dict(id=cid, s=sec, k=flag.strip("*"), q=q, a=a, n=note)
        if "*" in flag:
            card["c"] = 1
        if alt:
            card["alt"] = [x.strip() for x in alt.split("~~")]
        cur["cards"].append(card)
    return sets


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")
    for s in load():
        print(s["id"], s["name"], len(s["cards"]), "장 · 핵심", sum(c.get("c", 0) for c in s["cards"]), "장")

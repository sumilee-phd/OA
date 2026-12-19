# -*- coding: utf-8 -*-
"""따라 치기 카드의 정답을 교재 원고와 대조한다(저장소 밖 원고가 있어야 실행됨).

python tools/check_cards.py
  1) 정답이나 다른 표기가 근거 절의 본문에 그대로 있는지(띄어쓰기·표 기호 무시)
  2) 계산·코드 카드는 직접 실행한 값과 같은지(Python, 정수 연산)
  3) 수식·SQL 카드는 tools/check_cards.js 가 실기 시뮬레이터 엔진으로 실행해 교재의 확정값과 대조
하나라도 어긋나면 종료 코드 1.
"""
import io
import json
import math
import os
import re
import subprocess
import sys

import cards

sys.stdout.reconfigure(encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(cards.SITE))
MS = os.path.join(ROOT, "20_원고")


def squash(t):
    t = t.replace("\\|", "|").replace("`", "").replace("“", '"').replace("”", '"').replace("−", "-")
    return re.sub(r"\s+", "", t).lower()


_cache = {}


def section(sec):
    """절 번호의 본문. p06 은 2권 SQL 사전."""
    if sec in _cache:
        return _cache[sec]
    if sec == "p06":
        text = io.open(os.path.join(MS, "2권", "p06_SQL사전.md"), encoding="utf-8").read()
    else:
        ch = int(sec.split(".")[0])
        path = os.path.join(MS, f"ch{ch:02d}.md") if ch <= 8 else os.path.join(MS, "2권", f"ch{ch:02d}.md")
        full = io.open(path, encoding="utf-8").read()
        m = re.search(rf"^## {re.escape(sec)} .*?(?=^## |\Z)", full, flags=re.M | re.S)
        if not m:
            raise SystemExit(f"절을 찾지 못함: {sec}")
        text = m.group(0)
        if ch == 12 or ch == 13 or ch == 15:
            text += full.split("\n## ", 1)[0]              # 장 첫머리의 지시문 표
        if ch == 9:
            text += io.open(os.path.join(MS, "ch01.md"), encoding="utf-8").read()   # 1.4절 출력 공통 조건
            text += full
    _cache[sec] = squash(text)
    return _cache[sec]


# 짧은 값은 본문에 우연히 있을 수 있으므로 직접 계산한 값과도 비교한다
ctrunc = lambda a, b: int(a / b)
a5 = [10, 20, 30, 40, 50]
CALC = {
    "C에서 7 / 2의 값": str(ctrunc(7, 2)),
    "C에서 -7 % 2의 값": str(-7 - 2 * ctrunc(-7, 2)),
    "C에서 1 << 3의 값": str(1 << 3),
    "C에서 6 & 3의 값": str(6 & 3),
    "C에서 (int)3.99의 값": str(int(3.99)),
    "for (i = 1; i <= 100; i++)가 끝난 뒤 i의 값": str(next(i for i in range(1, 200) if not i <= 100)),
    "Python에서 -7 // 2의 값": str(-7 // 2),
    "Python에서 7 / 2의 값": str(7 / 2),
    "a = [10, 20, 30, 40, 50]일 때 Python a[1:4]": str(a5[1:4]),
    "Python range(1, 6)이 만드는 마지막 정수": str(list(range(1, 6))[-1]),
    "=INT(-3.5)의 결과": str(math.floor(-3.5)),
    "호스트 비트가 6개인 서브넷에서 쓸 수 있는 호스트 수": str(2 ** 6 - 2),
    "프리픽스 /26의 서브넷 마스크": ".".join(str((0xFFFFFFFF << 6 & 0xFFFFFFFF) >> s & 255) for s in (24, 16, 8, 0)),
    "권한 rwxr-xr--를 나타내는 chmod 숫자": "".join(str(sum(v for c, v in zip(t, (4, 2, 1)) if c != "-")) for t in ("rwx", "r-x", "r--")),
}


def main():
    sets = cards.load()
    bad, n = [], 0
    used = set()
    for s in sets:
        for c in s["cards"]:
            n += 1
            body = section(c["s"])
            if not any(squash(x) in body for x in [c["a"], *c.get("alt", [])]):
                bad.append(f"{s['id']} {c['s']} 본문에 없음: {c['a']}")
            if c["q"] in CALC:
                used.add(c["q"])
                if CALC[c["q"]] != c["a"]:
                    bad.append(f"{s['id']} {c['s']} 계산값 {CALC[c['q']]} ≠ {c['a']}")
            if re.search(r"단추|기출|\d+회독", c["q"] + c["a"] + c["n"]):
                bad.append(f"{s['id']} 금지 표현: {c['q']}")
    for q in CALC.keys() - used:
        bad.append("계산표의 질문이 카드에 없음: " + q)
    core = {s["id"]: sum(c.get("c", 0) for c in s["cards"]) for s in sets}
    for k, v in core.items():
        if v % 10:
            bad.append(f"{k} 핵심 카드가 10장 단위가 아님: {v}")
    print(f"카드 {n}장 · 원고 대조·계산 불일치 {len(bad)}")
    for b in bad:
        print("  ", b)
    node = subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "check_cards.js")],
                          input=json.dumps(sets, ensure_ascii=False), capture_output=True, text=True, encoding="utf-8")
    print((node.stdout + node.stderr).strip())
    return 1 if bad or node.returncode else 0


if __name__ == "__main__":
    sys.exit(main())

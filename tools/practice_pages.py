# -*- coding: utf-8 -*-
"""공부 방법(/study/)·따라 치기(/type/) 두 쪽을 만든다(2026-12-19). build_site.py 가 부른다.

코스 원본은 data/study.json, 카드 원본은 data/type_cards.txt 이다. 화면 동작은 assets/study.js·type.js, 함께 쓰는 시계는 practice.js.
절별 문항 배분은 CBT 문제은행(모의고사 3회 180문항)에서 세므로 은행이 바뀌면 다시 만든다.
링크 낱말이 가리키는 세트·장·과제가 없으면 멈춘다.
"""
import hashlib
import html
import io
import json
import os
import re
from collections import Counter
from urllib.parse import urlparse

import cards

E = html.escape
TOOLS = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(TOOLS)
ASSET = os.path.dirname(SITE)
ROOT = os.path.dirname(ASSET)
ROUND = 10                                                       # type.js 의 ROUND 와 같은 값
TASKS = {"equip:0": "작업표·그래프", "equip:1": "피벗테이블", "equip:2": "조회화면", "equip:3": "보고서", "equip:4": "슬라이드",
         "equip": "5매 이어서", "ch15:0": "유형 과제", "mock1": "모의 1세트", "mock2": "모의 2세트", "mock3": "모의 3세트", "mock4": "모의 4세트"}


def jread(*p):
    return json.load(io.open(os.path.join(*p), encoding="utf-8"))


def embed(i, data):
    s = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    return f'<script type="application/json" id="{i}">{s}</script>'


def asset(name):
    """파일 내용이 바뀌면 주소도 바뀌게 해, 브라우저에 남은 옛 파일과 새 쪽이 섞이지 않게 한다."""
    h = hashlib.sha256(io.open(os.path.join(SITE, "assets", name), "rb").read()).hexdigest()[:8]
    return f"../assets/{name}?v={h}"


def local(url, base):
    """같은 도메인의 웹앱은 경로만 쓴다(브라우저 저장 기록을 함께 읽는 범위와 같음)."""
    a, b = urlparse(url), urlparse(base)
    return a.path if a.netloc == b.netloc else url


def n_rounds(n):
    r = -(-n // ROUND)
    return r - 1 if r > 1 and 0 < n % ROUND < 4 else r


def decks(sets):
    out = {}
    for s in sets:
        if s["track"] == "w":
            subj = s["name"].split()[0]                           # 1과목
            for c in sorted({k["s"].split(".")[0] for k in s["cards"]}):
                n = sum(k["s"].split(".")[0] == c for k in s["cards"])
                out[f"{s['id']}.c{c}"] = dict(name=f"{c}장 카드 {n}장", n=n_rounds(n))
        else:
            subj = s["name"]
        core = sum(k.get("c", 0) for k in s["cards"])
        out[f"{s['id']}.core"] = dict(name=f"{subj} 핵심 {core}장", n=n_rounds(core))
        out[f"{s['id']}.all"] = dict(name=f"{subj} 전체 {len(s['cards'])}장", n=n_rounds(len(s["cards"])))
    return out


def check_links(study, dk, chapters, exams):
    bad = []
    for t in study["tracks"]:
        for c in t["courses"]:
            for p in c["parts"]:
                for m, title, ref, do, links in p["b"]:
                    for tok in links:
                        a = tok.split(":")
                        ok = ((a[0] == "type" and (a[1] == "wrong" and a[2] == t["id"] or f"{a[1]}.{a[2] if len(a) > 2 else 'all'}" in dk))
                              or (a[0] == "cbt" and a[1] in chapters and 1 <= int(a[2].split("-")[0]) <= int(a[2].split("-")[1]) <= chapters[a[1]])
                              or (a[0] == "mock" and a[1] in exams) or tok in ("wrong", "files")
                              or (a[0] == "sim" and ":".join(a[1:]) in TASKS))
                        if not ok:
                            bad.append(f"{c['id']} {title}: {tok}")
                    # 「문항 22개」처럼 적은 수와 링크 범위의 합을 대조
                    q = re.search(r"문항 (\d+)개", title)
                    n = sum(int(x.split(":")[2].split("-")[1]) - int(x.split(":")[2].split("-")[0]) + 1 for x in links if x.startswith("cbt:"))
                    if q and int(q.group(1)) != n:
                        bad.append(f"{c['id']} {title}: 링크 문항 {n}개")
                    k = re.search(r"카드 (\d+)장", title)
                    tot = [int(re.search(r"(\d+)장$", dk[f"{x.split(':')[1]}.{(x.split(':') + ['all'])[2]}"]["name"]).group(1))
                           for x in links if x.startswith("type:") and "wrong" not in x]
                    if k and int(k.group(1)) not in (sum(tot), max(tot)):
                        bad.append(f"{c['id']} {title}: 링크 카드 {tot}")
    if bad:
        raise SystemExit("공부 방법 코스의 링크 오류\n  " + "\n  ".join(bad))


def sec_titles():
    out = {}
    for n in range(2, 9):
        for m in re.finditer(r"^## (\d\.\d) (.+)$", io.open(os.path.join(ROOT, "20_원고", f"ch{n:02d}.md"), encoding="utf-8").read(), flags=re.M):
            out[m.group(1)] = re.sub(r"\([A-Z].*\)$", "", m.group(2)).strip()
    return out


def exam_rows():
    md = io.open(os.path.join(ROOT, "20_원고", "ch01.md"), encoding="utf-8").read()
    part = md[md.index("> 표 1-3."):]
    rows = [[c.strip() for c in l.strip("|").split("|")] for l in re.findall(r"^\|.+\|$", part, flags=re.M)[:10]]
    return rows[0], [r for r in rows[2:] if r[0] != "심사기준일"]


def time_rows():
    md = io.open(os.path.join(ROOT, "20_원고", "2권", "ch09.md"), encoding="utf-8").read()
    part = md[md.index("> 표 9-2."):]
    rows = [[c.strip() for c in l.strip("|").split("|")] for l in re.findall(r"^\|.+\|$", part, flags=re.M)[:9]][2:]
    assert sum(int(r[3].rstrip("분")) for r in rows) == 120
    return rows


def study_page(page, band, cfg):
    bank = jread(ASSET, "cbt", "data", "bank.json")
    sets = cards.load()
    dk = decks(sets)
    chapters = {c["id"]: len(c["questionIds"]) for c in bank["chapters"]}
    study = jread(SITE, "data", "study.json")
    check_links(study, dk, chapters, {e["id"] for e in bank["exams"]})
    base = cfg["base_url"]
    data = dict(tracks=study["tracks"], decks=dk, chapters=chapters, tasks=TASKS, cardTrack={s["id"]: s["track"] for s in sets},
                cbt=local(cfg["cbt_url"], base), sim=local(cfg["sim_url"], base))

    cnt = Counter(q["section"] for q in bank["questions"] if q["set"][0] == "m")
    total = sum(cnt.values())
    title = sec_titles()
    top = sorted((s for s in cnt if cnt[s] >= 9), key=lambda s: (-cnt[s], s))
    tsum = sum(cnt[s] for s in top)
    top_rows = "".join(f'<tr><td class="num">{s}</td><td>{E(title[s])}</td><td class="num">{cnt[s]}</td></tr>' for s in top)
    head, rows = exam_rows()
    sched = "".join("<tr><th scope=\"row\">" + E(r[0]) + "</th>" + "".join(f'<td class="num">{E(c)}</td>' for c in r[1:]) + "</tr>" for r in rows)
    trows = "".join(f'<tr><td>{E(r[2])}</td><td class="num">{r[3]}</td><td class="num">{E(r[4])}</td></tr>' for r in time_rows())

    body = f"""<main><div class="wrap">
{band('STUDY', '공부 방법', '남은 기간별 코스 · 15~120분 묶음')}
<div class="page-intro"><p>필기와 실기 학습을 3시간부터 한 달까지 5개 코스로 나눴습니다. 코스를 고르면 지금 할 묶음 1개와 문항·과제 링크를 표시합니다.</p><p class="resume" id="s-resume" hidden></p></div>
<noscript><div class="box warn"><span class="lab">안내</span><p>코스 화면은 자바스크립트를 켠 브라우저에서 열립니다. 아래 학습 방법과 시험 일정은 그대로 볼 수 있습니다.</p></div></noscript>
<section class="sec" id="course">
<div class="sec-h"><span class="no">01</span><h2>코스 선택</h2><span class="sub">기록은 이 브라우저에만 저장됩니다</span></div>
<div class="pickrow"><div class="seg" id="s-track" role="group" aria-label="시험 선택"></div><p class="info" id="s-info"></p></div>
<div class="examrow"><label for="s-exam">시험일</label><input type="date" id="s-exam" min="2026-12-01" max="2028-12-31"><p id="s-dday"></p></div>
<div class="courses" id="s-courses" role="group" aria-label="코스"></div>
<p class="note-line" id="s-note"></p>
</section>
<section class="sec" id="now">
<div class="sec-h"><span class="no">02</span><h2>지금 할 묶음</h2></div>
<div class="prog" id="s-bar"></div>
<div class="nowcard" id="s-now"></div>
</section>
<section class="sec">
<div class="sec-h"><span class="no">03</span><h2>전체 일정</h2><span class="sub">마친 묶음은 표시합니다</span></div>
<div id="s-plan"></div>
</section>
<section class="sec">
<div class="sec-h"><span class="no">04</span><h2>단기 학습 방법</h2></div>
<ol class="rules" data-for="w">
<li><span><b>25분 학습, 5분 휴식</b><br>한 번에 1개 묶음만 엽니다. 시계가 끝나면 쉬고 다음 묶음으로 넘어갑니다.</span></li>
<li><span><b>읽은 절의 문항 바로 풀기</b><br>CBT는 문항마다 정답과 해설을 표시합니다. 맞힌 문항의 해설은 건너뛰어도 됩니다.</span></li>
<li><span><b>보고 치기, 가리고 치기</b><br>카드 10장을 보고 친 뒤 같은 10장을 가리고 칩니다. 틀린 카드는 따로 모입니다.</span></li>
<li><span><b>과목당 8문항 먼저</b><br>1개 과목이라도 8문항에 못 미치면 불합격입니다. 가장 낮은 과목부터 보완합니다.</span></li>
<li><span><b>모의고사 60문항, 60분</b><br>시험 시간은 90분입니다. 60분에 1번 풀면 표시한 문항과 답안 확인에 30분이 남습니다.</span></li>
<li><span><b>오답은 같은 날 다시 풀기</b><br>맞히면 오답 목록에서 빠집니다. 다시 틀린 문항만 교재의 해당 절로 돌아갑니다.</span></li>
</ol>
<ol class="rules" data-for="p" hidden>
<li><span><b>출력물 1매씩 완성</b><br>작업 1개를 미리 보기까지 마친 뒤 다음 작업으로 넘어갑니다.</span></li>
<li><span><b>수식과 SQL 문 먼저 치기</b><br>카드 10장을 치고 작업을 시작합니다. 시험에서 직접 입력하는 글자입니다.</span></li>
<li><span><b>시뮬레이터 다음에 실제 Office</b><br>시뮬레이터로 순서와 값을 확인하고, 실습 파일로 같은 작업을 다시 합니다.</span></li>
<li><span><b>실격 항목 먼저 확인</b><br>세부작업 누락, 수식 미작성, SQL 공란, 파일과 출력물 불일치는 점수와 관계없이 실격입니다.</span></li>
<li><span><b>작업마다 시간 기록</b><br>2시간 안에 5매를 출력합니다. 아래 시간표보다 오래 걸린 작업을 먼저 다시 합니다.</span></li>
<li><span><b>틀린 작업만 처음부터</b><br>채점에서 가장 낮은 작업 1개를 다시 만듭니다. 이미 맞은 작업은 반복하지 않습니다.</span></li>
</ol>
<div data-for="w" class="two">
<div><h3>문항이 많은 {len(top)}개 절</h3>
<div class="tbl-wrap"><table><thead><tr><th scope="col">절</th><th scope="col">내용</th><th scope="col">문항</th></tr></thead><tbody>{top_rows}</tbody></table></div>
<p class="src">교재 모의고사 3회 {total}문항의 절별 배분입니다. {len(top)}개 절이 {tsum}문항({round(tsum / total * 100)}%)입니다. 실제 시험의 출제 비율은 공개되지 않습니다.</p></div>
<div><h3>합격 기준</h3>
<div class="tbl-wrap"><table><thead><tr><th scope="col">구분</th><th scope="col">기준</th><th scope="col">학습 목표</th></tr></thead><tbody>
<tr><td>과목별 20문항</td><td class="num">8문항 이상</td><td class="num">12문항</td></tr><tr><td>합계 60문항</td><td class="num">36문항 이상</td><td class="num">42문항</td></tr><tr><td>시험 시간</td><td class="num">90분</td><td class="num">60분에 1번 풀기</td></tr></tbody></table></div>
<p class="src">기준은 1권 1장, 학습 목표는 이 책에서 정한 값입니다.</p></div>
</div>
<div data-for="p" class="two" hidden>
<div><h3>실기 2시간 배분</h3>
<div class="tbl-wrap"><table><thead><tr><th scope="col">세부작업</th><th scope="col">시간</th><th scope="col">교재</th></tr></thead><tbody>{trows}</tbody></table></div>
<p class="src">2권 표 9-2의 권장 배분입니다. 작업 순서는 수험자가 정합니다.</p></div>
<div><h3>합격 기준</h3>
<div class="tbl-wrap"><table><thead><tr><th scope="col">구분</th><th scope="col">기준</th></tr></thead><tbody>
<tr><td>점수</td><td class="num">100점 만점에 60점 이상</td></tr><tr><td>제출</td><td>출력물 5매와 답안 표지, 작업 파일</td></tr><tr><td>시간</td><td class="num">2시간 정도</td></tr></tbody></table></div>
<p class="src">실격 항목은 2권 9장에 있습니다.</p></div>
</div>
</section>
<section class="sec">
<div class="sec-h"><span class="no">05</span><h2>2027년 시험 일정</h2><span class="sub">월.일</span></div>
<div class="tbl-wrap"><table><thead><tr>{''.join(f'<th scope="col">{E(c)}</th>' for c in head)}</tr></thead><tbody>{sched}</tbody></table></div>
<p class="src">2027년도 국가기술자격 검정시행계획(고용노동부 공고 제2026-518호)의 기사·산업기사 일정입니다. 원서 접수 전에 <a href="https://www.q-net.or.kr/" target="_blank" rel="noopener">큐넷</a>의 최신 공고를 확인합니다.</p>
</section>
</div></main>
{embed('study-data', data)}
<script src="{asset('practice.js')}"></script>
<script src="{asset('study.js')}"></script>"""
    return page("study/", "공부 방법 - 사무자동화산업기사 교재 지원", body,
                "사무자동화산업기사 필기·실기 공부 방법: 3시간, 1일, 3일, 7일, 한 달 코스와 15~120분 학습 묶음, 2027년 시험 일정",
                head=f'<link rel="stylesheet" href="{asset("practice.css")}">')


def type_page(page, band):
    sets = cards.load()
    n = sum(len(s["cards"]) for s in sets)
    body = f"""<main><div class="wrap">
{band('TYPE', '따라 치기', f'카드 {n}장 · 10장씩 1회차')}
<div class="page-intro"><p>10장을 보고 친 뒤 같은 10장을 가리고 칩니다. 정답이 맞으면 바로 다음 카드로 넘어갑니다.</p></div>
<section class="type-sec"><div id="type-app"><noscript><div class="box warn"><span class="lab">안내</span><p>따라 치기는 자바스크립트를 켠 브라우저에서 열립니다.</p></div></noscript></div></section>
</div></main>
{embed('type-data', dict(sets=sets))}
<script src="{asset('practice.js')}"></script>
<script src="{asset('type.js')}"></script>"""
    return page("type/", "따라 치기 - 사무자동화산업기사 교재 지원", body,
                f"사무자동화산업기사 용어·함수·SQL·단축키 카드 {n}장 따라 치기: 보고 치기, 가리고 치기, 틀린 카드 다시 치기",
                head=f'<link rel="stylesheet" href="{asset("practice.css")}">'), n

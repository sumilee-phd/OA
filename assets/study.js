/* 공부 방법(2026-12-19): 남은 기간에 맞는 코스를 고르고 지금 할 묶음 1개를 크게 보여 준다. 코스 원본은 data/study.json */
(() => {
  'use strict';
  const { read, write, peek, esc, span, startClock } = window.OAP;
  const D = JSON.parse(document.getElementById('study-data').textContent);
  const KEY = 'oa-study-v1';
  const $ = (id) => document.getElementById(id);
  const TRACK = new Map(D.tracks.map((t) => [t.id, t]));
  let state = read(KEY, { track: 'w', course: {}, exam: {}, done: {} });
  if (!TRACK.has(state.track)) state.track = 'w';
  const save = () => write(KEY, state);

  const track = () => TRACK.get(state.track);
  const courseOf = (t, id) => t.courses.find((c) => c.id === id);
  const course = () => courseOf(track(), state.course[state.track]) || track().courses[1];      // 처음에는 1일 코스
  const blocks = (c) => c.parts.flatMap((p, i) => p.b.map((b, j) => ({ key: `${c.id}.${i}.${j}`, part: i, no: j, m: b[0], t: b[1], ref: b[2], d: b[3], links: b[4] })));
  const isDone = (b) => !!state.done[b.key];

  /* ---------------------------------------------------------------- 날짜 */
  const DAY = 86400000;
  const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
  const left = () => { const d = parse(state.exam[state.track]); return d ? Math.round((d - today()) / DAY) : null; };
  const md = (d) => `${d.getMonth() + 1}.${d.getDate()}(${'일월화수목금토'[d.getDay()]})`;
  const fits = (n) => [...track().courses].reverse().find((c) => c.days <= n) || track().courses[0];
  /* 시험 전날 마치도록 거꾸로 배치한 날짜. 1일·3시간 코스는 하루이므로 표시하지 않음 */
  function dateOf(c, i) {
    const n = left();
    if (n === null || c.days < 2 || n < c.days) return '';
    return md(new Date(parse(state.exam[state.track]).getTime() - (c.days - i) * DAY + 3600000));
  }

  /* ---------------------------------------------------------------- 링크와 다른 쪽의 기록(읽기만 함) */
  function link(tok) {
    const p = tok.split(':');
    if (p[0] === 'type') {
      if (p[1] === 'wrong') {
        const w = (peek('oa-type-v1') || {}).wrong || {};
        const n = Object.keys(w).filter((id) => D.cardTrack[id.split('-')[0]] === p[2]).length;
        return { href: `../type/?wrong=${p[2]}`, tag: '따라 치기', text: '틀린 카드', rec: `${n}장` };
      }
      const part = p[2] || 'all', s = D.decks[`${p[1]}.${part}`];
      const rs = (peek('oa-type-v1') || {}).rounds || {};
      const hit = (mode) => Array.from({ length: s.n }, (_, i) => rs[`${p[1]}.${part}.${i}`]).filter((r) => r && r[mode]).length;
      const see = hit('see'), hide = hit('hide');
      return { href: `../type/?set=${p[1]}&part=${part}`, tag: '따라 치기', text: s.name, rec: see || hide ? `보고 ${see}/${s.n} · 가리고 ${hide}/${s.n}` : '' };
    }
    const cbt = peek('oa-cbt-v1') || {}, res = cbt.results || {};
    if (p[0] === 'cbt') {
      const [a, b] = p[2].split('-').map(Number), total = D.chapters[p[1]];
      const r = res[a === 1 && b === total ? p[1] : `${p[1]}.${a}-${b}`];
      return { href: `${D.cbt}?chapter=${p[1]}&from=${a}&to=${b}`, tag: 'CBT', text: `${p[1].slice(1)}장 ${a}~${b}번`, rec: r ? `최근 ${r.correct}/${r.ids.length}` : '' };
    }
    if (p[0] === 'mock') {
      const r = res[p[1]];
      return { href: `${D.cbt}?mock=${p[1]}`, tag: 'CBT', text: `모의고사 ${p[1].slice(1)}회`, rec: r ? `최근 ${r.correct}/60 ${r.pass ? '합격' : '불합격'}` : '' };
    }
    if (p[0] === 'wrong') {
      const n = Object.values(cbt.log || {}).filter((l) => l && l.last === false).length;
      return { href: `${D.cbt}?wrong=1`, tag: 'CBT', text: '오답 다시 풀기', rec: `${n}문항` };
    }
    if (p[0] === 'sim') {
      const id = p.slice(1).join(':');
      let on = null; try { on = localStorage.getItem('oa-sim-v1:session:' + id); } catch { /* 없음 */ }
      return { href: `${D.sim}?task=${id}`, tag: '시뮬레이터', text: D.tasks[id], rec: on && on !== 'null' ? '진행 중' : 'PC 전용' };
    }
    return { href: '../files/', tag: '파일', text: '실습 파일', rec: '' };
  }
  const linkHtml = (tok, big) => {
    const l = link(tok);
    return big ? `<a class="go" href="${esc(l.href)}"><span class="k">${l.tag}</span><b>${esc(l.text)}</b>${l.rec ? `<span class="num">${esc(l.rec)}</span>` : ''}</a>`
      : `<a href="${esc(l.href)}">${l.tag} ${esc(l.text)}</a>${l.rec && !/PC 전용|^0/.test(l.rec) ? ` <span class="num rec">${esc(l.rec)}</span>` : ''}`;
  };

  /* ---------------------------------------------------------------- 화면 */
  let openPart = null;
  function render() {
    const t = track(), c = course(), bs = blocks(c), n = left();
    const now = bs.find((b) => !isDone(b));
    const doneN = bs.filter(isDone).length, rest = bs.filter((b) => !isDone(b)).reduce((s, b) => s + b.m, 0);
    const best = n === null || n < 0 ? null : fits(n);

    document.querySelectorAll('[data-for]').forEach((x) => { x.hidden = x.dataset.for !== t.id; });
    $('s-track').innerHTML = D.tracks.map((x) => `<button type="button" data-act="track" data-v="${x.id}" aria-pressed="${x.id === t.id}">${x.name}</button>`).join('');
    $('s-info').textContent = t.info;
    const input = $('s-exam');
    if (document.activeElement !== input) input.value = state.exam[t.id] || '';
    $('s-dday').innerHTML = n === null ? '시험일을 넣으면 남은 날에 맞는 코스를 표시합니다.'
      : n < 0 ? '지난 날짜입니다. 시험일을 다시 선택합니다.'
        : `<b class="num">${n === 0 ? '시험 당일' : `${n}일 전`}</b> ${best.name} 코스가 맞습니다.`;

    $('s-courses').innerHTML = t.courses.map((x) => {
      const xb = blocks(x), dn = xb.filter(isDone).length, sum = xb.reduce((s, b) => s + b.m, 0);
      return `<button type="button" class="course" data-act="course" data-v="${x.id}" aria-pressed="${x.id === c.id}">
        ${best && best.id === x.id ? '<span class="pick">권장</span>' : ''}<b>${x.name}</b><span>${esc(x.when)}</span>
        <span class="num">${x.days > 1 ? `하루 평균 ${span(Math.round(sum / x.days / 5) * 5)}` : `모두 ${span(sum)}`}</span>
        <span class="num">${dn ? `${dn}/${xb.length} 완료` : `${xb.length}개 묶음`}</span></button>`;
    }).join('');
    $('s-note').textContent = c.note + (dateOf(c, 0) ? ' 일정의 날짜는 시험 전날 마치는 기준입니다.' : '');

    $('s-resume').hidden = !(doneN && now);
    if (doneN && now) $('s-resume').innerHTML = `<a class="btn small" href="#now">이어서 하기</a><span>${t.name} ${c.name} 코스 <span class="num">${doneN}/${bs.length}</span> · ${esc(now.t)}</span>`;

    const pct = Math.round((doneN / bs.length) * 100);
    $('s-bar').innerHTML = `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${bs.length}" aria-valuenow="${doneN}" aria-label="코스 진행"><i style="width:${pct}%"></i></div>
      <p class="num">${doneN}/${bs.length} 완료${now ? ` · 남은 학습 ${span(rest)}` : ''}</p>`;

    if (now) {
      const p = c.parts[now.part], dt = dateOf(c, now.part);
      const turns = now.m > 30 && now.m < 110 && !now.links.some((l) => /^mock/.test(l)) ? `25분씩 ${Math.round(now.m / 25)}번` : '';
      $('s-now').innerHTML = `<p class="where">${esc(p.t)}${dt ? ` · ${dt}` : ''} <span class="num">${now.no + 1}/${p.b.length}</span></p>
        <h3>${esc(now.t)}</h3>
        <p class="meta"><span class="min num">${now.m}분</span>${turns ? `<span class="num">${turns}</span>` : ''}${now.ref ? `<span class="ref">${esc(now.ref)}</span>` : ''}</p>
        <p class="do">${esc(now.d)}</p>
        ${now.links.length ? `<div class="gos">${now.links.map((l) => linkHtml(l, true)).join('')}</div>` : ''}
        <div class="acts"><button type="button" class="btn" data-act="done" data-v="${now.key}">완료, 다음 묶음</button>
          <button type="button" class="btn light" data-act="clock" data-v="${now.m >= 60 && (now.links.some((l) => /^mock/.test(l)) || now.m >= 120) ? now.m : Math.min(25, now.m)}">${now.m >= 60 && (now.links.some((l) => /^mock/.test(l)) || now.m >= 120) ? now.m : Math.min(25, now.m)}분 시계 시작</button></div>`;
    } else {
      const other = t.id === 'w' ? '필기에 합격하면 위에서 실기를 선택해 이어서 학습합니다.' : '출력 전 점검표와 준비물을 확인합니다.';
      $('s-now').innerHTML = `<p class="where">${t.name} ${c.name} 코스</p><h3>모든 묶음 완료</h3><p class="do">${other}</p>
        <div class="acts"><button type="button" class="btn light" data-act="clear">이 코스 다시 시작</button></div>`;
    }

    const open = openPart === null ? (now ? now.part : -1) : openPart;
    $('s-plan').innerHTML = c.parts.map((p, i) => {
      const pb = bs.filter((b) => b.part === i), dn = pb.filter(isDone).length, dt = dateOf(c, i);
      return `<details class="day${dn === pb.length ? ' ok' : ''}" data-i="${i}" ${i === open ? 'open' : ''}>
        <summary><b>${esc(p.t)}</b>${dt ? `<span class="num">${dt}</span>` : ''}<span class="num r">${span(pb.reduce((s, b) => s + b.m, 0))} · ${dn}/${pb.length}</span></summary>
        <ul>${pb.map((b) => `<li class="${isDone(b) ? 'ok' : ''}${now && now.key === b.key ? ' now' : ''}"><label><input type="checkbox" data-key="${b.key}" ${isDone(b) ? 'checked' : ''}>
          <span class="num">${b.m}분</span><span class="tt"><b>${esc(b.t)}</b>${b.ref ? ` <span class="ref">${esc(b.ref)}</span>` : ''}</span></label>
          ${b.links.length ? `<p class="ln">${b.links.map((l) => linkHtml(l)).join(' · ')}</p>` : ''}</li>`).join('')}</ul></details>`;
    }).join('') + (doneN ? '<p class="reset"><button type="button" class="linkish" data-act="clear">이 코스의 완료 표시 지우기</button></p>' : '');
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act, v = b.dataset.v;
    if (a === 'track') { state.track = v; openPart = null; }
    else if (a === 'course') { state.course[state.track] = v; openPart = null; }
    else if (a === 'done') { state.done[v] = Date.now(); openPart = null; }
    else if (a === 'clock') { startClock(Number(v), $('s-now').querySelector('h3').textContent); return; }
    else if (a === 'clear') {
      if (!confirm(`${track().name} ${course().name} 코스의 완료 표시를 모두 지웁니다.`)) return;
      blocks(course()).forEach((x) => delete state.done[x.key]); openPart = null;
    } else return;
    save(); render();
    const again = a === 'done' ? $('s-now').querySelector('.btn') : document.querySelector(`[data-act="${a}"][data-v="${v}"]`);
    if (again) again.focus({ preventScroll: true });
    if (a === 'done') $('now').scrollIntoView({ block: 'start', behavior: 'auto' });
  });
  $('s-plan').addEventListener('change', (e) => {
    const k = e.target.dataset.key;
    if (!k) return;
    openPart = Number(k.split('.')[1]);
    if (e.target.checked) state.done[k] = Date.now(); else delete state.done[k];
    save(); render();
    const again = document.querySelector(`[data-key="${k}"]`);
    if (again) again.focus({ preventScroll: true });
  });
  $('s-exam').addEventListener('change', (e) => {
    const v = e.target.value, had = !!state.exam[state.track];
    if (parse(v)) state.exam[state.track] = v; else delete state.exam[state.track];
    const n = left(), cur = course();
    /* 아직 시작하지 않은 코스라면 남은 날에 맞는 코스로 바꾼다 */
    if (n !== null && n >= 0 && !blocks(cur).some(isDone)) state.course[state.track] = fits(n).id;
    openPart = null;
    save(); render();
    if (!had && n !== null) $('s-dday').setAttribute('role', 'status');
  });
  addEventListener('pageshow', (e) => { if (e.persisted) { state = read(KEY, state); render(); } });      // 뒤로 가기로 돌아온 경우
  addEventListener('storage', (e) => { if (e.key === KEY) state = read(KEY, state); render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

  const q = new URLSearchParams(location.search);
  if (TRACK.has(q.get('track'))) state.track = q.get('track');
  const qc = q.get('course');
  if (qc) D.tracks.forEach((t) => { if (courseOf(t, qc)) { state.track = t.id; state.course[t.id] = qc; } });
  if (location.search) { save(); history.replaceState(null, '', location.pathname + location.hash); }
  render();
})();

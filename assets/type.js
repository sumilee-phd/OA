/* 따라 치기(2026-12-19): 카드 10장을 보고 치고, 같은 카드를 가리고 친다. 카드 원본은 data/type_cards.txt */
(() => {
  'use strict';
  const { read, write, esc, mmss } = window.OAP;
  const DATA = JSON.parse(document.getElementById('type-data').textContent);
  const root = document.getElementById('type-app');
  const KEY = 'oa-type-v1';
  const ROUND = 10;
  const KIND = { t: '용어', c: '수식·코드', m: '명령어', k: '단축키' };
  const SETS = new Map(DATA.sets.map((s) => [s.id, s]));
  const CARD = new Map();
  DATA.sets.forEach((s) => s.cards.forEach((c) => { c.set = s; CARD.set(c.id, c); }));

  const load = () => {
    const s = read(KEY, { track: 'w', rounds: {}, wrong: {}, last: null });
    for (const id of Object.keys(s.wrong)) if (!CARD.has(id)) delete s.wrong[id];
    return s;
  };
  let state = load();
  const save = () => write(KEY, state);

  /* ---------------------------------------------------------------- 카드 묶음 */
  const chOf = (c) => c.s.split('.')[0];
  function partsOf(set) {
    const list = [{ p: 'core', name: '핵심' }];
    if (set.track === 'w') [...new Set(set.cards.map(chOf))].forEach((n) => list.push({ p: 'c' + n, name: n + '장' }));
    list.push({ p: 'all', name: '전체' });
    return list;
  }
  function deck(setId, part) {
    const set = SETS.get(setId);
    if (!set) return null;
    const def = partsOf(set).find((x) => x.p === part) || partsOf(set)[0];
    const cards = set.cards.filter((c) => (def.p === 'all' ? true : def.p === 'core' ? c.c : chOf(c) === def.p.slice(1)));
    return { id: `${set.id}.${def.p}`, set, part: def.p, name: `${set.name} · ${def.name} ${cards.length}장`, cards };
  }
  const wrongCards = (track) => Object.entries(state.wrong).filter(([id]) => CARD.get(id).set.track === track).sort((a, b) => a[1] - b[1]).map(([id]) => CARD.get(id));
  const wrongDeck = (track) => ({ id: 'wrong.' + track, track, name: `틀린 카드 · ${track === 'w' ? '필기' : '실기'}`, cards: wrongCards(track), loose: true });
  function rounds(d) {
    const out = [];
    for (let i = 0; i < d.cards.length; i += ROUND) out.push(d.cards.slice(i, i + ROUND));
    if (out.length > 1 && out[out.length - 1].length < 4) out[out.length - 2].push(...out.pop());
    return out;
  }
  const rec = (d, r) => (d.loose ? {} : state.rounds[`${d.id}.${r}`] || {});
  function progress(d) {
    const rs = rounds(d);
    return { n: rs.length, see: rs.filter((_, i) => rec(d, i).see).length, hide: rs.filter((_, i) => rec(d, i).hide).length };
  }
  /* 다음에 칠 차례: 보고 치기를 마친 회차는 가리고 치기, 둘 다 마쳤으면 다음 회차 */
  function nextStep(d) {
    const rs = rounds(d);
    for (let i = 0; i < rs.length; i += 1) {
      if (!rec(d, i).see) return { r: i, mode: 'see' };
      if (!rec(d, i).hide) return { r: i, mode: 'hide' };
    }
    return { r: 0, mode: 'hide' };
  }

  /* ---------------------------------------------------------------- 글자 비교 */
  const FOLD = { '“': '"', '”': '"', '‘': "'", '’': "'", '×': 'x', '−': '-', '–': '-', '～': '~', '₩': '\\' };
  const WORD = /[0-9A-Za-z_\u3131-\u318e\uac00-\ud7a3]/;
  const HANGUL = /[\u1100-\u11ff\u3131-\u318e\uac00-\ud7a3]/;
  /* 비교할 글자와 원문 위치. 용어·단축키는 띄어쓰기를 무시하고, 수식·SQL은 낱말 사이 띄어쓰기만, 명령어는 모든 띄어쓰기를 본다 */
  function units(text, kind) {
    const t = text.normalize('NFC');
    const out = [];
    for (let i = 0; i < t.length; i += 1) {
      if (/\s/.test(t[i])) {
        let j = i;
        while (j < t.length && /\s/.test(t[j])) j += 1;
        const keep = out.length && j < t.length && (kind === 'm' || (kind === 'c' && WORD.test(t[i - 1]) && WORD.test(t[j])));
        if (keep) out.push({ c: ' ', i });
        i = j - 1;
        continue;
      }
      out.push({ c: (FOLD[t[i]] || t[i]).toLowerCase(), i });
    }
    return out;
  }
  const flat = (text, kind) => units(text, kind).map((x) => x.c).join('');
  const forms = (card) => [card.a, ...(card.alt || [])].map((a) => flat(a, card.k));
  const bare = (v) => v.replace(/;$/, '');                                                  // 문장 끝 세미콜론은 없어도 정답
  const same = (card, typed) => { const v = bare(flat(typed, card.k)); return v !== '' && forms(card).some((a) => bare(a) === v); };
  /* 정답이지만 더 긴 정답의 앞부분이기도 한 상태(48 → 48비트). 바로 넘기면 남은 글자가 다음 카드에 들어가므로 기다린다 */
  const more = (card, typed) => { const v = flat(typed, card.k); return forms(card).some((a) => a.length > v.length && a.startsWith(v)); };
  function compare(card, typed) {
    const a = units(card.a, card.k), v = units(typed, card.k);
    const marks = new Map();
    let bad = 0;
    v.forEach((u, i) => {
      if (!a[i]) { if (!(i === a.length && u.c === ';')) bad += 1; return; }
      if (u.c === a[i].c) marks.set(a[i].i, 'ok');
      else if (i === v.length - 1 && HANGUL.test(u.c)) marks.set(a[i].i, 'cur');            // 조합 중인 한글은 아직 틀림으로 보지 않음
      else { marks.set(a[i].i, 'bad'); bad += 1; }
    });
    if (a[v.length] && !marks.has(a[v.length].i)) marks.set(a[v.length].i, 'cur');
    const match = same(card, typed);
    return { match, wait: match && more(card, typed), marks, bad, over: v.length > a.length };
  }

  /* ---------------------------------------------------------------- 목록 화면 */
  let play = null;
  function home(push) {
    play = null;
    document.body.classList.remove('typing');
    if (push) history.replaceState(null, '', location.pathname);
    const track = state.track;
    const wrong = wrongCards(track).length;
    const sets = DATA.sets.filter((s) => s.track === track);
    const row = (set, x) => {
      const d = deck(set.id, x.p), g = progress(d), st = nextStep(d);
      const done = g.see === g.n && g.hide === g.n;
      const label = done ? '다시 치기' : g.see || g.hide ? '이어서 치기' : '시작';
      return `<li class="${x.p === 'core' ? 'core' : ''}"><div><b>${esc(x.name)} ${d.cards.length}장</b>
        <span class="num">보고 치기 ${g.see}/${g.n} · 가리고 치기 ${g.hide}/${g.n}</span></div>
        <button type="button" class="btn small${x.p === 'core' && !done ? '' : ' light'}" data-act="play" data-set="${set.id}" data-part="${x.p}" data-r="${st.r}" data-mode="${st.mode}" aria-label="${esc(set.name)} ${esc(x.name)} ${label}">${label}</button></li>`;
    };
    root.innerHTML = `
      <div class="seg" role="group" aria-label="시험 선택">
        <button type="button" data-act="track" data-track="w" aria-pressed="${track === 'w'}">필기 150장</button>
        <button type="button" data-act="track" data-track="p" aria-pressed="${track === 'p'}">실기 100장</button>
      </div>
      ${track === 'p' ? '<div class="box"><span class="lab">입력 환경</span><p>수식과 SQL 문은 PC 키보드로 연습합니다. 단축키 카드는 글자로 치거나 실제 키를 누릅니다.</p></div>' : ''}
      ${wrong ? `<div class="box warn wrong-box"><span class="lab">틀린 카드</span><p><b class="num">${wrong}장</b>이 남아 있습니다. 가리고 쳐서 맞히면 목록에서 빠집니다.</p>
        <button type="button" class="btn small" data-act="wrong">틀린 카드 치기</button></div>` : ''}
      <div class="decks">${sets.map((s, i) => `<section class="deck"><div class="deck-h"><span class="no">${i + 1}</span><div><h2>${esc(s.name)}</h2><p>${esc(s.scope)}</p></div></div>
        <ul>${partsOf(s).map((x) => row(s, x)).join('')}</ul></section>`).join('')}</div>
      <p class="reset"><button type="button" class="linkish" data-act="reset">따라 치기 기록 지우기</button></p>`;
  }

  /* ---------------------------------------------------------------- 치기 화면 */
  let ta, el;
  let composing = false, lock = false, carry = '', carryAt = 0, idle = 0;

  function begin(d, r, mode, only) {
    const list = only || rounds(d)[r];
    if (!list || !list.length) { home(true); return; }
    play = { d, r, mode, list, i: 0, t0: 0, typo: 0, badNow: false, miss: new Set(), shown: mode === 'see', only: !!only };
    if (!d.loose) { state.track = d.set.track; state.last = { set: d.set.id, part: d.part }; save(); }
    document.body.classList.add('typing');
    const total = d.loose || only ? 1 : rounds(d).length;
    root.innerHTML = `<div class="play">
      <div class="play-h"><button type="button" class="btn small light" data-act="home">목록</button>
        <p><b>${esc(d.name)}</b><span class="num">${only ? '틀린 카드 다시 치기' : `${r + 1}회차 / ${total}회차`}</span></p>
        <div class="seg mini" role="group" aria-label="치는 방법">
          <button type="button" data-act="mode" data-mode="see" aria-pressed="${mode === 'see'}">보고 치기</button>
          <button type="button" data-act="mode" data-mode="hide" aria-pressed="${mode === 'hide'}">가리고 치기</button></div></div>
      <ol class="dots" aria-hidden="true">${list.map(() => '<li></li>').join('')}</ol>
      <div class="sheet">
        <p class="meta"><span class="ref" id="t-ref"></span><span id="t-kind"></span><span class="num" id="t-pos"></span></p>
        <p class="q" id="t-q"></p>
        <div class="target" id="t-target"></div>
        <label class="sr" for="t-in">정답 입력</label>
        <textarea id="t-in" rows="1" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" aria-describedby="t-q"></textarea>
        <p class="msg" id="t-msg" role="status"></p>
        <div class="acts" id="t-acts"></div>
      </div>
      <div class="prev" id="t-prev" hidden></div>
    </div>`;
    el = Object.fromEntries(['ref', 'kind', 'pos', 'q', 'target', 'msg', 'acts', 'prev'].map((k) => [k, document.getElementById('t-' + k)]));
    el.dots = [...root.querySelectorAll('.dots li')];
    ta = document.getElementById('t-in');
    composing = false; lock = false; carry = '';
    ta.addEventListener('compositionstart', () => { composing = true; });
    ta.addEventListener('compositionend', () => { composing = false; if (!lock) { dropCarry(); onInput(); } });
    ta.addEventListener('input', () => { if (!lock) onInput(); });
    ta.addEventListener('keydown', onKey);
    ta.addEventListener('paste', (e) => e.preventDefault());
    card();
    ta.focus({ preventScroll: true });
    root.scrollIntoView({ block: 'start' });
  }

  const cur = () => play.list[play.i];
  function card() {
    const c = cur();
    play.shown = play.mode === 'see';
    play.hint = 0; play.badNow = false;
    el.ref.textContent = (c.s[0] === 'p' ? 'SQL 사전' : c.s + '절');
    el.kind.textContent = KIND[c.k];
    el.pos.textContent = `${play.i + 1} / ${play.list.length}`;
    el.q.textContent = c.q;
    el.dots.forEach((li, i) => li.classList.toggle('now', i === play.i));
    ta.classList.toggle('mono', c.k !== 't');
    el.target.classList.toggle('mono', c.k !== 't');
    ta.placeholder = c.k === 'k' ? '글자로 치거나 실제 키를 누릅니다' : play.shown ? '위 글자를 그대로 칩니다' : '정답을 칩니다';
    say('');
    acts();
    paint();
  }
  function acts() {
    const b = (act, label, cls) => `<button type="button" class="btn small light ${cls || ''}" data-act="${act}">${label}</button>`;
    el.acts.innerHTML = play.mode === 'see' ? b('skip', '건너뛰기')
      : play.shown ? '' : `${b('hint', '첫 글자 보기')}${b('reveal', '정답 보기')}<span class="tip">Enter 키로 확인</span>`;
  }
  function say(text, cls) { el.msg.textContent = text; el.msg.className = 'msg ' + (cls || ''); }
  function paint(res) {
    const c = cur();
    if (play.shown) {
      const r = res || compare(c, '');
      const a = c.a.normalize('NFC');
      let html = '';
      for (let i = 0; i < a.length; i += 1) { const m = r.marks.get(i); html += m ? `<span class="${m}">${esc(a[i])}</span>` : esc(a[i]); }
      el.target.className = `target${c.k !== 't' ? ' mono' : ''}`;
      el.target.innerHTML = html;
    } else {
      const n = c.a.replace(/\s/g, '').length;
      const lead = play.hint ? c.a.slice(0, c.k === 'c' || c.k === 'm' ? Math.max(2, Math.min(8, c.a.search(/[( ]/) > 0 ? c.a.search(/[( ]/) : 2)) : 1) : '';
      el.target.className = 'target hidden';
      el.target.innerHTML = lead ? `<b>${esc(lead)}</b> …<span class="num">공백 제외 ${n}글자</span>` : `<span class="num">공백 제외 ${n}글자</span>`;
    }
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 4 + 'px';
  }

  /* 앞 카드에서 조합하던 글자가 새 칸에 따라 들어오면 비교에서 뺀다 */
  function typed() {
    const raw = ta.value;
    if (!carry) return raw;
    if (Date.now() - carryAt > 2000 || units(cur().a, 't').slice(0, carry.length).map((u) => u.c).join('') === carry) { carry = ''; return raw; }
    if (raw.startsWith(carry)) return raw.slice(carry.length);
    return raw;
  }
  function dropCarry() { if (carry && ta.value.startsWith(carry)) { const v = typed(); if (v !== ta.value) ta.value = v; } carry = ''; }

  function onInput() {
    if (!play || lock) return;
    /* 조합 중에 누른 Enter 와 휴대전화 자판의 Enter 는 keydown 대신 줄 바꿈으로 들어온다 */
    if (/\n/.test(ta.value)) { ta.value = ta.value.replace(/\n/g, ''); check(); return; }
    const v = typed();
    if (!play.t0 && v.trim()) play.t0 = Date.now();
    const r = compare(cur(), v);
    clearTimeout(idle);
    if (r.match && !r.wait) { success(); return; }
    if (r.wait && !play.shown) { paint(); say('정답입니다. Enter 키를 누르면 넘어갑니다.', 'ok'); idle = setTimeout(() => { if (play && !lock && same(cur(), typed())) success(); }, 1200); return; }
    if (play.shown) {
      paint(r);
      const isBad = r.bad > 0;
      if (isBad && !play.badNow) play.typo += 1;
      play.badNow = isBad;
      say(r.over && isBad ? '정답보다 깁니다. 지우고 다시 칩니다.' : isBad ? '빨간 글자부터 고칩니다.' : '', isBad ? 'ng' : '');
    } else { paint(); if (el.msg.textContent) say(''); }
  }

  /* 실제 단축키 입력: 눌린 키를 교재 표기로 바꾼다 */
  const CODE = { Enter: 'Enter', Period: '>', Comma: '<', BracketLeft: '[', BracketRight: ']' };
  function combo(e) {
    const fn = /^F\d{1,2}$/.test(e.key);
    const ctrl = e.ctrlKey || e.metaKey;
    if (!(ctrl || e.altKey || fn || (e.shiftKey && e.key === 'Enter'))) return '';
    let k = fn ? e.key : /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : CODE[e.code] || '';
    if (!k) return '';
    if (e.shiftKey && k === '5') k = '%';
    if (e.shiftKey && k === '4') k = '$';
    return [ctrl ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', k].filter(Boolean).join('+');
  }
  const KNOWN = new Set([...CARD.values()].filter((c) => c.k === 'k').flatMap((c) => [c.a, ...(c.alt || [])]));
  function onKey(e) {
    if (e.isComposing || e.keyCode === 229 || lock) return;
    if (cur().k === 'k') {
      const k = combo(e);
      if (k) {
        if (same(cur(), k)) { e.preventDefault(); if (!play.t0) play.t0 = Date.now(); success(); return; }
        if (KNOWN.has(k)) { e.preventDefault(); if (!e.repeat) { say(`누른 키 ${k}`, 'ng'); if (play.shown) play.typo += 1; } return; }
      }
    }
    if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); if (!e.repeat) check(); }
  }
  function check() {
    const v = typed();
    if (same(cur(), v)) { success(); return; }
    if (play.shown) { say(v.trim() ? '빨간 글자부터 고칩니다.' : '위 글자를 그대로 칩니다.', 'ng'); return; }
    if (!v.trim()) { say('정답을 치거나 정답 보기를 누릅니다.', 'ng'); return; }
    reveal(`입력한 답: ${v.trim()}`);
  }
  function reveal(lead) {
    play.miss.add(cur().id);
    play.shown = true;
    clearInput();
    acts(); paint();
    say(`${lead ? lead + ' · ' : ''}정답을 1번 치면 다음 카드로 넘어갑니다.`, 'ng');
  }
  function clearInput() {
    clearTimeout(idle);
    lock = true;
    const last = ta.value.slice(-1);
    if (composing) { carry = last; carryAt = Date.now(); ta.blur(); }
    ta.value = '';
    ta.focus({ preventScroll: true });
    composing = false;
    lock = false;
  }
  function success() {
    const c = cur(), missed = play.miss.has(c.id);
    if (play.mode === 'hide') { if (missed) state.wrong[c.id] = Date.now(); else delete state.wrong[c.id]; save(); }
    el.dots[play.i].className = missed ? 'miss' : 'done';
    el.prev.hidden = false;
    el.prev.innerHTML = `<span class="lab">${missed ? '다시 볼 카드' : '친 카드'}</span><b class="${c.k !== 't' ? 'mono' : ''}">${esc(c.a)}</b><span>${esc(c.n)}</span>`;
    next();
  }
  function next() {
    clearInput();
    play.i += 1;
    if (play.i >= play.list.length) finish(); else card();
  }

  /* ---------------------------------------------------------------- 회차 결과 */
  function finish() {
    const { d, r, mode, list, typo } = play;
    const sec = play.t0 ? Math.max(1, Math.round((Date.now() - play.t0) / 1000)) : 0;
    const miss = list.filter((c) => play.miss.has(c.id));
    let best = '';
    if (!d.loose && !play.only) {
      const key = `${d.id}.${r}`, old = state.rounds[key] || {}, was = old[mode];
      const rec0 = { at: Date.now(), sec, miss: miss.length, best: was && was.best ? Math.min(was.best, sec) : sec };
      state.rounds[key] = { ...old, [mode]: rec0 };
      save();
      if (was && was.best) best = sec < was.best ? `이전 기록보다 ${was.best - sec}초 단축` : `최고 기록 ${mmss(was.best)}`;
    }
    const b = (act, label, main, data) => `<button type="button" class="btn${main ? '' : ' light'}" data-act="${act}" ${data || ''}>${label}</button>`;
    const acts = [];
    const total = d.loose ? 1 : rounds(d).length;
    if (mode === 'see') acts.push(b('again', `같은 ${list.length}장 가리고 치기`, 1, 'data-mode="hide"'));
    else if (miss.length) acts.push(b('miss', `틀린 ${miss.length}장 다시 치기`, 1));
    const left = d.loose ? wrongCards(d.track).length : 0;
    if (left > miss.length) acts.push(b('wrong', `남은 틀린 카드 ${left}장 치기`, !miss.length));
    if (!d.loose && r + 1 < total) acts.push(b('round', `${r + 2}회차 보고 치기`, mode === 'hide' && !miss.length));
    acts.push(b('home', '목록', mode === 'hide' && !miss.length && (d.loose ? !left : r + 1 >= total)));
    acts.push('<a class="btn light" href="../study/">공부 방법</a>');
    const isSee = mode === 'see';
    play = null;
    document.body.classList.remove('typing');
    root.innerHTML = `<div class="done" data-deck="${esc(d.id)}"><p class="done-t">${isSee ? '보고 치기' : '가리고 치기'} ${list.length}장 완료</p>
      <dl><div><dt>시간</dt><dd class="num">${mmss(sec)}</dd></div><div><dt>${isSee ? '고쳐 친 횟수' : '틀린 카드'}</dt><dd class="num">${isSee ? typo : miss.length}</dd></div></dl>
      ${best ? `<p class="best">${best}</p>` : ''}
      ${miss.length ? `<ul class="miss-list">${miss.map((c) => `<li><span>${esc(c.q)}</span><b class="${c.k !== 't' ? 'mono' : ''}">${esc(c.a)}</b></li>`).join('')}</ul>` : ''}
      <div class="acts">${acts.join('')}</div></div>`;
    done = { d, r, mode, list, miss };
    const main = root.querySelector('.done .btn:not(.light)');
    if (main) main.focus({ preventScroll: true });
    root.scrollIntoView({ block: 'start' });
  }
  let done = null;

  /* ---------------------------------------------------------------- 동작 */
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'track') { state.track = b.dataset.track; save(); home(true); }
    else if (a === 'home') home(true);
    else if (a === 'play') begin(deck(b.dataset.set, b.dataset.part), Number(b.dataset.r), b.dataset.mode);
    else if (a === 'wrong') begin(wrongDeck(state.track), 0, 'hide');
    else if (a === 'mode' && play) begin(play.d, play.r, b.dataset.mode, play.only ? play.list : null);
    else if (a === 'skip' && play) { el.dots[play.i].className = 'skip'; next(); }
    else if (a === 'hint' && play) { play.hint = 1; paint(); ta.focus({ preventScroll: true }); }
    else if (a === 'reveal' && play) reveal('');
    else if (a === 'again' && done) begin(done.d, done.r, b.dataset.mode, done.d.loose ? done.list : null);
    else if (a === 'miss' && done) begin(done.d, done.r, 'hide', done.miss);
    else if (a === 'round' && done) begin(done.d, done.r + 1, 'see');
    else if (a === 'reset') {
      if (confirm('이 브라우저에 저장한 따라 치기 기록과 틀린 카드 목록을 지웁니다.')) { state = { track: state.track, rounds: {}, wrong: {}, last: null }; save(); home(true); }
    }
  });
  addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); if (!play && !root.querySelector('.done')) home(); } });

  /* 주소로 바로 시작: ?set=w1&part=core  ·  ?wrong=w */
  const q = new URLSearchParams(location.search);
  if (q.get('wrong') === 'w' || q.get('wrong') === 'p') {
    state.track = q.get('wrong');
    const d = wrongDeck(state.track);
    if (d.cards.length) begin({ ...d }, 0, 'hide'); else home();
  } else if (SETS.has(q.get('set'))) {
    const d = deck(q.get('set'), q.get('part') || 'core'), st = nextStep(d);
    begin(d, st.r, st.mode);
  } else home();
})();

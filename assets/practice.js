/* 공부 방법·따라 치기 쪽이 함께 쓰는 저장 함수와 학습 시계(2026-12-19). 기록은 이 브라우저에만 저장한다. */
window.OAP = (() => {
  'use strict';
  const mem = {};                                            // 저장소를 쓸 수 없을 때의 임시 보관
  const read = (key, init) => {
    try { const v = JSON.parse(localStorage.getItem(key)); if (v && typeof v === 'object') return { ...init, ...v }; } catch { /* 손상된 기록은 처음 값으로 */ }
    return { ...init, ...(mem[key] || {}) };
  };
  const write = (key, v) => { mem[key] = v; try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; } };
  const peek = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const span = (min) => { const h = Math.floor(min / 60), m = min % 60; return [h ? `${h}시간` : '', m || !h ? `${m}분` : ''].filter(Boolean).join(' '); };

  /* 학습 시계: 끝나는 시각을 저장하므로 다른 쪽에 다녀와도 이어진다 */
  const TKEY = 'oa-timer-v1';
  const title0 = document.title;
  let box = null, tick = 0;
  function start(min, label, rest) { write(TKEY, { end: Date.now() + min * 60000, label, rest: !!rest }); show(); }
  function stop() { try { localStorage.removeItem(TKEY); } catch { /* 없음 */ } delete mem[TKEY]; show(); }
  function current() { const t = peek(TKEY) || mem[TKEY]; return t && typeof t.end === 'number' && Date.now() - t.end < 3600000 ? t : null; }
  function show() {
    clearTimeout(tick);
    const t = current();
    document.body.classList.toggle('clocked', !!t);
    if (!t) { if (box) { box.remove(); box = null; } document.title = title0; return; }
    if (!box) {
      box = document.createElement('div');
      box.className = 'clock';
      box.innerHTML = '<b class="num"></b><span></span><button type="button" data-k="rest">휴식 5분</button><button type="button" data-k="stop">끄기</button>';
      box.addEventListener('click', (e) => { const k = e.target.dataset && e.target.dataset.k; if (k === 'rest') start(5, '휴식', true); if (k === 'stop') stop(); });
      document.body.append(box);
    }
    const left = Math.max(0, Math.ceil((t.end - Date.now()) / 1000));
    const over = left === 0;
    const label = over ? (t.rest ? '휴식 시간이 끝났습니다' : '학습 시간이 끝났습니다') : t.label;
    box.classList.toggle('over', over);
    box.classList.toggle('rest', t.rest && !over);
    box.querySelector('b').textContent = mmss(left);
    const s = box.querySelector('span');
    if (s.textContent !== label) { s.textContent = label; s.setAttribute('role', over ? 'status' : 'none'); }
    box.querySelector('[data-k=rest]').hidden = !over || t.rest;
    document.title = over ? `${t.rest ? '학습' : '휴식'} 시작 · ${title0}` : `${mmss(left)} · ${title0}`;
    if (!over) tick = setTimeout(show, 500);
  }
  addEventListener('storage', (e) => { if (e.key === TKEY) show(); });
  addEventListener('pageshow', show);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) show(); });
  return { read, write, peek, esc, mmss, span, startClock: start, stopClock: stop };
})();

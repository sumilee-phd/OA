/* 수식·SQL·Access 식 카드를 실기 시뮬레이터 엔진으로 실행해 교재의 확정값과 대조한다. check_cards.py 가 카드 목록을 표준 입력으로 넘긴다. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const SIM = path.join(__dirname, '..', '..', '실기시뮬레이터');
globalThis.window = globalThis;
for (const f of ['js/core/util.js', 'js/excel/numfmt.js', 'js/excel/formula.js', 'js/excel/workbook.js', 'js/excel/pivot.js',
  'js/access/sqlx.js', 'js/access/db.js', 'js/access/report.js', 'js/ppt/model.js', 'js/core/solutions.js', 'js/core/grade.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(SIM, f), 'utf8'), { filename: f });
}
const OA = globalThis.OA;
const DATA = JSON.parse(fs.readFileSync(path.join(SIM, 'data', 'scenarios.json'), 'utf8'));
const sets = JSON.parse(fs.readFileSync(0, 'utf8'));
const cards = (id) => sets.find((s) => s.id === id).cards;
const bad = [];
let n = 0;
const near = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.01 : a === b);
function eq(label, got, want) { n += 1; if (!near(got, want)) bad.push(`${label}\n      실행 ${JSON.stringify(got)} · 교재 ${JSON.stringify(want)}`); }

/* ---- Excel: 10장 완성 작업표(정렬 뒤)와 15장 완성 작업표의 빈 칸에서 계산 */
const XL = OA.xl;
const equip = DATA.sets.find((s) => s.id === 'equip'), ch15 = DATA.sets.find((s) => s.id === 'ch15');
const wb10 = OA.solutions.excelSet(equip), wb15 = OA.solutions.excelCh15(ch15);
const at = (wb, a) => { const g = OA.util.parseAddr(a); return XL.getValue(wb, '작업표', g.r, g.c); };
const calc = (wb, f) => { XL.setInput(wb, '작업표', 60, 26, f); return XL.getValue(wb, '작업표', 60, 26); };
const p2 = ch15.expected.p2, abc = ch15.expected.abc['실측'];
const WANT = {                                                   // 정답 → [통합 문서, 교재 확정값 또는 완성 파일의 셀]
  '=IF(D5=1,"본관","별관")': [wb10, at(wb10, 'H5')],
  '=F5*IF(B5="라우터",50000,IF(B5="스위치",30000,80000))': [wb10, 320000],           // 정렬 뒤 5행 박지영의 점검비용
  '=AVERAGE(I5:I16)': [wb10, 2030000 / 12],
  '=SUMIF(F5:F16,"<3",I5:I16)': [wb10, 400000],
  '=COUNTIF(C5:C16,"*김*")&"명"': [wb10, '4명'],
  '=SUMIFS(K5:K16,J5:J16,">=10000",J5:J16,"<20000")': [wb10, 341000],
  '=SUMIFS(K5:K16,E5:E16,">=1",E5:E16,"<=3")': [wb10, 683500],
  '=SUM(K5:K16)': [wb10, 2178000],
  '=IF(HOUR(H5)>=3,I5*10%,0)': [wb15, abc['행5']['할증']],
  '=HOUR(H5)*15000+MINUTE(H5)*250': [wb15, abc['행5']['인건비']],
  '=RANK.EQ(K5,$K$5:$K$14)': [wb15, p2['순위'][0]],
  '=AVERAGEIF($D$5:$D$14,"김*",$K$5:$K$14)': [wb15, p2['김씨 평균']],
  '=COUNTIFS($C$5:$C$14,"R*",$K$5:$K$14,">=100000")': [wb15, p2['R 10만 이상 건수']],
  '=SUMPRODUCT(ISNUMBER(FIND("R",$C$5:$C$14))*$K$5:$K$14)': [wb15, abc.R],
  '=IF(LEFT(C5,1)="R","라우터",IF(LEFT(C5,1)="S","스위치","무선AP"))': [wb15, p2['구분'][0]],
  '=VLOOKUP(LEFT(C5,1),$B$28:$D$30,3,FALSE)': [wb15, p2['기본료'][0]],
  '=DATEDIF(P5,Q5,"m")': [wb15, p2['사용개월'][0]],
  '=ROUND(K5,-3)': [wb15, p2['반올림'][0]],
};
for (const c of cards('xl')) {
  if (c.a[0] !== '=') continue;
  const w = WANT[c.a];
  if (!w) { bad.push('대조값이 없는 수식: ' + c.a); continue; }
  eq(c.a, calc(w[0], c.a), w[1]);
}

/* ---- SQL: 12장 데이터베이스에서 실행해 행 수·합계 대조 */
const VENDOR = path.join(SIM, 'vendor', 'sql.js');
async function sql() {
  const js = fs.readdirSync(VENDOR).find((f) => /^sql.*\.js$/.test(f) && !/b64|base64/.test(f));
  const init = require(path.join(VENDOR, js));
  OA.sqlx.setEngine(await init({ wasmBinary: fs.readFileSync(path.join(VENDOR, 'sql-wasm.wasm')) }));
  const acc = OA.solutions.accessSet(equip);
  const run = (q) => { const r = OA.sqlx.run(acc, q); if (r.needParam) throw new Error('없는 열 ' + r.needParam); return r.rows; };
  const S = '점검.점검번호, 점검.장비명, 점검.구분코드, 점검.점검비용, 구분.구분명', J = 'FROM 점검 INNER JOIN 구분 ON 점검.구분코드 = 구분.구분코드';
  const all = 'SELECT 장비명 FROM 점검 ';
  const T = {                                                    // 정답 → [완성 문장, 교재의 행 수, 첫 값(선택)]
    [`SELECT ${S}`]: [`SELECT ${S} ${J};`, 11],
    [J]: [`SELECT ${S} ${J};`, 11],
    "WHERE (점검.구분코드 = 'R' OR 점검.구분코드 = 'W') AND 점검.점검비용 < 200000": (a) => [`SELECT ${S} ${J} ${a};`, 4, 1006],
    'ORDER BY 점검.점검번호;': (a) => [`SELECT ${S} ${J} ${a}`, 11, 1001],
    'SELECT 장비명, 점검비용 FROM 점검;': (a) => [a, 11],
    'SELECT DISTINCT 구분코드 FROM 점검;': (a) => [a, 3],
    "WHERE 장비명 LIKE '무선*'": (a) => [all + a, 4],
    'WHERE 점검시간 BETWEEN 20 AND 40': (a) => [all + a, 5],
    "WHERE 구분코드 IN ('R', 'W')": (a) => [all + a, 7],
    'WHERE 점검비용 IS NULL': (a) => [all + a, 1, '무선AP-4'],
    'ORDER BY 점검비용 DESC': (a) => [`SELECT 장비명, 점검비용 FROM 점검 WHERE 점검비용 IS NOT NULL ${a}`, 10, '백본라우터'],
    'SELECT AVG(점검시간) FROM 점검;': (a) => [a, 1, 332 / 11],
    'SELECT 구분코드, COUNT(*) FROM 점검 GROUP BY 구분코드': (a) => [a, 3],
    'HAVING COUNT(*) >= 4': (a) => [`SELECT 구분코드, COUNT(*) FROM 점검 GROUP BY 구분코드 ${a}`, 2],
    'FROM 구분 LEFT JOIN 점검 ON 구분.구분코드 = 점검.구분코드': (a) => [`SELECT 구분.구분명, 점검.장비명 ${a}`, 12],
    'SELECT TOP 3 장비명, 점검비용': (a) => [`${a} FROM 점검 WHERE 점검비용 IS NOT NULL ORDER BY 점검비용 DESC`, 3, '백본라우터'],
    UNION: (a) => [`SELECT 구분코드 FROM 점검 ${a} SELECT 구분코드 FROM 구분`, 4],
    "(점검.구분코드)='R' Or (점검.구분코드)='W'": (a) => [`SELECT ${S} ${J} WHERE (${a})`, 7],
    "'R' Or 'W'": () => [`SELECT 점검번호 FROM 점검 WHERE 구분코드 = 'R' Or 구분코드 = 'W'`, 7],
    '<200000': (a) => [`SELECT 점검번호 FROM 점검 WHERE 점검비용 ${a}`, 8],
  };
  for (const c of cards('sql')) {
    let t = T[c.a];
    if (!t) { bad.push('대조 문장이 없는 SQL: ' + c.a); continue; }
    for (const a of [c.a, ...(c.alt || [])]) {
      const u = typeof t === 'function' ? t(a) : [t[0].replace(c.a, () => a), t[1], t[2]];
      let rows;
      try { rows = run(u[0]); } catch (e) { bad.push(`${a}\n      ${e.message}`); n += 1; continue; }
      if (a === 'UNION') rows = [...new Set(rows.map(String))];
      eq(a, rows.length, u[1]);
      if (u[2] !== undefined) eq(a + ' 첫 값', rows[0][0], u[2]);
    }
  }
  /* 보고서 쿼리의 계산 필드: 1005·1011 행의 값 */
  const X = {
    'Nz([점검비용],0)': [200000, 0], 'IIf([점검시간]>=40,20000,IIf([점검시간]>=20,10000,5000))': [20000, 5000],
    'IIf([점검].[구분코드]="R",5000,IIf([점검].[구분코드]="S",3000,2000))*[점검시간]': [250000, 24000],
  };
  const acc2 = cards('acc').map((c) => c.a);
  for (const [f, w] of Object.entries(X)) {
    if (!acc2.includes(f)) { bad.push('Access 식 카드가 없음: ' + f); continue; }
    const rows = run(`SELECT 점검번호, ${f} AS 값 FROM 점검 WHERE 점검번호 = 1005 OR 점검번호 = 1011 ORDER BY 점검번호`);
    eq(f + ' 1005', rows[0][1], w[0]); eq(f + ' 1011', rows[1][1], w[1]);
  }
  const full = acc2.find((x) => /^Nz\(\[점검비용\],0\)\+/.test(x));
  const [inc, dis] = [Object.keys(X)[2], Object.keys(X)[1]];
  const rows = run(`SELECT 점검번호, ${full.replace('[인건비]', `(${inc})`).replace('[할인액]', `(${dis})`)} AS 청구액 FROM 점검 ORDER BY 점검번호`);
  eq(full + ' 합계', rows.reduce((s, r) => s + r[1], 0), 2214000);
}
sql().catch((e) => bad.push('SQL 실행 실패: ' + e.stack)).then(() => {
  console.log(`수식·SQL 실행 대조 ${n}건 · 불일치 ${bad.length}`);
  bad.forEach((b) => console.log('   ' + b));
  process.exit(bad.length ? 1 : 0);
});

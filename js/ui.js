import { TYPES, MUSCLES } from './catalog.js';
import { VERSION } from './version.js';
import * as C from './calc.js';
import { createFoodUI } from './ui-food.js';
import { createStore, parseBackup, toBackup, KEY } from './store.js';

const store = createStore(localStorage);
const S = () => store.state;
const $ = (q) => document.querySelector(q);
const view = $('#view'), dlg = $('#sheet');

// ---------- 공통 ----------
let tab = 'today';
let detailId = null;        // 보고 있는 지난 운동
let drafts = {};            // 종목별로 입력 중인 세트
let lastTap = 0;
const g = { mode: 'ex', ex: null, weeks: 8, name: null, week: 0 };

const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n, d = 1) => Number(n).toLocaleString('ko-KR', { maximumFractionDigits: d });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = (n) => String(n).padStart(2, '0');
const ymd = (ts = Date.now()) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayTs = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const mdw = (ts) => new Date(ts).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600); return `${h ? `${h}:` : ''}${h ? pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${pad(s % 60)}`; };
const exOf = (id) => S().exercises.find((e) => e.id === id);
const nameOf = (id) => esc(exOf(id)?.name);
const sessionOf = (id) => S().sessions.find((s) => s.id === id);
const ups = (kinds) => kinds.map((k) => `<span class="up">▲ ${k}</span>`).join(' ');

function weightText(type, w) {
  if (w === null) return '무게 정하기';
  if (type === 'barbell') return w === 0 ? '빈 봉' : `원판 ${fmt(w, 2)}kg`;
  if (type === 'bodyweight') return w === 0 ? '맨몸' : `+${fmt(w, 2)}kg`;
  return type === 'assist' ? `보조 ${fmt(w, 2)}kg` : `${fmt(w, 2)}kg`;
}
const setText = (type, x) => `${weightText(type, x.w)}${x.r === null ? '' : ` × ${x.r}`}`;
const shortSet = (type, x) => setText(type, x).replace(/^(원판|보조) /, '');
const bodyWeight = (date = ymd()) => {
  const w = [...S().weights].sort((a, b) => a.date.localeCompare(b.date));
  return (w.filter((x) => x.date <= date).at(-1) ?? w[0])?.kg ?? null;
};

let toastTimer;
function toast(msg) {
  $('#toast').innerHTML = `<b>${esc(msg)}</b>`;
  $('#toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('on'), 2600);
}
function commit() {
  if (!store.save()) toast('저장하지 못했어요. 폰 저장 공간을 확인하고 기록을 내보내 주세요.');
  render();
}

/** 아래에서 뜨는 입력창. {btn, f} 로 끝난다. btn이 ''이면 취소 */
function sheet(title, body, btns = [['ok', '저장', 'main']]) {
  dlg.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${body}
    <div class="foot">${btns.map(([v, t, c]) => `<button value="${v}" class="${c ?? ''}">${esc(t)}</button>`).join('')}
    <button value="" formnovalidate>${btns.length ? '취소' : '닫기'}</button></div></form>`;
  dlg.showModal();
  // close 이벤트는 늦게 올 수 있어 다음 창을 닫아버리므로 쓰지 않는다
  return new Promise((res) => {
    const form = dlg.querySelector('form');
    const finish = (btn) => { const f = Object.fromEntries(new FormData(form)); dlg.oncancel = null; dlg.close(); res({ btn, f }); };
    form.onsubmit = (ev) => { ev.preventDefault(); finish(ev.submitter?.value ?? ''); };
    dlg.oncancel = (ev) => { ev.preventDefault(); finish(''); };
  });
}
const ask = async (title, text, yes, cls = 'main') => (await sheet(title, `<p>${esc(text)}</p>`, [['ok', yes, cls]])).btn === 'ok';
const pick = async (title, options) => (await sheet(title, `<div class="stack">${options.map(([v, t]) => `<button value="${esc(v)}">${esc(t)}</button>`).join('')}</div>`, [])).btn;
const field = (label, name, attrs, value = '') => `<label class="field"><span>${label}</span><input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const numAttr = (min, step = 'any') => `type="number" inputmode="decimal" min="${min}" step="${step}" required`;
const selectBox = (label, name, opts, value) => `<label class="field"><span>${label}</span><select name="${name}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;

// ---------- 그리기 ----------
function render() {
  const training = !!S().active;
  document.body.classList.toggle('training', training);
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === tab));
  view.innerHTML = training ? activeView() : detailId && sessionOf(detailId) ? detailView()
    : tab === 'food' ? food.foodView() : tab === 'growth' ? growthView() : tab === 'settings' ? settingsView() : todayView();
  tick();
}

function planFor(item, before = Infinity) {
  const ex = exOf(item.ex);
  return C.nextPlan(ex, C.history(S(), ex.id, before), { now: Date.now(), bw: bodyWeight() ?? 0, count: item.sets });
}

function topGoal(type, sets) {
  const w = C.baseWeight(type, sets);
  if (w === null) return '무게 정하기';
  if (sets[0].r === null) return '횟수 정하기';
  return `${weightText(type, w)} × ${sets.filter((x) => x.w === w).map((x) => x.r).join(', ')}`;
}

function todayView() {
  const st = S();
  const r = st.routines.find((x) => x.id === st.nextRoutine) ?? st.routines[0];
  const wk = C.weekStart(Date.now());
  const done = st.sessions.filter((s) => C.inWeek(s.start, wk)).length;
  const runs = st.runs.filter((x) => C.inWeek(dayTs(x.date), wk)).length;
  const bw = bodyWeight();
  const recent = [...st.sessions].sort((a, b) => b.start - a.start);
  const due = recent.length && (!st.lastBackupAt || Date.now() - st.lastBackupAt > 7 * C.DAY);
  return `<h1>오늘</h1>
  ${store.recovered ? '<div class="card warn">저장된 내용을 읽지 못했어요. 원본은 따로 보관했고, 설정에서 백업 파일을 가져오면 복구할 수 있어요.</div>' : ''}
  ${due ? '<div class="card warn row"><span>백업한 지 일주일이 지났어요.</span><button data-act="export">내보내기</button></div>' : ''}
  <section class="card">
    <p class="dim">다음 운동</p>
    <div class="num">${esc(r.name)}</div>
    <div class="list" style="margin:8px 0 12px">${r.items.map((it) => `<div class="row"><span>${nameOf(it.ex)} <span class="dim">${it.sets}세트</span></span><span class="dim">${topGoal(exOf(it.ex).type, planFor(it).sets)}</span></div>`).join('')}</div>
    <button class="main big" data-act="start" data-id="${esc(r.id)}">운동 시작</button>
    <div class="btns" style="margin-top:8px"><button data-act="choose">다른 날 선택</button><button data-act="run">러닝 기록</button></div>
  </section>
  <section class="card stats">
    <div><span class="dim">웨이트</span><b>${done} / 4</b></div>
    <div><span class="dim">러닝</span><b>${runs} / 1</b></div>
    <div><span class="dim">체중</span><b>${bw ? `${fmt(bw)}kg` : '-'}</b></div>
    <button data-act="weight" style="grid-column:1/-1">체중 입력</button>
  </section>
  ${food.todayCard()}
  ${recent.length ? `<section class="card"><h2>지난 운동</h2><div class="list">${recent.slice(0, 20).map(sessionRow).join('')}</div></section>` : `<section class="card"><p>아직 기록이 없어요. 백업 파일이 있으면 먼저 가져오세요.</p><button data-act="import">기록 가져오기</button></section>`}`;
}
function sessionRow(s) {
  const t = C.sessionStats(s);
  return `<button class="plain" data-act="detail" data-id="${esc(s.id)}"><span class="row"><span>${esc(s.name)}<br><span class="dim">${mdw(s.start)}</span></span><span style="text-align:right">${fmt(t.volume, 0)}kg<br><span class="dim">${t.sets}세트 · ${t.minutes === null ? '종료 시각 없음' : `${t.minutes}분`}</span></span></span></button>`;
}

// ---------- 운동 중 ----------
function current() {
  const a = S().active;
  const i = Math.min(a.cur ?? 0, a.entries.length - 1);
  return { a, i, e: a.entries[i] };
}
function draftOf(e) {
  return (drafts[`${e.ex}:${e.sets.length}`] ??= C.nextDraft(e));
}
function activeView() {
  const { a, i, e } = current();
  const ex = exOf(e.ex);
  const prev = C.history(S(), e.ex, a.start)[0];
  const d = draftOf(e);
  const n = C.working(e.sets).length;
  const last = e.sets.at(-1);
  let k = -1;
  const rows = e.sets.map((x, si) => {
    if (!x.warmup) k++;
    const p = x.warmup ? null : e.plan[k]?.prev;
    const m = C.setMark(e.type, x, p);
    return `<tr><td>${x.warmup ? '몸풀기' : k + 1}</td><td class="dim">${p ? shortSet(e.type, p) : '-'}</td><td><button data-act="editset" data-i="${i}" data-s="${si}">${shortSet(e.type, x)} ✓</button> ${m ? ups([m]) : ''}</td></tr>`;
  });
  for (let q = n; q < Math.max(e.plan.length, n + 1); q++) {
    const goal = e.plan[q];
    rows.push(`<tr class="${q === n ? 'now' : ''}"><td>${q + 1}</td><td class="dim">${goal?.prev ? shortSet(e.type, goal.prev) : '-'}</td><td>${goal ? (goal.r === null ? (goal.w === null ? '무게 정하기' : '횟수 정하기') : `목표 ${shortSet(e.type, goal)}`) : '추가 세트'}</td></tr>`);
  }
  const vol = C.entryVolume(e, a.bw), lastVol = prev ? C.entryVolume(prev.entry, prev.bw) : 0;
  const load = d.w === null ? null : C.effLoad(e, d.w, a.bw);
  const unit = { barbell: '원판', assist: '보조', bodyweight: '추가', dumbbell2: '한 개', unilateral: '한쪽' }[e.type];
  const finished = a.entries.filter((x) => C.working(x.sets).length >= x.plan.length).length;
  const nextI = n >= e.plan.length ? a.entries.findIndex((x) => C.working(x.sets).length < x.plan.length) : -1;
  return `<div class="topbar row"><div><h1>${esc(a.name)}</h1><span class="dim"><span data-timer="${a.start}"></span> 경과 · 종목 ${finished}/${a.entries.length}</span></div><button data-act="finish">운동 종료</button></div>
  <section class="card">
    <div class="row"><h2 style="font-size:1.3rem">${esc(ex.name)}</h2><span class="dim">${ex.low}~${ex.high}회</span></div>
    <p class="dim">${esc(e.why)}</p>
    <table><thead><tr><th>세트</th><th>지난번</th><th>오늘</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    ${lastVol ? `<p class="dim" style="margin-top:8px">${vol > lastVol ? `지난번 볼륨을 ${fmt(vol - lastVol, 0)}kg 넘었어요` : vol === lastVol ? '지난번 볼륨과 같아요' : `지난번 볼륨까지 ${fmt(lastVol - vol, 0)}kg`}</p>` : ''}
  </section>
  <section class="card">
    <div class="stepper"><button data-act="step" data-k="w" data-d="-1" aria-label="무게 줄이기">−</button><label><input data-draft="w" type="number" inputmode="decimal" min="0" step="any" value="${d.w ?? ''}" aria-label="${unit ?? ''} 무게"><span>kg</span></label><button data-act="step" data-k="w" data-d="1" aria-label="무게 늘리기">+</button></div>
    ${unit ? `<p class="dim" id="load" style="text-align:center">${loadText(e, d.w, a.bw)}</p>` : ''}
    <div class="stepper"><button data-act="step" data-k="r" data-d="-1" aria-label="횟수 줄이기">−</button><label><input data-draft="r" type="number" inputmode="numeric" min="1" step="1" value="${d.r ?? ''}" aria-label="횟수"><span>회</span></label><button data-act="step" data-k="r" data-d="1" aria-label="횟수 늘리기">+</button></div>
    ${nextI >= 0 ? `<button class="main big" data-act="goto" data-i="${nextI}" style="margin-bottom:8px">다음: ${nameOf(a.entries[nextI].ex)}</button>` : ''}
    <button class="${nextI >= 0 ? '' : 'main '}big" data-act="logset">${n + 1}세트 완료</button>
    ${last ? `<div style="margin-top:14px"><div class="row"><span>방금 몇 회 더 가능했나요?</span>${last.at ? `<span class="dim">쉬는 중 <b data-timer="${last.at}"></b></span>` : ''}</div>
      <div class="btns" style="margin-top:6px">${[[0, '0회'], [1, '1~2회'], [3, '3회 이상']].map(([v, t]) => `<button data-act="rir" data-v="${v}" aria-pressed="${last.rir === v}">${t}</button>`).join('')}</div></div>` : ''}
  </section>
  <div class="btns" style="margin-bottom:12px">
    <button data-act="logwarm">몸풀기로 기록</button><button data-act="pain" aria-pressed="${!!e.pain}">통증</button><button data-act="swap">종목 바꾸기</button>
  </div>
  <section class="card"><h2>오늘 종목</h2><div class="list">${a.entries.map((x, q) => `<button class="plain" data-act="goto" data-i="${q}" aria-pressed="${q === i}" style="box-shadow:none"><span class="row"><span>${nameOf(x.ex)}</span><span class="dim">${C.working(x.sets).length} / ${x.plan.length}세트</span></span></button>`).join('')}</div><button style="width:100%;margin-top:8px" data-act="addex">종목 추가</button></section>`;
}
function loadText(e, w, bw) {
  if (w === null) return '';
  const t = fmt(C.effLoad(e, w, bw), 2);
  return { barbell: `원판 합계 입력 · 봉 ${fmt(e.bar)}kg 포함 ${t}kg`, assist: `보조 무게 입력 · 실제 ${t}kg`, bodyweight: `추가 무게 입력 · 체중 포함 ${t}kg`, dumbbell2: `덤벨 한 개 무게 · 두 개 ${t}kg`, unilateral: '한쪽 무게와 횟수 · 양쪽 다 하면 1세트' }[e.type] ?? '';
}
function newEntry(exId, count) {
  const ex = exOf(exId);
  const p = planFor({ ex: exId, sets: count });
  return { ex: exId, type: ex.type, bar: ex.bar, pain: false, sets: [], plan: p.sets, why: p.why };
}
function logSet(warmup) {
  if (Date.now() - lastTap < 700) return; // 빠르게 두 번 누른 경우
  const { a, i, e } = current();
  const d = draftOf(e);
  if (d.w === null || !(d.w >= 0) || !Number.isInteger(d.r) || d.r < 1) return toast('무게와 횟수를 확인해 주세요.');
  lastTap = Date.now();
  e.sets.push({ w: d.w, r: d.r, rir: null, warmup, at: Date.now() });
  drafts = {};
  a.cur = i;
  commit();
}

// ---------- 지난 운동 ----------
function detailView() {
  const s = sessionOf(detailId);
  const t = C.sessionStats(s);
  const before = S().sessions.filter((x) => x.start < s.start && x.name === s.name && x.routineId && x.routineId === s.routineId).sort((a, b) => b.start - a.start)[0];
  const bt = before && C.sessionStats(before);
  const js = s.entries.map((e) => {
    const p = C.history(S(), e.ex, s.start)[0];
    return p ? C.judge(e, p.entry, s.bw, p.bw) : null;
  });
  const compared = js.filter(Boolean);
  const grown = compared.filter((j) => j.kinds.length).length;
  return `<button data-act="back" style="margin-bottom:12px">← 뒤로</button>
  <h1>${esc(s.name)}</h1><p class="dim">${mdw(s.start)} ${new Date(s.start).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}</p>
  ${compared.length ? `<section class="card"><div class="num">${compared.length}종목 중 ${grown}종목 성장</div></section>` : ''}
  <section class="card"><div class="stats"><div><span class="dim">시간</span><b>${t.minutes === null ? '-' : `${t.minutes}분`}</b></div><div><span class="dim">볼륨</span><b>${fmt(t.volume, 0)}kg</b></div><div><span class="dim">분당 볼륨</span><b>${t.perMin ? `${fmt(t.perMin, 0)}kg` : '-'}</b></div></div>
    ${bt ? `<p class="dim" style="margin-top:8px">지난 ${esc(s.name)}: ${bt.minutes ?? '-'}분 · ${fmt(bt.volume, 0)}kg · 분당 ${bt.perMin ? `${fmt(bt.perMin, 0)}kg` : '-'}</p>` : ''}
    ${s.end === null ? '<p class="dim" style="margin-top:8px">종료 시각을 넣으면 분당 볼륨을 계산해요.</p>' : ''}
    <button data-act="edittime" style="width:100%;margin-top:8px">시작·종료 시각 수정</button></section>
  ${s.entries.map((e, i) => { const j = js[i]; let k = 0; return `<section class="card"><div class="row"><h2>${nameOf(e.ex)}</h2><span class="dim">${fmt(C.entryVolume(e, s.bw), 0)}kg</span></div>
    ${j ? `<p>${j.kinds.length ? ups(j.kinds) : '<span class="dim">지난번 수준 유지</span>'} <span class="dim">${judgeText(e.type, j)}</span></p>` : '<p class="dim">첫 기록</p>'}
    ${e.pain ? '<p class="dim">통증 표시함</p>' : ''}
    <div class="btns">${e.sets.map((x, q) => `<button style="flex:0 1 auto" data-act="editset" data-i="${i}" data-s="${q}">${x.warmup ? '몸풀기' : ++k}. ${setText(e.type, x)}</button>`).join('')}</div></section>`; }).join('')}
  <button class="danger" data-act="delsession" style="width:100%">이 운동 삭제</button>`;
}
function judgeText(type, j) {
  const out = [];
  if (j.kinds.includes('무게')) out.push(`${weightText(type, j.topFrom)}→${weightText(type, j.topTo)}`);
  if (j.reps) out.push(j.reps.to > j.reps.from ? `${weightText(type, j.reps.w)} ${j.reps.from}→${j.reps.to}회` : `${weightText(type, j.reps.w)} 횟수 합 증가`);
  const dv = j.volume - j.lastVolume;
  out.push(`볼륨 ${dv > 0 ? '+' : ''}${fmt(dv, 0)}kg`);
  return out.join(' · ');
}

// ---------- 성장 ----------
function chart(points, unit) {
  if (points.length < 2) return `<p class="dim">${points.length ? `${fmt(points[0].y)}${unit} · ` : ''}기록이 2번 이상이면 그래프가 나와요.</p>`;
  const W = 340, H = 150, L = 46, R = 14, T = 22, B = 22;
  const ys = points.map((p) => p.y), xs = points.map((p) => p.x);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  const padY = (hi - lo || Math.abs(hi) || 1) * 0.15; lo -= padY; hi += padY;
  const X = (x) => L + ((x - xs[0]) / (xs.at(-1) - xs[0] || 1)) * (W - L - R);
  const Y = (y) => T + (1 - (y - lo) / (hi - lo)) * (H - T - B);
  const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const end = points.at(-1);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${points.length}번의 기록, 처음 ${fmt(ys[0])}${unit}, 최근 ${fmt(end.y)}${unit}">
    ${[Math.min(...ys), Math.max(...ys)].filter((v, i, a) => a.indexOf(v) === i).map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${fmt(v, 0)}</text>`).join('')}
    <polyline points="${points.map((p) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')}"/>
    ${points.map((p) => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4.5"><title>${md(p.x)} ${fmt(p.y)}${unit}</title></circle>`).join('')}
    <text class="last" x="${W - R}" y="${Y(end.y) - 10}" text-anchor="end">${fmt(end.y)}${unit}</text>
    <text x="${L}" y="${H - 4}">${md(xs[0])}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${md(end.x)}</text></svg>`;
}
const seg = (act, opts, value) => `<div class="seg">${opts.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === value}">${t}</button>`).join('')}</div>`;
const inRange = (ts) => !g.weeks || ts >= Date.now() - g.weeks * 7 * C.DAY;

function growthView() {
  const head = `<h1>성장</h1>${seg('gmode', [['ex', '종목'], ['session', '운동'], ['week', '주간']], g.mode)}`;
  const range = seg('gweeks', [[4, '4주'], [8, '8주'], [0, '전체']], g.weeks);
  if (g.mode === 'week') return head + weekView();
  if (g.mode === 'session') {
    const names = [...new Set(S().sessions.map((s) => s.name))];
    if (!names.length) return `${head}<p>운동을 기록하면 여기에 추세가 나와요.</p>`;
    if (!names.includes(g.name)) g.name = names[0];
    const list = S().sessions.filter((s) => s.name === g.name && inRange(s.start)).sort((a, b) => a.start - b.start).map((s) => ({ x: s.start, ...C.sessionStats(s) }));
    const pts = (k) => list.filter((s) => s[k]).map((s) => ({ x: s.x, y: s[k] }));
    return `${head}${selectBox('운동', 'gname', names.map((n) => [n, n]), g.name)}${range}
      ${g.name === '자유 운동' ? '<p class="dim">자유 운동은 날마다 종목이 달라서 볼륨을 그대로 비교하기 어려워요.</p>' : ''}
      <section class="card"><h2>분당 볼륨</h2>${chart(pts('perMin'), 'kg')}</section>
      <section class="card"><h2>총볼륨</h2>${chart(pts('volume'), 'kg')}</section>
      <section class="card"><h2>운동시간</h2>${chart(pts('minutes'), '분')}</section>`;
  }
  if (!exOf(g.ex)) g.ex = [...S().sessions].sort((a, b) => b.start - a.start)[0]?.entries[0]?.ex ?? S().exercises[0].id;
  const ex = exOf(g.ex);
  const hist = C.history(S(), g.ex);
  const shown = hist.filter((h) => inRange(h.start)).reverse();
  const stall = C.stallCount(hist);
  const goal = planFor({ ex: g.ex, sets: hist[0] ? C.working(hist[0].sets).length : 3 });
  return `${head}${selectBox('종목', 'gex', S().exercises.map((e) => [e.id, `${e.name}${C.history(S(), e.id).length ? '' : ' (기록 없음)'}`]), g.ex)}${range}
    ${stall >= 3 ? '<div class="card warn">3번 연속 비슷한 수준이에요. 식사량, 수면, 쉬는 시간을 점검해 보세요.</div>' : ''}
    <section class="card"><p class="dim">다음 목표</p><div class="num" style="font-size:1.25rem">${topGoal(ex.type, goal.sets)}</div><p class="dim">${esc(goal.why)}</p></section>
    <section class="card"><h2>${ex.type === 'assist' ? '가장 적은 보조 무게' : ex.type === 'bodyweight' ? '가장 많은 추가 무게' : '최고 무게'}</h2>${ex.type === 'barbell' ? '<p class="dim">봉 포함</p>' : ''}${chart(shown.map((h) => ({ x: h.start, y: C.baseWeight(h.entry.type, C.working(h.sets)) + (h.entry.type === 'barbell' ? h.entry.bar : 0) })), 'kg')}</section>
    <section class="card"><h2>볼륨</h2>${chart(shown.map((h) => ({ x: h.start, y: C.entryVolume(h.entry, h.bw) })), 'kg')}</section>`;
}
function weekView() {
  const start = C.addWeeks(C.weekStart(Date.now()), g.week);
  const sets = C.weeklySets(S(), start), goal = C.weeklyTargets(S());
  const n = S().sessions.filter((s) => C.inWeek(s.start, start)).length;
  const runs = S().runs.filter((r) => C.inWeek(dayTs(r.date), start));
  return `<div class="row" style="margin-bottom:12px"><button data-act="week" data-d="-1" aria-label="지난주">←</button><b>${ymd(start).slice(5).replace('-', '/')} ~ ${ymd(C.addWeeks(start, 1) - 1).slice(5).replace('-', '/')}</b><button data-act="week" data-d="1" aria-label="다음 주" ${g.week >= 0 ? 'disabled' : ''}>→</button></div>
  <section class="card stats"><div><span class="dim">웨이트</span><b>${n} / 4</b></div><div><span class="dim">러닝</span><b>${runs.length} / 1</b></div><div><span class="dim">거리</span><b>${fmt(runs.reduce((a, r) => a + r.km, 0))}km</b></div></section>
  <section class="card"><h2>부위별 세트</h2><div class="list">${MUSCLES.filter((m) => goal[m] || sets[m]).map((m) => { const a = sets[m] ?? 0, b = goal[m] ?? 0; return `<div><div class="row"><span>${m}</span><span>${a} / ${b}</span></div><div class="bar ${a >= b ? 'full' : ''}"><i style="width:${b ? Math.min(100, (a / b) * 100) : 100}%"></i></div></div>`; }).join('')}</div></section>
  <p class="dim">종목의 주된 부위에만 셌어요. 로우·프레스에서 팔이 받는 자극은 빠져 있어요.</p>`;
}

// ---------- 설정 ----------
function settingsView() {
  const st = S();
  const rows = (items, f) => `<div class="list">${items.map(f).join('')}</div>`;
  return `<h1>설정</h1>
  <section class="card"><h2>백업</h2><p class="dim">기록은 이 폰에만 있어요. 마지막 백업: ${st.lastBackupAt ? mdw(st.lastBackupAt) : '없음'}</p><div class="btns"><button class="main" data-act="export">기록 내보내기</button><button data-act="import">가져오기</button></div></section>
  <section class="card"><h2>운동 구성</h2><p class="dim">이 순서대로 다음 운동이 정해져요.</p>${rows(st.routines, (r) => `<button class="plain" data-act="routine" data-id="${esc(r.id)}"><span class="row"><span>${esc(r.name)}</span><span class="dim">${r.items.reduce((a, x) => a + x.sets, 0)}세트 ›</span></span></button>`)}</section>
  <section class="card"><h2>종목</h2>${rows(st.exercises, (e) => `<button class="plain" data-act="exercise" data-id="${esc(e.id)}"><span class="row"><span>${esc(e.name)}</span><span class="dim">${e.low}~${e.high}회 · ${fmt(e.step, 2)}kg씩 ›</span></span></button>`)}<button data-act="exercise" style="width:100%;margin-top:8px">종목 만들기</button></section>
  ${st.weights.length ? `<section class="card"><h2>체중 기록</h2>${rows([...st.weights].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30), (w) => `<div class="row"><span>${mdw(dayTs(w.date))}</span><span>${fmt(w.kg)}kg <button data-act="delweight" data-id="${w.date}">삭제</button></span></div>`)}</section>` : ''}
  ${st.runs.length ? `<section class="card"><h2>러닝 기록</h2>${rows([...st.runs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30), (r) => `<div class="row"><span>${mdw(dayTs(r.date))}</span><span>${fmt(r.km, 2)}km · ${fmt(r.min)}분 <button data-act="delrun" data-id="${esc(r.id)}">삭제</button></span></div>`)}</section>` : ''}
  <p class="dim" style="text-align:center">앱 버전 ${VERSION}</p>`;
}
async function editRoutine(id) {
  for (;;) {
    const r = S().routines.find((x) => x.id === id);
    const { btn } = await sheet(r.name, `<div class="stack">${r.items.map((it, i) => `<button value="item:${i}">${nameOf(it.ex)} · ${it.sets}세트</button>`).join('')}<button value="add">+ 종목 추가</button></div>`, []);
    if (btn === 'add') {
      const exId = await pick('추가할 종목', S().exercises.filter((e) => !r.items.some((x) => x.ex === e.id)).map((e) => [e.id, e.name]));
      if (exId) r.items.push({ ex: exId, sets: 3 });
    } else if (btn.startsWith('item:')) {
      const i = Number(btn.slice(5));
      const res = await sheet(exOf(r.items[i].ex).name, field('세트 수', 'sets', numAttr(1, 1), r.items[i].sets), [['ok', '저장', 'main'], ['up', '위로'], ['del', '빼기']]);
      if (res.btn === 'ok') r.items[i].sets = Number(res.f.sets);
      if (res.btn === 'up' && i > 0) r.items.splice(i - 1, 0, ...r.items.splice(i, 1));
      if (res.btn === 'del') { if (r.items.length > 1) r.items.splice(i, 1); else toast('종목이 하나는 있어야 해요.'); }
    } else return;
    commit();
  }
}
async function editExercise(id) {
  const e = id ? exOf(id) : { name: '', type: 'machine', muscle: '등', bar: 20, low: 8, high: 12, step: 2.5 };
  const { btn, f } = await sheet(id ? e.name : '종목 만들기', field('이름', 'name', 'required maxlength="30"', e.name)
    + selectBox('무게 적는 방식', 'type', Object.entries(TYPES), e.type) + selectBox('주된 부위', 'muscle', MUSCLES.map((m) => [m, m]), e.muscle)
    + field('봉 무게 (바벨일 때만)', 'bar', numAttr(0), e.bar || 20) + field('횟수 하한', 'low', numAttr(1, 1), e.low) + field('횟수 상한', 'high', numAttr(1, 1), e.high) + field('증량 단위 (kg)', 'step', numAttr(0.1), e.step));
  if (btn !== 'ok') return;
  const low = Number(f.low), high = Number(f.high);
  if (!f.name.trim() || high < low) return toast('이름과 횟수 범위를 확인해 주세요.');
  const next = { name: f.name.trim(), type: f.type, muscle: f.muscle, bar: f.type === 'barbell' ? Number(f.bar) : 0, low, high, step: Number(f.step) };
  if (id) Object.assign(e, next); else S().exercises.push({ id: uid(), ...next });
  commit();
}

// ---------- 동작 ----------
async function inputWeight() {
  const { btn, f } = await sheet('체중 입력', field('체중 (kg)', 'kg', `${numAttr(20, 0.1)} max="300"`, bodyWeight() ?? '') + field('날짜', 'date', `type="date" required max="${ymd()}"`, ymd()) + '<p class="dim">아침 공복에 재면 가장 정확해요.</p>');
  if (btn !== 'ok') return false;
  S().weights = [...S().weights.filter((w) => w.date !== f.date), { date: f.date, kg: Number(f.kg) }];
  commit();
  return true;
}
async function exportBackup() {
  const at = S().lastBackupAt;
  S().lastBackupAt = Date.now();
  const text = toBackup(S());
  S().lastBackupAt = at;
  const file = new File([text], `성장일지-${ymd()}.json`, { type: 'application/json' });
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (err) { if (err.name === 'AbortError') return; download(file); }
  } else download(file);
  S().lastBackupAt = Date.now();
  commit();
  toast('백업 파일을 만들었어요.');
}
function download(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function importBackup() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    let next;
    try { next = parseBackup(await file.text()); } catch (err) { return toast(err.message); }
    const ok = await ask('기록을 바꿀까요?', `지금 기록(운동 ${S().sessions.length}개)을 지우고 파일의 기록(운동 ${next.sessions.length}개)으로 바꿔요. 되돌릴 수 없으니 지금 기록이 필요하면 먼저 내보내세요.`, '바꾸기');
    if (!ok) return;
    next.lastBackupAt = Date.now(); // 방금 가져온 파일이 곧 백업이다
    if (!store.replace(next)) return toast('저장하지 못했어요. 지금 기록은 그대로예요.');
    store.recovered = false; food.reset(); drafts = {}; detailId = null;
    render();
    toast('기록을 가져왔어요.');
  };
  input.click();
}
function endSession(end) {
  const st = S(), a = st.active;
  const entries = a.entries.filter((e) => e.sets.length).map(({ why, ...e }) => e);
  const { cur, ...rest } = a;
  st.active = null; drafts = {};
  if (entries.length) {
    st.sessions.push({ ...rest, entries, end: Math.max(end, a.start) });
    const i = st.routines.findIndex((r) => r.id === a.routineId);
    if (i >= 0) st.nextRoutine = st.routines[(i + 1) % st.routines.length].id;
    detailId = a.id;
  }
  commit();
  scrollTo(0, 0);
}
async function checkForgotten() {
  const a = S().active;
  if (!a || dlg.open) return;
  const last = Math.max(a.start, ...a.entries.flatMap((e) => e.sets.map((x) => x.at ?? 0)));
  if (Date.now() - last < 3600000) return;
  const any = a.entries.some((e) => e.sets.length);
  const text = any ? `마지막 세트가 ${new Date(last).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}이었어요. 그때 끝난 걸로 저장할까요?` : '기록한 세트가 없는 운동이 열려 있어요. 닫을까요?';
  if (await ask('운동을 마쳤나요?', text, any ? '그때로 종료' : '닫기')) endSession(last);
}

const food = createFoodUI({ S, commit, render, sheet, ask, field, numAttr, esc, fmt, toast, ymd, dayTs, mdw, bodyWeight, uid, dlg });
const acts = {
  ...food.acts,
  foodtoday: () => { food.acts.foodtoday(); acts.tab({ id: 'food' }); },
  tab: (d) => { tab = d.id; detailId = null; render(); scrollTo(0, 0); },
  detail: (d) => { detailId = d.id; render(); scrollTo(0, 0); },
  back: () => { detailId = null; render(); scrollTo(0, 0); },
  async start(d) {
    if (bodyWeight() === null && !(await inputWeight())) return toast('맨몸 종목 계산에 체중이 필요해요.');
    const r = S().routines.find((x) => x.id === d.id);
    drafts = {};
    S().active = { id: uid(), routineId: r.id, name: r.name, start: Date.now(), end: null, bw: bodyWeight(), cur: 0, entries: r.items.map((it) => newEntry(it.ex, it.sets)) };
    commit();
    scrollTo(0, 0);
  },
  async choose() {
    const id = await pick('어떤 운동을 할까요?', S().routines.map((r) => [r.id, r.name]));
    if (id) { S().nextRoutine = id; commit(); }
  },
  async run() {
    const { btn, f } = await sheet('러닝 기록', field('거리 (km)', 'km', numAttr(0.01)) + field('시간 (분)', 'min', numAttr(0.1)) + field('날짜', 'date', `type="date" required max="${ymd()}"`, ymd()));
    if (btn !== 'ok') return;
    S().runs.push({ id: uid(), date: f.date, km: Number(f.km), min: Number(f.min) });
    commit(); toast('러닝을 기록했어요.');
  },
  weight: inputWeight,
  export: exportBackup,
  import: importBackup,
  goto: (d) => { S().active.cur = Number(d.i); commit(); scrollTo(0, 0); },
  step(d) {
    const { e } = current(), x = draftOf(e), s = d.k === 'w' ? exOf(e.ex).step : 1;
    x[d.k] = Math.max(d.k === 'r' ? 1 : 0, Math.round(((x[d.k] ?? 0) + Number(d.d) * s) * 100) / 100);
    view.querySelector(`[data-draft=${d.k}]`).value = x[d.k];
    updateLoad();
  },
  logset: () => logSet(false),
  logwarm: () => logSet(true),
  rir(d) { const x = current().e.sets.at(-1), v = Number(d.v); x.rir = x.rir === v ? null : v; commit(); },
  pain() { const { e } = current(); e.pain = !e.pain; commit(); if (e.pain) toast('다음에 이 종목은 무게를 올리지 않아요.'); },
  async swap() {
    const { a, i, e } = current();
    const id = await pick('어떤 종목으로 바꿀까요?', S().exercises.filter((x) => !a.entries.some((y) => y.ex === x.id)).sort((x, y) => (y.muscle === exOf(e.ex).muscle) - (x.muscle === exOf(e.ex).muscle)).map((x) => [x.id, `${x.name} · ${x.muscle}`]));
    if (!id) return;
    const left = Math.max(1, e.plan.length - C.working(e.sets).length);
    if (e.sets.length) { e.plan = e.plan.slice(0, C.working(e.sets).length); a.entries.splice(i + 1, 0, newEntry(id, left)); a.cur = i + 1; } else a.entries[i] = newEntry(id, e.plan.length);
    commit();
  },
  async addex() {
    const { a } = current();
    const id = await pick('추가할 종목', S().exercises.filter((x) => !a.entries.some((y) => y.ex === x.id)).map((x) => [x.id, `${x.name} · ${x.muscle}`]));
    if (id) { a.entries.push(newEntry(id, 3)); a.cur = a.entries.length - 1; commit(); scrollTo(0, 0); }
  },
  async finish() {
    const any = S().active.entries.some((e) => e.sets.length);
    if (await ask('운동을 끝낼까요?', any ? '지금 시각으로 종료하고 결과를 보여드려요.' : '기록한 세트가 없어서 저장하지 않고 닫아요.', '종료')) endSession(Date.now());
  },
  async editset(d) {
    const s = S().active ?? sessionOf(detailId), e = s.entries[d.i], x = e.sets[d.s];
    const { btn, f } = await sheet('세트 수정', field(`무게 (${esc(TYPES[e.type])})`, 'w', numAttr(0), x.w) + field('횟수', 'r', numAttr(1, 1), x.r) + selectBox('몇 회 더 가능했나요?', 'rir', [['', '기록 안 함'], ['0', '0회'], ['1', '1~2회'], ['3', '3회 이상']], x.rir === null ? '' : String(x.rir)) + selectBox('종류', 'warmup', [['', '본 세트'], ['1', '몸풀기']], x.warmup ? '1' : ''), [['ok', '저장', 'main'], ['del', '삭제', 'danger']]);
    if (btn === 'ok') Object.assign(x, { w: Number(f.w), r: Number(f.r), rir: f.rir === '' ? null : Number(f.rir), warmup: f.warmup === '1' });
    else if (btn === 'del') {
      e.sets.splice(d.s, 1);
      if (!S().active && !e.sets.length) s.entries.splice(d.i, 1);
    } else return;
    drafts = {};
    commit();
  },
  async edittime() {
    const s = sessionOf(detailId), loc = (t) => (t === null ? '' : `${ymd(t)}T${pad(new Date(t).getHours())}:${pad(new Date(t).getMinutes())}`);
    const { btn, f } = await sheet('시작·종료 시각', field('시작', 'a', 'type="datetime-local" required', loc(s.start)) + field('종료', 'b', 'type="datetime-local" required', loc(s.end ?? s.start)));
    if (btn !== 'ok') return;
    const a = new Date(f.a).getTime(), b = new Date(f.b).getTime();
    if (!(b > a)) return toast('종료가 시작보다 늦어야 해요.');
    s.start = a; s.end = b; commit();
  },
  async delsession() {
    if (!(await ask('이 운동을 삭제할까요?', '되돌릴 수 없어요.', '삭제', 'danger'))) return;
    S().sessions = S().sessions.filter((s) => s.id !== detailId); detailId = null; commit();
  },
  gmode: (d) => { g.mode = d.v; render(); },
  gweeks: (d) => { g.weeks = Number(d.v); render(); },
  week: (d) => { g.week = Math.min(0, g.week + Number(d.d)); render(); },
  routine: (d) => editRoutine(d.id),
  exercise: (d) => editExercise(d.id),
  async delweight(d) { if (await ask('체중 기록을 삭제할까요?', d.id, '삭제', 'danger')) { S().weights = S().weights.filter((w) => w.date !== d.id); commit(); } },
  async delrun(d) { if (await ask('러닝 기록을 삭제할까요?', '되돌릴 수 없어요.', '삭제', 'danger')) { S().runs = S().runs.filter((r) => r.id !== d.id); commit(); } },
};

function updateLoad() {
  const { a, e } = current();
  const el = $('#load');
  if (el) el.textContent = loadText(e, draftOf(e).w, a.bw);
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-act]');
  if (b && !dlg.contains(b)) acts[b.dataset.act](b.dataset);
});
view.addEventListener('input', (ev) => {
  const k = ev.target.dataset.draft;
  if (!k) return;
  draftOf(current().e)[k] = ev.target.value === '' ? null : Number(ev.target.value);
  updateLoad();
});
view.addEventListener('input', food.onInput);
for (const t of ['click', 'keyup']) view.addEventListener(t, food.onCaret);
view.addEventListener('focusin', (ev) => { if (ev.target.dataset.draft) ev.target.select(); });
view.addEventListener('change', (ev) => {
  if (ev.target.name === 'gex') { g.ex = ev.target.value; render(); }
  if (ev.target.name === 'gname') { g.name = ev.target.value; render(); }
});
function tick() {
  document.querySelectorAll('[data-timer]').forEach((el) => { el.textContent = clock(Date.now() - Number(el.dataset.timer)); });
}
setInterval(tick, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); checkForgotten(); } });
// 다른 탭에서 바뀐 기록을 덮어쓰지 않게 다시 읽는다
addEventListener('storage', (ev) => {
  if (ev.key !== KEY) return;
  store.reload(); food.reset(); drafts = {}; render(); });

render();
checkForgotten();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* 다음에 열 때 다시 시도한다 */ });

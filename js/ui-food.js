// 식단 화면. 공통 도구는 ui.js에서 받는다.
import { MEALS, parseDay, compact, foodList, portion, scale, totals, average, bulkAdvice } from './food.js';

const DRAFT = 'gym-growth-food-draft';
const BLANK = '아침: \n점심: \n간식: \n저녁: ';

export function createFoodUI({ S, commit, render, sheet, ask, field, numAttr, esc, fmt, toast, ymd, dayTs, mdw, bodyWeight, uid, dlg }) {
  let date = ymd();
  let pending = null;   // 계산했지만 아직 저장하지 않은 음식
  let caret = null;

  const shift = (d, n) => { const t = new Date(dayTs(d)); return ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n).getTime()); };
  const itemsOf = (d) => S().days[d]?.items ?? [];
  const proteinGoal = () => { const bw = bodyWeight(); return bw ? Math.round(bw * S().goals.proteinPerKg) : null; };
  const qtyText = (x) => `${fmt(x.amount, 2)}${esc(x.unit)}`;
  const unresolved = () => pending.filter((x) => x.status !== 'ok').length;

  // 쓰던 글은 앱이 꺼져도 남는다
  const drafts = () => { try { return JSON.parse(localStorage.getItem(DRAFT)) ?? {}; } catch { return {}; } };
  const textOf = () => drafts()[date] ?? BLANK;
  function setText(t) {
    const d = drafts();
    if (t === null) delete d[date]; else d[date] = t;
    try { localStorage.setItem(DRAFT, JSON.stringify(d)); } catch { toast('쓰던 글을 저장하지 못했어요. 폰 저장 공간을 확인해 주세요.'); }
  }

  const bar = (label, v, goal, unit) => `<div style="margin-bottom:10px"><div class="row"><span>${label}</span><span><b>${fmt(v)}</b>${goal ? ` / ${fmt(goal)}` : ''}${unit}</span></div>${goal ? `<div class="bar ${v >= goal ? 'full' : ''}"><i style="width:${Math.min(100, (v / goal) * 100)}%"></i></div>` : ''}</div>`;
  const summary = (t) => bar('단백질', t.protein, proteinGoal(), 'g') + bar('칼로리', t.kcal, S().goals.kcal, 'kcal');

  function rows(items, where) {
    return MEALS.map((m) => {
      const list = items.map((x, i) => [x, i]).filter(([x]) => x.meal === m);
      if (!list.length) return '';
      const t = totals(list.map(([x]) => x));
      return `<div class="row" style="margin-top:12px"><b>${m}</b><span class="dim">${fmt(t.kcal)}kcal · ${fmt(t.protein)}g</span></div><div class="list">${list.map(([x, i]) => `<button class="plain" data-act="fooditem" data-w="${where}" data-i="${i}"><span class="row"><span>${esc(x.name)} <span class="dim">${qtyText(x)}</span></span>${x.status === 'unknown' ? '<span class="flag">처음 보는 음식</span>' : x.status === 'check' ? '<span class="flag">이게 맞나요?</span>' : `<span class="dim">${fmt(x.kcal)} · ${fmt(x.protein)}g</span>`}</span></button>`).join('')}</div>`;
    }).join('');
  }

  function frequent() {
    const count = new Map();
    const from = shift(ymd(), -60);
    for (const [d, v] of Object.entries(S().days)) if (d >= from) for (const x of v.items) count.set(x.name, (count.get(x.name) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n]) => n);
  }

  function weekCard() {
    const a = average(S().days, ymd());
    const g = S().goals;
    const w = bulkAdvice(S().weights, ymd(), { target: g.weight, changedAt: g.changedAt });
    return `<section class="card"><h2>최근 7일 평균</h2>${a ? `<p class="dim">기록한 ${a.n}일만 계산했어요</p>${summary(a)}` : '<p class="dim">식단을 저장하면 평균이 나와요.</p>'}
      <h2 style="margin-top:14px">체중 흐름${g.weight ? ` <span class="dim">목표 ${fmt(g.weight)}kg</span>` : ''}</h2>
      ${w ? `<p>${fmt(w.before)} → <b>${fmt(w.now)}kg</b> <span class="dim">일주일에 ${w.perWeek > 0 ? '+' : ''}${fmt(w.perWeek, 2)}kg</span></p><p>${w.text}</p>
        ${w.delta ? `<button style="width:100%" data-act="foodadvice" data-v="${w.delta}">목표를 ${fmt(g.kcal + w.delta)}kcal로 바꾸기 (${w.delta > 0 ? '+' : ''}${w.delta})</button>` : ''}`
        : '<p class="dim">일주일에 3번 이상 체중을 재면, 2주 전과 비교해서 먹는 양이 맞는지 알려드려요.</p>'}</section>`;
  }

  function foodView() {
    const saved = itemsOf(date), today = ymd();
    const head = `<h1>식단</h1><div class="row" style="margin-bottom:12px"><button data-act="foodday" data-d="-1" aria-label="전날">←</button><b>${date === today ? '오늘 · ' : ''}${mdw(dayTs(date))}</b><button data-act="foodday" data-d="1" aria-label="다음 날" ${date >= today ? 'disabled' : ''}>→</button></div>`;
    if (pending) {
      const n = unresolved();
      return `${head}<section class="card"><h2>맞는지 확인해 주세요</h2><p class="dim">눌러서 양이나 음식을 고칠 수 있어요.</p>${rows(pending, 'pending')}
        <div style="margin-top:16px">${summary(totals([...saved, ...pending]))}</div>${n ? `<p class="flag" style="display:block;text-align:center">확인할 음식 ${n}개는 아직 합계에 정확히 들어가지 않았어요</p>` : ''}
        <button class="main big" data-act="foodsave" ${n || !pending.length ? 'disabled' : ''}>저장</button><button style="width:100%;margin-top:8px" data-act="foodback">글 고치기</button></section>`;
    }
    const freq = frequent();
    return `${head}${saved.length ? `<section class="card">${summary(totals(saved))}${rows(saved, 'saved')}<button class="danger" style="width:100%;margin-top:12px" data-act="foodclear">이 날 식단 모두 지우기</button></section>` : ''}
      <section class="card"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">${saved.length ? '더 추가하기' : '먹은 것 적기'}</h2><button data-act="foodcopy">어제 복사</button></div>
        <textarea data-food rows="7" aria-label="먹은 음식">${esc(textOf())}</textarea>
        <p class="dim">예: 계란 3개, 식빵 + 꿀, 대패 200g<br>모르는 음식은 이름 600kcal 27g처럼 적어도 돼요.</p>
        ${freq.length ? `<div class="btns" style="margin-bottom:10px">${freq.map((n) => `<button style="flex:0 1 auto" data-act="foodadd" data-v="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
        <button class="main big" data-act="foodcalc">계산하기</button></section>
      ${weekCard()}
      <div class="btns"><button data-act="foodgoals">목표 바꾸기</button><button data-act="foodlist">음식 목록</button></div>`;
  }

  function todayCard() {
    const items = itemsOf(ymd());
    return `<section class="card"><h2>식단</h2>${items.length ? summary(totals(items)) : '<p class="dim">오늘 먹은 것을 아직 적지 않았어요.</p>'}<button style="width:100%" data-act="foodtoday">${items.length ? '식단 보기' : '식단 적기'}</button></section>`;
  }

  // ---------- 음식 고르기 ----------
  const pairs = (s) => { const c = compact(s); return new Set([...c].map((_, i) => c.slice(i, i + 2))); };
  async function pickFood(title, query = '') {
    const q = pairs(query);
    const score = (f) => Math.max(...[f.name, ...f.aliases].map((n) => [...pairs(n)].filter((x) => q.has(x)).length));
    const list = foodList(S()).map((f) => [score(f), f]).sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name, 'ko')).map(([, f]) => f);
    const { btn } = await sheet(title, `<input data-filter type="search" placeholder="음식 검색" aria-label="음식 검색"><div class="stack pick">${list.map((f) => `<button value="${esc(f.id)}" data-name="${esc(compact([f.name, ...f.aliases].join(' ')))}"><span class="row"><span>${esc(f.name)}</span><span class="dim">${esc(f.unit)} ${fmt(f.kcal)}kcal · ${fmt(f.protein)}g</span></span></button>`).join('')}</div>`, []);
    return btn ? foodList(S()).find((f) => f.id === btn) : null;
  }
  dlg.addEventListener('input', (ev) => {
    if (!('filter' in ev.target.dataset)) return;
    const q = compact(ev.target.value);
    dlg.querySelectorAll('[data-name]').forEach((b) => { b.hidden = !b.dataset.name.includes(q); });
  });
  dlg.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && 'filter' in ev.target.dataset) ev.preventDefault(); });

  const nutrition = (kcal = '', protein = '') => field('칼로리 (kcal)', 'kcal', `${numAttr(0)} max="20000"`, kcal) + field('단백질 (g)', 'protein', `${numAttr(0)} max="2000"`, protein);

  async function newFood(x) {
    const grams = x.unit === 'g';
    const unit = grams ? `${fmt(x.amount)}g` : x.unit || '인분';
    const { btn, f } = await sheet('새 음식', field('이름', 'name', 'required maxlength="40"', x.name) + `<p class="dim">${grams ? esc(unit) : `1${esc(unit)}`} 기준으로 적어주세요.</p>` + nutrition(x.kcal || ''));
    if (btn !== 'ok' || !f.name.trim()) return null;
    const name = f.name.trim();
    const food = { id: uid(), name, aliases: x.learn && x.learn !== compact(name) ? [x.learn] : [], unit, g: grams ? x.amount : null, kcal: Number(f.kcal), protein: Number(f.protein) };
    S().foods.push(food);
    return food;
  }

  function assign(x, food) {
    const grams = x.unit === 'g' && food.g;
    if (x.unit === 'g' && !food.g) x.amount = 1; // 200g을 200개로 세지 않는다
    const unit = grams ? 'g' : food.unit.endsWith('g') && !grams ? '인분' : food.unit;
    Object.assign(x, { foodId: food.id, name: food.name, unit, ...portion(food, x.amount, grams ? 'g' : ''), status: 'ok' });
  }
  /** 다음부터 이 이름을 바로 알아보게 한다 */
  function learn(x, food) {
    const known = [food.name, ...food.aliases].some((n) => compact(n) === x.learn);
    if (x.learn && !known) S().aliases[x.learn] = food.id;
  }

  async function resolve(i) {
    const x = pending[i];
    const guess = x.status === 'check';
    const body = guess ? `<p>적은 글: ${esc(x.raw)}</p><p><b>${esc(x.name)} ${qtyText(x)}</b><br><span class="dim">${fmt(x.kcal)}kcal · 단백질 ${fmt(x.protein)}g</span></p>` : `<p>적은 글: ${esc(x.raw)}</p><p class="dim">목록에 없는 음식이에요.</p>`;
    const { btn } = await sheet(guess ? '이게 맞나요?' : '처음 보는 음식', `${body}<div class="stack">${guess ? '<button value="yes" class="main">맞아요</button>' : ''}<button value="pick">목록에서 고르기</button><button value="new">칼로리 직접 입력</button><button value="del" class="danger">빼기</button></div>`, []);
    let food = null;
    if (btn === 'yes') food = foodList(S()).find((f) => f.id === x.foodId);
    if (btn === 'pick') food = await pickFood('음식 고르기', x.learn);
    if (btn === 'new') food = await newFood(x);
    if (btn === 'del') pending.splice(i, 1);
    if (food) {
      if (btn === 'yes') x.status = 'ok'; else assign(x, food);
      if (btn !== 'new') learn(x, food);
    }
    commit();
  }

  async function editItem(w, i) {
    const items = w === 'pending' ? pending : itemsOf(date);
    const x = items[i];
    if (w === 'pending' && x.status !== 'ok') return resolve(i);
    const { btn, f } = await sheet(x.name, field(`양 (${esc(x.unit || '인분')})`, 'amount', `${numAttr(0.01)} max="10000"`, x.amount)
      + `<label class="field"><span>언제</span><select name="meal">${MEALS.map((m) => `<option ${m === x.meal ? 'selected' : ''}>${m}</option>`).join('')}</select></label>`
      + nutrition(x.kcal, x.protein) + '<p class="dim">양만 바꾸면 칼로리와 단백질도 함께 바뀌어요.</p>', [['ok', '저장', 'main'], ['del', '빼기', 'danger']]);
    if (btn === 'del') items.splice(i, 1);
    else if (btn === 'ok') {
      const kcal = Number(f.kcal), protein = Number(f.protein);
      const same = kcal === x.kcal && protein === x.protein;
      Object.assign(x, same ? scale(x, Number(f.amount)) : { amount: Number(f.amount), kcal, protein }, { meal: f.meal });
    } else return;
    if (w === 'saved' && !items.length) delete S().days[date];
    commit();
  }

  const acts = {
    foodday(d) { const next = shift(date, Number(d.d)); if (next > ymd()) return; date = next; pending = null; caret = null; render(); },
    foodtoday() { date = ymd(); pending = null; caret = null; },
    foodcalc() {
      const items = parseDay(textOf(), foodList(S()), S().aliases);
      if (!items.length) return toast('먹은 음식을 적어주세요.');
      pending = items; render(); scrollTo(0, 0);
    },
    foodback() { pending = null; render(); },
    foodsave() {
      if (!pending?.length || unresolved()) return;
      for (const x of pending.filter((p) => p.isNew)) {
        if (foodList(S()).some((f) => compact(f.name) === compact(x.name))) continue;
        const grams = x.unit === 'g';
        S().foods.push({ id: uid(), name: x.name, aliases: [], unit: grams ? `${fmt(x.amount)}g` : x.unit, g: grams ? x.amount : null, kcal: grams ? x.kcal : x.kcal / x.amount, protein: grams ? x.protein : x.protein / x.amount });
      }
      const clean = pending.map(({ meal, name, foodId, amount, unit, kcal, protein }) => ({ meal, name, foodId, amount, unit, kcal, protein }));
      S().days[date] = { items: [...itemsOf(date), ...clean] };
      pending = null; caret = null; setText(null);
      commit(); scrollTo(0, 0); toast('식단을 저장했어요.');
    },
    foodcopy() {
      const prev = itemsOf(shift(date, -1));
      if (!prev.length) return toast('전날 식단 기록이 없어요.');
      pending = [...parseDay(textOf(), foodList(S()), S().aliases), ...prev.map((x) => ({ ...x, status: 'ok' }))];
      render(); scrollTo(0, 0);
    },
    foodadd(d) {
      const t = textOf();
      const at = t.indexOf('\n', caret ?? t.length), end = at < 0 ? t.length : at;
      const line = t.slice(t.lastIndexOf('\n', end - 1) + 1, end);
      const add = /(^|[:：,+])\s*$/.test(line) ? (/\s$|^$/.test(line) ? d.v : ` ${d.v}`) : `, ${d.v}`;
      setText(t.slice(0, end) + add + t.slice(end));
      caret = end + add.length;
      render();
    },
    async foodclear() {
      const day = date, n = itemsOf(day).length;
      if (!n || !(await ask('이 날 식단을 모두 지울까요?', `${mdw(dayTs(day))} 음식 ${n}개를 지워요. 되돌릴 수 없어요.`, '모두 지우기', 'danger'))) return;
      delete S().days[day];
      commit(); scrollTo(0, 0); toast('식단을 지웠어요.');
    },
    fooditem: (d) => editItem(d.w, Number(d.i)),
    async foodgoals() {
      const g = S().goals;
      const { btn, f } = await sheet('목표', field('하루 칼로리 (kcal)', 'kcal', `${numAttr(500, 1)} max="10000"`, g.kcal) + field('체중 1kg당 단백질 (g)', 'p', `${numAttr(0.5)} max="5"`, g.proteinPerKg) + field('목표 체중 (kg, 없으면 비워두기)', 'w', 'type="number" inputmode="decimal" min="20" max="300" step="any"', g.weight ?? ''));
      if (btn !== 'ok') return;
      const kcal = Number(f.kcal);
      S().goals = { kcal, proteinPerKg: Number(f.p), weight: f.w === '' ? null : Number(f.w), changedAt: kcal === g.kcal ? g.changedAt : ymd() };
      commit();
    },
    async foodadvice(d) {
      const g = S().goals, next = g.kcal + Number(d.v);
      if (!(await ask('칼로리 목표를 바꿀까요?', `하루 ${fmt(g.kcal)}kcal에서 ${fmt(next)}kcal로 바꿔요. 2주 뒤에 다시 확인해요.`, '바꾸기'))) return;
      g.kcal = next; g.changedAt = ymd(); commit();
    },
    async foodlist() {
      const food = await pickFood('음식 목록');
      if (!food) return;
      const mine = !food.id.startsWith('f:'), changed = !mine && S().foods.some((x) => x.id === food.id);
      const { btn, f } = await sheet(food.name, `<p class="dim">${/^\d/.test(food.unit) ? '' : '1'}${esc(food.unit)}${food.g && !/^\d/.test(food.unit) ? ` (${food.g}g)` : ''} 기준</p>` + nutrition(food.kcal, food.protein) + '<p class="dim">이미 저장한 식단은 바뀌지 않아요.</p>', [['ok', '저장', 'main'], ...(mine ? [['del', '삭제', 'danger']] : changed ? [['del', '처음 값으로']] : [])]);
      if (!btn) return;
      S().foods = S().foods.filter((x) => x.id !== food.id);
      if (btn === 'ok') S().foods.push({ ...food, kcal: Number(f.kcal), protein: Number(f.protein) });
      commit();
    },
  };

  function onInput(ev) {
    if (!('food' in ev.target.dataset)) return;
    setText(ev.target.value); caret = ev.target.selectionStart;
  }
  const onCaret = (ev) => { if (ev.target.dataset && 'food' in ev.target.dataset) caret = ev.target.selectionStart; };

  return { foodView, todayCard, acts, onInput, onCaret, reset: () => { pending = null; caret = null; } };
}

// 식단 글을 음식 목록에서 찾아 계산한다. AI가 아니라 이름 맞추기다.
// 확실하지 않으면 status를 'check'(짐작) 또는 'unknown'(모름)으로 두고 화면에서 확인받는다.
import { defaultFoods } from './foods.js';

export const MEALS = ['아침', '점심', '저녁', '간식'];
const MEAL_OF = { 아침: '아침', 점심: '점심', 저녁: '저녁', 간식: '간식', 야식: '간식', 아점: '점심' };
const WORDS = Object.keys(MEAL_OF).join('|');
const HEAD = new RegExp(`^(${WORDS})(?:은|는|으로|에는|에)?(?:\\s*[:：]\\s*|\\s+|$)`);
const INLINE_HEAD = new RegExp(`[,.\\s]+(?=(?:${WORDS})(?:(?:은|는|으로|에는|에)?\\s*[:：]|(?:은|는|으로)\\s))`, 'g');

const UNIT = 'kg|ml|g|개|장|공기|그릇|인분|스푼|숟갈|숟가락|큰술|스쿱|잔|컵|팩|봉지|봉|캔|병|줄|조각|쪽|토막|마리|알|모|판|접시|덩이|덩어리|송이|입';
const QTY = new RegExp(`(\\d+/\\d+|\\d+(?:\\.\\d+)?|한|두|세|네|다섯|여섯|반)(${UNIT})(반(?!찬|숙))?|(\\d+/\\d+|\\d+(?:\\.\\d+)?)$|반$`, 'g');
const KO = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 반: 0.5 };
const FILLER = /정도|쯤|먹었(?:습니다|어요|어|음|다)?|먹음|^약$/g;

export const compact = (s) => s.toLowerCase().replace(/\s+/g, '');
const r1 = (n) => Math.round(n * 10) / 10;
const toNum = (s) => KO[s] ?? (s.includes('/') ? Number(s.split('/')[0]) / Number(s.split('/')[1]) : Number(s));

/** 기본 목록에 사용자가 고치거나 추가한 음식을 덮어쓴다 */
export function foodList(state) {
  const mine = new Map(state.foods.map((f) => [f.id, f]));
  return [...defaultFoods().filter((f) => !mine.has(f.id)), ...state.foods];
}

function takeQty(c) {
  const m = [...c.matchAll(QTY)].at(-1);
  if (!m) return null;
  let amount = m[1] ? toNum(m[1]) : m[4] ? toNum(m[4]) : 0.5;
  if (m[3]) amount += 0.5;
  let unit = m[2] ?? '';
  if (unit === 'kg') { amount *= 1000; unit = 'g'; }
  if (unit === 'ml') unit = 'g';
  if (!(amount > 0) || !Number.isFinite(amount)) return null;
  return { amount, unit, rest: c.slice(0, m.index) + c.slice(m.index + m[0].length), trailing: m.index + m[0].length === c.length };
}
const clean = (s) => s.replace(FILLER, '').replace(/[()[\].!~\-:：]/g, '');

/** 음식 한 가지의 양을 kcal과 단백질로 */
export function portion(food, amount, unit) {
  const k = unit === 'g' ? amount / food.g : amount;
  return { kcal: Math.round(food.kcal * k), protein: r1(food.protein * k) };
}
export const scale = (item, amount) => ({
  ...item, amount, kcal: Math.round(item.kcal * (amount / item.amount)), protein: r1(item.protein * (amount / item.amount)),
});

function parseItem(raw, index) {
  const note = compact([...raw.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]).join(''));
  let text = raw.replace(/\([^)]*\)/g, ' ');

  // "이름 600kcal 27g"처럼 숫자를 직접 적은 경우
  let given = null;
  const cal = text.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:kcal|칼로리|칼)/i);
  if (cal) {
    const before = text.slice(0, cal.index), after = text.slice(cal.index + cal[0].length);
    const named = text.match(/단백질\s*(\d+(?:\.\d+)?)\s*g?/);
    const p = named ?? after.match(/(\d+(?:\.\d+)?)\s*g/i);
    given = { kcal: Math.round(Number(cal[1].replaceAll(',', ''))), protein: p ? Number(p[1]) : null };
    text = before.replace(/단백질\s*\d+(?:\.\d+)?\s*g?/, ' ');
  }

  const c = compact(text);
  if (!c) return null;
  const q0 = takeQty(c);
  const a = index.find((x) => c.includes(x.key));
  const b = q0 && index.find((x) => q0.rest.includes(x.key));
  const hit = b && (!a || b.key.length > a.key.length) ? b : a;
  // 이름을 배울 때 쓸 글자. 중간에 낀 숫자는 이름의 일부로 둔다
  const learn = q0?.trailing ? q0.rest : c;

  let q = null, left = c;
  if (hit) {
    if (hit === a) { const rem = c.replace(hit.key, ''); q = takeQty(rem); left = q ? q.rest : rem; } else { q = q0; left = q0.rest.replace(hit.key, ''); }
  } else q = q0;
  left = clean(left);
  const noteQty = note && !q ? takeQty(note) : null;
  if (noteQty && !clean(noteQty.rest)) q = noteQty;
  else if (clean(note)) left += note;

  if (given) {
    const exact = hit && !left;
    const food = exact ? hit.food : null;
    const done = given.protein !== null;
    return {
      raw, learn, foodId: food?.id ?? null, name: food?.name ?? text.replace(/\s+/g, ' ').trim(), amount: q?.amount ?? 1,
      unit: q?.unit || food?.unit || '인분', kcal: given.kcal, protein: given.protein ?? 0, status: done ? 'ok' : 'unknown', isNew: done && !food,
    };
  }
  if (!hit) return { raw, learn, foodId: null, name: (q?.trailing ? text.replace(/\s+/g, ' ').trim().replace(/\s*\S*$/, '') : '') || learn, amount: q?.amount ?? 1, unit: q?.unit ?? '', kcal: 0, protein: 0, status: 'unknown' };

  const { food } = hit;
  let amount = q?.amount ?? 1, unit = q?.unit === 'g' ? 'g' : food.unit, sure = !left;
  if (left && q && !(q0?.trailing || q === noteQty)) { amount = 1; unit = food.unit; }
  if (unit === 'g' && !food.g) { amount = 1; unit = food.unit; sure = false; }
  return { raw, learn, foodId: food.id, name: food.name, amount, unit, ...portion(food, amount, unit), status: sure ? 'ok' : 'check' };
}

export function parseDay(text, foods, aliases = {}) {
  const byId = new Map(foods.map((f) => [f.id, f]));
  const index = [
    ...foods.flatMap((food) => [food.name, ...food.aliases].map((n) => ({ key: compact(n), food }))),
    ...Object.entries(aliases).filter(([, id]) => byId.has(id)).map(([key, id]) => ({ key, food: byId.get(id), mine: true })),
  ].filter((x) => x.key).sort((x, y) => y.key.length - x.key.length || (y.mine ? 1 : 0) - (x.mine ? 1 : 0));

  const out = [];
  let meal = '간식';
  for (let line of text.replace(INLINE_HEAD, '\n').split('\n')) {
    line = line.trim().replace(/^[-•*]\s*/, '');
    const h = line.match(HEAD);
    if (h) { meal = MEAL_OF[h[1]]; line = line.slice(h[0].length); }
    // 괄호 안과 1,100 같은 숫자의 쉼표는 나누지 않는다
    for (const part of line.split(/(?:,(?!\d{3}(?!\d))|[+&，、]|\s\/\s)(?![^(]*\))/)) {
      const item = part.trim() && parseItem(part.trim(), index);
      if (!item) continue;
      if (item.status !== 'ok') {
        const split = part.trim().split(/(?:이랑|랑|하고|에다가|에|와|과)\s+/).map((p) => parseItem(p, index));
        if (split.length > 1 && split.every((x) => x?.status === 'ok')) { out.push(...split.map((x) => ({ meal, ...x }))); continue; }
      }
      out.push({ meal, ...item });
    }
  }
  return out;
}

export const totals = (items) => ({
  kcal: Math.round(items.reduce((a, x) => a + x.kcal, 0)), protein: r1(items.reduce((a, x) => a + x.protein, 0)),
});

// ---------- 평균과 벌크 판단 ----------
const dayNo = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };

/** 오늘까지 7일 중 기록한 날만의 평균 */
export function average(days, today) {
  const list = Object.entries(days).filter(([d, v]) => v.items.length && dayNo(today) - dayNo(d) >= 0 && dayNo(today) - dayNo(d) < 7).map(([, v]) => totals(v.items));
  if (!list.length) return null;
  return { n: list.length, kcal: Math.round(list.reduce((a, x) => a + x.kcal, 0) / list.length), protein: Math.round(list.reduce((a, x) => a + x.protein, 0) / list.length) };
}

/** 최근 7일과 2주 전 7일의 평균 체중을 비교한다. 각각 3번 이상 재야 한다 */
export function bulkAdvice(weights, today, { target = null, changedAt = null } = {}) {
  const avg = (from) => {
    const v = weights.filter((w) => { const d = dayNo(today) - dayNo(w.date); return d >= from && d < from + 7; }).map((w) => w.kg);
    return v.length >= 3 ? v.reduce((a, x) => a + x, 0) / v.length : null;
  };
  const now = avg(0), before = avg(14);
  if (now === null || before === null) return null;
  const perWeek = (now - before) / 2, pct = (perWeek / before) * 100;
  const base = { now: r1(now), before: r1(before), perWeek: Math.round(perWeek * 100) / 100 };
  if (target && now >= target) return { ...base, delta: 0, text: '목표 체중에 도달했어요.' };
  if (pct >= 0.25 && pct <= 0.5) return { ...base, delta: 0, text: '적절한 속도예요.' };
  const slow = pct < 0.25;
  if (changedAt && dayNo(today) - dayNo(changedAt) < 14) return { ...base, delta: 0, text: '칼로리 목표를 바꾼 지 2주가 안 돼서 조금 더 지켜봐요.' };
  return { ...base, delta: slow ? 200 : -200, text: slow ? '벌크하기엔 느린 편이에요.' : '조금 빨라서 지방이 늘기 쉬워요.' };
}

// 모든 계산 규칙. 화면과 저장을 모른다.
export const DAY = 86400000;
const round = (n) => Math.round(n * 100) / 100;
const sum = (a) => a.reduce((x, y) => x + y, 0);

/** 실제로 든 무게 (한쪽씩과 양손 덤벨은 두 쪽 합) */
export function effLoad({ type, bar = 0 }, w, bw) {
  switch (type) {
    case 'barbell': return w + bar;
    case 'dumbbell2':
    case 'unilateral': return w * 2;
    case 'bodyweight': return bw + w;
    case 'assist': return Math.max(0, bw - w);
    default: return w;
  }
}
export const setVolume = (entry, w, r, bw) => effLoad(entry, w, bw) * r;
export const working = (sets) => sets.filter((x) => !x.warmup);
export const entryVolume = (entry, bw) => round(sum(working(entry.sets).map((x) => setVolume(entry, x.w, x.r, bw))));

// 어시스트는 보조가 적을수록 무겁다
const hard = (type, w) => (type === 'assist' ? -w : w);
const heavier = (ex, w) => round(ex.type === 'assist' ? Math.max(0, w - ex.step) : w + ex.step);
const lighter = (ex, w, n = 1) => round(ex.type === 'assist' ? w + n * ex.step : Math.max(0, w - n * ex.step));
export const baseWeight = (type, sets) => sets.reduce((b, x) => (b === null || hard(type, x.w) > hard(type, b) ? x.w : b), null);

export function sessionStats(s, now = null) {
  const end = s.end ?? now;
  const minutes = end === null ? null : Math.round((end - s.start) / 60000);
  const volume = round(sum(s.entries.map((e) => entryVolume(e, s.bw))));
  return { volume, minutes, sets: sum(s.entries.map((e) => working(e.sets).length)), perMin: minutes > 0 ? volume / minutes : null };
}

/** 다음 세트 입력칸에 미리 채울 값 */
export function nextDraft(e) {
  const done = working(e.sets);
  const goal = e.plan[done.length], was = e.plan[done.length - 1];
  const last = done.at(-1) ?? e.sets.at(-1);
  if (!last) return { w: goal?.w ?? null, r: goal?.r ?? null };
  if (!goal || goal.r === null) return { w: last.w, r: last.r };
  const changed = was && last.w !== was.w && goal.w === was.w;
  return { w: changed ? last.w : goal.w, r: goal.r };
}

/** 지난번 세트와 비교한 운동 중 참고 표시 */
export function setMark(type, cur, prev) {
  if (!prev) return '';
  if (hard(type, cur.w) > hard(type, prev.w)) return '무게';
  return cur.w === prev.w && cur.r > prev.r ? '횟수' : '';
}

export function judge(today, last, bwToday, bwLast) {
  const type = today.type;
  const a = working(today.sets), b = working(last.sets);
  const volume = entryVolume(today, bwToday), lastVolume = entryVolume(last, bwLast);
  const kinds = [];
  if (!a.length || !b.length) return { kinds, volume, lastVolume };

  const top = (sets) => baseWeight(type, sets.filter((x) => x.r >= 5));
  const ta = top(a), tb = top(b);
  if (ta !== null && tb !== null && hard(type, ta) > hard(type, tb)) kinds.push('무게');

  let reps = null;
  for (const w of new Set(a.map((x) => x.w))) {
    const ra = a.filter((x) => x.w === w).map((x) => x.r), rb = b.filter((x) => x.w === w).map((x) => x.r);
    if (!rb.length) continue;
    if (Math.max(...ra) > Math.max(...rb) || (ra.length === rb.length && sum(ra) > sum(rb))) {
      if (!reps || hard(type, w) > hard(type, reps.w)) reps = { w, from: Math.max(...rb), to: Math.max(...ra) };
    }
  }
  if (reps) kinds.push('횟수');
  if (volume > lastVolume) kinds.push('볼륨');

  const span = (sets) => (sets.length > 1 && sets.every((x) => x.at) ? sets.at(-1).at - sets[0].at : null);
  const da = span(a), db = span(b);
  if (da && db && volume >= lastVolume && da <= db * 0.95 && da / (a.length - 1) >= 60000) kinds.push('효율');
  return { kinds, volume, lastVolume, topFrom: tb, topTo: ta, reps };
}

/** hist: 최신순 [{start, sets, pain}]. 결과: {sets:[{w,r}], why} */
export function nextPlan(ex, hist, { now, bw, count }) {
  const h = hist.map((x) => ({ ...x, sets: working(x.sets) })).filter((x) => x.sets.length);
  if (!h.length) return { sets: Array.from({ length: count }, () => ({ w: ex.type === 'bodyweight' ? 0 : null, r: null })), why: '처음 하는 종목이에요. 1~3회 더 할 수 있는 무게로 시작하세요.' };

  const last = h[0];
  const copy = (sets) => sets.map(({ w, r }) => ({ w, r }));
  let out = copy(last.sets);
  const base = baseWeight(ex.type, out);
  const idx = out.flatMap((x, i) => (x.w === base ? [i] : []));
  const eff = effLoad(ex, base, bw);
  const up = heavier(ex, base);
  const jump = effLoad(ex, up, bw) - eff;
  const top = jump > eff * 0.1 ? ex.high + 3 : ex.high;
  const allBase = (sets, test) => sets.filter((x) => x.w === base).every(test);
  const fitted = (b) => fit(ex, out.map((x, i) => ({ ...x, prev: last.sets[i] ? { w: last.sets[i].w, r: last.sets[i].r } : null })), b, count);
  const done = (why) => ({ sets: fitted(base), why });

  if (last.pain) return done('지난번에 통증이 있어 올리지 않았어요. 계속 아프면 쉬고 전문가와 상담하세요.');

  if (now - last.start >= 14 * DAY) {
    const unit = Math.abs(eff - effLoad(ex, lighter(ex, base), bw)) || jump;
    const n = Math.max(1, Math.round((eff * 0.1) / unit));
    out = out.map((x) => (ex.type === 'bodyweight' && x.w === 0 ? { w: 0, r: Math.max(1, x.r - 2) } : { w: lighter(ex, x.w, n), r: x.r }));
    return { sets: fitted(baseWeight(ex.type, out)), why: '2주 이상 쉬어서 가볍게 다시 시작해요.' };
  }
  if (h[1] && last.start - h[1].start >= 14 * DAY && last.sets.every((x) => x.rir >= 1)) {
    out = copy(h[1].sets);
    return { sets: fitted(baseWeight(ex.type, out)), why: '여유가 있었으니 쉬기 전 무게로 돌아가요.' };
  }

  const low = (x) => x.r < ex.low;
  if (h[1] && baseWeight(ex.type, h[1].sets) === base && allBase(last.sets, low) && allBase(h[1].sets, low)) {
    const w = lighter(ex, base);
    if (w !== base) {
      idx.forEach((i) => { out[i] = { w, r: ex.low }; });
      return { sets: fitted(w), why: `${ex.low}회를 두 번 못 채워서 무게를 한 단위 낮춰요.` };
    }
  }

  if (up !== base && allBase(out, (x) => x.r >= top)) {
    if (idx.length === 1 && out.length > 1) {
      const rest = out.filter((x) => x.w !== base);
      const second = out.findIndex((x) => x.w === baseWeight(ex.type, rest));
      out[second] = { w: base, r: ex.low };
      return done('가장 무거운 세트를 하나 더 늘려요.');
    }
    idx.forEach((i) => { out[i] = { w: up, r: ex.low }; });
    return { sets: fitted(up), why: `${top}회를 모두 채워서 무게를 올려요.` };
  }

  const i = idx.reduce((m, k) => (out[k].r < out[m].r ? k : m), idx[0]);
  const rir = last.sets[i].rir;
  if (rir === 0) return done('지난번에 한계까지 해서, 같은 목표를 한 번 더 해요.');
  const r = Math.max(out[i].r, Math.min(top, out[i].r + (rir === 3 ? 2 : 1)));
  const added = r - out[i].r;
  out[i] = { w: base, r };
  return done(added ? `가장 무거운 세트에서 ${added}회 더 도전해요.` : '지난번과 같은 목표예요.');
}

function fit(ex, sets, base, count) {
  const out = [...sets];
  while (out.length > count) {
    let k = 0;
    out.forEach((x, i) => { if (hard(ex.type, x.w) <= hard(ex.type, out[k].w)) k = i; });
    out.splice(k, 1);
  }
  while (out.length < count) out.push({ w: base, r: ex.low, prev: null });
  return out;
}

/** hist 항목: {start, pain, entry, bw}. 무게·횟수·볼륨 성장이 없었던 연속 횟수 */
export function stallCount(hist) {
  let n = 0;
  for (let i = 0; i < hist.length - 1; i++) {
    const a = hist[i], b = hist[i + 1];
    if (a.pain || a.start - b.start >= 14 * DAY) continue;
    if (judge(a.entry, b.entry, a.bw, b.bw).kinds.some((k) => k !== '효율')) break;
    n++;
  }
  return n;
}

/** 끝난 운동 중 이 종목의 기록, 최신순 */
export const history = (state, exId, before = Infinity) => state.sessions
  .filter((s) => s.start < before)
  .sort((a, b) => b.start - a.start)
  .flatMap((s) => s.entries.filter((e) => e.ex === exId && working(e.sets).length)
    .map((entry) => ({ start: s.start, bw: s.bw, pain: entry.pain, sets: entry.sets, entry })));

export function weekStart(ts) {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
}
export function addWeeks(ts, n) {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n).getTime();
}
export const inWeek = (ts, start) => ts >= start && ts < addWeeks(start, 1);

export function weeklySets(state, start) {
  const out = {};
  const all = state.active ? [...state.sessions, state.active] : state.sessions;
  for (const s of all.filter((x) => inWeek(x.start, start))) {
    for (const e of s.entries) {
      const m = state.exercises.find((x) => x.id === e.ex).muscle;
      out[m] = (out[m] ?? 0) + working(e.sets).length;
    }
  }
  return out;
}
export function weeklyTargets(state) {
  const out = {};
  for (const r of state.routines) for (const it of r.items) {
    const m = state.exercises.find((x) => x.id === it.ex).muscle;
    out[m] = (out[m] ?? 0) + it.sets;
  }
  return out;
}

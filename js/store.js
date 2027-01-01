// 저장, 불러오기, 백업 파일
import { MEALS } from './food.js';
import { defaultExercises, defaultRoutines, TYPES, MUSCLES } from './catalog.js';

export const KEY = 'gym-growth';
const APP = 'gym-growth';

// 식단은 나중에 추가됐다. 예전 기록에 없으면 이 값으로 채운다
const foodDefaults = () => ({ foods: [], aliases: {}, days: {}, goals: { kcal: 2700, proteinPerKg: 1.6, weight: null, changedAt: null } });

export const newState = () => ({
  version: 1,
  exercises: defaultExercises(),
  routines: defaultRoutines(),
  sessions: [],
  runs: [],
  weights: [],
  active: null,
  nextRoutine: 'A',
  lastBackupAt: null,
  ...foodDefaults(),
});

const num = (x, min = 0) => typeof x === 'number' && Number.isFinite(x) && x >= min;
const str = (x) => typeof x === 'string' && x.length > 0;
const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const list = (x, ok) => Array.isArray(x) && x.every((v) => v && typeof v === 'object' && ok(v));

function valid(s) {
  if (!s || typeof s !== 'object' || s.version !== 1) return false;
  if (!list(s.exercises, (e) => str(e.id) && str(e.name) && e.type in TYPES && MUSCLES.includes(e.muscle)
    && num(e.bar) && num(e.low, 1) && num(e.high, e.low) && num(e.step, 0.1))) return false;
  const ids = new Set(s.exercises.map((e) => e.id));
  const session = (x) => str(x.id) && str(x.name) && num(x.start) && (x.end === null || num(x.end, x.start)) && num(x.bw)
    && list(x.entries, (e) => ids.has(e.ex) && e.type in TYPES && num(e.bar) && Array.isArray(e.plan)
      && list(e.sets, (t) => num(t.w) && num(t.r, 1) && (t.at === null || num(t.at)) && [null, 0, 1, 3].includes(t.rir)));
  return list(s.routines, (r) => str(r.id) && str(r.name) && list(r.items, (i) => ids.has(i.ex) && num(i.sets, 1)))
    && s.routines.length > 0
    && list(s.sessions, session)
    && (s.active === null || session(s.active))
    && list(s.weights, (w) => /^\d{4}-\d\d-\d\d$/.test(w.date) && num(w.kg, 1))
    && list(s.foods, (f) => str(f.id) && str(f.name) && Array.isArray(f.aliases) && f.aliases.every(str) && typeof f.unit === 'string' && (f.g === null || num(f.g, 0.1)) && num(f.kcal) && num(f.protein))
    && obj(s.aliases) && Object.values(s.aliases).every(str)
    && obj(s.days) && Object.entries(s.days).every(([d, v]) => /^\d{4}-\d\d-\d\d$/.test(d) && list(v?.items, (i) => MEALS.includes(i.meal) && str(i.name) && typeof i.unit === 'string' && num(i.amount, 0.01) && num(i.kcal) && num(i.protein)))
    && obj(s.goals) && num(s.goals.kcal, 1) && num(s.goals.proteinPerKg, 0.1) && (s.goals.weight === null || num(s.goals.weight, 1))
    && list(s.runs, (r) => str(r.id) && /^\d{4}-\d\d-\d\d$/.test(r.date) && num(r.km) && num(r.min));
}

export const toBackup = (state) => JSON.stringify({ app: APP, state }, null, 1);

export function parseBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (obj(data?.state)) data.state = { ...foodDefaults(), ...data.state };
  if (data?.app !== APP || !valid(data.state)) throw new Error('이 앱의 백업 파일이 아니거나 내용이 손상됐어요.');
  return data.state;
}

export function createStore(ls) {
  const store = {
    state: newState(),
    recovered: false,
    save() {
      try { ls.setItem(KEY, toBackup(store.state)); return true; } catch { return false; }
    },
    reload() {
      const raw = ls.getItem(KEY);
      if (raw === null) return;
      try { store.state = parseBackup(raw); } catch {
        store.recovered = true;
        try { ls.setItem(`${KEY}-broken-${Date.now()}`, raw); } catch { /* 공간이 없으면 원본은 KEY에 남아 있다 */ }
      }
    },
    replace(next) {
      const prev = store.state;
      store.state = next;
      if (store.save()) return true;
      store.state = prev;
      return false;
    },
  };
  store.reload();
  return store;
}

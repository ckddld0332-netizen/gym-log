// 저장, 불러오기, 백업 파일
import { defaultExercises, defaultRoutines, TYPES, MUSCLES } from './catalog.js';

export const KEY = 'gym-growth';
const APP = 'gym-growth';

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
});

const num = (x, min = 0) => typeof x === 'number' && Number.isFinite(x) && x >= min;
const str = (x) => typeof x === 'string' && x.length > 0;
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
    && list(s.runs, (r) => str(r.id) && /^\d{4}-\d\d-\d\d$/.test(r.date) && num(r.km) && num(r.min));
}

export const toBackup = (state) => JSON.stringify({ app: APP, state }, null, 1);

export function parseBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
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

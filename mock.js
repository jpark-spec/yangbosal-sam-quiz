// 리허설 모드: 서버 없이 한 브라우저의 여러 탭끼리 데이터를 주고받습니다.
// 진행자 비밀번호는 1234 입니다.
import { DEMO_ROSTER, DEMO_TEAMS, DEMO_BIRTH, hashBirth } from './roster.js';

const KEY = 'ybs-mock-db';
const channel = new BroadcastChannel('ybs-mock');
const subs = new Set();
let myUid = null;

const parts = (p) => p.split('/').filter(Boolean);
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function save(tree) { localStorage.setItem(KEY, JSON.stringify(tree)); }
function at(tree, p) {
  return parts(p).reduce((o, k) => (o == null ? undefined : o[k]), tree);
}
function put(tree, p, v) {
  const ks = parts(p);
  let o = tree;
  for (let i = 0; i < ks.length - 1; i++) {
    if (o[ks[i]] == null || typeof o[ks[i]] !== 'object') o[ks[i]] = {};
    o = o[ks[i]];
  }
  const last = ks[ks.length - 1];
  if (v === null || v === undefined) delete o[last];
  else o[last] = v;
}
function notify() {
  const tree = load();
  subs.forEach((s) => {
    const v = at(tree, s.path) ?? null;
    const j = JSON.stringify(v);
    if (j !== s.last) { s.last = j; s.cb(v); }
  });
}
channel.onmessage = notify;
addEventListener('storage', (e) => { if (e.key === KEY) notify(); });

export async function connect() {
  myUid = sessionStorage.getItem('ybs-mock-uid') || `u${Math.random().toString(36).slice(2, 10)}`;
  sessionStorage.setItem('ybs-mock-uid', myUid);
  const tree = load();
  if (!at(tree, 'secret/hostKey')) put(tree, 'secret/hostKey', '1234');
  if (!at(tree, 'roster')) {
    put(tree, 'teams', DEMO_TEAMS);
    for (const r of DEMO_ROSTER) {
      put(tree, `roster/${r.id}/name`, r.name);
      put(tree, `roster/${r.id}/team`, r.team);
      put(tree, `rosterSecret/${r.id}`, await hashBirth(r.id, DEMO_BIRTH));
    }
  }
  save(tree);
  return myUid;
}

export function listen(path, cb) {
  const s = { path, cb, last: undefined };
  subs.add(s);
  queueMicrotask(() => {
    const v = at(load(), path) ?? null;
    s.last = JSON.stringify(v);
    cb(v);
  });
  return () => subs.delete(s);
}

export async function read(path) { return at(load(), path) ?? null; }

export async function write(updates) {
  const tree = load();
  // 실제 서버 규칙 중 중요한 것만 흉내 냅니다.
  for (const [p, v] of Object.entries(updates)) {
    if (p.startsWith('hosts/') && v !== at(tree, 'secret/hostKey')) throw new Error('PERMISSION_DENIED');
    if (v !== null && /^claims\/[^/]+$/.test(p) && at(tree, p)) throw new Error('PERMISSION_DENIED');
    if (v !== null && /^players\/[^/]+\/uid$/.test(p) && at(tree, p) && at(tree, p) !== v) throw new Error('PERMISSION_DENIED');
    if (v !== null && /^players\/[^/]+\/uid$/.test(p) && !at(tree, `hosts/${myUid}`)) {
      const pid = parts(p)[1];
      if (updates[`claimProof/${myUid}`] !== at(tree, `rosterSecret/${pid}`)) throw new Error('PERMISSION_DENIED');
      const tid = at(tree, `roster/${pid}/team`);
      const seat = at(tree, `teamClaims/${tid}`);
      if (seat && seat !== myUid) throw new Error('PERMISSION_DENIED');
      if (!seat && updates[`teamClaims/${tid}`] !== myUid) throw new Error('PERMISSION_DENIED');
    }
    if (v !== null && /^answers\/[^/]+\/[^/]+$/.test(p)) {
      const [, q, pid] = parts(p);
      const ok = !at(tree, p)
        && at(tree, 'game/phase') === 'open'
        && at(tree, 'game/qKey') === q
        && at(tree, `players/${pid}/uid`) === myUid;
      if (!ok) throw new Error('PERMISSION_DENIED');
    }
  }
  const resolved = JSON.parse(JSON.stringify(updates, (k, v) => (
    v && typeof v === 'object' && v['.sv'] === 'timestamp' ? Date.now() : v
  )));
  for (const [p, v] of Object.entries(resolved)) put(tree, p, v);
  save(tree);
  channel.postMessage(1);
  notify();
}

export const ts = () => ({ '.sv': 'timestamp' });
export const now = () => Date.now();

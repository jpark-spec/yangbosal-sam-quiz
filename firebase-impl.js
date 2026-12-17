import { FIREBASE_CONFIG } from './config.js?v=7';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, signInAnonymously, GoogleAuthProvider, signInWithPopup, signOut,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getDatabase, ref, onValue, get, update, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

let db = null;
let auth = null;
let offset = 0;

// anon: true  → 진행자·큰 화면처럼 로그인 없이 자동으로 익명 접속
// anon: false → 참가자 폰. Google 로그인을 기다립니다.
export async function connect({ anon = true } = {}) {
  const app = initializeApp(FIREBASE_CONFIG);
  auth = getAuth(app);
  db = getDatabase(app);
  onValue(ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
  await auth.authStateReady();
  if (!auth.currentUser && anon) await signInAnonymously(auth);
  return auth.currentUser?.uid || null;
}

export function user() {
  const u = auth?.currentUser;
  if (!u) return null;
  return { uid: u.uid, email: u.email || null, name: u.displayName || '', anon: u.isAnonymous };
}

// 클릭 직후 바로 불러야 휴대폰에서 팝업이 막히지 않아요.
export async function signInGoogle() {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, p);
  return user();
}

export async function signOutUser() { await signOut(auth); }

export function listen(path, cb) {
  return onValue(ref(db, path), (s) => cb(s.val()), (err) => console.warn('listen', path, err));
}

export async function read(path) {
  return (await get(ref(db, path))).val();
}

export async function write(updates) {
  return update(ref(db), updates);
}

export const ts = () => serverTimestamp();
export const now = () => Date.now() + offset;

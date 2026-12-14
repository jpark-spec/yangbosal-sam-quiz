import { FIREBASE_CONFIG } from './config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getDatabase, ref, onValue, get, update, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

let db = null;
let offset = 0;

export async function connect() {
  const app = initializeApp(FIREBASE_CONFIG);
  const auth = getAuth(app);
  db = getDatabase(app);
  onValue(ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
  await auth.authStateReady();
  if (!auth.currentUser) await signInAnonymously(auth);
  return auth.currentUser.uid;
}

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

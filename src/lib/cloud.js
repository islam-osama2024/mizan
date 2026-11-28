// Thin Firebase wrapper. Firebase is loaded lazily, only when
// src/firebase.config.js is filled in, so local-only builds stay tiny.
import firebaseConfig from '../firebase.config.js';
import { COLLECTIONS, chunk } from './sync.js';

export const cloudEnabled = !!firebaseConfig;
let api = null;

async function boot() {
  if (api) return api;
  const [{ initializeApp }, authM, fsM] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
  const app = initializeApp(firebaseConfig);
  const auth = authM.getAuth(app);
  const db = fsM.initializeFirestore(app, { localCache: fsM.persistentLocalCache({ tabManager: fsM.persistentMultipleTabManager() }) });
  api = { auth, db, authM, fsM };
  return api;
}

export async function onAuth(cb) {
  const { auth, authM } = await boot();
  return authM.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: u.email } : null), () => cb(null));
}
export const signIn = async (email, pw) => { const { auth, authM } = await boot(); await authM.signInWithEmailAndPassword(auth, email, pw); };
export const signUp = async (email, pw) => { const { auth, authM } = await boot(); await authM.createUserWithEmailAndPassword(auth, email, pw); };
export const signInGoogle = async () => { const { auth, authM } = await boot(); await authM.signInWithPopup(auth, new authM.GoogleAuthProvider()); };
export const resetPassword = async (email) => { const { auth, authM } = await boot(); await authM.sendPasswordResetEmail(auth, email); };
export const signOut = async () => { const { auth, authM } = await boot(); await authM.signOut(auth); };

/** Listen to the 3 collections. onBatch(changes, meta) where meta = {fromCache, pending}. onReady fires after all 3 delivered once. */
export async function listen(uid, onBatch, onReady, onError) {
  const { db, fsM } = await boot();
  const first = new Set();
  const un = COLLECTIONS.map((col) =>
    fsM.onSnapshot(
      fsM.collection(db, 'users', uid, col),
      { includeMetadataChanges: true },
      (snap) => {
        const changes = snap.docChanges({ includeMetadataChanges: false }).map((c) => ({ type: c.type, col, id: c.doc.id, data: c.doc.data() }));
        onBatch(changes, { fromCache: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites });
        if (!first.has(col) && (!snap.metadata.fromCache || snap.docs.length > 0 || !navigator.onLine)) {
          first.add(col);
          if (first.size === COLLECTIONS.length) onReady();
        }
      },
      onError,
    ),
  );
  return () => un.forEach((f) => f());
}

export async function write(uid, sets, deletes) {
  const { db, fsM } = await boot();
  const ops = [...sets.map((s) => ({ ...s, kind: 'set' })), ...deletes.map((d) => ({ ...d, kind: 'del' }))];
  for (const part of chunk(ops, 400)) {
    const b = fsM.writeBatch(db);
    for (const o of part) {
      const ref = fsM.doc(db, 'users', uid, o.col, o.id);
      if (o.kind === 'set') b.set(ref, { ...o.obj, updatedAt: fsM.serverTimestamp() });
      else b.delete(ref);
    }
    await b.commit();
  }
}

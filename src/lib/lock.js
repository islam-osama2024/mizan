// Device lock: one owner username + password, stored only as a salted PBKDF2 hash.
// This stops casual access on a shared phone. It is NOT server security: real
// protection for synced data is Firebase Auth + Firestore rules.
const KEY = 'mizan-lock-v1';
const SESSION = 'mizan-unlocked';
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const derive = async (pw, salt) => {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 150000 }, k, 256));
};
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const lockEnabled = () => !!read()?.hash;
export const isUnlocked = () => !lockEnabled() || sessionStorage.getItem(SESSION) === '1';
export const setupLock = async (user, pw) => {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  localStorage.setItem(KEY, JSON.stringify({ user: user.trim().toLowerCase(), salt, hash: await derive(pw, salt) }));
  sessionStorage.setItem(SESSION, '1');
};
export const verifyLock = async (user, pw) => {
  const r = read();
  if (!r) return true;
  const ok = r.user === user.trim().toLowerCase() && (await derive(pw, r.salt)) === r.hash;
  if (ok) sessionStorage.setItem(SESSION, '1');
  return ok;
};
export const relock = () => sessionStorage.removeItem(SESSION);
export const removeLock = () => { localStorage.removeItem(KEY); sessionStorage.removeItem(SESSION); };
// Recovery for a forgotten lock password: prove ownership by signing
// in to the Firebase account; the lock is removed only after that
// sign-in succeeds, so a failed attempt leaves the lock in place.
export const recoverLock = async (signInFn) => { await signInFn(); removeLock(); };

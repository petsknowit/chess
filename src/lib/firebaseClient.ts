import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

function hasValidConfig(): boolean {
  return Boolean(
    firebaseConfig?.projectId &&
      firebaseConfig?.apiKey &&
      firebaseConfig.projectId !== 'remixed-project-id'
  );
}

export const isFirebaseClientReady = hasValidConfig();

const app = isFirebaseClientReady
  ? getApps().length
    ? getApps()[0]
    : initializeApp(firebaseConfig)
  : null;

export const firebaseAuth = app ? getAuth(app) : null;
export const firestoreDb =
  app && firebaseConfig.firestoreDatabaseId
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : app
      ? getFirestore(app)
      : null;

let connectionTested = false;

export async function testFirestoreConnection(): Promise<void> {
  if (!firestoreDb || connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: the client is offline.');
    }
  }
}

if (typeof window !== 'undefined' && firestoreDb) {
  void testFirestoreConnection();
}

export async function waitForFirebaseAuthUser(timeoutMs = 3500): Promise<User | null> {
  if (!firebaseAuth) return null;
  if (typeof (firebaseAuth as { authStateReady?: () => Promise<void> }).authStateReady === 'function') {
    try {
      await (firebaseAuth as { authStateReady: () => Promise<void> }).authStateReady();
      return firebaseAuth.currentUser;
    } catch {
      // fall through to listener
    }
  }
  return new Promise<User | null>((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        unsubscribe();
        resolve(firebaseAuth.currentUser);
      }
    }, timeoutMs);
    const unsubscribe = onAuthStateChanged(
      firebaseAuth,
      (user) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          unsubscribe();
          resolve(user);
        }
      },
      () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          unsubscribe();
          resolve(null);
        }
      }
    );
  });
}

export async function signInWithGooglePopup(): Promise<string> {
  if (!firebaseAuth) {
    throw new Error('Firebase Authentication is not configured for this app yet.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(firebaseAuth, provider);
  return cred.user.getIdToken();
}

export async function signInWithApplePopup(): Promise<string> {
  if (!firebaseAuth) {
    throw new Error('Firebase Authentication is not configured for this app yet.');
  }
  const provider = new OAuthProvider('apple.com');
  provider.addScope('email');
  provider.addScope('name');
  const cred = await signInWithPopup(firebaseAuth, provider);
  return cred.user.getIdToken();
}

export async function signOutFirebaseClient(): Promise<void> {
  if (!firebaseAuth) return;
  try {
    await firebaseSignOut(firebaseAuth);
  } catch {
    // ignore client sign-out error
  }
}

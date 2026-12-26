import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const AUTHORIZED_ADMIN_EMAIL = 'sajimsure@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// Avoid proactive cross-origin __/auth/iframe initialization on page load (which causes
// auth/network-request-failed on mobile/Safari/slow connections). Pass the popup resolver
// strictly when the admin clicks "Sign In With Google".
let authInstance: Auth;
try {
  authInstance = initializeAuth(app, {
    persistence: [
      indexedDBLocalPersistence,
      browserLocalPersistence,
      browserSessionPersistence,
    ],
  });
} catch {
  authInstance = getAuth(app);
}
export const auth = authInstance;
export { browserPopupRedirectResolver };
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function subscribeAdminInitialized(
  onUpdate: (initialized: boolean) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const ref = doc(db, 'adminState', 'init');
  return onSnapshot(
    ref,
    (snapshot) => {
      const data = snapshot.exists() ? snapshot.data() : null;
      onUpdate(Boolean(data && data.initialized === true));
    },
    (error) => {
      console.error('Failed to subscribe to adminState/init:', error);
      onError?.(error);
    },
  );
}

export async function ensureAdminInitializedInBackend(): Promise<void> {
  const currentUser = auth.currentUser;
  if (
    !currentUser ||
    currentUser.emailVerified !== true ||
    currentUser.email?.toLowerCase() !== AUTHORIZED_ADMIN_EMAIL.toLowerCase()
  ) {
    return;
  }

  const ref = doc(db, 'adminState', 'init');
  try {
    const snap = await getDoc(ref);
    if (snap.exists() && snap.data()?.initialized === true) {
      return;
    }
    await setDoc(ref, {
      initialized: true,
      initializedAt: serverTimestamp(),
    });
  } catch (error) {
    // Ignore permission-denied if already immutably created concurrently
    const msg = error instanceof Error ? error.message : String(error);
    if (!msg.includes('permission-denied') && !msg.includes('already-exists')) {
      console.error('Failed to mark adminState/init:', error);
    }
  }
}

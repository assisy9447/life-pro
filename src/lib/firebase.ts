import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const customAuthDomain = (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined)?.trim();
const resolvedFirebaseConfig = customAuthDomain
  ? { ...firebaseConfig, authDomain: customAuthDomain }
  : firebaseConfig;

const app = initializeApp(resolvedFirebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Browser may fall back to default persistence in restricted private contexts
});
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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

const UID_REGEX = /^[a-zA-Z0-9_\-]+$/;

/**
 * Atomically create or update the signed-in user's profile and isolated PII record.
 * Strictly respects firebase-blueprint.json bounds and Firestore security rules.
 */
export async function syncUserProfile(user: User): Promise<void> {
  if (!user.uid || !UID_REGEX.test(user.uid) || !user.emailVerified || !user.email) {
    return;
  }

  const profilePath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  const profileRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  const safeDisplayName = (user.displayName || user.email.split('@')[0] || 'User').slice(0, 120);
  const safePhotoURL = user.photoURL ? user.photoURL.slice(0, 500) : undefined;
  const safeEmail = user.email.slice(0, 254);

  let exists = false;
  try {
    const snap = await getDocFromServer(profileRef);
    exists = snap.exists();
  } catch {
    // Proceed assuming first write or network fallback
    exists = false;
  }

  try {
    const batch = writeBatch(db);
    if (!exists) {
      const profilePayload: Record<string, unknown> = {
        uid: user.uid,
        displayName: safeDisplayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safePhotoURL) profilePayload['photoURL'] = safePhotoURL;
      batch.set(profileRef, profilePayload);

      batch.set(privateRef, {
        uid: user.uid,
        email: safeEmail,
        emailVerified: Boolean(user.emailVerified),
        updatedAt: serverTimestamp(),
      });
    } else {
      const profileUpdate: Record<string, unknown> = {
        displayName: safeDisplayName,
        updatedAt: serverTimestamp(),
      };
      if (safePhotoURL) profileUpdate['photoURL'] = safePhotoURL;
      batch.update(profileRef, profileUpdate);

      batch.set(
        privateRef,
        {
          uid: user.uid,
          email: safeEmail,
          emailVerified: Boolean(user.emailVerified),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${profilePath} | ${privatePath}`);
  }
}

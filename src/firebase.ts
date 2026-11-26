import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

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

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export interface PlayerProfileData {
  uid: string;
  email: string;
  displayName: string;
  highScore: number;
  gamesPlayed: number;
}

function sanitizeDisplayName(user: User): string {
  const raw = (user.displayName || user.email?.split('@')[0] || 'Pilot').trim();
  return raw.slice(0, 100) || 'Pilot';
}

function sanitizeScore(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(1000000, Math.floor(value));
}

export async function loadOrCreatePlayerProfile(
  user: User,
): Promise<PlayerProfileData> {
  const path = `players/${user.uid}`;
  const ref = doc(db, 'players', user.uid);
  const email = (user.email || '').trim().slice(0, 254);
  const displayName = sanitizeDisplayName(user);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (snap.exists()) {
    const data = snap.data();
    return {
      uid: user.uid,
      email: typeof data.email === 'string' ? data.email : email,
      displayName:
        typeof data.displayName === 'string' ? data.displayName : displayName,
      highScore:
        typeof data.highScore === 'number' ? sanitizeScore(data.highScore) : 0,
      gamesPlayed:
        typeof data.gamesPlayed === 'number'
          ? sanitizeScore(data.gamesPlayed)
          : 0,
    };
  }

  const initialPayload = {
    uid: user.uid,
    email,
    displayName,
    highScore: 0,
    gamesPlayed: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, initialPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    uid: user.uid,
    email,
    displayName,
    highScore: 0,
    gamesPlayed: 0,
  };
}

export async function persistPlayerRun(
  user: User,
  currentProfile: PlayerProfileData,
  runScore: number,
): Promise<PlayerProfileData> {
  const path = `players/${user.uid}`;
  const ref = doc(db, 'players', user.uid);
  const nextHighScore = Math.max(
    currentProfile.highScore,
    sanitizeScore(runScore),
  );
  const nextGamesPlayed = Math.min(1000000, currentProfile.gamesPlayed + 1);
  const displayName = sanitizeDisplayName(user);

  try {
    await updateDoc(ref, {
      displayName,
      highScore: nextHighScore,
      gamesPlayed: nextGamesPlayed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return {
    ...currentProfile,
    displayName,
    highScore: nextHighScore,
    gamesPlayed: nextGamesPlayed,
  };
}

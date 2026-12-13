import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import existingDbConfig from '../../firebase-applet-config.json';

const firebaseConfig = {
  apiKey: 'AIzaSyCoU84RAje7QkZbcc3hhfQ1_PWbMWx9Zh8',
  authDomain: 'gen-lang-client-0981298587.firebaseapp.com',
  projectId: 'gen-lang-client-0981298587',
  storageBucket: 'gen-lang-client-0981298587.firebasestorage.app',
  messagingSenderId: '925608566552',
  appId: '1:925608566552:web:a6ad8bfd4d52bb2eae886d',
};

const app = getApps().some((a) => a.name === '[DEFAULT]') ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

const isSeparateDbProject =
  Boolean(existingDbConfig.projectId) && existingDbConfig.projectId !== firebaseConfig.projectId;
const dbApp = isSeparateDbProject
  ? getApps().some((a) => a.name === 'secondary')
    ? getApp('secondary')
    : initializeApp(existingDbConfig, 'secondary')
  : app;

export const db = getFirestore(dbApp, existingDbConfig.firestoreDatabaseId);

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
  path: string | null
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

export async function testConnection(): Promise<{ online: boolean; message?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { online: true };
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return { online: false, message: 'Klien luar talian. Sila semak sambungan Firebase.' };
    }
    return { online: true };
  }
}

testConnection();

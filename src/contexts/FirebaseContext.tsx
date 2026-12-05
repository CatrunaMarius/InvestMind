/**
 * Context React pentru autentificarea Firebase (Google Sign-In prin signInWithPopup)
 * și starea de sincronizare a datelor între sesiuni.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { registerFirebaseTokenGetter } from '../services/security/authClient';

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  setSyncState: (status: SyncStatus, error?: string | null) => void;
  signInWithGoogle: () => Promise<void>;
  signOutAccount: () => Promise<void>;
  clearErrors: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function formatAuthErrorRo(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('popup-closed-by-user')) {
    return 'Fereastra de autentificare a fost închisă înainte de finalizare.';
  }
  if (msg.includes('popup-blocked')) {
    return 'Browserul a blocat fereastra pop-up Google. Permite ferestrele pop-up pentru acest site și încearcă din nou.';
  }
  if (msg.includes('network-request-failed')) {
    return 'Conexiunea la rețea a eșuat. Verifică internetul și reîncearcă.';
  }
  return 'Autentificarea cu Google nu a putut fi finalizată. Te rugăm să reîncerci.';
}

export function formatFirestoreErrorRo(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('Quota exceeded')) {
    return 'Limita zilnică gratuită Firestore a fost atinsă. Cota se va reseta mâine.';
  }
  if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
    return 'Acces refuzat de regulile de securitate Firestore. Verifică autentificarea și permisiunile contului.';
  }
  return 'Sincronizarea cu baza de date cloud a întâmpinat o eroare. Modificările pot fi reîncercate.';
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        registerFirebaseTokenGetter(() => nextUser.getIdToken());
      } else {
        registerFirebaseTokenGetter(null);
        setSyncStatus('local');
        setSyncError(null);
      }
    });
    return () => {
      registerFirebaseTokenGetter(null);
      unsub();
    };
  }, []);

  const setSyncState = useCallback((status: SyncStatus, error: string | null = null) => {
    setSyncStatus(status);
    setSyncError(error);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(formatAuthErrorRo(err));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOutAccount = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setSyncStatus('local');
      setSyncError(null);
    } catch (err) {
      setAuthError(formatAuthErrorRo(err));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const clearErrors = useCallback(() => {
    setAuthError(null);
    setSyncError(null);
  }, []);

  const value = useMemo<FirebaseContextValue>(
    () => ({
      user,
      authReady,
      authBusy,
      authError,
      syncStatus,
      syncError,
      setSyncState,
      signInWithGoogle,
      signOutAccount,
      clearErrors,
    }),
    [
      user,
      authReady,
      authBusy,
      authError,
      syncStatus,
      syncError,
      setSyncState,
      signInWithGoogle,
      signOutAccount,
      clearErrors,
    ],
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
}

export function useFirebaseAuth(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth trebuie utilizat în interiorul FirebaseProvider.');
  }
  return ctx;
}

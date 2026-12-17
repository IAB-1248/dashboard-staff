import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type AuthCredential,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ALLOWED_LOGIN_EMAIL_DOMAIN,
  BOOTSTRAP_ADMIN_EMAIL,
  isAllowedLoginEmail,
} from '../lib/constants';
import { ensureInitialSystemDefaults, logAudit, sha256Hex } from '../services/firestoreService';
import type { UserAccount, UserInvitation } from '../types/iab';

interface PendingLinkState {
  email: string;
  pendingCredential: AuthCredential;
  message: string;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  userAccount: UserAccount | null;
  loading: boolean;
  authError: string | null;
  pendingLink: PendingLinkState | null;
  clearAuthError: () => void;
  clearPendingLink: () => void;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  completeAccountLinkWithPassword: (password: string) => Promise<void>;
  linkGoogleProviderToCurrentUser: () => Promise<void>;
  sendResetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth mesti digunakan dalam AuthProvider.');
  return ctx;
}

function mapAuthErrorToMalay(err: any): string {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Emel atau kata laluan tidak sah. Sila semak dan cuba semula.';
    case 'auth/email-already-in-use':
      return 'Emel ini telah didaftarkan. Sila log masuk menggunakan kaedah sedia ada atau pautkan akaun.';
    case 'auth/weak-password':
      return 'Kata laluan terlalu lemah. Gunakan sekurang-kurangnya 6 aksara.';
    case 'auth/popup-closed-by-user':
      return 'Tetingkap log masuk Google telah ditutup sebelum selesai.';
    case 'auth/operation-not-allowed':
      return 'Kaedah log masuk Emel/Kata Laluan belum diaktifkan di Firebase Console (Authentication > Sign-in method).';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percubaan log masuk. Sila tunggu beberapa minit sebelum mencuba semula.';
    case 'auth/account-exists-with-different-credential':
      return 'Emel ini sudah berdaftar dengan kata laluan. Sila sahkan kata laluan anda untuk memautkan akaun Google secara selamat.';
    default:
      return err?.message || 'Ralat pengesahan berlaku. Sila cuba semula.';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<PendingLinkState | null>(null);

  const syncOrCreateUserAccount = async (
    fbUser: FirebaseUser
  ): Promise<'ok' | 'unverified' | 'blocked'> => {
    const uid = fbUser.uid;
    const email = (fbUser.email || '').toLowerCase().trim();
    if (!isAllowedLoginEmail(email)) {
      setAuthError(
        `Akses ditolak bagi e-mel "${email || 'tidak diketahui'}". Hanya e-mel berdomain @${ALLOWED_LOGIN_EMAIL_DOMAIN} atau e-mel yang diberi kebenaran khas sahaja dibenarkan log masuk.`
      );
      await signOut(auth);
      setUserAccount(null);
      return 'blocked';
    }

    const providers = fbUser.providerData.map((p) => p.providerId).filter(Boolean);
    const isBootstrap = email === BOOTSTRAP_ADMIN_EMAIL && fbUser.emailVerified;
    const emailHash = email ? await sha256Hex(email) : '';

    const userRef = doc(db, 'users', uid);
    let snap;
    try {
      snap = await getDoc(userRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }

    if (snap.exists()) {
      const existingUserData = snap.data() as Partial<UserAccount>;
      // Sync auth metadata safely
      try {
        await updateDoc(userRef, {
          displayName: existingUserData.displayName || fbUser.displayName || email.split('@')[0],
          emailVerified: fbUser.emailVerified,
          providers: providers.length ? providers : ['password'],
          lastLoginAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } catch (err) {
        console.warn('User metadata sync note:', err);
      }

      if (emailHash && fbUser.emailVerified) {
        try {
          const regRef = doc(db, 'email_registry', emailHash);
          const regSnap = await getDoc(regRef);
          if (!regSnap.exists()) {
            await setDoc(regRef, {
              id: emailHash,
              email,
              uid,
              staffId: existingUserData.staffId || '',
              status: existingUserData.status || 'active',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: uid,
              updatedBy: uid,
            });
          } else {
            const regData = regSnap.data() as { uid?: string; staffId?: string; status?: string };
            if (
              regData.uid === uid &&
              (regData.staffId !== (existingUserData.staffId || '') ||
                regData.status !== (existingUserData.status || 'active'))
            ) {
              await updateDoc(regRef, {
                staffId: existingUserData.staffId || '',
                status: existingUserData.status || 'active',
                updatedAt: serverTimestamp(),
                updatedBy: uid,
              });
            }
          }
        } catch (err) {
          console.warn('Email registry sync note:', err);
        }
      }

      if (isBootstrap) {
        await ensureInitialSystemDefaults(uid);
      }
      return 'ok';
    }

    if (!fbUser.emailVerified) {
      // Unverified email user cannot create Firestore profile until email verified
      setUserAccount(null);
      return 'unverified';
    }

    // Check unique email registry & pre-approved invitation BEFORE creating any pending account
    let existingReg: { uid?: string; staffId?: string; status?: string } | null = null;
    if (emailHash) {
      try {
        const regSnap = await getDoc(doc(db, 'email_registry', emailHash));
        if (regSnap.exists()) {
          existingReg = regSnap.data() as { uid?: string; staffId?: string; status?: string };
        }
      } catch {
        existingReg = null;
      }
    }

    if (existingReg && existingReg.uid && existingReg.uid !== uid) {
      setAuthError(
        `Emel ${email} sudah didaftarkan dalam sistem${
          existingReg.staffId ? ` (ID Staf: ${existingReg.staffId})` : ''
        }. Sila gunakan butang "Teruskan dengan Google" dengan alamat emel tepat yang sudah mengandungi rekod tersimpan anda pada setiap peranti.`
      );
      await signOut(auth);
      setUserAccount(null);
      return 'blocked';
    }

    let invite: UserInvitation | null = null;
    if (emailHash) {
      try {
        const invSnap = await getDoc(doc(db, 'invitations', emailHash));
        if (invSnap.exists()) {
          const invData = invSnap.data() as UserInvitation;
          if (invData.status === 'invited') {
            invite = invData;
          } else if (
            invData.status === 'claimed' &&
            invData.claimedByUid &&
            invData.claimedByUid !== uid
          ) {
            setAuthError(
              `Emel ${email} telah dituntut oleh akaun sedia ada dalam sistem. Sila log masuk menggunakan butang "Teruskan dengan Google" dengan alamat emel tepat anda seperti pada peranti asal.`
            );
            await signOut(auth);
            setUserAccount(null);
            return 'blocked';
          } else if (invData.status === 'revoked') {
            setAuthError(
              `Jemputan bagi emel ${email} telah dibatalkan. Sila hubungi Pentadbir Sistem IAB.`
            );
            await signOut(auth);
            setUserAccount(null);
            return 'blocked';
          }
        }
      } catch {
        invite = null;
      }
    }

    const staffId =
      invite?.staffId ||
      (isBootstrap ? 'IAB-ADMIN-001' : `IAB-STF-${uid.slice(0, 6).toUpperCase()}`);

    try {
      const batch = writeBatch(db);
      if (invite) {
        batch.set(userRef, {
          uid,
          email,
          displayName: invite.fullName || fbUser.displayName || email.split('@')[0],
          staffId,
          role: invite.role,
          isAdmin: invite.isAdmin,
          status: 'active',
          centerId: invite.centerId,
          departmentId: invite.departmentId,
          emailVerified: fbUser.emailVerified,
          providers: providers.length ? providers : ['google.com'],
          invitationId: invite.id,
          lastLoginAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });
        batch.update(doc(db, 'invitations', invite.id), {
          status: 'claimed',
          claimedByUid: uid,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } else {
        const pendingCenterId = sessionStorage.getItem('iab_pending_centerId') || '';
        const pendingDepartmentId = sessionStorage.getItem('iab_pending_departmentId') || '';
        sessionStorage.removeItem('iab_pending_centerId');
        sessionStorage.removeItem('iab_pending_departmentId');
        batch.set(userRef, {
          uid,
          email,
          displayName: fbUser.displayName || email.split('@')[0],
          staffId,
          role: isBootstrap ? 'L0' : 'L5',
          isAdmin: isBootstrap,
          status: isBootstrap ? 'active' : 'pending',
          centerId: isBootstrap ? 'CTR-IAB-INDUK' : pendingCenterId,
          departmentId: isBootstrap ? 'DEPT-KEPIMPINAN' : pendingDepartmentId,
          emailVerified: fbUser.emailVerified,
          providers: providers.length ? providers : ['google.com'],
          invitationId: '',
          lastLoginAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });
      }

      if (emailHash && !existingReg) {
        batch.set(doc(db, 'email_registry', emailHash), {
          id: emailHash,
          email,
          uid,
          staffId,
          status: invite || isBootstrap ? 'active' : 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });
      }

      await batch.commit();

      if (isBootstrap) {
        await ensureInitialSystemDefaults(uid);
      }

      await logAudit({
        actionType: 'USER_LOGIN_PROVISION',
        targetType: 'users',
        targetId: uid,
        staffId,
        outcome: 'success',
        details: isBootstrap
          ? 'Akaun Pentadbir Utama (Bootstrap Admin) diaktifkan.'
          : invite
          ? `Akaun diaktifkan melalui jemputan rasmi (${invite.role}).`
          : 'Permohonan akaun baharu direkodkan (menunggu kelulusan Admin).',
      });
      return 'ok';
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
    }
  };

  useEffect(() => {
    let unsubUserDoc: (() => void) | null = null;
    let activeSeq = 0;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      const seq = ++activeSeq;
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = null;
      }

      setFirebaseUser(fbUser);
      if (!fbUser) {
        setUserAccount(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const outcome = await syncOrCreateUserAccount(fbUser);
        if (seq !== activeSeq) return;
        if (outcome === 'blocked') {
          setUserAccount(null);
          setLoading(false);
          return;
        }
        if (fbUser.emailVerified) {
          unsubUserDoc = onSnapshot(
            doc(db, 'users', fbUser.uid),
            (snap) => {
              if (seq !== activeSeq) return;
              setUserAccount(snap.exists() ? (snap.data() as UserAccount) : null);
              setLoading(false);
            },
            (err) => {
              if (seq !== activeSeq) return;
              console.error('User doc snapshot error:', err);
              setLoading(false);
            }
          );
        } else {
          setUserAccount(null);
          setLoading(false);
        }
      } catch (err: any) {
        if (seq !== activeSeq) return;
        setAuthError(err?.message || 'Gagal memuatkan akaun pengguna.');
        setLoading(false);
      }
    });

    return () => {
      activeSeq += 1;
      unsubAuth();
      if (unsubUserDoc) unsubUserDoc();
    };
  }, []);

  const loginWithGoogle = async () => {
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const res = await signInWithPopup(auth, provider);
      if (isAllowedLoginEmail(res.user.email) && auth.currentUser && auth.currentUser.uid === res.user.uid) {
        await logAudit({
          actionType: 'LOGIN_GOOGLE',
          targetType: 'users',
          targetId: res.user.uid,
          outcome: 'success',
          details: `Log masuk Google berjaya (${res.user.email})`,
        }).catch(() => {});
      }
    } catch (err: any) {
      if (err?.code === 'auth/account-exists-with-different-credential') {
        const cred = GoogleAuthProvider.credentialFromError(err);
        const email = err?.customData?.email || '';
        if (cred && email) {
          setPendingLink({
            email,
            pendingCredential: cred,
            message: `Emel ${email} sudah berdaftar menggunakan kata laluan. Masukkan kata laluan anda untuk memautkan akaun Google secara selamat.`,
          });
          return;
        }
      }
      setAuthError(mapAuthErrorToMalay(err));
    }
  };

  const loginWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!isAllowedLoginEmail(trimmedEmail)) {
      const msg = `Akses ditolak bagi e-mel "${trimmedEmail || 'tidak diketahui'}". Hanya e-mel berdomain @${ALLOWED_LOGIN_EMAIL_DOMAIN} atau e-mel yang diberi kebenaran khas sahaja dibenarkan log masuk.`;
      setAuthError(msg);
      throw new Error(msg);
    }
    try {
      const res = await signInWithEmailAndPassword(auth, trimmedEmail, password);
      if (res.user.emailVerified && auth.currentUser && auth.currentUser.uid === res.user.uid) {
        await logAudit({
          actionType: 'LOGIN_EMAIL',
          targetType: 'users',
          targetId: res.user.uid,
          outcome: 'success',
          details: `Log masuk Emel/Kata Laluan berjaya (${res.user.email})`,
        }).catch(() => {});
      }
    } catch (err: any) {
      setAuthError(mapAuthErrorToMalay(err));
      throw err;
    }
  };

  const completeAccountLinkWithPassword = async (password: string) => {
    if (!pendingLink) return;
    setAuthError(null);
    try {
      const res = await signInWithEmailAndPassword(auth, pendingLink.email, password);
      await linkWithCredential(res.user, pendingLink.pendingCredential);
      await updateDoc(doc(db, 'users', res.user.uid), {
        providers: res.user.providerData.map((p) => p.providerId),
        updatedAt: serverTimestamp(),
        updatedBy: res.user.uid,
      }).catch(() => {});
      await logAudit({
        actionType: 'ACCOUNT_LINKING',
        targetType: 'users',
        targetId: res.user.uid,
        outcome: 'success',
        details: `Pemautan akaun Google dan Emel/Kata Laluan disahkan untuk ${pendingLink.email}`,
      });
      setPendingLink(null);
    } catch (err: any) {
      setAuthError(mapAuthErrorToMalay(err));
      throw err;
    }
  };

  const linkGoogleProviderToCurrentUser = async () => {
    if (!auth.currentUser) return;
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      const { linkWithPopup } = await import('firebase/auth');
      const res = await linkWithPopup(auth.currentUser, provider);
      await updateDoc(doc(db, 'users', res.user.uid), {
        providers: res.user.providerData.map((p) => p.providerId),
        updatedAt: serverTimestamp(),
        updatedBy: res.user.uid,
      });
      await logAudit({
        actionType: 'ACCOUNT_LINKING',
        targetType: 'users',
        targetId: res.user.uid,
        outcome: 'success',
        details: 'Memautkan kaedah log masuk Google ke akaun sedia ada.',
      });
    } catch (err: any) {
      setAuthError(mapAuthErrorToMalay(err));
      throw err;
    }
  };

  const sendResetPassword = async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err: any) {
      setAuthError(mapAuthErrorToMalay(err));
      throw err;
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    setAuthError(null);
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err: any) {
      setAuthError(mapAuthErrorToMalay(err));
      throw err;
    }
  };

  const refreshAuthUser = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const updated = auth.currentUser;
    setFirebaseUser(updated);
    if (updated.emailVerified) {
      await syncOrCreateUserAccount(updated);
    }
  };

  const logout = async () => {
    try {
      if (auth.currentUser?.emailVerified) {
        await logAudit({
          actionType: 'LOGOUT',
          targetType: 'users',
          targetId: auth.currentUser.uid,
          staffId: userAccount?.staffId || '',
          outcome: 'success',
          details: `Log keluar sistem oleh ${auth.currentUser.email}`,
        }).catch(() => {});
      }
    } finally {
      await signOut(auth);
      setFirebaseUser(null);
      setUserAccount(null);
      setPendingLink(null);
      setAuthError(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userAccount,
        loading,
        authError,
        pendingLink,
        clearAuthError: () => setAuthError(null),
        clearPendingLink: () => setPendingLink(null),
        loginWithGoogle,
        loginWithEmail,
        completeAccountLinkWithPassword,
        linkGoogleProviderToCurrentUser,
        sendResetPassword,
        resendVerificationEmail,
        refreshAuthUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

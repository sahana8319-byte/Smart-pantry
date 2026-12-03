import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as firebaseUpdateProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase/config';
import { UserProfile } from '../types/pantry';

export interface AuthResult {
  ok: boolean;
  message?: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  authReady: boolean;
  isLoading: boolean;
  isFirebaseConfigured: boolean;
  loginWithEmail: (email: string, password: string) => Promise<AuthResult>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<AuthResult>;
  loginWithGoogle: () => Promise<AuthResult>;
  sendPasswordReset: (email: string) => Promise<AuthResult>;
  resendVerificationEmail: () => Promise<AuthResult>;
  refreshVerificationStatus: () => Promise<boolean>;
  enterDemoWorkspace: () => void;
  updateProfile: (updates: { name: string }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validatePasswordStrength(password: string): {
  valid: boolean;
  checks: Array<{ label: string; passed: boolean }>;
} {
  const checks = [
    { label: 'At least 8 characters', passed: password.length >= 8 },
    { label: 'One uppercase letter', passed: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', passed: /[a-z]/.test(password) },
    { label: 'One number', passed: /\d/.test(password) },
  ];
  return {
    valid: checks.every((c) => c.passed),
    checks,
  };
}

function mapFirebaseUser(fbUser: FirebaseUser): UserProfile {
  const isGoogle = fbUser.providerData.some((p) => p.providerId === 'google.com');
  return {
    userId: fbUser.uid,
    name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Smart Pantry User',
    email: fbUser.email || '',
    photoUrl: fbUser.photoURL || undefined,
    authProvider: isGoogle ? 'google' : 'email',
    emailVerified: fbUser.emailVerified,
    createdAt: fbUser.metadata.creationTime || new Date().toISOString(),
    isDemoSession: false,
  };
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Use "Continue with Google" now, or enable Email/Password under Firebase Console → Authentication → Sign-in method.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with uppercase, lowercase, and a number.';
    case 'auth/popup-closed-by-user':
      return 'Google Sign-In popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Browser blocked the sign-in popup. Please allow popups for this site and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const isFirebaseConfigured = true;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        setUser(mapFirebaseUser(fbUser));
      } else {
        setUser((prev) => (prev?.isDemoSession ? prev : null));
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const loginWithEmail = async (email: string, password: string): Promise<AuthResult> => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      return { ok: false, message: 'Please enter a valid email address.' };
    }
    if (!password) {
      return { ok: false, message: 'Please enter your password.' };
    }

    setIsLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
      setUser(mapFirebaseUser(cred.user));
      return { ok: true };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    } finally {
      setIsLoading(false);
    }
  };

  const registerWithEmail = async (
    name: string,
    email: string,
    password: string
  ): Promise<AuthResult> => {
    const trimmedName = name.trim().slice(0, 80);
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      return { ok: false, message: 'Please enter your full name (at least 2 characters).' };
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      return { ok: false, message: 'Please enter a valid email address.' };
    }
    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      return {
        ok: false,
        message: 'Password must include 8+ characters, uppercase, lowercase, and a number.',
      };
    }

    setIsLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
      await firebaseUpdateProfile(cred.user, { displayName: trimmedName });
      await sendEmailVerification(cred.user);
      setUser({
        ...mapFirebaseUser(cred.user),
        name: trimmedName,
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithGoogle = async (): Promise<AuthResult> => {
    setIsLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setUser(mapFirebaseUser(cred.user));
      return { ok: true };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    } finally {
      setIsLoading(false);
    }
  };

  const sendPasswordReset = async (email: string): Promise<AuthResult> => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      return { ok: false, message: 'Enter a valid email address to send a reset link.' };
    }
    setIsLoading(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      return {
        ok: true,
        message: `Password reset email sent to ${trimmedEmail}. Check your inbox and spam folder.`,
      };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    } finally {
      setIsLoading(false);
    }
  };

  const resendVerificationEmail = async (): Promise<AuthResult> => {
    if (!auth.currentUser) {
      return { ok: false, message: 'No active Firebase user found.' };
    }
    try {
      await sendEmailVerification(auth.currentUser);
      return { ok: true, message: 'Verification email sent. Please check your inbox.' };
    } catch (err) {
      return { ok: false, message: mapFirebaseAuthError(err) };
    }
  };

  const refreshVerificationStatus = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const updated = mapFirebaseUser(auth.currentUser);
    setUser(updated);
    return Boolean(updated.emailVerified);
  };

  const enterDemoWorkspace = () => {
    setUser({
      userId: 'demo-household-user',
      name: 'Demo Household',
      email: 'demo@smartpantry.local',
      authProvider: 'demo',
      emailVerified: true,
      createdAt: new Date().toISOString(),
      isDemoSession: true,
    });
  };

  const updateProfile = async (updates: { name: string }) => {
    const cleanName = updates.name.trim().slice(0, 80);
    if (!cleanName) return;

    if (auth.currentUser && user && !user.isDemoSession) {
      await firebaseUpdateProfile(auth.currentUser, { displayName: cleanName });
      if (auth.currentUser.emailVerified) {
        const userDocPath = `users/${auth.currentUser.uid}`;
        try {
          await updateDoc(doc(db, 'users', auth.currentUser.uid), {
            name: cleanName,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, userDocPath);
        }
      }
    }

    setUser((prev) => (prev ? { ...prev, name: cleanName } : prev));
  };

  const logout = async () => {
    if (auth.currentUser) {
      await signOut(auth);
    }
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        isLoading,
        isFirebaseConfigured,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        sendPasswordReset,
        resendVerificationEmail,
        refreshVerificationStatus,
        enterDemoWorkspace,
        updateProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

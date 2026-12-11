'use client';
import React, { useRef, useEffect, useState } from 'react';
import type { User } from '@/types/user';
import { CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { AlertTriangle, CheckCircle2, LogIn, X, Eye, EyeOff } from 'lucide-react';
import type { User as FirebaseAuthUser, UserCredential } from 'firebase/auth';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
} from 'firebase/auth';
import { auth, googleProvider, db } from '@/lib/firebaseClient';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { ensureUserProfile } from '@/lib/userProfile';
import { validatePassword } from '@/lib/passwordPolicy';
import { ACCOUNT_TEXT_MAX_LENGTH, middleInitialInput } from '@/lib/accountFieldLimits';
import { nameOnSignIn, typePersonName } from '@/lib/personName';
import { PasswordRequirements } from '@/components/PasswordRequirements';
import { verifyCaptchaForAuth } from '@/lib/captchaCheck';
import { TURNSTILE_SITE_KEY, TurnstileWidget, type TurnstileHandle } from '@/components/TurnstileWidget';
import { turnstileBlock, type TurnstileStatus } from '@/lib/turnstileGate';
import { LegalAgreementNotice } from '@/components/LegalAgreementNotice';
import { otpGate } from '@/lib/otpGate';
import { requiresEmailVerification } from '@/lib/emailVerification';
import { StaffSecondFactorPanel } from '@/components/StaffSecondFactorPanel';
import { TempPasswordPanel } from '@/components/TempPasswordPanel';
import { markFreshSignIn } from '@/lib/signInFlow';
import { requestPasswordReset } from '@/lib/passwordReset';
import { FieldLabel, FieldError } from '@/components/FieldLabel';
import { applyRememberChoice, REMEMBER_ME_DAYS } from '@/lib/rememberMe';
import { Notice } from '@/components/Notice';
import { requestVerificationEmail } from '@/lib/verificationEmail';
import { completeTotpSignIn, isSecondStepRequired } from '@/lib/totp';
import { TotpCodeDialog } from '@/components/TotpCodeDialog';

const philviewLogo = '/philview-logo.png';
// QA #10: the reverse (white-wordmark) mark for dark mode, so the card needs no white plate.
const philviewLogoLight = '/philview-logo-light.png';

interface AuthPageProps {
  onLogin: (user: User, feedback?: AuthFeedback) => void;
  onClose?: () => void;
  /**
   * B92: a restored session that must verify its email first (from `useAuthSession`). When set,
   * this page shows the verify screen for it -- the reload that used to skip verification lands here.
   */
  pendingVerification?: User | null;
  /** Staff 2FA: a signed-in staff member who still owes this sign-in's emailed code. */
  pendingSecondFactor?: User | null;
  /** A new staff account still on its temporary password (src/lib/tempPassword.ts). */
  pendingPasswordChange?: User | null;
}

type AuthMode = 'signin' | 'signup';
type AuthFeedbackTone = 'success' | 'error' | 'warning';

export type AuthFeedback = {
  tone: AuthFeedbackTone;
  title: string;
  description: string;
};

export function AuthPage({ onLogin, onClose, pendingVerification = null, pendingSecondFactor = null, pendingPasswordChange = null }: AuthPageProps) {
  // Set once a submit attempt finds a required field empty. Until then no asterisk is red --
  // reddening on first paint would shout at someone who has not done anything wrong yet.
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const turnstile = useRef<TurnstileHandle>(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileStatus, setTurnstileStatus] = useState<TurnstileStatus>('loading');
  // Default ON: this is a customer portal people return to, and the 7-day cap is what makes
  // that safe rather than indefinite.
  const [rememberMe, setRememberMe] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [middleInitial, setMiddleInitial] = useState('');
  const [lastName, setLastName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<AuthFeedback | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  // Respondent feedback 2026-10-27 (item 22): the authenticator-app second step (`totp.ts`). The
  // prompt is a promise the sign-in awaits, so the sign-in flow below stays one straight line.
  const [totpAsk, setTotpAsk] = useState<{ message?: string; resolve: (code: string | null) => void } | null>(null);
  const askTotpCode = (message?: string) =>
    new Promise<string | null>((resolve) => setTotpAsk({ message, resolve }));
  const withSecondStep = async (attempt: () => Promise<UserCredential>): Promise<UserCredential> => {
    try {
      return await attempt();
    } catch (err) {
      if (!isSecondStepRequired(err)) throw err;
      return completeTotpSignIn(auth, err, askTotpCode);
    }
  };
  const [mode, setMode] = useState<AuthMode>('signin');
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [isOtpMode, setIsOtpMode] = useState(false);
  const [pendingUser, setPendingUser] = useState<User | null>(null);
  const [isCheckingVerification, setIsCheckingVerification] = useState(false);
  const [isSendingVerification, setIsSendingVerification] = useState(false);

  // B92: a session restored for an account that must verify opens the verify screen. A render-time
  // comparison, not an effect -- the "adjusting state when a prop changes" pattern FaqsPage uses.
  const [lastPendingVerificationId, setLastPendingVerificationId] = useState<string | null>(null);
  const pendingVerificationId = pendingVerification?.id ?? null;
  if (pendingVerificationId !== lastPendingVerificationId) {
    setLastPendingVerificationId(pendingVerificationId);
    if (pendingVerification) {
      setPendingUser(pendingVerification);
      setIsOtpMode(true);
    }
  }

  const getNameForRole = (role: User['role']) => {
    switch (role) {
      case 'owner':
        return 'Company Owner';
      case 'director':
        return 'Director Admin';
      case 'client':
        return 'Maria Santos';
      case 'broker':
        return 'John Broker';
      case 'accountant':
        return 'Jane Accountant';
      case 'marketing':
        return 'Marketing Coordinator';
      default:
        return 'User';
    }
  };

  const buildAuthFailureFeedback = (err: unknown, authMode: AuthMode): AuthFeedback => {
    // Always log the full error for diagnosis — some failures (e.g. popup/domain/cookie
    // issues during Google sign-in) surface non-standard codes that .code alone won't explain.
    console.error('[auth] authentication failed', err);

    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code ?? '') : '';

    if (code === 'auth/totp-cancelled') {
      return {
        tone: 'warning',
        title: 'Sign-in not finished',
        description: 'This account needs the code from its authenticator app. Sign in again when you have it.',
      };
    }

    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      if (authMode === 'signup') {
        return {
          tone: 'error',
          title: 'Email already registered',
          description: 'An account with this email already exists. Sign in instead, or use a different email to create a new account.',
        };
      }
      return {
        tone: 'error',
        title: 'Unable to sign in',
        description: 'The email or password is incorrect.',
      };
    }

    // An archived account is also disabled in Firebase Auth (/api/accounts "sync-archived").
    if (code === 'auth/user-disabled') {
      return {
        tone: 'error',
        title: 'Account archived',
        description: 'This account is archived and cannot sign in. Contact the director or owner to restore access.',
      };
    }

    if (code === 'auth/invalid-email') {
      return {
        tone: 'error',
        title: 'Invalid email address',
        description: 'Enter a valid email address and try again.',
      };
    }

    if (code === 'auth/email-already-in-use') {
      return {
        tone: 'error',
        title: 'Email already in use',
        description: 'This email address already has an account. Sign in instead.',
      };
    }

    if (code === 'auth/weak-password') {
      return {
        tone: 'error',
        title: 'Password too weak',
        description: 'Choose a stronger password. It must be at least 8 characters with uppercase, lowercase, a number, and a symbol.',
      };
    }

    if (code === 'auth/popup-closed-by-user') {
      return {
        tone: 'warning',
        title: 'Google sign-in cancelled',
        description: 'The Google sign-in window was closed before authentication finished.',
      };
    }

    if (code === 'auth/too-many-requests') {
      return {
        tone: 'warning',
        title: 'Too many attempts',
        description: 'Too many login attempts were made. Wait a moment, then try again.',
      };
    }

    if (code === 'auth/popup-blocked' || code === 'auth/unauthorized-domain' || code === 'auth/internal-error') {
      return {
        tone: 'error',
        title: 'Google sign-in failed',
        description: 'Your browser or network blocked the sign-in popup. Try allowing pop-ups and third-party cookies for this site, then try again.',
      };
    }

    // Codes like "auth/error-code-40" aren't in Firebase's documented list — most often this
    // means the popup/redirect was interrupted by a blocked third-party cookie or an
    // unauthorized domain, rather than a credential problem.
    if (code.startsWith('auth/') && !/^auth\/[a-z]+(-[a-z]+)*$/.test(code)) {
      return {
        tone: 'error',
        title: 'Sign-in interrupted',
        description: `Something interrupted the sign-in flow (${code}). This is usually caused by blocked third-party cookies or pop-ups. Try again, or use email/password instead.`,
      };
    }

    return {
      tone: 'error',
      title: authMode === 'signup' ? 'Account creation failed' : 'Authentication failed',
      description:
        err && typeof err === 'object' && 'message' in err
          ? String((err as Error).message)
          : 'Something went wrong during authentication.',
    };
  };

  const statusIcon =
    authFeedback?.tone === 'success' ? (
      <CheckCircle2 className="h-4 w-4" />
    ) : (
      <AlertTriangle className="h-4 w-4" />
    );

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = resetEmail.trim();
    if (!trimmedEmail) {
      setAuthFeedback({
        tone: 'error',
        title: 'Email required',
        description: 'Enter the email address for your account.',
      });
      return;
    }

    setIsSendingReset(true);
    setAuthFeedback(null);
    try {
      await requestPasswordReset(trimmedEmail);
      setAuthFeedback({
        tone: 'success',
        title: 'Reset link sent',
        description: `If an account exists for ${trimmedEmail}, a password reset link has been sent to its email. Staff: check the personal inbox your work email forwards to.`,
      });
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code ?? '') : '';
      console.error('[auth] password reset failed', err);
      if (code === 'auth/invalid-email') {
        setAuthFeedback({
          tone: 'error',
          title: 'Invalid email address',
          description: 'Enter a valid email address and try again.',
        });
      } else if (code === 'auth/user-not-found') {
        // Don't reveal whether the account exists — same message as the success path.
        setAuthFeedback({
          tone: 'success',
          title: 'Reset link sent',
          description: `If an account exists for ${trimmedEmail}, a password reset link has been sent.`,
        });
      } else {
        setAuthFeedback({
          tone: 'error',
          title: 'Could not send reset link',
          description: 'Something went wrong. Please try again.',
        });
      }
    } finally {
      setIsSendingReset(false);
    }
  };

  const sendVerificationEmail = async (user: User) => {
    setIsSendingVerification(true);
    try {
      if (!auth.currentUser) throw new Error('No authenticated user');
      await requestVerificationEmail();
      setPendingUser(user);
      setIsOtpMode(true);
      setAuthFeedback(null);
    } catch {
      otpGate.pending = false;
      setAuthFeedback({ tone: 'error', title: 'Could not send verification email', description: 'Failed to send the verification email. Please try again.' });
    } finally {
      setIsSendingVerification(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!pendingUser) return;
    setIsCheckingVerification(true);
    setAuthFeedback(null);
    try {
      await auth.currentUser?.reload();
      if (auth.currentUser?.emailVerified) {
        otpGate.pending = false;
        onLogin(pendingUser, { tone: 'success', title: 'Account created successfully', description: `Welcome, ${pendingUser.name}. Your email has been verified.` });
      } else {
        setAuthFeedback({ tone: 'error', title: 'Not verified yet', description: 'Please click the link in the email we sent you, then try again.' });
      }
    } catch {
      setAuthFeedback({ tone: 'error', title: 'Verification check failed', description: 'Something went wrong. Please try again.' });
    } finally {
      setIsCheckingVerification(false);
    }
  };

  // The checkbox, applied the same way on EVERY sign-in path (email, sign-up, Google popup and its
  // redirect fallback). Firebase has no 7-day mode: local persistence supplies the survival and
  // `rememberMe.ts`'s stamp supplies the limit; session persistence ends with the tab. Google
  // sign-in used to skip this entirely, so the box did nothing there.
  // Every sign-in path calls this first, so it is also where the tab records that a sign-in is
  // happening now (src/lib/signInFlow.ts): a 2FA code screen reached this way is not a reload.
  const rememberThisSignIn = () => {
    markFreshSignIn();
    return applyRememberChoice(rememberMe, {
      setPersistence: (persistence: typeof browserLocalPersistence) => setPersistence(auth, persistence),
      local: browserLocalPersistence,
      session: browserSessionPersistence,
    });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttemptedSubmit(true);

    const trimmedEmail = email.trim();
    const pwd = password.trim();
    const confirm = confirmPassword.trim();

    if (!trimmedEmail || !pwd) {
      setAuthFeedback({
        tone: 'error',
        title: 'Missing credentials',
        description: 'Enter your email and password to continue.',
      });
      return;
    }
    if (mode === 'signup') {
      if (!firstName || !lastName) {
        setAuthFeedback({
          tone: 'error',
          title: 'Incomplete registration details',
          description: 'Provide your first name and last name to create the account.',
        });
        return;
      }
      // QA #7: each part is capped, but the saved name joins them -- same formula as nameFromForm.
      const joinedName = `${firstName} ${middleInitial ? `${middleInitial}. ` : ''}${lastName}`;
      if (joinedName.length > ACCOUNT_TEXT_MAX_LENGTH) {
        setAuthFeedback({
          tone: 'error',
          title: 'Name too long',
          description: `Your full name must be ${ACCOUNT_TEXT_MAX_LENGTH} characters or fewer.`,
        });
        return;
      }
      if (!confirm) {
        setAuthFeedback({
          tone: 'error',
          title: 'Confirm your password',
          description: 'Re-enter your password to finish account creation.',
        });
        return;
      }
      if (pwd !== confirm) {
        setAuthFeedback({
          tone: 'error',
          title: 'Passwords do not match',
          description: 'The password and confirmation password must be identical.',
        });
        return;
      }
      if (!validatePassword(pwd)) {
        setAuthFeedback({
          tone: 'error',
          title: 'Password does not meet requirements',
          description: 'Your password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a symbol.',
        });
        return;
      }
    }

    const turnstileProblem = TURNSTILE_SITE_KEY ? turnstileBlock(turnstileStatus, turnstileToken)
      : 'The security check is unavailable. Please try again later.';
    if (turnstileProblem) {
      setAuthFeedback({ tone: 'error', title: 'Security check', description: turnstileProblem });
      return;
    }

    setIsLoading(true);
    setAuthFeedback(null);

    const recaptchaOk = await verifyCaptchaForAuth(turnstileToken, mode);
    turnstile.current?.reset();
    if (!recaptchaOk) {
      setAuthFeedback({
        tone: 'error',
        title: 'Verification failed',
        description: 'We could not verify you are human. Please try again.',
      });
      setIsLoading(false);
      return;
    }

    // Gate onAuthStateChanged routing before the account is created so it can't
    // route the new user to the dashboard before OTP is verified.
    if (mode === 'signup') otpGate.pending = true;

    try {
      await rememberThisSignIn();
      let isNewSignup = false;
      const creds =
        mode === 'signup'
          ? await createUserWithEmailAndPassword(auth, trimmedEmail, pwd)
              .then((c) => {
                isNewSignup = true;
                return c;
              })
              .catch(async (err) => {
                // If the account already exists, fall back to sign-in.
                otpGate.pending = false;
                if (typeof err === 'object' && err && 'code' in err && (err as { code?: string }).code === 'auth/email-already-in-use') {
                  return withSecondStep(() => signInWithEmailAndPassword(auth, trimmedEmail, pwd));
                }
                throw err;
              })
          : await withSecondStep(() => signInWithEmailAndPassword(auth, trimmedEmail, pwd));

      const nameFromForm =
        firstName && lastName
          ? `${firstName} ${middleInitial ? `${middleInitial}. ` : ''}${lastName}`
          : '';
      const userId = creds.user.uid;

      // Ensure profile exists and block archived accounts.
      const userRef = doc(db, 'users', userId);
      const snap = await getDoc(userRef);
      const displayName = nameOnSignIn(snap.data({ serverTimestamps: 'estimate' })?.name, creds.user.displayName || nameFromForm || email.split('@')[0]);
      if (snap.exists() && (snap.data({ serverTimestamps: 'estimate' }) as { archived?: boolean }).archived) {
        setAuthFeedback({
          tone: 'warning',
          title: 'Account archived',
          description: 'This account is archived and cannot sign in. Contact the director or owner to restore access.',
        });
        await signOut(auth);
        setIsLoading(false);
        return;
      }
      const storedRole = snap.exists() ? (snap.data({ serverTimestamps: 'estimate' }) as { role?: User['role'] }).role : undefined;
      const resolvedRole = storedRole ?? 'client';
      if (!snap.exists()) {
        const now = new Date().toISOString();
        await setDoc(userRef, {
          role: resolvedRole,
          name: displayName,
          email: trimmedEmail,
          archived: false,
          createdAt: now,
          updatedAt: now,
          archivedAt: null,
          restoredAt: null,
        });
      } else {
        await setDoc(userRef, { name: displayName, email: trimmedEmail }, { merge: true });
      }
      const allowProfileWrite =
        resolvedRole === 'accountant' || resolvedRole === 'owner' || resolvedRole === 'director';
      await ensureUserProfile(userId, { allowWrite: allowProfileWrite });

      const user: User = {
        id: userId,
        name: displayName,
        email: creds.user.email || trimmedEmail,
        role: resolvedRole,
        photoUrl: typeof snap.data({ serverTimestamps: 'estimate' })?.photoUrl === 'string' ? snap.data({ serverTimestamps: 'estimate' })!.photoUrl : undefined,
      };

      if (isNewSignup) {
        // Email verification required — sendVerificationEmail sets isOtpMode and returns.
        // otpGate.pending was set before account creation so onAuthStateChanged
        // in useAuthSession skips routing until the email is verified.
        await sendVerificationEmail(user);
        setIsLoading(false);
        return;
      }

      otpGate.pending = false;
      // B92: a password sign-in by a customer who never verified goes to the verify screen, not the
      // dashboard. `useAuthSession` applies the same rule to a restored session.
      if (
        requiresEmailVerification({
          role: resolvedRole,
          emailVerified: creds.user.emailVerified,
          providerIds: creds.user.providerData.map((p) => p.providerId),
          creationTime: creds.user.metadata.creationTime,
        })
      ) {
        setPendingUser(user);
        setIsOtpMode(true);
        setAuthFeedback({
          tone: 'warning',
          title: 'Verify your email to continue',
          description: 'Open the link we emailed you when you signed up, or send a new one below.',
        });
        return;
      }
      onLogin(user, {
        tone: 'success',
        title: 'Signed in successfully',
        description: `Welcome, ${displayName}. You are now signed in as ${resolvedRole}.`,
      });
    } catch (err: unknown) {
      otpGate.pending = false;
      setAuthFeedback(buildAuthFailureFeedback(err, mode));
    } finally {
      setIsLoading(false);
    }
  };

  // Some browsers (Safari ITP, Brave, third-party-cookie-partitioned Chrome) block the
  // postMessage channel signInWithPopup relies on, surfacing non-standard codes like
  // "auth/error-code-40" instead of a clean popup-blocked error. resolveGoogleUser is shared
  // between the popup success path and the signInWithRedirect fallback below.
  const resolveGoogleUser = async (firebaseUser: FirebaseAuthUser, inferredEmail: string): Promise<User> => {
    const userId = firebaseUser.uid;
    const userEmail = firebaseUser.email || inferredEmail || '';

    // Ensure profile exists and block archived accounts for Google sign-in too.
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);
    const displayName = nameOnSignIn(snap.data({ serverTimestamps: 'estimate' })?.name, firebaseUser.displayName || userEmail.split('@')[0] || getNameForRole('client'));
    if (snap.exists() && (snap.data({ serverTimestamps: 'estimate' }) as { archived?: boolean }).archived) {
      await signOut(auth);
      throw new Error('ARCHIVED_ACCOUNT');
    }
    const storedRole = snap.exists() ? (snap.data({ serverTimestamps: 'estimate' }) as { role?: User['role'] }).role : undefined;
    const resolvedRole = storedRole ?? 'client';
    // Don't overwrite existing balance/transactions when signing in again.
    if (!snap.exists()) {
      const now = new Date().toISOString();
      await setDoc(userRef, {
        role: resolvedRole,
        name: displayName,
        email: userEmail,
        archived: false,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
        restoredAt: null,
      });
    } else {
      await setDoc(userRef, { name: displayName, email: userEmail }, { merge: true });
    }
    const allowProfileWrite =
      resolvedRole === 'accountant' || resolvedRole === 'owner' || resolvedRole === 'director';
    await ensureUserProfile(userId, { allowWrite: allowProfileWrite });

    return { id: userId, name: displayName, email: userEmail, role: resolvedRole,
      photoUrl: typeof snap.data({ serverTimestamps: 'estimate' })?.photoUrl === 'string' ? snap.data({ serverTimestamps: 'estimate' })!.photoUrl : undefined };
  };

  const finishGoogleSignIn = async (firebaseUser: FirebaseAuthUser, inferredEmail: string) => {
    try {
      const user = await resolveGoogleUser(firebaseUser, inferredEmail);
      onLogin(user, {
        tone: 'success',
        title: 'Google sign-in successful',
        description: `Welcome, ${user.name}. You are now signed in as ${user.role}.`,
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'ARCHIVED_ACCOUNT') {
        setAuthFeedback({
          tone: 'warning',
          title: 'Account archived',
          description: 'This account is archived and cannot sign in. Contact the director or owner to restore access.',
        });
        return;
      }
      throw err;
    }
  };

  // Completes sign-in after a signInWithRedirect round-trip (the popup fallback below).
  useEffect(() => {
    let cancelled = false;
    withSecondStep(() => getRedirectResult(auth) as Promise<UserCredential>)
      .then((result) => {
        if (cancelled || !result) return;
        setIsLoading(true);
        return finishGoogleSignIn(result.user, email || (auth.currentUser?.email ?? ''));
      })
      .catch((err) => {
        if (!cancelled) setAuthFeedback(buildAuthFailureFeedback(err, mode));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGoogleLogin = async () => {
    const turnstileProblem = TURNSTILE_SITE_KEY ? turnstileBlock(turnstileStatus, turnstileToken)
      : 'The security check is unavailable. Please try again later.';
    if (turnstileProblem) {
      setAuthFeedback({ tone: 'error', title: 'Security check', description: turnstileProblem });
      return;
    }
    setIsLoading(true);
    setAuthFeedback(null);
    const inferredEmail = email || (auth.currentUser?.email ?? '');
    try {
      const verified = await verifyCaptchaForAuth(turnstileToken, mode);
      turnstile.current?.reset();
      if (!verified) {
        setAuthFeedback({ tone: 'error', title: 'Verification failed', description: 'We could not verify you are human. Please try again.' });
        return;
      }
      // Before the popup AND before the redirect fallback below: Firebase reads the persistence at
      // the moment the credential lands, and a redirect lands on a fresh page load.
      await rememberThisSignIn();
      const creds = await withSecondStep(() => signInWithPopup(auth, googleProvider));
      await finishGoogleSignIn(creds.user, inferredEmail);
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: string }).code ?? '') : '';
      const looksLikeBlockedPopupOrCookies =
        code === 'auth/popup-blocked' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        (code.startsWith('auth/') && !/^auth\/[a-z]+(-[a-z]+)*$/.test(code));

      if (looksLikeBlockedPopupOrCookies) {
        // Fall back to a full-page redirect — this works even when third-party cookies or
        // the popup's postMessage channel are blocked. getRedirectResult() above picks up
        // the result once the browser returns to this page.
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setAuthFeedback(buildAuthFailureFeedback(redirectErr, mode));
        }
      } else {
        setAuthFeedback(buildAuthFailureFeedback(err, mode));
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div>
      {totpAsk ? (
        <TotpCodeDialog
          message={totpAsk.message}
          onSubmit={(code) => {
            totpAsk.resolve(code);
            setTotpAsk(null);
          }}
          onCancel={() => {
            totpAsk.resolve(null);
            setTotpAsk(null);
          }}
        />
      ) : null}
      <div
        className="isolate overflow-hidden rounded-surface border bg-card"
      >
        <CardHeader
          className="flex flex-row items-start justify-between space-y-0 bg-inherit"
        >
          <div className="flex items-center space-x-3">
            {/* Both marks render and CSS shows the one for the theme (`.dark` is on <html>).
                `loading="lazy"` keeps the hidden one from downloading, and it sits BEFORE `src`
                because this card is client-rendered: see PhilviewMark in Navigation.tsx. */}
            <img
              loading="lazy"
              decoding="async"
              src={philviewLogo}
              alt="Philstar Marketing Development Inc."
              className="h-12 w-12 object-contain dark:hidden"
            />
            <img
              loading="lazy"
              decoding="async"
              src={philviewLogoLight}
              alt="Philstar Marketing Development Inc."
              className="hidden h-12 w-12 object-contain dark:block"
            />
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-annotation-ink">Philview</p>
              <CardTitle className="font-display text-xl">
                {pendingSecondFactor ? 'Enter your sign-in code' : pendingPasswordChange ? 'Choose your own password' : isOtpMode ? 'Verify your email' : isForgotPassword ? 'Reset your password' : mode === 'signup' ? 'Create your account' : 'Sign in to your account'}
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                {pendingSecondFactor
                  ? 'Staff sign-in has a second step'
                  : pendingPasswordChange
                  ? 'Replace your temporary password'
                  : isOtpMode
                  ? 'Click the link in your email'
                  : isForgotPassword
                    ? "We'll email you a reset link"
                    : mode === 'signup'
                      ? 'Sign up to get started'
                      : 'Enter your credentials to continue'}
              </p>
            </div>
          </div>
          {onClose && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="rounded-control"
              aria-label="Close authentication panel"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </CardHeader>

        <CardContent
          className="space-y-6 bg-inherit max-h-[80vh] overflow-y-auto"
          style={{ borderBottomLeftRadius: 'inherit', borderBottomRightRadius: 'inherit' }}
        >
          {pendingSecondFactor ? (
            <StaffSecondFactorPanel
              onVerified={() =>
                onLogin(pendingSecondFactor, {
                  tone: 'success',
                  title: 'Signed in successfully',
                  description: `Welcome, ${pendingSecondFactor.name}.`,
                })
              }
              onSignOut={() => void signOut(auth)}
            />
          ) : pendingPasswordChange ? (
            <TempPasswordPanel
              email={pendingPasswordChange.email}
              onDone={() =>
                onLogin(pendingPasswordChange, {
                  tone: 'success',
                  title: 'Password saved',
                  description: `Welcome, ${pendingPasswordChange.name}.`,
                })
              }
              onSignOut={() => void signOut(auth)}
            />
          ) : isOtpMode ? (
            <div className="space-y-4">
              <div className="text-center space-y-2 mb-2">
                <div className="text-4xl">📧</div>
                <h3 className="font-semibold text-lg">Check your email</h3>
                <p className="text-sm text-muted-foreground">
                  We sent a verification link to <strong>{pendingUser?.email}</strong>. Open it to verify your account, then come back here.
                </p>
              </div>
              {authFeedback ? (
                <Notice tone={authFeedback.tone} icon={statusIcon} title={authFeedback.title}>
                  {authFeedback.description}
                </Notice>
              ) : null}
              <Button
                className="w-full bg-primary hover:bg-primary/85"
                disabled={isCheckingVerification}
                onClick={handleCheckVerification}
              >
                {isCheckingVerification ? 'Checking...' : "I've verified my email"}
              </Button>
              <button
                type="button"
                className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
                disabled={isSendingVerification}
                onClick={() => pendingUser && sendVerificationEmail(pendingUser)}
              >
                {isSendingVerification ? 'Sending...' : "Didn't get the email? Resend"}
              </button>
              {/* B92: the verify screen is now a gate, so it needs a way out that is not the dashboard. */}
              <button
                type="button"
                className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
                onClick={() => {
                  otpGate.pending = false;
                  setIsOtpMode(false);
                  setPendingUser(null);
                  void signOut(auth);
                }}
              >
                Use a different account (sign out)
              </button>
            </div>
          ) : isForgotPassword ? (
            <>
              {authFeedback ? (
                <Notice tone={authFeedback.tone} icon={statusIcon} title={authFeedback.title}>
                  {authFeedback.description}
                </Notice>
              ) : null}

              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="resetEmail">Email</Label>
                  <Input
                    id="resetEmail"
                    type="email"
                    placeholder="juan.delacruz@example.com"
                    autoComplete="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                  />
                </div>
                <Button type="submit" className="w-full bg-primary hover:bg-primary/85" disabled={isSendingReset}>
                  {isSendingReset ? 'Sending...' : 'Send reset link'}
                </Button>
                <button
                  type="button"
                  className="w-full text-center text-sm text-muted-foreground underline"
                  onClick={() => {
                    setIsForgotPassword(false);
                    setAuthFeedback(null);
                  }}
                >
                  Back to sign in
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="flex rounded-control border bg-muted p-1 text-sm font-medium">
                <button
                  type="button"
                  className={`flex-1 rounded-control px-3 py-2 transition ${
                    mode === 'signin' ? 'bg-background text-foreground' : 'text-muted-foreground'
                  }`}
                  onClick={() => {
                    setMode('signin');
                    setAuthFeedback(null);
                  }}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  className={`flex-1 rounded-control px-3 py-2 transition ${
                    mode === 'signup' ? 'bg-background text-foreground' : 'text-muted-foreground'
                  }`}
                  onClick={() => {
                    setMode('signup');
                    setAuthFeedback(null);
                  }}
                >
                  Create account
                </button>
              </div>

              {authFeedback ? (
                <Notice tone={authFeedback.tone} icon={statusIcon} title={authFeedback.title}>
                  {authFeedback.description}
                </Notice>
              ) : null}

              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-2">
                  <FieldLabel htmlFor="email" required invalid={attemptedSubmit && !email.trim()}>
                    Email
                  </FieldLabel>
                  <Input
                    id="email"
                    type="email"
                    placeholder="juan.delacruz@example.com"
                    autoComplete="email"
                    value={email}
                    aria-invalid={attemptedSubmit && !email.trim()}
                    aria-describedby="email-error"
                    onChange={(e) => setEmail(e.target.value)}
                    // QA #7: capped on sign-up only. This field is shared with sign-in, and an
                    // account created before the cap must never be locked out by it.
                    maxLength={mode === 'signup' ? ACCOUNT_TEXT_MAX_LENGTH : undefined}
                  />
                  <FieldError
                    id="email-error"
                    message={attemptedSubmit && !email.trim() ? 'Enter your email address.' : null}
                  />
                </div>

                {mode === 'signup' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-2 sm:col-span-1">
                      <FieldLabel htmlFor="firstName" required invalid={attemptedSubmit && !firstName.trim()}>
                        First name
                      </FieldLabel>
                      <Input
                        id="firstName"
                        autoComplete="given-name"
                        value={firstName}
                        aria-invalid={attemptedSubmit && !firstName.trim()}
                        aria-describedby="firstName-error"
                        onChange={(e) => setFirstName(typePersonName(e.target.value))}
                        placeholder="Juan"
                        maxLength={ACCOUNT_TEXT_MAX_LENGTH}
                      />
                      <FieldError
                        id="firstName-error"
                        message={attemptedSubmit && !firstName.trim() ? 'Enter your first name.' : null}
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-1">
                      <Label htmlFor="middleInitial">M.I. (optional)</Label>
                      <Input
                        id="middleInitial"
                        autoComplete="additional-name"
                        value={middleInitial}
                        maxLength={1}
                        autoCapitalize="characters"
                        // One letter, upper case as typed (team QA 2026-10-27; Android's capMiddleInitial).
                        onChange={(e) => setMiddleInitial(middleInitialInput(e.target.value))}
                        placeholder="D"
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-1">
                      <FieldLabel htmlFor="lastName" required invalid={attemptedSubmit && !lastName.trim()}>
                        Last name
                      </FieldLabel>
                      <Input
                        id="lastName"
                        autoComplete="family-name"
                        aria-invalid={attemptedSubmit && !lastName.trim()}
                        aria-describedby="lastName-error"
                        value={lastName}
                        onChange={(e) => setLastName(typePersonName(e.target.value))}
                        placeholder="Cruz"
                        maxLength={ACCOUNT_TEXT_MAX_LENGTH}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <FieldLabel htmlFor="password" required invalid={attemptedSubmit && !password.trim()}>
                      Password
                    </FieldLabel>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        className="text-xs text-muted-foreground underline"
                        onClick={() => {
                          setIsForgotPassword(true);
                          setResetEmail(email);
                          setAuthFeedback(null);
                        }}
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Your password"
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pr-12"
                    />
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {mode === 'signup' && <PasswordRequirements password={password} showWhenEmpty />}
                </div>

                {mode === 'signup' && (
                  <>
                    <div className="space-y-2">
                      <FieldLabel
                        htmlFor="confirmPassword"
                        required
                        invalid={attemptedSubmit && !confirmPassword.trim()}
                      >
                        Confirm password
                      </FieldLabel>
                      <div className="relative">
                        <Input
                          id="confirmPassword"
                          type={showPassword ? 'text' : 'password'}
                          placeholder="Your password"
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="pr-12"
                        />
                        <button
                          type="button"
                          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          aria-pressed={showPassword}
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {mode === 'signin' && (
                  <div className="flex items-center gap-2">
                    {/*
                      A real checkbox, not a shadcn Checkbox, because this one must be inside the
                      <form> and submit with it; the Radix control renders a button and needs a
                      hidden input to do the same job.
                    */}
                    <input
                      id="rememberMe"
                      type="checkbox"
                      className="h-4 w-4 rounded-control border-input accent-primary"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    <Label htmlFor="rememberMe" className="text-sm font-normal text-muted-foreground">
                      Keep me signed in for {REMEMBER_ME_DAYS} days
                    </Label>
                  </div>
                )}

                <Button type="submit" className="w-full bg-primary hover:bg-primary/85" disabled={isLoading}>
                  {isLoading
                    ? mode === 'signin'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : mode === 'signin'
                      ? 'Sign in'
                      : 'Create account'}
                </Button>
              </form>

              <div className="flex items-center gap-2 text-xs uppercase text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                <span>or</span>
                <span className="h-px flex-1 bg-border" />
              </div>

              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={handleGoogleLogin}
                disabled={isLoading}
              >
                <LogIn className="h-4 w-4 mr-2" />
                Continue with Google
              </Button>

              <LegalAgreementNotice />

              <TurnstileWidget ref={turnstile} action={mode} onToken={setTurnstileToken} onStatus={setTurnstileStatus} />
            </>
          )}
        </CardContent>
      </div>
    </div>
  );
}

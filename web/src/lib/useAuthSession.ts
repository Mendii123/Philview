'use client';

import { useCallback, useEffect, useRef, useState } from "react";
import { hideAmounts } from "./moneyVisibility";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { clearRememberExpiry, isRememberExpired } from "./rememberMe";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebaseClient";
import { archiveCurrentConversation } from "@/lib/chatHistory";
import { endChatSession } from "@/lib/philipChat";
import { getDemoAccountByEmail } from "@/lib/demoAccounts";
import { syncOwnClaims } from "@/lib/claims";
import { createNotificationsForRole } from "@/lib/notifications";
import { getDefaultPathForRole } from "@/lib/appRoutes";
import { otpGate } from "@/lib/otpGate";
import { requiresEmailVerification } from "@/lib/emailVerification";
import {
  STAFF_SECOND_FACTOR_ENFORCED,
  claimsNeedSync,
  requiresStaffSecondFactor,
  secondFactorSatisfied,
} from "@/lib/staffSecondFactor";
import { hasTemporaryPassword } from "@/lib/tempPassword";
import { clearFreshSignIn, isFreshSignIn } from "@/lib/signInFlow";
import type { User } from "@/types/user";
import type { AuthFeedback } from "@/components/AuthPage";

const DEMO_USER_STORAGE_KEY = "philview_demo_user";

const clearDemoUserSessionCache = () => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DEMO_USER_STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
};

export function useAuthSession(options: { onClearUiState?: () => void } = {}) {
  const router = useRouter();

  const onClearUiStateRef = useRef(options.onClearUiState);
  onClearUiStateRef.current = options.onClearUiState;

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthInitializing, setIsAuthInitializing] = useState(true);
  const [authFeedback, setAuthFeedback] = useState<AuthFeedback | null>(null);
  // B92: a signed-in account that must verify its email first. It is kept OUT of `currentUser`, so
  // every route treats it as signed out, and `AuthPage` shows it the verify screen instead.
  const [pendingVerification, setPendingVerification] = useState<User | null>(null);
  // Staff 2FA: a signed-in staff member who still owes this sign-in's emailed code. Like
  // `pendingVerification`, kept OUT of `currentUser` so no dashboard renders until the code is in.
  const [pendingSecondFactor, setPendingSecondFactor] = useState<User | null>(null);
  // A new staff account still on its temporary password (src/lib/tempPassword.ts). Kept OUT of
  // `currentUser` the same way, until they choose their own password on the sign-in screen.
  const [pendingPasswordChange, setPendingPasswordChange] = useState<User | null>(null);

  useEffect(() => {
    if (!authFeedback) return;
    const id = window.setTimeout(() => setAuthFeedback(null), 5000);
    return () => window.clearTimeout(id);
  }, [authFeedback]);

  useEffect(() => {
    let isMounted = true;
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      void (async () => {
        if (!firebaseUser) {
          if (!isMounted) return;
          clearDemoUserSessionCache();
          setCurrentUser(null);
          setPendingVerification(null);
          setPendingSecondFactor(null);
          setPendingPasswordChange(null);
          clearFreshSignIn();
          onClearUiStateRef.current?.();
          setIsAuthInitializing(false);
          return;
        }

        // "Keep me signed in for 7 days" has run out. Firebase has no such mode -- local
        // persistence would keep this session indefinitely -- so the cap is enforced HERE, on
        // every auth state change, which is the first moment after a reload that we can act.
        // A session created WITHOUT the checkbox has no stamp and is left alone (see rememberMe.ts).
        if (isRememberExpired()) {
          clearRememberExpiry();
          await signOut(auth);
          if (!isMounted) return;
          setCurrentUser(null);
          setIsAuthInitializing(false);
          setAuthFeedback({
            tone: "success",
            title: "Signed out",
            description: "Your saved sign-in expired. Please sign in again.",
          });
          return;
        }

        // New signup awaiting OTP — user is authenticated but must not be routed yet.
        if (otpGate.pending) {
          if (isMounted) setIsAuthInitializing(false);
          return;
        }

        try {
          clearDemoUserSessionCache();
          const userRef = doc(db, "users", firebaseUser.uid);
          let snap = await getDoc(userRef);
          const demoAccount = getDemoAccountByEmail(firebaseUser.email);

          if (!snap.exists()) {
            const fallbackName =
              demoAccount?.name ??
              firebaseUser.displayName ??
              (firebaseUser.email ? firebaseUser.email.split("@")[0] : "Customer");

            await setDoc(
              userRef,
              {
                role: demoAccount?.role ?? "client",
                name: fallbackName,
                email: firebaseUser.email ?? "",
                archived: false,
                ...(demoAccount
                  ? {
                      isDemo: true,
                      joinDate: new Date().toISOString().split("T")[0],
                    }
                  : {}),
              },
              { merge: true }
            );
            // A new customer: the accountant keeps customer records and the Director oversees them (mock defense M1).
            if (!demoAccount) {
              void createNotificationsForRole(["accountant", "director"], {
                type: "account",
                title: "New Customer",
                message: `${fallbackName}${firebaseUser.email ? ` (${firebaseUser.email})` : ""} signed up for a customer account.`,
                relatedId: firebaseUser.uid,
              });
            }
            snap = await getDoc(userRef);
          } else if (demoAccount) {
            const currentData = snap.data({ serverTimestamps: 'estimate' }) as
              | {
                  role?: User["role"];
                  name?: string;
                  email?: string;
                  archived?: boolean;
                  isDemo?: boolean;
                  joinDate?: string;
                }
              | undefined;
            // The NAME is only filled when missing (team QA 2026-10-25): comparing it reset every demo
            // account's own Profile Settings edit at its next sign-in, so "change display name" looked broken.
            const needsRepair =
              currentData?.role !== demoAccount.role ||
              !currentData?.name ||
              currentData?.email !== demoAccount.email ||
              currentData?.isDemo !== true ||
              currentData?.archived === true;

            if (needsRepair) {
              await setDoc(
                userRef,
                {
                  role: demoAccount.role,
                  name: currentData?.name || demoAccount.name,
                  email: demoAccount.email,
                  archived: false,
                  isDemo: true,
                  joinDate:
                    typeof currentData?.joinDate === "string"
                      ? currentData.joinDate
                      : new Date().toISOString().split("T")[0],
                },
                { merge: true }
              );
              snap = await getDoc(userRef);
            }
          }

          const profile = snap.data({ serverTimestamps: 'estimate' }) as
            | { role?: User["role"]; name?: string; email?: string; archived?: boolean; phone?: string; photoUrl?: unknown; mustChangePassword?: unknown }
            | undefined;

          if (profile?.archived) {
            await signOut(auth);
            if (!isMounted) return;
            setCurrentUser(null);
            onClearUiStateRef.current?.();
            setAuthFeedback({
              tone: "warning",
              title: "Account archived",
              description: "This account is archived and cannot sign in. Contact the director or owner to restore access.",
            });
            router.replace("/login");
            return;
          }

          const storedRole = profile?.role;
          const resolvedRole: User["role"] =
            storedRole === "owner" ||
            storedRole === "director" ||
            storedRole === "broker" ||
            storedRole === "accountant" ||
            storedRole === "marketing" ||
            storedRole === "client"
              ? storedRole
              : "client";
          const resolvedName =
            profile?.name ??
            firebaseUser.displayName ??
            (firebaseUser.email ? firebaseUser.email.split("@")[0] : "User");
          const resolvedEmail = profile?.email ?? firebaseUser.email ?? "";

          // `claimsNeedSync` also compares the staff-2FA requirement, so switching it on or off takes
          // effect at each account's next sign-in or reload. `syncOwnClaims` refreshes the token.
          let claims: Record<string, unknown> = {};
          try {
            claims = (await firebaseUser.getIdTokenResult()).claims;
            if (claimsNeedSync(claims, resolvedRole, resolvedEmail)) {
              await syncOwnClaims();
              claims = (await firebaseUser.getIdTokenResult()).claims;
            }
          } catch (claimsError) {
            console.error("Failed to sync auth claims", claimsError);
          }

          if (!isMounted) return;
          const resolvedUser: User = {
            id: firebaseUser.uid,
            name: resolvedName,
            email: resolvedEmail,
            role: resolvedRole,
            phone: profile?.phone,
            photoUrl: typeof profile?.photoUrl === 'string' ? profile.photoUrl : undefined,
          };
          // B92: this is the path a RELOAD takes, which is how the old verify screen was skipped.
          if (
            requiresEmailVerification({
              role: resolvedRole,
              emailVerified: firebaseUser.emailVerified,
              providerIds: firebaseUser.providerData.map((p) => p.providerId),
              creationTime: firebaseUser.metadata.creationTime,
            })
          ) {
            setCurrentUser(null);
            setPendingVerification(resolvedUser);
            return;
          }
          setPendingVerification(null);
          // Staff 2FA. A sign-in happening now goes on to the code screen. A RELOAD of a sign-in that
          // never finished its code is signed out to the login page instead (Bench, 2026-10-01):
          // landing on the code screen again is what emailed a new code on every refresh.
          if (!secondFactorSatisfied(claims)) {
            setCurrentUser(null);
            if (isFreshSignIn(claims.auth_time)) {
              setPendingSecondFactor(resolvedUser);
              return;
            }
            setPendingSecondFactor(null);
            await signOut(auth);
            if (!isMounted) return;
            setAuthFeedback({
              tone: "warning",
              title: "Sign in again",
              description: "The page was refreshed before you entered your sign-in code. Sign in again to continue.",
            });
            router.replace("/login");
            return;
          }
          setPendingSecondFactor(null);
          // A reload must not skip the temporary-password screen either.
          if (hasTemporaryPassword(profile)) {
            setCurrentUser(null);
            setPendingPasswordChange(resolvedUser);
            return;
          }
          setPendingPasswordChange(null);
          setCurrentUser(resolvedUser);
        } catch (error) {
          console.error("Failed to restore auth session", error);
          if (!isMounted) return;
          setCurrentUser(null);
        } finally {
          if (isMounted) {
            setIsAuthInitializing(false);
          }
        }
      })();
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [router]);

  const completeLogin = useCallback(
    (user: User, feedback?: AuthFeedback) => {
      clearDemoUserSessionCache();
      clearFreshSignIn();
      setPendingVerification(null);
      setPendingSecondFactor(null);
      setPendingPasswordChange(null);
      setCurrentUser(user);
      onClearUiStateRef.current?.();
      setAuthFeedback(
        feedback ?? {
          tone: "success",
          title: "Signed in successfully",
          description: `Welcome, ${user.name}.`,
        }
      );
      router.push(getDefaultPathForRole(user.role));
    },
    [router]
  );

  /**
   * The last step before a dashboard: a staff account still on its temporary password is held on
   * the "choose your own password" screen. Fails CLOSED -- if the profile cannot be read, the screen
   * asks the server, which answers "not required" for an account that owes nothing.
   */
  const finishLogin = useCallback(
    (user: User, feedback?: AuthFeedback) => {
      if (user.role === "client") {
        completeLogin(user, feedback);
        return;
      }
      void (async () => {
        let mustChange = true;
        try {
          mustChange = hasTemporaryPassword((await getDoc(doc(db, "users", user.id))).data());
        } catch (error) {
          console.error("Failed to check for a temporary password", error);
        }
        if (!mustChange) {
          completeLogin(user, feedback);
          return;
        }
        setCurrentUser(null);
        // QA 2026-10-19: a new staff account comes here straight from the code screen, which the
        // sign-in page draws FIRST -- left set, a correct code looked like "Verify does nothing".
        setPendingSecondFactor(null);
        setPendingPasswordChange(user);
      })();
    },
    [completeLogin]
  );

  /**
   * Every sign-in path (password, Google, the 2FA screen once a code is accepted, and the
   * temporary-password screen once a password is chosen) ends here. While the staff-2FA switch is
   * on, a staff sign-in first brings its claims up to date and, if this sign-in still owes its
   * code, is held on the code screen instead of reaching a dashboard. Then `finishLogin`.
   */
  const handleLogin = useCallback(
    (user: User, feedback?: AuthFeedback) => {
      const firebaseUser = auth.currentUser;
      if (!STAFF_SECOND_FACTOR_ENFORCED || !firebaseUser || !requiresStaffSecondFactor(user)) {
        finishLogin(user, feedback);
        return;
      }
      void (async () => {
        let satisfied = false;
        try {
          let claims: Record<string, unknown> = (await firebaseUser.getIdTokenResult()).claims;
          if (claimsNeedSync(claims, user.role, user.email)) {
            await syncOwnClaims();
            claims = (await firebaseUser.getIdTokenResult()).claims;
          }
          satisfied = secondFactorSatisfied(claims);
        } catch (error) {
          // Fail closed: the code screen asks the server, which answers "not required" if so.
          console.error("Failed to check the staff sign-in code", error);
        }
        if (satisfied) {
          finishLogin(user, feedback);
          return;
        }
        setCurrentUser(null);
        setPendingSecondFactor(user);
      })();
    },
    [finishLogin]
  );

  const handleLogout = useCallback(() => {
    void (async () => {
      try {
        if (auth.currentUser) {
          if (auth.currentUser.isAnonymous) {
            await deleteDoc(doc(db, "users", auth.currentUser.uid)).catch((error) => {
              console.error("Failed to remove demo user profile", error);
            });
          }
          // shortcut: a reply that landed under 0.8 s ago (the widget's save debounce) is not in the
          // archived copy. A slow network must not hold up signing out, hence the cap.
          endChatSession();
          await Promise.race([
            archiveCurrentConversation(auth.currentUser.uid).catch((error) => console.error("Failed to archive the chat", error)),
            new Promise((resolve) => setTimeout(resolve, 2000)),
          ]);
          await signOut(auth);
        }
        // An explicit sign-out ends the remembered window too, or the next sign-in would inherit
        // the leftover stamp and expire early.
        clearRememberExpiry();
      } catch (error) {
        console.error("Failed to sign out", error);
      } finally {
        clearDemoUserSessionCache();
        // Respondent feedback 2026-10-27 (item 10): the next person at this computer starts with amounts hidden.
        hideAmounts();
        setCurrentUser(null);
        setPendingVerification(null);
        setPendingSecondFactor(null);
        setPendingPasswordChange(null);
        onClearUiStateRef.current?.();
        setAuthFeedback({
          tone: "success",
          title: "Signed out successfully",
          description: "You have been securely signed out of your account.",
        });
        router.push("/login");
      }
    })();
  }, [router]);

  return {
    currentUser,
    setCurrentUser,
    isAuthInitializing,
    authFeedback,
    setAuthFeedback,
    handleLogin,
    handleLogout,
    pendingVerification,
    pendingSecondFactor,
    pendingPasswordChange,
  };
}

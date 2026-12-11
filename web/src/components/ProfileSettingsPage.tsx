'use client';
import React, { useEffect, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { updatePassword, EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { requestPasswordReset } from '@/lib/passwordReset';
import { db, auth } from '@/lib/firebaseClient';
import type { User } from '@/types/user';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Separator } from './ui/separator';
import { PasswordRequirements } from './PasswordRequirements';
import { validatePasswordStrength } from '@/lib/passwordPolicy';
import { ACCOUNT_TEXT_MAX_LENGTH } from '@/lib/accountFieldLimits';
import { typePersonName } from '@/lib/personName';
import { PHONE_DIGITS, phoneNumberProblem, typePhoneNumber } from '@/lib/phoneNumber';
import { createNotificationsForUids } from '@/lib/notifications';
import { ArrowLeft, Save, KeyRound, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { Notice } from '@/components/Notice';
import { PASSWORD_REUSE_MESSAGE, isCurrentPassword } from '@/lib/passwordReuse';
import { PageHeader } from './PageHeader';
import { TotpSetupCard } from './TotpSetupCard';
import { CUSTOMER_TOTP_ENABLED } from '@/lib/totp';
import { FileInput } from './FileInput';
import { ImageWithFallback } from './figma/ImageWithFallback';
import { profilePhotoProblem, uploadProfilePhoto } from '@/lib/profilePhoto';

interface ProfileSettingsPageProps {
  currentUser: User;
  onNavigate: (page: string) => void;
  /** Updates the signed-in header/menu immediately after a successful profile or photo save. */
  onProfileSaved?: (changes: Partial<Pick<User, 'name' | 'phone' | 'photoUrl'>>) => void;
}

/** "Your account details were changed" in the user's own bell (and an Android push), team QA 2026-10-25. */
function notifyOwnAccountChange(uid: string, message: string): void {
  void createNotificationsForUids([uid], { type: 'account', title: 'Account details updated', message, relatedId: uid });
}

const ROLE_LABELS: Record<string, string> = {
  owner: 'Company Owner',
  director: 'Director',
  broker: 'Broker',
  accountant: 'Accountant',
  marketing: 'Marketing Coordinator',
  client: 'Customer',
};

type FeedbackState = { type: 'success' | 'error'; message: string } | null;

export function ProfileSettingsPage({ currentUser, onNavigate, onProfileSaved }: ProfileSettingsPageProps) {
  const [displayName, setDisplayName] = useState(currentUser.name);
  const [phone, setPhone] = useState(currentUser.phone ?? '');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<FeedbackState>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<FeedbackState>(null);
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [isSendingForgot, setIsSendingForgot] = useState(false);
  const [photoUrl, setPhotoUrl] = useState(currentUser.photoUrl ?? '');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  useEffect(() => {
    setPhotoUrl(currentUser.photoUrl ?? '');
  }, [currentUser.id, currentUser.photoUrl]);

  const handlePhotoChosen = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const problem = profilePhotoProblem(file);
    if (problem) {
      setProfileFeedback({ type: 'error', message: problem });
      return;
    }
    setIsUploadingPhoto(true);
    try {
      const savedPhoto = await uploadProfilePhoto(currentUser.id, file);
      setPhotoUrl(savedPhoto);
      onProfileSaved?.({ photoUrl: savedPhoto });
      setProfileFeedback({ type: 'success', message: 'Profile photo updated.' });
    } catch {
      setProfileFeedback({ type: 'error', message: 'The photo could not be uploaded. Please try again.' });
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async () => {
    const trimmedName = displayName.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedName) {
      setProfileFeedback({ type: 'error', message: 'Display name cannot be empty.' });
      return;
    }
    const nameUnchanged = trimmedName === currentUser.name;
    const phoneUnchanged = trimmedPhone === (currentUser.phone ?? '');
    if (nameUnchanged && phoneUnchanged) {
      setProfileFeedback({ type: 'error', message: 'No changes to save.' });
      return;
    }
    // QA #7: only a CHANGED name is held to the cap, so a longer name saved before it existed
    // cannot block a phone-number edit.
    if (!nameUnchanged && trimmedName.length > ACCOUNT_TEXT_MAX_LENGTH) {
      setProfileFeedback({
        type: 'error',
        message: `Display name must be ${ACCOUNT_TEXT_MAX_LENGTH} characters or fewer.`,
      });
      return;
    }
    const phoneProblem = phoneUnchanged ? null : phoneNumberProblem(trimmedPhone);
    if (phoneProblem) {
      setProfileFeedback({ type: 'error', message: phoneProblem });
      return;
    }
    setIsSavingProfile(true);
    setProfileFeedback(null);
    try {
      await updateDoc(doc(db, 'users', currentUser.id), { name: trimmedName, phone: trimmedPhone });
      onProfileSaved?.({ name: trimmedName, phone: trimmedPhone });
      setProfileFeedback({ type: 'success', message: 'Profile updated.' });
      const changed = [!nameUnchanged && 'display name', !phoneUnchanged && 'phone number'].filter(Boolean).join(' and ');
      notifyOwnAccountChange(currentUser.id, `Your ${changed} was changed. If you did not do this, change your password and contact us.`);
    } catch {
      setProfileFeedback({ type: 'error', message: 'Failed to save. Please try again.' });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (!newPassword || !confirmPassword) {
      setPasswordFeedback({ type: 'error', message: 'Please fill in all password fields.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ type: 'error', message: 'New password and confirmation do not match.' });
      return;
    }
    // One rule for the whole product (Gap Register D2, 2026-08-20). This used to be a second,
    // hand-written copy of the rules WITHOUT the symbol requirement, so a password this flow
    // accepted could be one signup would have rejected.
    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) {
      setPasswordFeedback({ type: 'error', message: strengthError });
      return;
    }

    const firebaseUser = auth.currentUser;
    if (!firebaseUser) {
      setPasswordFeedback({ type: 'error', message: 'Session expired. Please log in again.' });
      return;
    }

    setIsSavingPassword(true);
    setPasswordFeedback(null);
    try {
      // QA 2026-10-19: the current password cannot be "changed" to itself.
      if (
        currentPassword
          ? newPassword === currentPassword
          : !!firebaseUser.email && (await isCurrentPassword(firebaseUser.email, newPassword))
      ) {
        setPasswordFeedback({ type: 'error', message: PASSWORD_REUSE_MESSAGE });
        return;
      }
      // Re-authenticate first if current password was provided
      if (currentPassword && firebaseUser.email) {
        const credential = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
        await reauthenticateWithCredential(firebaseUser, credential);
      }
      await updatePassword(firebaseUser, newPassword);
      setPasswordFeedback({ type: 'success', message: 'Password changed successfully.' });
      notifyOwnAccountChange(currentUser.id, 'Your password was changed. If you did not do this, reset your password and contact us.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'auth/requires-recent-login' || code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setPasswordFeedback({ type: 'error', message: 'Incorrect current password. Please enter your current password to confirm.' });
      } else if (code === 'auth/weak-password') {
        setPasswordFeedback({ type: 'error', message: 'Password too weak. Use at least 8 characters with upper, lower, a number, and a symbol.' });
      } else {
        setPasswordFeedback({ type: 'error', message: 'Failed to change password. Please try again.' });
      }
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleForgotPassword = async () => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser?.email) return;
    setIsSendingForgot(true);
    setPasswordFeedback(null);
    try {
      await requestPasswordReset(firebaseUser.email);
      setPasswordFeedback({ type: 'success', message: `Password reset link sent to ${firebaseUser.email}. Check your inbox.` });
    } catch {
      setPasswordFeedback({ type: 'error', message: 'Failed to send reset email. Please try again.' });
    } finally {
      setIsSendingForgot(false);
    }
  };

  const isGoogleUser = auth.currentUser?.providerData.some((p) => p.providerId === 'google.com');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Back nav */}
      <button
        onClick={() => onNavigate('dashboard')}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Dashboard
      </button>

      <PageHeader
        eyebrow={currentUser.role === 'client' ? 'Customer portal' : 'Account'}
        title="Profile Settings"
        description="Manage your account details and credentials"
      />

      {/* Mock defense M22: the two cards side by side on a wide screen, not a narrow column with the right half empty. */}
      <div className="grid items-start gap-6 lg:grid-cols-2">
      {/* Account info */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Account Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {currentUser.role === 'client' && (
            <div className="flex items-center gap-4">
              {photoUrl ? (
                <ImageWithFallback src={photoUrl} alt="Your profile photo" className="size-16 object-cover border border-border" />
              ) : (
                <div aria-hidden className="size-16 border border-border bg-muted" />
              )}
              <FileInput
                id="profilePhoto"
                accept="image/*"
                buttonLabel={isUploadingPhoto ? 'Uploading...' : photoUrl ? 'Change photo' : 'Add a photo'}
                disabled={isUploadingPhoto}
                onChange={handlePhotoChosen}
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="displayName">Display Name</Label>
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => { setDisplayName(typePersonName(e.target.value)); setProfileFeedback(null); }}
                placeholder="Your full name"
                maxLength={ACCOUNT_TEXT_MAX_LENGTH}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="phone">Phone Number</Label>
              <Input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) => { setPhone(typePhoneNumber(e.target.value)); setProfileFeedback(null); }}
                placeholder="09171234567"
                inputMode="numeric"
                maxLength={PHONE_DIGITS}
                autoComplete="tel"
              />
            </div>
          </div>

          <Button onClick={handleSaveProfile} disabled={isSavingProfile}>
            <Save className="h-4 w-4 mr-1.5" />
            {isSavingProfile ? 'Saving…' : 'Save Profile'}
          </Button>

          {profileFeedback && (
            <Notice
              tone={profileFeedback.type === 'success' ? 'success' : 'error'}
              icon={profileFeedback.type === 'success'
                ? <CheckCircle2 className="h-4 w-4" />
                : <AlertCircle className="h-4 w-4" />}
            >
              {profileFeedback.message}
            </Notice>
          )}

          <Separator />

          {/* Q87 L9: these two cannot be edited, so they are plain text. A disabled input read as an
              empty placeholder and the role badge read as a button. */}
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <dt className="text-sm font-medium">Email</dt>
              <dd className="break-all text-sm text-foreground">{currentUser.email}</dd>
              <dd className="text-xs text-muted-foreground">Your sign-in email. It cannot be changed here.</dd>
            </div>
            <div className="space-y-1">
              <dt className="text-sm font-medium">Role</dt>
              <dd className="text-sm text-foreground">{ROLE_LABELS[currentUser.role] ?? currentUser.role}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {/* Respondent feedback 2026-10-27 (item 22): optional authenticator-app codes, customers only, off until
          Android can answer them at sign-in (totp.ts). */}
      {CUSTOMER_TOTP_ENABLED && currentUser.role === 'client' ? <TotpSetupCard /> : null}

      {/* Change password */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <KeyRound className="h-4 w-4" />
            Change Password
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {isGoogleUser ? (
            <p className="text-sm text-muted-foreground">
              Your account uses Google Sign-In. Password changes must be made through your Google account.
            </p>
          ) : (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="currentPassword">Current Password</Label>
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    disabled={isSendingForgot}
                    className="text-xs text-primary-ink hover:underline disabled:opacity-50"
                  >
                    {isSendingForgot ? 'Sending…' : 'Forgot your current password?'}
                  </button>
                </div>
                <div className="relative">
                  <Input
                    id="currentPassword"
                    type={showCurrentPw ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => { setCurrentPassword(e.target.value); setPasswordFeedback(null); }}
                    placeholder="Enter current password"
                    autoComplete="current-password"
                    className="pr-12"
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground"
                    onClick={() => setShowCurrentPw((prev) => !prev)}
                    aria-label={showCurrentPw ? 'Hide password' : 'Show password'}
                    aria-pressed={showCurrentPw}
                  >
                    {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="newPassword">New Password</Label>
                <div className="relative">
                  <Input
                    id="newPassword"
                    type={showNewPw ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => { setNewPassword(e.target.value); setPasswordFeedback(null); }}
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                    className="pr-12"
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground"
                    onClick={() => setShowNewPw((prev) => !prev)}
                    aria-label={showNewPw ? 'Hide password' : 'Show password'}
                    aria-pressed={showNewPw}
                  >
                    {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirmPassword">Confirm New Password</Label>
                <div className="relative">
                  <Input
                    id="confirmPassword"
                    type={showConfirmPw ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => { setConfirmPassword(e.target.value); setPasswordFeedback(null); }}
                    placeholder="Repeat new password"
                    autoComplete="new-password"
                    className="pr-12"
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground"
                    onClick={() => setShowConfirmPw((prev) => !prev)}
                    aria-label={showConfirmPw ? 'Hide password' : 'Show password'}
                    aria-pressed={showConfirmPw}
                  >
                    {showConfirmPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Shown here as well as on signup since 2026-08-20: this flow now enforces the
                  same rule, and a requirement the user cannot see is a requirement they only
                  discover by being refused. */}
              <PasswordRequirements password={newPassword} />

              {passwordFeedback && (
                <Notice
                  tone={passwordFeedback.type === 'success' ? 'success' : 'error'}
                  icon={passwordFeedback.type === 'success'
                    ? <CheckCircle2 className="h-4 w-4" />
                    : <AlertCircle className="h-4 w-4" />}
                >
                  {passwordFeedback.message}
                </Notice>
              )}

              <Button onClick={handleChangePassword} disabled={isSavingPassword}>
                <KeyRound className="h-4 w-4 mr-1.5" />
                {isSavingPassword ? 'Updating…' : 'Change Password'}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

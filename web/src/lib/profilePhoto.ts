import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, getStorageClient } from './firebaseClient';
import { MAX_PROFILE_PHOTO_BYTES } from './uploadLimits';

/**
 * A customer's profile photo on web (2026-10-29 parity check: Android has had one since its
 * ProfileScreen, web had none). Same Storage path, same `users/{uid}.photoUrl` field and the same
 * messages as Android's `util/ProfilePhoto.kt`; `storage.rules` `isImageWithinCap()` is the real cap.
 */
export const PROFILE_PHOTO_TOO_LARGE_MESSAGE = 'That image is too large. Please choose one up to 10MB.';
export const PROFILE_PHOTO_NOT_AN_IMAGE_MESSAGE = 'That file could not be read as an image. Please choose a photo.';

/** What is wrong with this file as a profile photo, or null. Pure, so the node suite pins it. */
export function profilePhotoProblem(file: { size: number; type: string }): string | null {
  if (!file.type.startsWith('image/')) return PROFILE_PHOTO_NOT_AN_IMAGE_MESSAGE;
  if (file.size > MAX_PROFILE_PHOTO_BYTES) return PROFILE_PHOTO_TOO_LARGE_MESSAGE;
  return null;
}

export async function readProfilePhotoUrl(uid: string): Promise<string> {
  const snap = await getDoc(doc(db, 'users', uid));
  const url = snap.data({ serverTimestamps: 'estimate' })?.photoUrl;
  return typeof url === 'string' ? url : '';
}

// shortcut: uploads the original file (Android downscales to 1024 px first); add a canvas resize if web uploads get slow.
export async function uploadProfilePhoto(uid: string, file: File): Promise<string> {
  const storage = await getStorageClient();
  const photoRef = ref(storage, `users/${uid}/profile_${Date.now()}.jpg`);
  await uploadBytes(photoRef, file, { contentType: file.type });
  const url = await getDownloadURL(photoRef);
  await updateDoc(doc(db, 'users', uid), { photoUrl: url });
  return url;
}

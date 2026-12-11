import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/firebaseClient', () => ({ db: {}, getStorageClient: vi.fn() }));

import {
  PROFILE_PHOTO_NOT_AN_IMAGE_MESSAGE,
  PROFILE_PHOTO_TOO_LARGE_MESSAGE,
  profilePhotoProblem,
} from '@/lib/profilePhoto';

// Same cap and sentences as Android's util/ProfilePhoto.kt (ProfilePhotoTest) and storage.rules.
describe('profilePhotoProblem', () => {
  it('accepts an image up to 10 MB', () => {
    expect(profilePhotoProblem({ type: 'image/jpeg', size: 10 * 1024 * 1024 })).toBeNull();
  });

  it("refuses anything over the cap, with Android's sentence", () => {
    expect(profilePhotoProblem({ type: 'image/png', size: 10 * 1024 * 1024 + 1 })).toBe(PROFILE_PHOTO_TOO_LARGE_MESSAGE);
  });

  it('refuses a file that is not an image', () => {
    expect(profilePhotoProblem({ type: 'application/pdf', size: 10 })).toBe(PROFILE_PHOTO_NOT_AN_IMAGE_MESSAGE);
  });

  it('matches the Android messages word for word', () => {
    expect(PROFILE_PHOTO_TOO_LARGE_MESSAGE).toBe('That image is too large. Please choose one up to 10MB.');
    expect(PROFILE_PHOTO_NOT_AN_IMAGE_MESSAGE).toBe('That file could not be read as an image. Please choose a photo.');
  });
});

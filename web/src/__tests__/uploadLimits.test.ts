import { describe, it, expect } from 'vitest';
import {
  MAX_IMAGE_BYTES,
  MAX_MODEL_BYTES,
  MODEL_CONTENT_TYPES,
  validateUploadFile,
  uploadHintFor,
} from '@/lib/uploadLimits';

describe('uploadHintFor (the FileInput hint, final review a5)', () => {
  it('names the limit the upload will actually be held to', () => {
    expect(uploadHintFor('.glb,model/gltf-binary')).toBe('GLB model, up to 50MB');
    expect(uploadHintFor('image/*')).toBe('Image, up to 10MB');
  });
  it('says nothing for an input it cannot classify', () => {
    expect(uploadHintFor(undefined)).toBeNull();
    expect(uploadHintFor('.pdf')).toBeNull();
  });
});

describe('validateUploadFile - images', () => {
  it('accepts an image at the cap', () => {
    expect(validateUploadFile({ size: MAX_IMAGE_BYTES, type: 'image/png' }, 'image', 'property image')).toBeNull();
  });

  it('rejects one byte over the cap, and names the limit', () => {
    const reason = validateUploadFile({ size: MAX_IMAGE_BYTES + 1, type: 'image/png' }, 'image', 'property image');
    expect(reason).toContain('10MB');
    expect(reason).toContain('property image');
  });

  it('rejects a non-image regardless of size', () => {
    expect(validateUploadFile({ size: 10, type: 'application/pdf' }, 'image', 'gallery image')).toContain('Only image files');
  });

  // A .glb offered where an image is expected must fail as a TYPE error, not slip through on size.
  it('rejects a model offered as an image', () => {
    expect(validateUploadFile({ size: 10, type: 'model/gltf-binary' }, 'image', 'property image')).toContain('Only image files');
  });
});

describe('validateUploadFile - models', () => {
  it('accepts a model at the cap', () => {
    expect(validateUploadFile({ size: MAX_MODEL_BYTES, type: 'model/gltf-binary' }, 'model', 'model')).toBeNull();
  });

  it('rejects one byte over the cap', () => {
    expect(validateUploadFile({ size: MAX_MODEL_BYTES + 1, type: 'model/gltf-binary' }, 'model', 'model')).toContain('50MB');
  });

  /**
   * The important one. Browsers report a .glb picked from disk as an empty string or as
   * application/octet-stream at least as often as model/gltf-binary, so narrowing this list to the
   * registered type alone would reject uploads that work today.
   */
  it('accepts every content type a browser actually reports for a .glb', () => {
    for (const type of MODEL_CONTENT_TYPES) {
      expect(validateUploadFile({ size: 1024, type }, 'model', 'model')).toBeNull();
    }
    expect(MODEL_CONTENT_TYPES).toContain('application/octet-stream');
    expect(MODEL_CONTENT_TYPES).toContain('');
  });

  it('rejects an obviously wrong type', () => {
    expect(validateUploadFile({ size: 1024, type: 'image/png' }, 'model', 'furniture model')).toContain('Only .glb models');
  });
});

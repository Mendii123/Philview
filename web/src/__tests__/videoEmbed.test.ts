import { describe, it, expect } from 'vitest';
import { toVideoEmbedUrl } from '@/lib/videoEmbed';

// The Cookie Policy says property videos set no cookies until played. That is only true on
// youtube-nocookie.com (already allowed by the CSP, csp.ts). The old inline conversion in
// PropertyDetailPage also produced "embed/ID&t=10s" for a watch URL with extra parameters.
describe('toVideoEmbedUrl', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?si=abc123', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
  ])('%s → privacy-enhanced embed', (input, expected) => {
    expect(toVideoEmbedUrl(input)).toBe(expected);
  });

  it('passes a non-YouTube URL through unchanged', () => {
    expect(toVideoEmbedUrl('https://player.vimeo.com/video/123')).toBe('https://player.vimeo.com/video/123');
  });
});

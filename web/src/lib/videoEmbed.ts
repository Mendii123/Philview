const NOCOOKIE_EMBED = 'https://www.youtube-nocookie.com/embed/';

/**
 * Turns a property's `videoUrl` into an iframe `src`. YouTube links go to youtube-nocookie.com
 * (YouTube's privacy-enhanced mode: no cookies until the visitor presses play), which is what the
 * Cookie Policy promises. Anything else is passed through; the CSP's frame-src still applies.
 */
export function toVideoEmbedUrl(url: string): string {
  const trimmed = url.trim();
  const watch = trimmed.match(/^https?:\/\/(?:www\.|m\.)?youtube\.com\/watch\?(?:[^#]*&)?v=([\w-]+)/);
  if (watch) return `${NOCOOKIE_EMBED}${watch[1]}`;
  const short = trimmed.match(/^https?:\/\/youtu\.be\/([\w-]+)/);
  if (short) return `${NOCOOKIE_EMBED}${short[1]}`;
  const embed = trimmed.match(/^https?:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([\w-]+)/);
  if (embed) return `${NOCOOKIE_EMBED}${embed[1]}`;
  return trimmed;
}

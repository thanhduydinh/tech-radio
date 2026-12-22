const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const PATH_PREFIXES = new Set(['shorts', 'embed', 'live']);

export function parseYoutubeId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);
  let candidate: string | null = null;

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    candidate = parts[0] ?? null;
  } else if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
    const queryId = url.searchParams.get('v');
    if (queryId) {
      candidate = queryId;
    } else if (parts[0] && PATH_PREFIXES.has(parts[0])) {
      candidate = parts[1] ?? null;
    }
  } else {
    return null;
  }

  return candidate && YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
}

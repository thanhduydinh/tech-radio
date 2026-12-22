import type { YoutubePreviewDTO } from '../../shared/types.js';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);
const SHORT_HOSTS = new Set(['youtu.be', 'www.youtu.be']);
const PATH_ID_PREFIXES = new Set(['shorts', 'embed', 'live']);

export function parseYoutubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_RE.test(trimmed)) {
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
  const segments = url.pathname.split('/').filter(Boolean);

  let candidate: string | null = null;
  if (SHORT_HOSTS.has(host)) {
    candidate = segments[0] ?? null;
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (url.pathname === '/watch') {
      candidate = url.searchParams.get('v');
    } else if (segments.length >= 2 && PATH_ID_PREFIXES.has(segments[0])) {
      candidate = segments[1];
    }
  }

  return candidate && YOUTUBE_ID_RE.test(candidate) ? candidate : null;
}

interface OembedResponse {
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
}

export async function fetchOembed(id: string): Promise<YoutubePreviewDTO> {
  const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(id)}&format=json`;

  let res: Response;
  try {
    res = await fetch(oembedUrl, { signal: AbortSignal.timeout(5000) });
  } catch {
    throw new HttpError(502, 'Không kết nối được YouTube, thử lại');
  }

  if (res.status === 401 || res.status === 403) {
    throw new HttpError(422, 'Video này không cho phát nhúng ngoài YouTube');
  }
  if (res.status === 400 || res.status === 404) {
    throw new HttpError(422, 'Không tìm thấy video');
  }
  if (!res.ok) {
    throw new HttpError(502, 'Không kết nối được YouTube, thử lại');
  }

  const data = (await res.json()) as OembedResponse;
  return {
    youtubeId: id,
    title: data.title ?? id,
    channel: data.author_name ?? null,
    thumbnailUrl: data.thumbnail_url ?? null,
  };
}

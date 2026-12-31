import type {
  AddSongBody,
  ApiError,
  NextBody,
  ProgressBody,
  SongDTO,
  StateDTO,
  UpdateSongBody,
  Voice,
  YoutubePreviewDTO,
} from '../../../shared/types';

const TOKEN_KEY = 'techRadioToken';

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as Partial<ApiError>;
    if (data && typeof data.error === 'string' && data.error.length > 0) {
      return data.error;
    }
  } catch {
    // ignore non-JSON error body
  }
  return res.statusText || `HTTP ${res.status}`;
}

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    if (res.status === 401 && path.startsWith('/api/admin/') && path !== '/api/admin/login') {
      localStorage.removeItem(TOKEN_KEY);
    }
    throw new Error(await readErrorMessage(res));
  }

  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export function getState(): Promise<StateDTO> {
  return request<StateDTO>('GET', '/api/state');
}

export function getVoices(): Promise<Voice[]> {
  return request<Voice[]>('GET', '/api/voices');
}

export function previewYoutube(url: string): Promise<YoutubePreviewDTO> {
  // Route server là GET /api/youtube/preview?url=… (chỉ đọc, không đổi dữ liệu)
  return request<YoutubePreviewDTO>('GET', `/api/youtube/preview?url=${encodeURIComponent(url)}`);
}

export function addSong(body: AddSongBody): Promise<SongDTO> {
  return request<SongDTO>('POST', '/api/songs', body);
}

// Trả URL để phát: mẫu thu sẵn nếu có, không thì tạo tiếng từ lời nhắn
export async function previewTts(text: string, voice: Voice): Promise<string> {
  if (voice.sampleUrl) return voice.sampleUrl;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch('/api/tts/preview', {
    method: 'POST',
    headers,
    body: JSON.stringify({ text, voiceId: voice.id }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res));
  }
  return URL.createObjectURL(await res.blob());
}

export function adminLogin(password: string): Promise<{ token: string }> {
  return request<{ token: string }>('POST', '/api/admin/login', { password });
}

export function playerProgress(body: ProgressBody): Promise<void> {
  return request<void>('POST', '/api/admin/player/progress', body);
}

export function playerStart(): Promise<StateDTO> {
  return request<StateDTO>('POST', '/api/admin/player/start');
}

export function playerPause(): Promise<StateDTO> {
  return request<StateDTO>('POST', '/api/admin/player/pause');
}

export function playerNext(body: NextBody): Promise<StateDTO> {
  return request<StateDTO>('POST', '/api/admin/player/next', body);
}

export function updateSong(id: string, body: UpdateSongBody): Promise<SongDTO> {
  return request<SongDTO>('PATCH', `/api/admin/songs/${encodeURIComponent(id)}`, body);
}

export function deleteSong(id: string): Promise<void> {
  return request<void>('DELETE', `/api/admin/songs/${encodeURIComponent(id)}`);
}

export function replaySong(id: string): Promise<StateDTO> {
  return request<StateDTO>('POST', `/api/admin/songs/${encodeURIComponent(id)}/replay`);
}

export function reorder(ids: string[]): Promise<StateDTO> {
  return request<StateDTO>('POST', '/api/admin/songs/reorder', { ids });
}

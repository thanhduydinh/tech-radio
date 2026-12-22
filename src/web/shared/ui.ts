import type { SongDTO, SongStatus, StateDTO, Voice } from '../../../shared/types';
import { addSong, previewTts, previewYoutube } from './api';

const NAME_STORAGE_KEY = 'techRadioName';
const DEFAULT_PREVIEW_TEXT = 'Xin chào cả team';

export function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function fmtElapsed(iso: string | null): string {
  if (!iso) return '0:00';
  const ms = Date.now() - new Date(iso).getTime();
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

let toastTimer: number | undefined;
export function toast(msg: string, kind: 'ok' | 'err' = 'ok'): void {
  let el = document.querySelector<HTMLElement>('.toast');
  if (!el) {
    el = document.createElement('div');
    document.body.appendChild(el);
  }
  el.className = `toast ${kind} show`;
  el.textContent = msg;
  if (toastTimer !== undefined) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    el?.classList.remove('show');
  }, 3000);
}

function renderNextChips(queue: SongDTO[]): string {
  if (queue.length === 0) return '';
  const chips = queue
    .slice(0, 3)
    .map(
      (s, i) =>
        `<span class="chip"><span class="n">${i + 1}</span>${esc(s.title)}</span>`,
    )
    .join('');
  return `<div class="next"><span class="label" style="color:var(--muted)">Tiếp theo</span>${chips}</div>`;
}

export function renderNow(el: HTMLElement, state: StateDTO): void {
  const song = state.current;
  if (!song) {
    el.innerHTML = `
      <div class="cover"></div>
      <div>
        <div class="label" style="color:var(--muted)">Đang chờ</div>
        <h1>Chưa phát bài nào</h1>
        <div class="by">Bấm ＋ Thêm bài để gửi nhạc và lời nhắn podcast cho cả team.</div>
        ${renderNextChips(state.queue)}
      </div>
    `;
    return;
  }

  const coverStyle = song.thumbnailUrl
    ? ` style="background-image:url('${esc(song.thumbnailUrl)}')"`
    : '';
  const eqHtml =
    state.player.mode === 'PLAYING'
      ? '<div class="eq"><i></i><i></i><i></i><i></i></div>'
      : '';
  const modeLabel = state.player.mode === 'PAUSED' ? 'Tạm dừng' : 'Đang phát';
  const voiceInfo = song.voiceName ? ` · giọng đọc: ${esc(song.voiceName)}` : '';
  const quoteHtml = song.podcastText
    ? `<div class="quote">“${esc(song.podcastText)}”<small>Lời nhắn podcast</small></div>`
    : '';

  el.innerHTML = `
    <div class="cover"${coverStyle}>${eqHtml}</div>
    <div>
      <div class="label">${modeLabel}</div>
      <h1>${esc(song.title)}</h1>
      <div class="by">Người gửi: <b>${esc(song.requesterName)}</b>${voiceInfo}</div>
      ${quoteHtml}
      <div class="bar">
        <span>đã phát <span data-elapsed>${fmtElapsed(state.player.startedAt)}</span></span>
        <div class="track"><div class="fill"></div></div>
      </div>
      ${renderNextChips(state.queue)}
    </div>
  `;
}

function renderStatusBadge(status: SongStatus, errorReason: string | null): string {
  switch (status) {
    case 'PLAYING':
      return '<span class="badge play">Đang phát</span>';
    case 'QUEUED':
      return '<span class="badge wait">Chờ</span>';
    case 'PLAYED':
      return '<span class="badge">Đã phát</span>';
    case 'SKIPPED':
      return '<span class="badge">Bỏ qua</span>';
    case 'ERROR':
      return `<span class="badge err" title="${esc(errorReason ?? '')}">Lỗi — đã bỏ qua</span>`;
  }
}

export function renderRows(
  tbody: HTMLElement,
  songs: SongDTO[],
  opts: { admin: boolean; tab: 'queue' | 'played' },
): void {
  if (songs.length === 0) {
    const colspan = opts.admin ? 6 : 5;
    tbody.innerHTML = `<tr><td colspan="${colspan}" class="empty">Chưa có bài nào — bấm ＋ Thêm bài</td></tr>`;
    return;
  }

  tbody.innerHTML = songs
    .map((song, idx) => {
      const canDrag = opts.admin && opts.tab === 'queue' && song.status === 'QUEUED';
      const thumbStyle = song.thumbnailUrl
        ? ` style="background-image:url('${esc(song.thumbnailUrl)}')"`
        : '';
      const timeStr = fmtTime(song.playedAt ?? song.createdAt);
      const firstCell =
        song.status === 'PLAYING'
          ? '▶'
          : `${canDrag ? '<span class="drag">⠿</span> ' : ''}${idx + 1}`;
      const msgCell = song.podcastText
        ? `<td class="col-msg msg">${esc(song.podcastText)}</td>`
        : '<td class="col-msg msg" style="color:var(--muted)">— không có lời nhắn —</td>';
      const voiceCell = `<td class="col-voice voice">${song.voiceName ? esc(song.voiceName) : '—'}</td>`;
      const badgeCell = `<td>${renderStatusBadge(song.status, song.errorReason)}</td>`;

      let actHtml = '';
      if (opts.admin) {
        const editBtn =
          song.status === 'QUEUED'
            ? `<button class="btn sm" type="button" data-act="edit" data-id="${esc(song.id)}">Sửa</button>`
            : '';
        const delBtn =
          song.status !== 'PLAYING'
            ? `<button class="btn sm danger" type="button" data-act="delete" data-id="${esc(song.id)}">Xoá</button>`
            : '';
        actHtml = `<td class="col-act"><div class="act">${editBtn}${delBtn}</div></td>`;
      } else {
        actHtml = '<td class="col-act"></td>';
      }

      return `
        <tr class="${song.status === 'PLAYING' ? 'playing' : ''}" data-id="${esc(song.id)}"${canDrag ? ' draggable="true"' : ''}>
          <td>${firstCell}</td>
          <td>
            <div class="song">
              <div class="thumb"${thumbStyle}></div>
              <div><b>${esc(song.title)}</b><span>${esc(song.requesterName)} · ${timeStr}</span></div>
            </div>
          </td>
          ${msgCell}
          ${voiceCell}
          ${badgeCell}
          ${actHtml}
        </tr>
      `;
    })
    .join('');
}

export function renderVoicePicker(
  el: HTMLElement,
  voices: Voice[],
  selectedId: string,
  onPick: (id: string) => void,
  onPreview: (voiceId: string, btn: HTMLButtonElement) => void,
): void {
  el.innerHTML = voices
    .map(
      (v) => `
        <div class="voice-opt ${v.id === selectedId ? 'on' : ''}" data-id="${esc(v.id)}">
          <div><b>${esc(v.name)}</b><span>${esc(v.desc)}</span></div>
          <button type="button" class="play-mini" data-play="${esc(v.id)}" title="Nghe thử">▶</button>
        </div>
      `,
    )
    .join('');

  el.onclick = (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const playBtn = target.closest<HTMLButtonElement>('[data-play]');
    if (playBtn) {
      e.stopPropagation();
      const voiceId = playBtn.dataset.play;
      if (voiceId) onPreview(voiceId, playBtn);
      return;
    }
    const opt = target.closest<HTMLElement>('.voice-opt');
    if (opt?.dataset.id) {
      onPick(opt.dataset.id);
    }
  };
}

export function bindAddSongModal(opts: {
  getVoices: () => Voice[];
  onAdded: () => void;
}): { open: () => void; close: () => void } {
  const modal = document.getElementById('addModal') as HTMLElement;
  const openBtn = document.getElementById('openAdd') as HTMLButtonElement;
  const closeBtn = document.getElementById('closeAdd') as HTMLButtonElement;
  const urlInput = document.getElementById('f-url') as HTMLInputElement;
  const nameInput = document.getElementById('f-name') as HTMLInputElement;
  const textInput = document.getElementById('f-text') as HTMLTextAreaElement;
  const countEl = document.getElementById('count') as HTMLElement;
  const voicesEl = document.getElementById('voices') as HTMLElement;
  const ytPreviewEl = document.getElementById('yt-preview') as HTMLElement;
  const formErrorEl = document.getElementById('form-error') as HTMLElement;
  const submitBtn = document.getElementById('submitAdd') as HTMLButtonElement;

  let selectedVoiceId = '';
  let previewTimer: number | undefined;
  let previewSeq = 0;

  let activeAudio: HTMLAudioElement | null = null;
  let activeAudioUrl: string | null = null;
  let activePlayBtn: HTMLButtonElement | null = null;

  const stopPreviewAudio = () => {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio = null;
    }
    if (activeAudioUrl) {
      URL.revokeObjectURL(activeAudioUrl);
      activeAudioUrl = null;
    }
    if (activePlayBtn) {
      activePlayBtn.textContent = '▶';
      activePlayBtn = null;
    }
  };

  const handleVoicePreview = async (voiceId: string, btn: HTMLButtonElement) => {
    if (activePlayBtn === btn && activeAudio) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();
    btn.disabled = true;
    try {
      const text = textInput.value.trim() || DEFAULT_PREVIEW_TEXT;
      const blob = await previewTts(text, voiceId);
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      activeAudio = audio;
      activeAudioUrl = url;
      activePlayBtn = btn;
      btn.textContent = '⏹';
      audio.onended = stopPreviewAudio;
      audio.onerror = stopPreviewAudio;
      await audio.play();
    } catch (err) {
      stopPreviewAudio();
      toast(err instanceof Error ? err.message : 'Không phát được giọng đọc', 'err');
    } finally {
      btn.disabled = false;
    }
  };

  const syncVoices = () => {
    const voices = opts.getVoices();
    if (voices.length === 0) {
      voicesEl.innerHTML = '';
      return;
    }
    if (!voices.some((v) => v.id === selectedVoiceId)) {
      selectedVoiceId = voices[0].id;
    }
    renderVoicePicker(
      voicesEl,
      voices,
      selectedVoiceId,
      (id) => {
        selectedVoiceId = id;
        syncVoices();
      },
      handleVoicePreview,
    );
  };

  const open = () => {
    const savedName = localStorage.getItem(NAME_STORAGE_KEY);
    if (savedName && !nameInput.value) {
      nameInput.value = savedName;
    }
    formErrorEl.textContent = '';
    countEl.textContent = `${textInput.value.length}/300`;
    syncVoices();
    modal.classList.add('show');
  };

  const close = () => {
    stopPreviewAudio();
    modal.classList.remove('show');
  };

  openBtn.onclick = open;
  closeBtn.onclick = close;
  modal.onclick = (e) => {
    if (e.target === modal) close();
  };

  textInput.oninput = () => {
    countEl.textContent = `${textInput.value.length}/300`;
  };

  urlInput.oninput = () => {
    if (previewTimer !== undefined) {
      window.clearTimeout(previewTimer);
    }
    const raw = urlInput.value.trim();
    if (!raw) {
      previewSeq += 1;
      ytPreviewEl.innerHTML = '';
      return;
    }
    const seq = ++previewSeq;
    previewTimer = window.setTimeout(async () => {
      try {
        const info = await previewYoutube(raw);
        if (seq !== previewSeq) return;
        const thumbStyle = info.thumbnailUrl
          ? ` style="background-image:url('${esc(info.thumbnailUrl)}')"`
          : '';
        ytPreviewEl.innerHTML = `
          <div class="preview-yt">
            <div class="thumb"${thumbStyle}></div>
            <div><b>${esc(info.title)}</b><div class="voice">Đã nhận diện bài ✓</div></div>
          </div>
        `;
      } catch (err) {
        if (seq !== previewSeq) return;
        const msg = err instanceof Error ? err.message : 'Link YouTube không hợp lệ';
        ytPreviewEl.innerHTML = `<div class="err-msg">${esc(msg)}</div>`;
      }
    }, 500);
  };

  submitBtn.onclick = async () => {
    formErrorEl.textContent = '';
    const url = urlInput.value.trim();
    const requesterName = nameInput.value.trim();
    const podcastText = textInput.value.trim();

    if (!url) {
      formErrorEl.textContent = 'Vui lòng nhập link YouTube.';
      return;
    }
    if (!requesterName) {
      formErrorEl.textContent = 'Vui lòng nhập tên của bạn.';
      return;
    }

    submitBtn.disabled = true;
    try {
      await addSong({
        url,
        requesterName,
        ...(podcastText ? { podcastText, voiceId: selectedVoiceId || undefined } : {}),
      });
      localStorage.setItem(NAME_STORAGE_KEY, requesterName);
      urlInput.value = '';
      textInput.value = '';
      countEl.textContent = '0/300';
      ytPreviewEl.innerHTML = '';
      close();
      toast('Đã thêm vào hàng chờ', 'ok');
      opts.onAdded();
    } catch (err) {
      formErrorEl.textContent = err instanceof Error ? err.message : 'Không thể thêm bài.';
    } finally {
      submitBtn.disabled = false;
    }
  };

  return { open, close };
}

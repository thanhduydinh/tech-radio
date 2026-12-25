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

function senderLine(song: SongDTO): string {
  const channel = song.channel ? `${esc(song.channel)} · ` : '';
  return `${channel}<b>${esc(song.requesterName)}</b> gửi`;
}

export function renderNow(el: HTMLElement, state: StateDTO): void {
  const song = state.current;
  const playing = song !== null && state.player.mode === 'PLAYING';
  document.body.classList.toggle('on-air', playing);

  if (!song) {
    el.innerHTML = `
      <div class="display-head"><span>Tech Radio</span></div>
      <div>
        <h1>Chưa phát bài nào</h1>
        <div class="by">Gửi một link YouTube kèm lời nhắn cho cả team.</div>
      </div>
    `;
    return;
  }

  const modeLabel = playing ? 'Đang phát' : 'Tạm dừng';
  // startedAt không dịch theo lúc tạm dừng ⇒ chỉ hiện đồng hồ khi đang phát
  const clock = playing ? `<span data-elapsed>${fmtElapsed(state.player.startedAt)}</span>` : '';
  const quoteHtml = song.podcastText
    ? `<p class="quote">“${esc(song.podcastText)}”${song.voiceName ? ` <small>Giọng ${esc(song.voiceName)}</small>` : ''}</p>`
    : '';

  el.innerHTML = `
    <div class="display-head"><span>Tech Radio · ${modeLabel}</span>${clock}</div>
    <div>
      <h1>${esc(song.title)}</h1>
      <div class="by">${senderLine(song)}</div>
    </div>
    ${quoteHtml}
  `;
}

// Thang dò sóng: bài hiện tại ở kim cam, tối đa 3 bài kế tiếp nằm bên phải
export function renderDial(el: HTMLElement, state: StateDTO): void {
  const currentId = state.current?.id ?? '';
  const songChanged = el.dataset.songId !== undefined && el.dataset.songId !== currentId;
  el.dataset.songId = currentId;

  const nowLabel = !state.current
    ? 'Chưa phát'
    : state.player.mode === 'PLAYING'
      ? 'Đang phát'
      : 'Tạm dừng';
  const next = state.queue
    .slice(0, 3)
    .map((s, i) => `<li>${i + 1} · ${esc(s.title)}</li>`)
    .join('');

  el.innerHTML = `
    <div class="dial-scale" aria-hidden="true">
      ${state.current ? `<i class="needle${songChanged ? ' tune' : ''}"></i>` : ''}
    </div>
    <ol class="stations"><li class="now-station">${nowLabel}</li>${next}</ol>
  `;
}

// Hàng chờ và "đã phát" đã tách tab ⇒ chỉ cần nhãn cho trường hợp bất thường
function renderStatusBadge(status: SongStatus, errorReason: string | null): string {
  if (status === 'SKIPPED') return '<span class="badge">Bỏ qua</span>';
  if (status === 'ERROR') {
    return `<span class="badge err" title="${esc(errorReason ?? '')}">Lỗi, đã bỏ qua</span>`;
  }
  return '';
}

export function renderRows(
  tbody: HTMLElement,
  songs: SongDTO[],
  opts: { admin: boolean; tab: 'queue' | 'played' },
): void {
  if (songs.length === 0) {
    const msg =
      opts.tab === 'queue' ? 'Hàng chờ đang trống. Bấm Gửi bài để thêm.' : 'Hôm nay chưa phát bài nào.';
    tbody.innerHTML = `<tr class="empty"><td colspan="${opts.admin ? 5 : 4}">${msg}</td></tr>`;
    return;
  }

  tbody.innerHTML = songs
    .map((song, idx) => {
      const canDrag = opts.admin && opts.tab === 'queue' && song.status === 'QUEUED';
      const thumbStyle = song.thumbnailUrl
        ? ` style="background-image:url('${esc(song.thumbnailUrl)}')"`
        : '';
      const id = esc(song.id);
      const msgCell = song.podcastText
        ? `<td class="col-msg">${esc(song.podcastText)}</td>`
        : '<td class="col-msg none">Không có lời nhắn</td>';

      let actCell = '';
      if (opts.admin) {
        const editBtn =
          song.status === 'QUEUED'
            ? `<button class="btn sm" type="button" data-act="edit" data-id="${id}">Sửa</button>`
            : '';
        const delBtn =
          song.status !== 'PLAYING'
            ? `<button class="btn sm danger" type="button" data-act="delete" data-id="${id}">Xoá</button>`
            : '';
        actCell = `<td class="col-act"><div class="act">${editBtn}${delBtn}</div></td>`;
      }

      return `
        <tr data-id="${id}"${canDrag ? ' draggable="true"' : ''}>
          <td class="col-num">${String(idx + 1).padStart(2, '0')}</td>
          <td class="col-song">
            <div class="song">
              <div class="thumb"${thumbStyle}></div>
              <div><b>${esc(song.title)}</b><span>${esc(song.channel ?? '')}</span>${renderStatusBadge(song.status, song.errorReason)}</div>
            </div>
          </td>
          ${msgCell}
          <td class="col-by"><b>${esc(song.requesterName)}</b><span>${fmtTime(song.playedAt ?? song.createdAt)}</span></td>
          ${actCell}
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
          <button type="button" class="voice-pick" aria-pressed="${v.id === selectedId}"><b>${esc(v.name)}</b><span>${esc(v.desc)}</span></button>
          <button type="button" class="play-mini" data-play="${esc(v.id)}" aria-label="Nghe thử ${esc(v.name)}">▶</button>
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
      btn.textContent = '■';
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
    urlInput.focus();
  };

  const close = () => {
    stopPreviewAudio();
    modal.classList.remove('show');
    openBtn.focus();
  };

  openBtn.onclick = open;
  closeBtn.onclick = close;
  modal.onclick = (e) => {
    if (e.target === modal) close();
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('show')) close();
  });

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
            <div><b>${esc(info.title)}</b><div class="voice">Đã nhận ra bài này</div></div>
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
      toast('Đã gửi vào hàng chờ', 'ok');
      opts.onAdded();
    } catch (err) {
      formErrorEl.textContent = err instanceof Error ? err.message : 'Không thể thêm bài.';
    } finally {
      submitBtn.disabled = false;
    }
  };

  return { open, close };
}

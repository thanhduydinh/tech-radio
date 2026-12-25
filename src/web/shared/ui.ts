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
      <div class="idle">
        <h2>Chưa phát bài nào</h2>
        <div class="by">Gửi một link YouTube kèm lời nhắn cho cả team.</div>
      </div>
    `;
    return;
  }

  // startedAt không dịch theo lúc tạm dừng ⇒ chỉ hiện đồng hồ khi đang phát
  const clock = playing ? `<span data-elapsed>${fmtElapsed(state.player.startedAt)}</span>` : '';
  const quoteHtml = song.podcastText
    ? `<div class="quote"><p title="${esc(song.podcastText)}">“${esc(song.podcastText)}”</p>${song.voiceName ? `<small>Giọng ${esc(song.voiceName)}</small>` : ''}</div>`
    : '';

  el.innerHTML = `
    <div class="display-head"><span>${modeText(state)}</span>${clock}</div>
    <div>
      <h2>${esc(song.title)}</h2>
      <div class="by">${senderLine(song)}</div>
    </div>
    ${quoteHtml}
  `;
}

// Nhịp mô phỏng: iframe YouTube không cho đọc âm thanh. Chỉ dựng cột 1 lần để cột không giật mỗi khi có dữ liệu mới
function ensureEq(el: HTMLElement, count: number): void {
  if (el.querySelector('.eq')) return;
  const eq = document.createElement('div');
  eq.className = 'eq';
  eq.setAttribute('aria-hidden', 'true');
  for (let k = 0; k < count; k++) {
    const bar = document.createElement('i');
    bar.style.height = `${45 + ((k * 29) % 55)}%`;
    bar.style.animationDuration = `${(0.42 + ((k * 37) % 11) / 18).toFixed(2)}s`;
    bar.style.animationDelay = `-${(((k * 53) % 17) / 10).toFixed(1)}s`;
    eq.appendChild(bar);
  }
  el.prepend(eq);
}

function modeText(state: StateDTO): string {
  if (!state.current) return 'Chưa phát';
  return state.player.mode === 'PLAYING' ? 'Đang phát' : 'Tạm dừng';
}

// Cột sóng, bên dưới là trạng thái và tối đa 3 bài kế tiếp
export function renderDial(el: HTMLElement, state: StateDTO): void {
  ensureEq(el, 64);
  let list = el.querySelector<HTMLElement>('.stations');
  if (!list) {
    list = document.createElement('ol');
    list.className = 'stations';
    el.appendChild(list);
  }
  const next = state.queue
    .slice(0, 3)
    .map((s, i) => `<li>${i + 1} · ${esc(s.title)}</li>`)
    .join('');
  list.innerHTML = `<li class="now-station">${modeText(state)}</li>${next}`;
}

function setArt(el: HTMLElement, song: SongDTO | null): void {
  el.classList.toggle('art', song !== null);
  el.style.backgroundImage = song
    ? `url("https://i.ytimg.com/vi/${encodeURIComponent(song.youtubeId)}/hqdefault.jpg")`
    : '';
}

// Mặt loa ở trang chung: có bài thì hiện ảnh bài đó, không thì là lưới chấm
export function renderArt(el: HTMLElement, state: StateDTO): void {
  setArt(el, state.current);
}

const MINI_SPACE = 72; // chỗ dành cho thanh thu gọn, khớp scroll-padding-top trong styles.css
const MIN_SCROLL = 40; // nhích ít hơn mức này thì để yên

// Không để trang dừng lưng chừng ở khung radio: cuộn xuống thì trượt hẳn tới danh sách, cuộn lên thì về lại radio.
// Màn hình thấp hơn khung radio thì vẫn cuộn tự do tới hết khung, để không lỡ nút nào.
function bindScrollSettle(): void {
  const radio = document.querySelector('.radio') as HTMLElement;
  const list = document.querySelector('.list') as HTMLElement;
  let restY = window.scrollY;

  document.addEventListener('scrollend', () => {
    const y = window.scrollY;
    const delta = y - restY;
    restY = y;
    const listY = list.getBoundingClientRect().top + y - MINI_SPACE;
    const radioEndY = Math.max(0, radio.getBoundingClientRect().bottom + y + 16 - window.innerHeight);
    if (y <= radioEndY || y >= listY - 1 || Math.abs(delta) < MIN_SCROLL) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: delta > 0 ? listY : radioEndY, behavior: reduced ? 'auto' : 'smooth' });
  });
}

// Thanh thu gọn ghim trên cùng khi đã cuộn qua radio. Trình phát YouTube không bị di chuyển nên nhạc không ngắt
export function bindMini(): (state: StateDTO) => void {
  const mini = document.getElementById('mini') as HTMLElement;
  const radioTop = document.querySelector('.radio-top') as HTMLElement;
  const art = document.getElementById('miniArt') as HTMLElement;
  const songEl = document.getElementById('miniSong') as HTMLElement;
  const playBtn = document.getElementById('miniPlay') as HTMLButtonElement | null;
  ensureEq(document.getElementById('miniEq') as HTMLElement, 16);

  bindScrollSettle();

  // Mốc là phần ảnh + tên bài
  new IntersectionObserver(
    ([entry]) => mini.classList.toggle('show', !entry.isIntersecting && entry.boundingClientRect.bottom < 80),
    { rootMargin: '-64px 0px 0px 0px' },
  ).observe(radioTop);

  // Nút trên thanh chỉ bấm hộ nút gốc, để logic phát nhạc nằm một chỗ
  mini.addEventListener('click', (e) => {
    const id = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-proxy]')?.dataset.proxy;
    if (id) document.getElementById(id)?.click();
  });

  return (state) => {
    const song = state.current;
    setArt(art, song);
    songEl.innerHTML = song
      ? `<b>${esc(song.title)}</b><span>${modeText(state)} · ${esc(song.requesterName)} gửi</span>`
      : '<b>Chưa phát bài nào</b>';
    if (playBtn) {
      const playing = state.player.mode === 'PLAYING';
      playBtn.textContent = playing ? 'Tạm dừng' : 'Phát';
      playBtn.dataset.proxy = playing ? 'btnPause' : 'btnStart';
    }
  };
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
    tbody.innerHTML = `<tr class="empty"><td colspan="5">${msg}</td></tr>`;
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
        ? `<td class="col-msg"><p title="${esc(song.podcastText)}">${esc(song.podcastText)}</p></td>`
        : '<td class="col-msg none">Không có lời nhắn</td>';

      const replayBtn =
        opts.tab === 'played'
          ? `<button class="btn sm" type="button" data-act="replay" data-id="${id}" aria-label="Phát lại ${esc(song.title)}">Phát lại</button>`
          : '';
      let actCell = '';
      if (!opts.admin) {
        if (replayBtn) actCell = `<td class="col-act"><div class="act">${replayBtn}</div></td>`;
      } else {
        const editBtn =
          song.status === 'QUEUED'
            ? `<button class="btn sm" type="button" data-act="edit" data-id="${id}">Sửa</button>`
            : '';
        const delBtn =
          song.status !== 'PLAYING'
            ? `<button class="btn sm danger" type="button" data-act="delete" data-id="${id}">Xoá</button>`
            : '';
        actCell = `<td class="col-act"><div class="act">${replayBtn}${editBtn}${delBtn}</div></td>`;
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

// Máy chủ phải dùng giọng dự phòng thì nói rõ, không để người gửi tưởng chọn nhầm
export function voiceNotice(song: SongDTO, wantedVoiceId: string): string | null {
  if (!song.voiceId || !wantedVoiceId || song.voiceId === wantedVoiceId) return null;
  return `Giọng bạn chọn đang bận hoặc hết lượt hôm nay, lời nhắn dùng giọng ${song.voiceName ?? 'dự phòng'}`;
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
}): { open: () => void; openWithUrl: (url: string) => void; close: () => void } {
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
  let opener: HTMLElement | null = null;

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
    btn.textContent = '…';
    try {
      const text = textInput.value.trim() || DEFAULT_PREVIEW_TEXT;
      const voice = opts.getVoices().find((v) => v.id === voiceId);
      if (!voice) return;
      const url = await previewTts(text, voice);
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
      btn.textContent = '▶';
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
    opener = document.activeElement as HTMLElement | null;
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
    // Trả focus về nút đã mở hộp thoại, không kéo trang về đầu khi mở từ thanh thu gọn
    (opener?.isConnected ? opener : openBtn).focus({ preventScroll: true });
  };

  // Phát lại từ trang chung: điền sẵn link, người gửi tự nhập tên và lời nhắn mới
  const openWithUrl = (url: string) => {
    open();
    urlInput.value = url;
    urlInput.dispatchEvent(new Event('input'));
    (nameInput.value ? textInput : nameInput).focus();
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

    submitBtn.disabled = true;
    const submitLabel = submitBtn.textContent;
    submitBtn.textContent = podcastText ? 'Đang tạo giọng đọc…' : 'Đang gửi…';
    try {
      const song = await addSong({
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
      toast(voiceNotice(song, selectedVoiceId) ?? 'Đã gửi vào hàng chờ', 'ok');
      opts.onAdded();
    } catch (err) {
      formErrorEl.textContent = err instanceof Error ? err.message : 'Không thể thêm bài.';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = submitLabel;
    }
  };

  return { open, openWithUrl, close };
}

import { currentPosition } from '../../../shared/talkover';
import { cleanTitle } from '../../../shared/title';
import type { ReadStyle, SongDTO, SongStatus, StateDTO, Voice } from '../../../shared/types';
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

function fmtDuration(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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

// Vòng quay trên nút đang chờ. Không đụng `disabled`: trang máy loa đặt lại theo trạng thái phát
export function setBusy(btn: HTMLButtonElement, busy: boolean, label?: string): void {
  btn.classList.toggle('spin', busy);
  btn.setAttribute('aria-busy', String(busy));
  if (busy && label) {
    btn.dataset.label ??= btn.textContent ?? '';
    btn.textContent = label;
  } else if (!busy && btn.dataset.label !== undefined) {
    btn.textContent = btn.dataset.label;
    delete btn.dataset.label;
  }
}

function titleHtml(song: SongDTO): string {
  return esc(cleanTitle(song.title));
}

function senderLine(song: SongDTO): string {
  // Tên bài thường đã có tên ca sĩ, không nhắc lại
  const known = song.channel && song.title.toLowerCase().includes(song.channel.toLowerCase());
  const channel = song.channel && !known ? `${esc(song.channel)} · ` : '';
  return `${channel}<b>${esc(song.requesterName)}</b> gửi`;
}

function isReading(state: StateDTO): boolean {
  return Boolean(state.current?.podcastText) && state.player.phase === 'podcast';
}

const LONG_MESSAGE = 120; // dài hơn thì dùng chữ nhỏ để vừa khung cố định

export function renderNow(el: HTMLElement, state: StateDTO): void {
  el.removeAttribute('aria-busy');
  const song = state.current;
  const playing = song !== null && state.player.mode === 'PLAYING';
  document.body.classList.toggle('on-air', playing);

  if (!song) {
    el.innerHTML = `
      <div class="idle">
        <h2>Chưa phát bài nào</h2>
        <div class="by">Thêm một link YouTube kèm lời nhắn cho cả team.</div>
      </div>
    `;
    return;
  }

  const message = song.podcastText;
  if (message && isReading(state)) {
    el.innerHTML = `
      <div class="display-head"><span>${playing ? 'Đang đọc lời nhắn' : 'Tạm dừng'}</span></div>
      <div class="quote read${message.length > LONG_MESSAGE ? ' long' : ''}"><p title="${esc(message)}">“${esc(message)}”</p></div>
      <div class="by"><b>${esc(song.requesterName)}</b> gửi<span class="line" title="${esc(song.title)}">${titleHtml(song)}</span></div>
    `;
    return;
  }

  el.innerHTML = `
    <div class="display-head"><span>${modeText(state)}</span></div>
    <div>
      <h2 title="${esc(song.title)}">${titleHtml(song)}</h2>
      <div class="by">${senderLine(song)}</div>
    </div>
  `;
}

const EQ_BARS = 60; // màn hẹp ẩn bớt cột trong styles.css

// Nhịp mô phỏng: iframe YouTube không cho đọc âm thanh. Chỉ dựng cột 1 lần để cột không giật mỗi khi có dữ liệu mới
function ensureEq(el: HTMLElement, count: number): HTMLElement {
  const existing = el.querySelector<HTMLElement>('.eq');
  if (existing) return existing;
  const eq = document.createElement('div');
  eq.className = 'eq';
  eq.setAttribute('aria-hidden', 'true');
  for (let k = 0; k < count; k++) {
    const bar = document.createElement('i');
    bar.style.setProperty('--k', String(k));
    bar.style.height = `${45 + ((k * 29) % 55)}%`;
    bar.style.animationDuration = `${(0.7 + ((k * 37) % 11) / 18).toFixed(2)}s`;
    bar.style.animationDelay = `-${(((k * 53) % 17) / 10).toFixed(1)}s`;
    eq.appendChild(bar);
  }
  el.prepend(eq);
  return eq;
}

// Dải sóng trên đài gồm hai lớp cột y hệt nhau: xám cho phần chưa phát, cam cho phần đã phát
function ensureDialEq(el: HTMLElement): HTMLElement {
  const eq = ensureEq(el, EQ_BARS);
  if (!eq.querySelector('.eq-fill')) {
    const fill = document.createElement('div');
    fill.className = 'eq-fill';
    const rest = document.createElement('div');
    rest.className = 'eq-rest';
    fill.append(...[...eq.children].map((bar) => bar.cloneNode()));
    rest.append(...eq.children);
    eq.append(rest, fill);
  }
  return eq;
}

function modeText(state: StateDTO): string {
  if (!state.current) return 'Chưa phát';
  return state.player.mode === 'PLAYING' ? 'Đang phát' : 'Tạm dừng';
}

// Dáng sóng chỉ để trang trí nhưng cố định theo từng bài: cùng một bài thì lần nào cũng ra cùng một dáng. Trả về %
function waveHeights(seed: string, count: number): number[] {
  let hash = 7;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) % 9973;
  const phase = hash / 100;
  return Array.from({ length: count }, (_, k) => {
    const swell = Math.abs(Math.sin(k * 0.09 + phase) * Math.cos(k * 0.23 + phase * 2));
    const noise = ((k * 29 + hash) % 23) / 23;
    return Math.round(24 + 52 * swell + 20 * noise);
  });
}

function drawWave(el: HTMLElement, song: SongDTO | null): void {
  el.classList.toggle('has-song', song !== null);
  const seed = song?.youtubeId ?? '';
  if (!seed || el.dataset.wave === seed) return;
  el.dataset.wave = seed;
  const heights = waveHeights(seed, EQ_BARS);
  el.querySelectorAll<HTMLElement>('.eq i').forEach((bar, k) => {
    bar.style.height = `${heights[k % EQ_BARS]}%`;
  });
}

function ensureDialInfo(el: HTMLElement): HTMLElement {
  let info = el.querySelector<HTMLElement>('.dial-info');
  if (!info) {
    info = document.createElement('div');
    info.className = 'dial-info';
    el.appendChild(info);
  }
  return info;
}

const SKELETON_ROW = `
  <tr class="skel-row" aria-hidden="true">
    <td class="col-num"><div class="skel"></div></td>
    <td class="col-song"><div class="song"><div class="thumb skel"></div><div><div class="skel"></div><div class="skel short"></div></div></div></td>
    <td class="col-msg"><div class="skel"></div></td>
    <td class="col-by"><div class="skel"></div></td>
  </tr>
`;

// Khung chờ cho lần tải đầu tiên, cùng kích thước với nội dung thật để trang không nhảy
export function renderLoading(nowEl: HTMLElement, dialEl: HTMLElement, rowsEl: HTMLElement): void {
  nowEl.setAttribute('aria-busy', 'true');
  nowEl.innerHTML = `
    <div class="display-head"><span>Đang tải…</span></div>
    <div class="skel-title"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>
  `;
  ensureDialEq(dialEl);
  dialEl.classList.add('loading');
  ensureDialInfo(dialEl).innerHTML = '<span class="dial-note">Đang tải…</span>';
  rowsEl.innerHTML = SKELETON_ROW.repeat(3);
}

export function renderLoadError(nowEl: HTMLElement, dialEl: HTMLElement, rowsEl: HTMLElement): void {
  nowEl.removeAttribute('aria-busy');
  nowEl.innerHTML = `
    <div class="idle">
      <h2>Chưa kết nối được máy chủ</h2>
      <div class="by">Trang sẽ tự thử lại sau ít giây.</div>
    </div>
  `;
  dialEl.classList.remove('loading', 'has-song');
  ensureDialInfo(dialEl).innerHTML = '<span class="dial-note">Mất kết nối</span>';
  rowsEl.innerHTML = '<tr class="empty"><td colspan="5">Chưa tải được danh sách.</td></tr>';
}

export function renderNext(el: HTMLElement, state: StateDTO): void {
  const next = state.queue[0];
  el.innerHTML = next ? `<span>Kế tiếp</span> ${titleHtml(next)}` : '';
  el.title = next?.title ?? '';
}

// Cột sóng kiêm thanh thời gian, bên dưới là giờ đã phát và thời gian còn lại
export function renderDial(el: HTMLElement, state: StateDTO): void {
  ensureDialEq(el);
  el.classList.remove('loading');
  drawWave(el, state.current);
  ensureDialInfo(el).innerHTML = `
    <span class="dial-time" data-elapsed></span>
    <span class="dial-left" data-left></span>
  `;
  tickDial(el, state);
}

// Đang kéo trên sóng thì hiện vị trí theo tay thay vì vị trí nhạc
const seeking = new WeakMap<HTMLElement, { songId: string; sec: number }>();
const fills = new WeakMap<HTMLElement, { duration: number; animations: Animation[] }>();
const FILL_DRIFT_MS = 300;

// Mỗi lớp chỉ hiện phần của mình, để cột cam nhún không lộ cột xám phía sau
const WAVE_CLIPS = [
  ['.eq-fill', 'inset(0 100% 0 0)', 'inset(0 0 0 0)'],
  ['.eq-rest', 'inset(0 0 0 0)', 'inset(0 0 0 100%)'],
] as const;

// Trình duyệt tự kéo ranh giới hai lớp chạy đều từ đầu tới cuối bài; ở đây chỉ chỉnh lại khi lệch, tua hoặc dừng
function syncFill(el: HTMLElement, at: number | null, duration: number, running: boolean): void {
  let entry = fills.get(el);
  if (at === null || entry?.duration !== duration) {
    entry?.animations.forEach((animation) => animation.cancel());
    fills.delete(el);
    entry = undefined;
  }
  if (at === null) return;
  if (!entry) {
    const animations = WAVE_CLIPS.map(([layer, from, to]) => {
      const animation = (el.querySelector(layer) as HTMLElement).animate([{ clipPath: from }, { clipPath: to }], {
        duration: duration * 1000,
        fill: 'both',
      });
      animation.pause();
      animation.currentTime = at * 1000;
      return animation;
    });
    entry = { duration, animations };
    fills.set(el, entry);
  }
  const { animations } = entry;
  const drift = Math.abs(Number(animations[0].currentTime ?? 0) - at * 1000);
  const adjust = drift > (running ? FILL_DRIFT_MS : 0);
  for (const animation of animations) {
    if (adjust) animation.currentTime = at * 1000;
    if (!running) animation.pause();
    else if (animation.playState === 'paused') animation.play();
  }
}

function tickDial(el: HTMLElement, state: StateDTO): void {
  const elapsed = el.querySelector<HTMLElement>('[data-elapsed]');
  const left = el.querySelector<HTMLElement>('[data-left]');
  const duration = state.current?.durationSec ?? 0;
  const held = seeking.get(el);
  const dragged = held && held.songId === state.current?.id ? held.sec : null;
  const position = dragged ?? currentPosition(state.player);
  const at = duration > 0 && position !== null ? Math.min(position, duration) : null;

  syncFill(el, at, duration, dragged === null && state.player.mode === 'PLAYING' && at !== duration);
  if (elapsed) elapsed.textContent = at === null ? '' : fmtDuration(at);
  if (left) left.textContent = at === null ? '' : `còn ${fmtDuration(duration - at)}`;
}

const SEEK_STEP_SEC = 5;
const SEEK_KEY_WAIT_MS = 400; // giữ phím mũi tên thì gộp thành một lần tua

interface SeekOptions {
  getState: () => StateDTO | null;
  canSeek: () => boolean;
  onSeek: (sec: number) => void;
}

// Bấm hoặc kéo trên sóng để tua. Trả về hàm cập nhật trạng thái tua được hay không
export function bindSeek(el: HTMLElement, { getState, canSeek, onSeek }: SeekOptions): () => void {
  const eq = ensureDialEq(el);
  eq.removeAttribute('aria-hidden');
  eq.setAttribute('role', 'slider');
  eq.setAttribute('aria-label', 'Tua bài');
  eq.setAttribute('aria-valuemin', '0');
  eq.tabIndex = 0;
  const tip = document.createElement('div');
  tip.className = 'seek-tip';
  const tipText = document.createElement('span');
  tip.appendChild(tipText);
  eq.appendChild(tip);

  let dragging = false;
  let keyTimer: number | undefined;

  const duration = () => (canSeek() ? (getState()?.current?.durationSec ?? 0) : 0);
  const secAt = (e: PointerEvent) => {
    const { left, width } = eq.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - left) / width)) * duration();
  };
  const redraw = () => {
    const state = getState();
    if (state) tickDial(el, state);
    sync();
  };
  const showTip = (sec: number) => {
    tip.style.setProperty('--at', `${(sec / duration()) * 100}%`);
    tipText.textContent = fmtDuration(sec);
    tip.classList.add('show');
  };
  const hideTip = () => tip.classList.remove('show');
  const hold = (sec: number) => {
    const song = getState()?.current;
    if (song) seeking.set(el, { songId: song.id, sec });
    redraw();
  };
  const cancel = () => {
    dragging = false;
    window.clearTimeout(keyTimer);
    keyTimer = undefined;
    seeking.delete(el);
    hideTip();
    redraw();
  };
  const commit = () => {
    const held = seeking.get(el);
    // Đổi bài giữa lúc đang kéo thì bỏ
    if (held && duration() > 0 && held.songId === getState()?.current?.id) onSeek(held.sec);
    cancel();
  };

  function sync(): void {
    const total = duration();
    const state = getState();
    const at = seeking.get(el)?.sec ?? (state ? currentPosition(state.player) : null) ?? 0;
    eq.classList.toggle('seekable', total > 0);
    eq.setAttribute('aria-disabled', String(total === 0));
    eq.setAttribute('aria-valuemax', String(Math.round(total)));
    eq.setAttribute('aria-valuenow', String(Math.round(Math.min(at, total))));
    eq.setAttribute('aria-valuetext', total > 0 ? `${fmtDuration(Math.min(at, total))} / ${fmtDuration(total)}` : 'Chưa tua được');
    if (total === 0) hideTip();
  }

  eq.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || duration() === 0) return;
    window.clearTimeout(keyTimer);
    dragging = true;
    eq.setPointerCapture(e.pointerId);
    hold(secAt(e));
    showTip(secAt(e));
  });
  eq.addEventListener('pointermove', (e) => {
    if (duration() === 0) return;
    if (dragging) hold(secAt(e));
    if (dragging || e.pointerType === 'mouse') showTip(secAt(e));
  });
  eq.addEventListener('pointerup', () => {
    if (dragging) commit();
  });
  eq.addEventListener('pointercancel', cancel);
  eq.addEventListener('pointerleave', () => {
    if (!dragging) hideTip();
  });
  eq.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && seeking.has(el)) {
      cancel();
      return;
    }
    const total = duration();
    const state = getState();
    if (total === 0 || !state || dragging) return;
    const at = seeking.get(el)?.sec ?? currentPosition(state.player) ?? 0;
    const target = {
      ArrowLeft: at - SEEK_STEP_SEC,
      ArrowRight: at + SEEK_STEP_SEC,
      Home: 0,
      End: total,
    }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    const sec = Math.max(0, Math.min(total, target));
    hold(sec);
    showTip(sec);
    window.clearTimeout(keyTimer);
    keyTimer = window.setTimeout(commit, SEEK_KEY_WAIT_MS);
  });
  sync();
  return sync;
}

// Gọi mỗi giây: chỉ đổi chữ và class, không dựng lại DOM
export function tickClock(dialEl: HTMLElement, state: StateDTO): void {
  if (state.current && state.player.mode === 'PLAYING') tickDial(dialEl, state);
}

const ART_FADE_MS = 300;

const artUrl = (youtubeId: string) => `https://i.ytimg.com/vi/${encodeURIComponent(youtubeId)}/hqdefault.jpg`;

let preloaded: HTMLImageElement | null = null; // giữ tham chiếu để trình duyệt không bỏ ảnh khỏi bộ nhớ

// Tải sẵn ảnh bài kế tiếp, để lúc chuyển bài ảnh hiện cùng lúc với tên bài
export function preloadArt(song: SongDTO | undefined): void {
  if (!song) return;
  const url = artUrl(song.youtubeId);
  if (preloaded?.src === url) return;
  preloaded = new Image();
  preloaded.src = url;
}

export function clearArt(el: HTMLElement): void {
  el.dataset.video = '';
  el.classList.remove('art-loading');
  el.replaceChildren();
}

// Ảnh bài đang phát; không có bài thì để trống (mặt loa là lưới chấm).
// Ảnh có sẵn thì mờ dần sang, chưa có thì bỏ ngay ảnh cũ và hiện dải sáng: không bao giờ để ảnh bài cũ cạnh tên bài mới
export function renderArt(el: HTMLElement, song: SongDTO | null): void {
  const videoId = song?.youtubeId ?? '';
  if ((el.dataset.video ?? '') === videoId) return;
  if (!videoId) {
    clearArt(el);
    return;
  }
  el.dataset.video = videoId;

  const url = artUrl(videoId);
  const image = new Image();
  image.onload = () => {
    if (el.dataset.video !== videoId) return; // đã sang bài khác trong lúc tải
    el.classList.remove('art-loading');
    const layer = document.createElement('div');
    layer.className = 'art-layer';
    layer.style.backgroundImage = `url("${url}")`;
    el.appendChild(layer);
    const removeOld = () => {
      while (layer.previousElementSibling) layer.previousElementSibling.remove();
    };
    if (prefersReducedMotion()) removeOld();
    else layer.animate({ opacity: [0, 1] }, ART_FADE_MS).onfinish = removeOld;
  };
  image.onerror = () => {
    if (el.dataset.video !== videoId) return;
    el.classList.remove('art-loading');
    el.replaceChildren();
  };
  image.src = url;
  el.classList.toggle('art-loading', !image.complete);
  if (!image.complete) el.replaceChildren();
}

// Thanh thu gọn ghim trên cùng khi đã cuộn qua radio. Trình phát YouTube không bị di chuyển nên nhạc không ngắt
export function bindMini(isUnlocked: () => boolean = () => true): (state: StateDTO) => void {
  const mini = document.getElementById('mini') as HTMLElement;
  const tabs = document.querySelector('.tabs') as HTMLElement;
  const radioTop = document.querySelector('.radio-top') as HTMLElement;
  const art = document.getElementById('miniArt') as HTMLElement;
  const songEl = document.getElementById('miniSong') as HTMLElement;
  const playBtn = document.getElementById('miniPlay') as HTMLButtonElement | null;
  ensureEq(document.getElementById('miniEq') as HTMLElement, 16);

  // Mốc là phần ảnh + tên bài
  new IntersectionObserver(
    ([entry]) => mini.classList.toggle('show', !entry.isIntersecting && entry.boundingClientRect.bottom < 80),
    { rootMargin: '-64px 0px 0px 0px' },
  ).observe(radioTop);

  // Hàng tab dính dưới thanh thu gọn: dính rồi thì mới hiện đường kẻ
  new IntersectionObserver(
    ([entry]) => tabs.classList.toggle('stuck', entry.intersectionRatio < 1 && entry.boundingClientRect.top < 100),
    { rootMargin: '-65px 0px 0px 0px', threshold: 1 },
  ).observe(tabs);

  songEl.onclick = () => window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });

  // Nút trên thanh chỉ bấm hộ nút gốc, để logic phát nhạc nằm một chỗ
  mini.addEventListener('click', (e) => {
    const id = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-proxy]')?.dataset.proxy;
    if (id) document.getElementById(id)?.click();
  });

  return (state) => {
    const song = state.current;
    renderArt(art, song);
    songEl.innerHTML = song
      ? `<b>${titleHtml(song)}</b><span>${modeText(state)} · ${esc(song.requesterName)} gửi</span>`
      : '<b>Chưa phát bài nào</b>';
    if (playBtn) {
      const playing = isUnlocked() && state.player.mode === 'PLAYING';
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
  opts: { admin: boolean; tab: 'queue' | 'played'; enter?: boolean },
): void {
  tbody.classList.toggle('enter', Boolean(opts.enter));
  if (songs.length === 0) {
    const msg =
      opts.tab === 'queue' ? 'Hàng chờ đang trống. Bấm Thêm bài để mở đầu.' : 'Hôm nay chưa phát bài nào.';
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
        <tr data-id="${id}" style="--i:${Math.min(idx, 8)};--row:song-${id}"${canDrag ? ' draggable="true"' : ''}>
          <td class="col-num">${String(idx + 1).padStart(2, '0')}</td>
          <td class="col-song">
            <div class="song">
              <div class="thumb"${thumbStyle}></div>
              <div><b title="${esc(song.title)}">${titleHtml(song)}</b><span>${esc(song.channel ?? '')}</span>${renderStatusBadge(song.status, song.errorReason)}</div>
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

const READ_STYLES: { id: ReadStyle; name: string }[] = [
  { id: 'vui', name: 'Vui' },
  { id: 'am', name: 'Ấm áp' },
  { id: 'tin', name: 'Bản tin' },
];

export interface ReadingOptions {
  voiceId: string;
  readStyle: ReadStyle;
}

// Phần chọn kiểu đọc + giọng đọc, dùng chung cho form gửi bài và form sửa bài. Chỉ hiện khi đã có lời nhắn
export function bindReadingOptions(
  root: HTMLElement,
  textInput: HTMLTextAreaElement,
  getVoices: () => Voice[],
): { reset: (initial?: { voiceId: string | null; readStyle: ReadStyle | null }) => void; value: () => ReadingOptions; stopPreview: () => void } {
  root.innerHTML = `
    <div class="reading-in">
      <fieldset class="field" data-styles>
        <legend class="field-label">Kiểu đọc</legend>
        <div class="chips">
          ${READ_STYLES.map((s) => `<label><input type="radio" name="${root.id}-style" value="${s.id}" /><span>${s.name}</span></label>`).join('')}
        </div>
      </fieldset>
      <div class="field">
        <div class="field-row"><div class="field-label">Giọng đọc</div><span data-hint></span></div>
        <div class="voices"></div>
        <button class="more" type="button" data-more></button>
      </div>
    </div>
  `;
  const stylesEl = root.querySelector('[data-styles]') as HTMLElement;
  const voicesEl = root.querySelector('.voices') as HTMLElement;
  const hintEl = root.querySelector('[data-hint]') as HTMLElement;
  const moreBtn = root.querySelector('[data-more]') as HTMLButtonElement;

  let voiceId = '';
  let showAll = false;
  let audio: HTMLAudioElement | null = null;
  let audioUrl = '';
  let playingId = '';

  const playButtons = () => voicesEl.querySelectorAll<HTMLButtonElement>('[data-play]');

  const stopPreview = () => {
    audio?.pause();
    audio = null;
    playingId = '';
    if (audioUrl.startsWith('blob:')) URL.revokeObjectURL(audioUrl);
    audioUrl = '';
    playButtons().forEach((btn) => {
      setBusy(btn, false);
      btn.textContent = '▶';
    });
  };

  const preview = async (voice: Voice, btn: HTMLButtonElement) => {
    const wasPlaying = playingId === voice.id;
    stopPreview();
    if (wasPlaying) return;
    playingId = voice.id;
    btn.textContent = '';
    setBusy(btn, true);
    try {
      const url = await previewTts(textInput.value.trim() || DEFAULT_PREVIEW_TEXT, voice);
      if (playingId !== voice.id) {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
        return; // đã bấm giọng khác hoặc đóng form trong lúc chờ
      }
      audioUrl = url;
      audio = new Audio(url);
      audio.onended = stopPreview;
      await audio.play();
      if (playingId !== voice.id) return;
      setBusy(btn, false);
      btn.textContent = '■';
    } catch (err) {
      if (playingId !== voice.id) return;
      stopPreview();
      toast(err instanceof Error ? err.message : 'Không phát được giọng đọc', 'err');
    }
  };

  const markSelected = () => {
    const selected = getVoices().find((v) => v.id === voiceId);
    voicesEl.querySelectorAll<HTMLElement>('.voice-opt').forEach((opt) => {
      const on = opt.dataset.id === voiceId;
      opt.classList.toggle('on', on);
      opt.querySelector('.voice-pick')?.setAttribute('aria-pressed', String(on));
    });
    // Giọng cơ bản (không có mẫu thu sẵn) không nhận kiểu đọc
    stylesEl.hidden = !selected?.sampleUrl;
  };

  const renderVoices = () => {
    const voices = getVoices();
    const featured = voices.filter((v) => v.featured);
    const canCollapse = featured.length > 0 && featured.length < voices.length;
    const shown = canCollapse && !showAll ? featured : voices;
    voicesEl.innerHTML = shown
      .map(
        (v) => `
        <div class="voice-opt" data-id="${esc(v.id)}">
          <button type="button" class="voice-pick"><b>${esc(v.name)}</b><span>${esc(v.desc)}</span></button>
          <button type="button" class="play-mini" data-play="${esc(v.id)}" aria-label="Nghe thử ${esc(v.name)}">▶</button>
        </div>
      `,
      )
      .join('');
    hintEl.textContent = voices.some((v) => v.sampleUrl) ? 'Bấm ▶ nghe giọng mẫu' : 'Bấm ▶ nghe thử';
    moreBtn.hidden = !canCollapse || showAll;
    moreBtn.textContent = `Xem thêm ${voices.length - featured.length} giọng`;
    markSelected();
  };

  const syncOpen = () => {
    // Form mở trước khi danh sách giọng tải xong thì dựng bù ở đây
    if (!voicesEl.childElementCount && getVoices().length > 0) {
      voiceId ||= getVoices()[0].id;
      renderVoices();
    }
    const open = textInput.value.trim() !== '' && getVoices().length > 0;
    root.classList.toggle('open', open);
    root.inert = !open;
    if (!open) stopPreview();
  };

  voicesEl.onclick = (e) => {
    const target = e.target as HTMLElement;
    const id = target.closest<HTMLElement>('.voice-opt')?.dataset.id;
    const voice = getVoices().find((v) => v.id === id);
    if (!voice) return;
    const playBtn = target.closest<HTMLButtonElement>('[data-play]');
    if (playBtn) {
      void preview(voice, playBtn);
      return;
    }
    voiceId = voice.id;
    markSelected();
  };

  moreBtn.onclick = () => {
    stopPreview();
    showAll = true;
    renderVoices();
    voicesEl.querySelectorAll<HTMLElement>('.voice-pick')[getVoices().filter((v) => v.featured).length]?.focus();
  };

  textInput.addEventListener('input', syncOpen);

  return {
    reset: (initial) => {
      stopPreview();
      const voices = getVoices();
      const wanted = initial ? initial.voiceId : voiceId;
      const selected = voices.find((v) => v.id === wanted) ?? voices[0];
      voiceId = selected?.id ?? '';
      showAll = Boolean(selected && !selected.featured);
      const checked = root.querySelector<HTMLInputElement>('input:checked')?.value;
      const style = (initial ? initial.readStyle : checked) ?? READ_STYLES[0].id;
      root.querySelectorAll<HTMLInputElement>('input[type="radio"]').forEach((input) => {
        input.checked = input.value === style;
      });
      renderVoices();
      syncOpen();
    },
    value: () => ({
      voiceId,
      readStyle: (root.querySelector<HTMLInputElement>('input:checked')?.value ?? READ_STYLES[0].id) as ReadStyle,
    }),
    stopPreview,
  };
}

let dialogOpener: HTMLElement | null = null;

// Mở hộp thoại: khoá cuộn và khoá phần nền, để phím Tab không đi ra sau hộp thoại
export function openDialog(modal: HTMLElement): void {
  dialogOpener = document.activeElement as HTMLElement | null;
  document.documentElement.classList.add('modal-open');
  document.querySelectorAll<HTMLElement>('.wrap').forEach((el) => {
    el.inert = true;
  });
  modal.classList.add('show');
}

export function closeDialog(modal: HTMLElement): void {
  if (!modal.classList.contains('show')) return;
  modal.classList.remove('show');
  document.documentElement.classList.remove('modal-open');
  document.querySelectorAll<HTMLElement>('.wrap').forEach((el) => {
    el.inert = false;
  });
  // Trả focus về nút đã mở hộp thoại, không kéo trang về đầu khi mở từ thanh thu gọn
  const opener = dialogOpener?.isConnected ? dialogOpener : document.getElementById('openAdd');
  opener?.focus({ preventScroll: true });
}

// Đóng bằng nút Huỷ, phím Esc hoặc bấm ra ngoài
export function bindDialogClose(modal: HTMLElement, closeBtn: HTMLElement, close: () => void): void {
  closeBtn.addEventListener('click', close);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('show')) close();
  });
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
  const ytPreviewEl = document.getElementById('yt-preview') as HTMLElement;
  const formErrorEl = document.getElementById('form-error') as HTMLElement;
  const submitBtn = document.getElementById('submitAdd') as HTMLButtonElement;

  let previewTimer: number | undefined;
  let previewSeq = 0;
  const reading = bindReadingOptions(
    document.getElementById('f-reading') as HTMLElement,
    textInput,
    opts.getVoices,
  );

  const showPreview = (
    title = 'Chưa chọn bài',
    note = 'Tên bài và ảnh sẽ hiện ở đây',
    tone: '' | 'ok' | 'err' = '',
    thumbnailUrl: string | null = null,
  ) => {
    const thumbStyle = thumbnailUrl ? ` style="background-image:url('${esc(thumbnailUrl)}')"` : '';
    ytPreviewEl.innerHTML = `
      <div class="preview-yt">
        <div class="thumb"${thumbStyle}></div>
        <div><b>${esc(title)}</b><div class="note ${tone}">${esc(note)}</div></div>
      </div>
    `;
  };
  showPreview();

  const open = () => {
    const savedName = localStorage.getItem(NAME_STORAGE_KEY);
    if (savedName && !nameInput.value) {
      nameInput.value = savedName;
    }
    formErrorEl.textContent = '';
    countEl.textContent = `${textInput.value.length}/300`;
    reading.reset();
    openDialog(modal);
    urlInput.focus();
  };

  const close = () => {
    reading.stopPreview();
    closeDialog(modal);
  };

  // Phát lại từ trang chung: điền sẵn link, người gửi tự nhập tên và lời nhắn mới
  const openWithUrl = (url: string) => {
    open();
    urlInput.value = url;
    urlInput.dispatchEvent(new Event('input'));
    (nameInput.value ? textInput : nameInput).focus();
  };

  openBtn.onclick = open;
  bindDialogClose(modal, closeBtn, close);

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
      showPreview();
      return;
    }
    const seq = ++previewSeq;
    if (!ytPreviewEl.querySelector('.thumb.skel')) {
      ytPreviewEl.innerHTML = `
        <div class="preview-yt">
          <div class="thumb skel"></div>
          <div><div class="skel"></div><div class="note">Đang tìm bài…</div></div>
        </div>
      `;
    }
    previewTimer = window.setTimeout(async () => {
      try {
        const info = await previewYoutube(raw);
        if (seq !== previewSeq) return;
        showPreview(cleanTitle(info.title), 'Đã nhận ra bài này', 'ok', info.thumbnailUrl);
      } catch (err) {
        if (seq !== previewSeq) return;
        showPreview('Chưa nhận ra bài', err instanceof Error ? err.message : 'Link YouTube không hợp lệ', 'err');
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

    const { voiceId, readStyle } = reading.value();
    submitBtn.disabled = true;
    setBusy(submitBtn, true, podcastText ? 'Đang tạo giọng đọc…' : 'Đang thêm…');
    try {
      const song = await addSong({
        url,
        requesterName,
        ...(podcastText ? { podcastText, readStyle, voiceId: voiceId || undefined } : {}),
      });
      localStorage.setItem(NAME_STORAGE_KEY, requesterName);
      urlInput.value = '';
      textInput.value = '';
      countEl.textContent = '0/300';
      showPreview();
      close();
      toast(voiceNotice(song, voiceId) ?? 'Đã thêm vào hàng chờ', 'ok');
      opts.onAdded();
    } catch (err) {
      formErrorEl.textContent = err instanceof Error ? err.message : 'Không thể thêm bài.';
    } finally {
      submitBtn.disabled = false;
      setBusy(submitBtn, false);
    }
  };

  return { open, openWithUrl, close };
}

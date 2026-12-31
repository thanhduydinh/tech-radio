import type { PlayerMode, SongDTO, StateDTO, Voice } from '../../../shared/types';
import { pollDelayMs } from '../../../shared/poll';
import {
  adminLogin,
  deleteSong,
  getState,
  getVoices,
  playerNext,
  playerPause,
  playerProgress,
  playerStart,
  reorder,
  replaySong,
  updateSong,
} from '../shared/api';
import {
  bindAddSongModal,
  bindDialogClose,
  bindMini,
  bindReadingOptions,
  bindSeek,
  closeDialog,
  openDialog,
  clearArt,
  preloadArt,
  renderArt,
  renderDial,
  renderLoadError,
  renderNext,
  renderLoading,
  renderNow,
  renderRows,
  setBusy,
  tickClock,
  toast,
  voiceNotice,
} from '../shared/ui';
import { RadioPlayer } from './player';

const TOKEN_KEY = 'techRadioToken';

const loginView = document.getElementById('login') as HTMLElement;
const adminApp = document.getElementById('adminApp') as HTMLElement;
const pwInput = document.getElementById('pw') as HTMLInputElement;
const loginError = document.getElementById('loginError') as HTMLElement;
const loginBtn = document.getElementById('loginBtn') as HTMLButtonElement;

const nowEl = document.getElementById('now') as HTMLElement;
const dialEl = document.getElementById('dial') as HTMLElement;
const nextEl = document.getElementById('next') as HTMLElement;
const btnStart = document.getElementById('btnStart') as HTMLButtonElement;
const btnPause = document.getElementById('btnPause') as HTMLButtonElement;
const btnSkip = document.getElementById('btnSkip') as HTMLButtonElement;
const podVolInput = document.getElementById('podVol') as HTMLInputElement;
const songVolInput = document.getElementById('songVol') as HTMLInputElement;
const playerStatusEl = document.getElementById('playerStatus') as HTMLElement;
const coverEl = document.getElementById('ytCover') as HTMLElement;
const podcastAudio = document.getElementById('podcast') as HTMLAudioElement;

const tabQueueBtn = document.getElementById('tab-queue') as HTMLButtonElement;
const tabPlayedBtn = document.getElementById('tab-played') as HTMLButtonElement;
const rowsEl = document.getElementById('rows') as HTMLElement;

const editModal = document.getElementById('editModal') as HTMLElement;
const editNameInput = document.getElementById('e-name') as HTMLInputElement;
const editTextInput = document.getElementById('e-text') as HTMLTextAreaElement;
const editCountEl = document.getElementById('e-count') as HTMLElement;
const editVocalInput = document.getElementById('e-vocal') as HTMLInputElement;
const editErrorEl = document.getElementById('edit-error') as HTMLElement;
const closeEditBtn = document.getElementById('closeEdit') as HTMLButtonElement;
const saveEditBtn = document.getElementById('saveEdit') as HTMLButtonElement;

const renderMini = bindMini(() => unlocked);

let voices: Voice[] = [];
let currentState: StateDTO | null = null;
let activeTab: 'queue' | 'played' = 'queue';
let unlocked = false;
let lastMode: PlayerMode = 'STOPPED';
let pollTimer: number | undefined;
let clockTimer: number | undefined;
let draggingId: string | null = null;

let editingSongId: string | null = null;

const editReading = bindReadingOptions(
  document.getElementById('e-reading') as HTMLElement,
  editTextInput,
  () => voices,
);

// Chỉ nhắc việc cần làm; đang phát / đang đọc / tạm dừng đã hiện trên màn hình đài
function updatePlayerStatus(state: StateDTO): void {
  const { mode } = state.player;
  if (!unlocked) {
    playerStatusEl.textContent = mode === 'PLAYING' ? 'Bấm nút phát để mở loa' : '';
    return;
  }
  playerStatusEl.textContent =
    !state.current || mode === 'STOPPED' ? 'Hết bài — thêm bài là phát tiếp' : '';
}

const COVER_TIMEOUT_MS = 8000;
let coverTimer: number | undefined;

// Khung YouTube còn giữ hình bài cũ tới khi video mới chạy (lời nhắn dài thì cả chục giây) ⇒ che bằng ảnh bài mới
function coverWith(song: SongDTO | undefined): void {
  window.clearTimeout(coverTimer);
  if (!song) return;
  if (!coverEl.classList.contains('show')) clearArt(coverEl);
  renderArt(coverEl, song);
  coverEl.classList.add('show');
}

function uncover(): void {
  window.clearTimeout(coverTimer);
  coverEl.classList.remove('show');
}

function playSong(song: SongDTO): void {
  coverWith(song);
  player.play(song);
}

function stopPlayer(): void {
  uncover();
  player.stop();
}

const player = new RadioPlayer(
  podcastAudio,
  async (currentSongId, result, errorReason) => {
    coverWith(currentState?.queue[0]);
    try {
      const state = await playerNext({ currentSongId, result, errorReason });
      if (state.current && state.player.mode === 'PLAYING') {
        playSong(state.current);
      } else {
        stopPlayer();
      }
      applyState(state, true);
      if (!state.current) {
        playerStatusEl.textContent = 'Hết bài — thêm bài là phát tiếp';
      }
    } catch (err) {
      uncover();
      handleAdminError(err);
    }
  },
  () => {
    // Trình duyệt chặn tự phát hoặc mạng quá chậm ⇒ để lộ trình phát cho người trực bấm
    window.clearTimeout(coverTimer);
    coverTimer = window.setTimeout(uncover, COVER_TIMEOUT_MS);
  },
  uncover,
  ({ songId, ...progress }) => {
    // Chỉ để trang chung hiện đúng đồng hồ ⇒ báo lỗi cũng không được làm gián đoạn nhạc
    playerProgress({ currentSongId: songId, ...progress })
      .then(() => refresh())
      .catch(() => {});
  },
);

const syncSeek = bindSeek(dialEl, {
  getState: () => currentState,
  canSeek: () => unlocked && player.canSeek(),
  onSeek: (sec) => {
    const positionSec = player.seek(sec);
    if (positionSec === null || !currentState) return;
    // Hiện ngay vị trí mới, không chờ server trả lời
    currentState = {
      ...currentState,
      player: { ...currentState.player, positionSec, positionAt: new Date().toISOString() },
    };
  },
});

podVolInput.value = String(player.getPodcastVolume());
podVolInput.addEventListener('input', () => {
  player.setPodcastVolume(Number(podVolInput.value));
});

songVolInput.value = String(player.getSongVolume());
songVolInput.addEventListener('input', () => {
  player.setSongVolume(Number(songVolInput.value));
});

function showLoginView(message = ''): void {
  stopPolling();
  unlocked = false;
  lastMode = 'STOPPED';
  stopPlayer();
  loginError.textContent = message;
  loginView.style.display = '';
  adminApp.style.display = 'none';
}

function handleAdminError(err: unknown): boolean {
  if (!localStorage.getItem(TOKEN_KEY)) {
    showLoginView('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
    return true;
  }
  const msg = err instanceof Error ? err.message : 'Có lỗi xảy ra';
  toast(msg, 'err');
  return false;
}

function renderList(state: StateDTO, enter = false): void {
  tabQueueBtn.textContent = `Sắp lên sóng (${state.queue.length})`;
  tabPlayedBtn.textContent = `Lịch sử phát (${state.played.length})`;
  tabQueueBtn.classList.toggle('on', activeTab === 'queue');
  tabPlayedBtn.classList.toggle('on', activeTab === 'played');

  if (draggingId) return;
  const list = activeTab === 'queue' ? state.queue : state.played;
  renderRows(rowsEl, list, { admin: true, tab: activeTab, enter });
}

// Hai nút phát / tạm dừng thay chỗ nhau ⇒ người dùng bàn phím không bị mất vị trí
function keepFocus(btn: HTMLButtonElement): () => void {
  if (!btn.matches(':focus-visible')) return () => {};
  return () => (btnPause.hidden ? btnStart : btnPause).focus();
}

function applyState(state: StateDTO, skipPlayerSync = false): void {
  const prevMode = lastMode;
  const isFirst = currentState === null;
  currentState = state;
  lastMode = state.player.mode;

  if (!skipPlayerSync && unlocked) {
    if (state.player.mode === 'PLAYING' && state.current) {
      if (state.current.id !== player.getCurrentId()) {
        playSong(state.current);
      } else if (prevMode === 'PAUSED') {
        player.resume();
      }
    } else if (
      state.player.mode === 'PAUSED' &&
      state.current &&
      state.current.id === player.getCurrentId()
    ) {
      if (prevMode !== 'PAUSED') {
        player.pause();
      }
    } else if (player.getCurrentId() !== null) {
      stopPlayer();
    }
  }

  renderNow(nowEl, state);
  renderDial(dialEl, state);
  renderNext(nextEl, state);
  renderMini(state);
  preloadArt(state.queue[0]);
  renderList(state, isFirst);
  updatePlayerStatus(state);
  syncSeek();

  const canPause = unlocked && state.player.mode === 'PLAYING';
  btnStart.hidden = canPause;
  btnPause.hidden = !canPause;
  btnPause.disabled = !canPause;
  btnSkip.disabled = !state.current;
}

async function refresh(force = false): Promise<void> {
  try {
    const state = await getState();
    // Câu trả lời cũ về muộn hơn bản đang có thì bỏ, không thì loa phát lại bài vừa hết
    if (currentState && state.version < currentState.version) return;
    if (!force && currentState && state.version === currentState.version) {
      return;
    }
    applyState(state);
  } catch {
    // Đang chạy mà lỡ một lần hỏi thì bỏ qua, chỉ báo khi chưa tải được lần nào
    if (!currentState) renderLoadError(nowEl, dialEl, rowsEl);
  }
}

function schedulePoll(): void {
  if (pollTimer !== undefined) {
    window.clearTimeout(pollTimer);
  }
  // Máy loa vẫn phải hỏi server cả khi tab bị che, để tự phát bài vừa được gửi
  pollTimer = window.setTimeout(async () => {
    await refresh();
    if (localStorage.getItem(TOKEN_KEY)) {
      schedulePoll();
    }
  }, pollDelayMs(currentState));
}

function startPolling(): void {
  stopPolling();
  schedulePoll();
  clockTimer = window.setInterval(() => {
    if (currentState) tickClock(dialEl, currentState);
    syncSeek();
  }, 1000);
}

function stopPolling(): void {
  if (pollTimer !== undefined) {
    window.clearTimeout(pollTimer);
    pollTimer = undefined;
  }
  if (clockTimer !== undefined) {
    window.clearInterval(clockTimer);
    clockTimer = undefined;
  }
}

async function enterAdminApp(): Promise<void> {
  loginView.style.display = 'none';
  adminApp.style.display = '';
  startPolling();
  if (!currentState) renderLoading(nowEl, dialEl, rowsEl);

  const loadVoices = getVoices()
    .catch(() => [])
    .then((list) => {
      voices = list;
    });
  await Promise.all([loadVoices, refresh(true)]);
}

async function submitLogin(): Promise<void> {
  loginError.textContent = '';
  const password = pwInput.value;
  if (!password) {
    loginError.textContent = 'Vui lòng nhập mật khẩu.';
    return;
  }
  loginBtn.disabled = true;
  setBusy(loginBtn, true, 'Đang đăng nhập…');
  try {
    const { token } = await adminLogin(password);
    localStorage.setItem(TOKEN_KEY, token);
    pwInput.value = '';
    await enterAdminApp();
  } catch (err) {
    loginError.textContent = err instanceof Error ? err.message : 'Đăng nhập thất bại';
  } finally {
    loginBtn.disabled = false;
    setBusy(loginBtn, false);
  }
}

loginBtn.addEventListener('click', () => {
  void submitLogin();
});
pwInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    void submitLogin();
  }
});

btnStart.addEventListener('click', async () => {
  unlocked = true;
  player.unlock();
  const refocus = keepFocus(btnStart);
  btnStart.disabled = true;
  setBusy(btnStart, true);
  try {
    const prevMode = lastMode;
    const state = await playerStart();
    if (state.current) {
      if (player.getCurrentId() === state.current.id && prevMode === 'PAUSED') {
        player.resume();
      } else {
        playSong(state.current);
      }
    } else {
      stopPlayer();
    }
    applyState(state, true);
  } catch (err) {
    handleAdminError(err);
  } finally {
    btnStart.disabled = false;
    setBusy(btnStart, false);
    refocus();
  }
});

btnPause.addEventListener('click', async () => {
  const refocus = keepFocus(btnPause);
  player.pause();
  btnPause.disabled = true;
  setBusy(btnPause, true);
  try {
    const state = await playerPause();
    applyState(state, true);
  } catch (err) {
    btnPause.disabled = false;
    handleAdminError(err);
  } finally {
    setBusy(btnPause, false);
    refocus();
  }
});

btnSkip.addEventListener('click', async () => {
  const current = currentState?.current;
  if (!current) return;
  btnSkip.disabled = true;
  if (unlocked && lastMode === 'PLAYING') coverWith(currentState?.queue[0]);
  setBusy(btnSkip, true);
  try {
    const state = await playerNext({ currentSongId: current.id, result: 'SKIPPED' });
    if (unlocked && state.player.mode === 'PLAYING' && state.current) {
      playSong(state.current);
    } else {
      stopPlayer();
    }
    applyState(state, true);
  } catch (err) {
    btnSkip.disabled = false;
    uncover();
    handleAdminError(err);
  } finally {
    setBusy(btnSkip, false);
  }
});

tabQueueBtn.addEventListener('click', () => {
  activeTab = 'queue';
  if (currentState) renderList(currentState, true);
});

tabPlayedBtn.addEventListener('click', () => {
  activeTab = 'played';
  if (currentState) renderList(currentState, true);
});

document.addEventListener('visibilitychange', () => {
  if (!localStorage.getItem(TOKEN_KEY)) return;
  if (document.visibilityState === 'visible') {
    void refresh(true);
  }
  schedulePoll();
});

// Drag & Drop reorder for QUEUED rows
function clearDropTargets(): void {
  rowsEl.querySelectorAll('tr.drop-target').forEach((tr) => tr.classList.remove('drop-target'));
}

rowsEl.addEventListener('dragstart', (e) => {
  const tr = (e.target as HTMLElement | null)?.closest<HTMLTableRowElement>('tr[draggable="true"]');
  if (!tr?.dataset.id) return;
  draggingId = tr.dataset.id;
  tr.classList.add('dragging');
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', draggingId);
  }
});

rowsEl.addEventListener('dragover', (e) => {
  if (!draggingId) return;
  const tr = (e.target as HTMLElement | null)?.closest<HTMLTableRowElement>('tr[draggable="true"]');
  if (!tr || !tr.dataset.id || tr.dataset.id === draggingId) return;
  e.preventDefault();
  clearDropTargets();
  tr.classList.add('drop-target');
});

rowsEl.addEventListener('dragleave', (e) => {
  const tr = (e.target as HTMLElement | null)?.closest<HTMLTableRowElement>('tr[draggable="true"]');
  tr?.classList.remove('drop-target');
});

rowsEl.addEventListener('drop', async (e) => {
  if (!draggingId || !currentState) return;
  const targetTr = (e.target as HTMLElement | null)?.closest<HTMLTableRowElement>(
    'tr[draggable="true"]',
  );
  if (!targetTr?.dataset.id || targetTr.dataset.id === draggingId) return;
  e.preventDefault();

  const fromId = draggingId;
  const toId = targetTr.dataset.id;
  draggingId = null;
  clearDropTargets();

  const queuedIds = currentState.queue.filter((s) => s.status === 'QUEUED').map((s) => s.id);
  const fromIdx = queuedIds.indexOf(fromId);
  const toIdx = queuedIds.indexOf(toId);
  if (fromIdx === -1 || toIdx === -1) return;

  const nextIds = [...queuedIds];
  nextIds.splice(fromIdx, 1);
  nextIds.splice(toIdx, 0, fromId);

  try {
    const state = await reorder(nextIds);
    applyState(state);
  } catch (err) {
    if (!handleAdminError(err)) {
      await refresh(true);
    }
  }
});

rowsEl.addEventListener('dragend', () => {
  draggingId = null;
  rowsEl.querySelectorAll('tr.dragging').forEach((tr) => tr.classList.remove('dragging'));
  clearDropTargets();
});

// Edit & Delete actions
function openEditModal(song: SongDTO): void {
  editingSongId = song.id;
  editNameInput.value = song.requesterName;
  editTextInput.value = song.podcastText ?? '';
  editCountEl.textContent = `${editTextInput.value.length}/300`;
  editVocalInput.value = song.vocalStartSec === null ? '' : String(song.vocalStartSec);
  editErrorEl.textContent = '';
  editReading.reset(song);
  openDialog(editModal);
  editTextInput.focus();
}

function closeEditModal(): void {
  editReading.stopPreview();
  editingSongId = null;
  closeDialog(editModal);
}

editTextInput.addEventListener('input', () => {
  editCountEl.textContent = `${editTextInput.value.length}/300`;
});
bindDialogClose(editModal, closeEditBtn, closeEditModal);

saveEditBtn.addEventListener('click', async () => {
  if (!editingSongId) return;
  editErrorEl.textContent = '';
  const requesterName = editNameInput.value.trim();
  const podcastText = editTextInput.value.trim();

  const { voiceId, readStyle } = editReading.value();
  const vocalStartSec = editVocalInput.value.trim() === '' ? null : Number(editVocalInput.value);
  if (!editVocalInput.checkValidity()) {
    editErrorEl.textContent = 'Giây bắt đầu hát là số từ 0 đến 120.';
    return;
  }
  const previous = currentState?.queue.find((song) => song.id === editingSongId);

  saveEditBtn.disabled = true;
  setBusy(saveEditBtn, true, podcastText ? 'Đang tạo giọng đọc…' : 'Đang lưu…');
  try {
    const song = await updateSong(editingSongId, {
      requesterName,
      podcastText: podcastText || null,
      ...(podcastText && voiceId ? { voiceId, readStyle } : {}),
      // Không đổi thì không gửi, để server còn tự tra mốc khi vừa thêm lời nhắn
      ...(vocalStartSec !== (previous?.vocalStartSec ?? null) ? { vocalStartSec } : {}),
    });
    closeEditModal();
    await refresh(true);
    toast((podcastText && voiceNotice(song, voiceId)) || 'Đã cập nhật', 'ok');
  } catch (err) {
    if (!handleAdminError(err)) {
      editErrorEl.textContent = err instanceof Error ? err.message : 'Không thể cập nhật bài.';
    } else {
      closeEditModal();
    }
  } finally {
    saveEditBtn.disabled = false;
    setBusy(saveEditBtn, false);
  }
});

rowsEl.addEventListener('click', async (e) => {
  const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  const id = btn.dataset.id;
  if (!act || !id) return;

  if (act === 'edit') {
    const song = currentState?.queue.find((s) => s.id === id);
    if (song) openEditModal(song);
    return;
  }

  if (act === 'replay') {
    btn.disabled = true;
    setBusy(btn, true);
    try {
      applyState(await replaySong(id));
      toast('Đã thêm lại vào hàng chờ', 'ok');
    } catch (err) {
      handleAdminError(err);
    } finally {
      btn.disabled = false;
      setBusy(btn, false);
    }
    return;
  }

  if (act === 'delete') {
    if (!confirm('Xoá bài này khỏi hàng chờ?')) return;
    btn.disabled = true;
    setBusy(btn, true);
    try {
      await deleteSong(id);
      await refresh(true);
      toast('Đã xoá', 'ok');
    } catch (err) {
      handleAdminError(err);
    } finally {
      btn.disabled = false;
      setBusy(btn, false);
    }
  }
});

bindAddSongModal({
  getVoices: () => voices,
  onAdded: () => {
    void refresh(true);
  },
});

if (localStorage.getItem(TOKEN_KEY)) {
  void enterAdminApp();
} else {
  showLoginView();
}

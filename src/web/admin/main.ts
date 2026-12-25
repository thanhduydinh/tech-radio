import type { PlayerMode, SongDTO, StateDTO, Voice } from '../../../shared/types';
import { pollDelayMs } from '../../../shared/poll';
import {
  adminLogin,
  deleteSong,
  getState,
  getVoices,
  playerNext,
  playerPause,
  playerStart,
  previewTts,
  reorder,
  replaySong,
  updateSong,
} from '../shared/api';
import {
  bindAddSongModal,
  bindMini,
  fmtElapsed,
  renderDial,
  renderNow,
  renderRows,
  renderVoicePicker,
  toast,
  voiceNotice,
} from '../shared/ui';
import { RadioPlayer } from './player';

const TOKEN_KEY = 'techRadioToken';
const DEFAULT_PREVIEW_TEXT = 'Xin chào cả team';

const loginView = document.getElementById('login') as HTMLElement;
const adminApp = document.getElementById('adminApp') as HTMLElement;
const pwInput = document.getElementById('pw') as HTMLInputElement;
const loginError = document.getElementById('loginError') as HTMLElement;
const loginBtn = document.getElementById('loginBtn') as HTMLButtonElement;

const nowEl = document.getElementById('now') as HTMLElement;
const dialEl = document.getElementById('dial') as HTMLElement;
const btnStart = document.getElementById('btnStart') as HTMLButtonElement;
const btnPause = document.getElementById('btnPause') as HTMLButtonElement;
const btnSkip = document.getElementById('btnSkip') as HTMLButtonElement;
const podVolInput = document.getElementById('podVol') as HTMLInputElement;
const playerStatusEl = document.getElementById('playerStatus') as HTMLElement;
const podcastAudio = document.getElementById('podcast') as HTMLAudioElement;

const tabQueueBtn = document.getElementById('tab-queue') as HTMLButtonElement;
const tabPlayedBtn = document.getElementById('tab-played') as HTMLButtonElement;
const rowsEl = document.getElementById('rows') as HTMLElement;

const editModal = document.getElementById('editModal') as HTMLElement;
const editNameInput = document.getElementById('e-name') as HTMLInputElement;
const editTextInput = document.getElementById('e-text') as HTMLTextAreaElement;
const editCountEl = document.getElementById('e-count') as HTMLElement;
const editVoicesEl = document.getElementById('e-voices') as HTMLElement;
const editErrorEl = document.getElementById('edit-error') as HTMLElement;
const closeEditBtn = document.getElementById('closeEdit') as HTMLButtonElement;
const saveEditBtn = document.getElementById('saveEdit') as HTMLButtonElement;

const renderMini = bindMini();

let voices: Voice[] = [];
let currentState: StateDTO | null = null;
let activeTab: 'queue' | 'played' = 'queue';
let unlocked = false;
let lastMode: PlayerMode = 'STOPPED';
let pollTimer: number | undefined;
let clockTimer: number | undefined;
let draggingId: string | null = null;

let editingSongId: string | null = null;
let editingVoiceId = '';
let previewAudio: HTMLAudioElement | null = null;
let previewAudioUrl: string | null = null;
let previewPlayBtn: HTMLButtonElement | null = null;

function stopEditPreview(): void {
  if (previewAudio) {
    previewAudio.pause();
    previewAudio = null;
  }
  if (previewAudioUrl) {
    URL.revokeObjectURL(previewAudioUrl);
    previewAudioUrl = null;
  }
  if (previewPlayBtn) {
    previewPlayBtn.textContent = '▶';
    previewPlayBtn = null;
  }
}

function updatePlayerStatus(state: StateDTO | null): void {
  if (!state) {
    playerStatusEl.textContent = 'Đang dừng';
    return;
  }
  if (!unlocked) {
    playerStatusEl.textContent =
      state.player.mode === 'PLAYING' ? 'Bấm Bắt đầu phát để mở khoá loa' : 'Đang dừng';
    return;
  }
  if (!state.current || state.player.mode === 'STOPPED') {
    playerStatusEl.textContent = 'Hết bài — thêm bài là phát tiếp';
    return;
  }
  if (state.player.mode === 'PAUSED') {
    playerStatusEl.textContent = 'Tạm dừng';
    return;
  }
  const phase = player.getPhase();
  if (phase === 'podcast') {
    playerStatusEl.textContent = 'Đang đọc lời nhắn';
  } else if (phase === 'song') {
    playerStatusEl.textContent = 'Đang phát nhạc';
  } else {
    playerStatusEl.textContent = 'Đang phát';
  }
}

const player = new RadioPlayer(
  podcastAudio,
  async (currentSongId, result, errorReason) => {
    try {
      const state = await playerNext({ currentSongId, result, errorReason });
      if (state.current && state.player.mode === 'PLAYING') {
        player.play(state.current);
      } else {
        player.stop();
      }
      applyState(state, true);
      if (!state.current) {
        playerStatusEl.textContent = 'Hết bài — thêm bài là phát tiếp';
      }
    } catch (err) {
      handleAdminError(err);
    }
  },
  () => {
    updatePlayerStatus(currentState);
  },
);

podVolInput.value = String(player.getPodcastVolume());
podVolInput.addEventListener('input', () => {
  player.setPodcastVolume(Number(podVolInput.value));
});

function showLoginView(message = ''): void {
  stopPolling();
  unlocked = false;
  lastMode = 'STOPPED';
  player.stop();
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

function renderList(state: StateDTO): void {
  tabQueueBtn.textContent = `Sắp lên sóng (${state.queue.length})`;
  tabPlayedBtn.textContent = `Lịch sử phát (${state.played.length})`;
  tabQueueBtn.classList.toggle('on', activeTab === 'queue');
  tabPlayedBtn.classList.toggle('on', activeTab === 'played');

  if (draggingId) return;
  const list = activeTab === 'queue' ? state.queue : state.played;
  renderRows(rowsEl, list, { admin: true, tab: activeTab });
}

function applyState(state: StateDTO, skipPlayerSync = false): void {
  const prevMode = lastMode;
  currentState = state;
  lastMode = state.player.mode;

  if (!skipPlayerSync && unlocked) {
    if (state.player.mode === 'PLAYING' && state.current) {
      if (state.current.id !== player.getCurrentId()) {
        player.play(state.current);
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
      player.stop();
    }
  }

  renderNow(nowEl, state);
  renderDial(dialEl, state);
  renderMini(state);
  renderList(state);
  updatePlayerStatus(state);

  btnPause.disabled = state.player.mode !== 'PLAYING';
  btnSkip.disabled = !state.current;
}

async function refresh(force = false): Promise<void> {
  try {
    const state = await getState();
    if (!force && currentState && state.version === currentState.version) {
      return;
    }
    applyState(state);
  } catch {
    // ignore transient polling errors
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
    if (currentState?.player.mode === 'PLAYING' && currentState.player.startedAt) {
      const elapsedEl = nowEl.querySelector<HTMLElement>('[data-elapsed]');
      if (elapsedEl) {
        elapsedEl.textContent = fmtElapsed(currentState.player.startedAt);
      }
    }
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

  try {
    voices = await getVoices();
  } catch {
    voices = [];
  }
  await refresh(true);
}

async function submitLogin(): Promise<void> {
  loginError.textContent = '';
  const password = pwInput.value;
  if (!password) {
    loginError.textContent = 'Vui lòng nhập mật khẩu.';
    return;
  }
  loginBtn.disabled = true;
  try {
    const { token } = await adminLogin(password);
    localStorage.setItem(TOKEN_KEY, token);
    pwInput.value = '';
    await enterAdminApp();
  } catch (err) {
    loginError.textContent = err instanceof Error ? err.message : 'Đăng nhập thất bại';
  } finally {
    loginBtn.disabled = false;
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
  btnStart.disabled = true;
  try {
    const prevMode = lastMode;
    const state = await playerStart();
    if (state.current) {
      if (player.getCurrentId() === state.current.id && prevMode === 'PAUSED') {
        player.resume();
      } else {
        player.play(state.current);
      }
    } else {
      player.stop();
    }
    applyState(state, true);
  } catch (err) {
    handleAdminError(err);
  } finally {
    btnStart.disabled = false;
  }
});

btnPause.addEventListener('click', async () => {
  player.pause();
  btnPause.disabled = true;
  try {
    const state = await playerPause();
    applyState(state, true);
  } catch (err) {
    handleAdminError(err);
  }
});

btnSkip.addEventListener('click', async () => {
  const current = currentState?.current;
  if (!current) return;
  btnSkip.disabled = true;
  try {
    const state = await playerNext({ currentSongId: current.id, result: 'SKIPPED' });
    if (unlocked && state.player.mode === 'PLAYING' && state.current) {
      player.play(state.current);
    } else {
      player.stop();
    }
    applyState(state, true);
  } catch (err) {
    handleAdminError(err);
  }
});

tabQueueBtn.addEventListener('click', () => {
  activeTab = 'queue';
  if (currentState) renderList(currentState);
});

tabPlayedBtn.addEventListener('click', () => {
  activeTab = 'played';
  if (currentState) renderList(currentState);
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
async function handleEditPreview(voiceId: string, btn: HTMLButtonElement): Promise<void> {
  if (previewPlayBtn === btn && previewAudio) {
    stopEditPreview();
    return;
  }
  stopEditPreview();
  btn.disabled = true;
  btn.textContent = '…';
  try {
    const text = editTextInput.value.trim() || DEFAULT_PREVIEW_TEXT;
    const voice = voices.find((v) => v.id === voiceId);
    if (!voice) return;
    const url = await previewTts(text, voice);
    const audio = new Audio(url);
    previewAudio = audio;
    previewAudioUrl = url;
    previewPlayBtn = btn;
    btn.textContent = '■';
    audio.onended = stopEditPreview;
    audio.onerror = stopEditPreview;
    await audio.play();
  } catch (err) {
    stopEditPreview();
    btn.textContent = '▶';
    toast(err instanceof Error ? err.message : 'Không phát được giọng đọc', 'err');
  } finally {
    btn.disabled = false;
  }
}

function syncEditVoices(): void {
  if (voices.length === 0) {
    editVoicesEl.innerHTML = '';
    return;
  }
  if (!voices.some((v) => v.id === editingVoiceId)) {
    editingVoiceId = voices[0].id;
  }
  renderVoicePicker(
    editVoicesEl,
    voices,
    editingVoiceId,
    (id) => {
      editingVoiceId = id;
      syncEditVoices();
    },
    (voiceId, btn) => {
      void handleEditPreview(voiceId, btn);
    },
  );
}

function openEditModal(song: SongDTO): void {
  editingSongId = song.id;
  editNameInput.value = song.requesterName;
  editTextInput.value = song.podcastText ?? '';
  editCountEl.textContent = `${editTextInput.value.length}/300`;
  editingVoiceId = song.voiceId ?? voices[0]?.id ?? '';
  editErrorEl.textContent = '';
  syncEditVoices();
  editModal.classList.add('show');
}

function closeEditModal(): void {
  stopEditPreview();
  editingSongId = null;
  editModal.classList.remove('show');
}

editTextInput.addEventListener('input', () => {
  editCountEl.textContent = `${editTextInput.value.length}/300`;
});
closeEditBtn.addEventListener('click', closeEditModal);
editModal.addEventListener('click', (e) => {
  if (e.target === editModal) closeEditModal();
});

saveEditBtn.addEventListener('click', async () => {
  if (!editingSongId) return;
  editErrorEl.textContent = '';
  const requesterName = editNameInput.value.trim();
  const podcastText = editTextInput.value.trim();

  saveEditBtn.disabled = true;
  try {
    const song = await updateSong(editingSongId, {
      requesterName,
      podcastText: podcastText || null,
      ...(podcastText && editingVoiceId ? { voiceId: editingVoiceId } : {}),
    });
    closeEditModal();
    await refresh(true);
    toast((podcastText && voiceNotice(song, editingVoiceId)) || 'Đã cập nhật', 'ok');
  } catch (err) {
    if (!handleAdminError(err)) {
      editErrorEl.textContent = err instanceof Error ? err.message : 'Không thể cập nhật bài.';
    } else {
      closeEditModal();
    }
  } finally {
    saveEditBtn.disabled = false;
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
    try {
      applyState(await replaySong(id));
      toast('Đã thêm lại vào hàng chờ', 'ok');
    } catch (err) {
      handleAdminError(err);
    } finally {
      btn.disabled = false;
    }
    return;
  }

  if (act === 'delete') {
    if (!confirm('Xoá bài này khỏi hàng chờ?')) return;
    btn.disabled = true;
    try {
      await deleteSong(id);
      await refresh(true);
      toast('Đã xoá', 'ok');
    } catch (err) {
      handleAdminError(err);
    } finally {
      btn.disabled = false;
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

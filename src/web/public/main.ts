import type { StateDTO, Voice } from '../../../shared/types';
import { pollDelayMs } from '../../../shared/poll';
import { getState, getVoices } from '../shared/api';
import {
  bindAddSongModal,
  bindMini,
  prefersReducedMotion,
  preloadArt,
  renderArt,
  renderDial,
  renderLoadError,
  renderLoading,
  renderNow,
  renderRows,
  tickClock,
  toast,
} from '../shared/ui';

const nowEl = document.getElementById('now') as HTMLElement;
const dialEl = document.getElementById('dial') as HTMLElement;
const speakerEl = document.getElementById('speaker') as HTMLElement;
const rowsEl = document.getElementById('rows') as HTMLElement;
const tabQueueBtn = document.getElementById('tab-queue') as HTMLButtonElement;
const tabPlayedBtn = document.getElementById('tab-played') as HTMLButtonElement;

const renderMini = bindMini();

let voices: Voice[] = [];
let currentState: StateDTO | null = null;
let lastVersion: number | null = null;
let tab: 'queue' | 'played' = 'queue';
let hasNetworkError = false;
let pollTimer: number | undefined;
let isRefreshing = false;

function updateTabCounts(state: StateDTO): void {
  tabQueueBtn.textContent = `Sắp lên sóng (${state.queue.length})`;
  tabPlayedBtn.textContent = `Lịch sử phát (${state.played.length})`;
}

function renderTable(state: StateDTO, enter = false): void {
  const songs = tab === 'queue' ? state.queue : state.played;
  renderRows(rowsEl, songs, { admin: false, tab, enter });
}

function setTab(nextTab: 'queue' | 'played'): void {
  if (tab === nextTab) return;
  tab = nextTab;
  tabQueueBtn.classList.toggle('on', tab === 'queue');
  tabPlayedBtn.classList.toggle('on', tab === 'played');
  if (currentState) {
    renderTable(currentState, true);
  }
}

function renderState(state: StateDTO, enter: boolean): void {
  renderNow(nowEl, state);
  renderArt(speakerEl, state.current);
  preloadArt(state.queue[0]);
  renderDial(dialEl, state);
  renderMini(state);
  updateTabCounts(state);
  renderTable(state, enter);
}

const listKey = (state: StateDTO) => [state.current, ...state.queue].map((song) => song?.id).join();

// Hàng chờ thay đổi thì các dòng trượt về chỗ mới thay vì nhảy (View Transitions, trình duyệt cũ thì vẽ thẳng)
function applyState(state: StateDTO): void {
  const previous = currentState;
  currentState = state;
  lastVersion = state.version;
  const animate =
    previous !== null &&
    listKey(previous) !== listKey(state) &&
    'startViewTransition' in document &&
    !document.hidden &&
    !document.documentElement.classList.contains('modal-open') &&
    !prefersReducedMotion();
  if (!animate) {
    renderState(state, previous === null);
    return;
  }
  const transition = document.startViewTransition(() => renderState(state, false));
  transition.ready.catch(() => {}); // bị bỏ qua (đổi tab, đổi cỡ cửa sổ) thì nội dung vẫn đã cập nhật
  transition.finished.catch(() => {});
}

function schedulePoll(): void {
  if (pollTimer !== undefined) {
    window.clearTimeout(pollTimer);
    pollTimer = undefined;
  }
  // Tab ẩn thì ngừng hỏi server (đỡ tốn hạn mức miễn phí); mở lại tab là làm mới ngay
  if (document.hidden) return;
  pollTimer = window.setTimeout(() => {
    void refresh();
  }, pollDelayMs(currentState));
}

async function refresh(force = false): Promise<void> {
  if (isRefreshing && !force) return;
  isRefreshing = true;
  if (pollTimer !== undefined) {
    window.clearTimeout(pollTimer);
    pollTimer = undefined;
  }

  try {
    const nextState = await getState();
    hasNetworkError = false;

    if (force || nextState.version !== lastVersion) {
      applyState(nextState);
    }
  } catch (err) {
    if (!currentState) renderLoadError(nowEl, dialEl, rowsEl);
    if (!hasNetworkError) {
      hasNetworkError = true;
      const msg = err instanceof Error ? err.message : 'Mất kết nối máy chủ';
      toast(msg, 'err');
    }
  } finally {
    isRefreshing = false;
    schedulePoll();
  }
}

tabQueueBtn.onclick = () => setTab('queue');
tabPlayedBtn.onclick = () => setTab('played');

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    void refresh();
  } else {
    schedulePoll();
  }
});

window.setInterval(() => {
  if (currentState) tickClock(nowEl, dialEl, currentState);
}, 1000);

const addModal = bindAddSongModal({
  getVoices: () => voices,
  onAdded: () => {
    void refresh(true);
  },
});

rowsEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-act="replay"]');
  const song = currentState?.played.find((s) => s.id === btn?.dataset.id);
  if (song) addModal.openWithUrl(`https://www.youtube.com/watch?v=${song.youtubeId}`);
});

void getVoices()
  .then((list) => {
    voices = list;
  })
  .catch(() => {
    // Voices list stays empty; modal still works for songs without podcast text
  });

renderLoading(nowEl, dialEl, rowsEl);
void refresh(true);

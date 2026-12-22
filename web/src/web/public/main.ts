import type { StateDTO, Voice } from '../../../shared/types';
import { getState, getVoices } from '../shared/api';
import { mountHealthDot } from '../shared/health-dot';
import { bindAddSongModal, fmtElapsed, renderNow, renderRows, toast } from '../shared/ui';

mountHealthDot();

const POLL_VISIBLE_MS = 3000;
const POLL_HIDDEN_MS = 15000;

const nowEl = document.getElementById('now') as HTMLElement;
const rowsEl = document.getElementById('rows') as HTMLElement;
const tabQueueBtn = document.getElementById('tab-queue') as HTMLButtonElement;
const tabPlayedBtn = document.getElementById('tab-played') as HTMLButtonElement;

let voices: Voice[] = [];
let currentState: StateDTO | null = null;
let lastVersion: number | null = null;
let tab: 'queue' | 'played' = 'queue';
let hasNetworkError = false;
let pollTimer: number | undefined;
let isRefreshing = false;

function updateTabCounts(state: StateDTO): void {
  tabQueueBtn.textContent = `Hàng chờ (${state.queue.length})`;
  tabPlayedBtn.textContent = `Đã phát hôm nay (${state.played.length})`;
}

function renderTable(state: StateDTO): void {
  const songs =
    tab === 'queue'
      ? [...(state.current ? [state.current] : []), ...state.queue]
      : state.played;
  renderRows(rowsEl, songs, { admin: false, tab });
}

function setTab(nextTab: 'queue' | 'played'): void {
  if (tab === nextTab) return;
  tab = nextTab;
  tabQueueBtn.classList.toggle('on', tab === 'queue');
  tabPlayedBtn.classList.toggle('on', tab === 'played');
  if (currentState) {
    renderTable(currentState);
  }
}

function schedulePoll(): void {
  if (pollTimer !== undefined) {
    window.clearTimeout(pollTimer);
  }
  const delay = document.hidden ? POLL_HIDDEN_MS : POLL_VISIBLE_MS;
  pollTimer = window.setTimeout(() => {
    void refresh();
  }, delay);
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
      currentState = nextState;
      lastVersion = nextState.version;
      renderNow(nowEl, nextState);
      updateTabCounts(nextState);
      renderTable(nextState);
    }
  } catch (err) {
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
  if (!currentState?.current || currentState.player.mode !== 'PLAYING') return;
  const elapsedEl = nowEl.querySelector<HTMLElement>('[data-elapsed]');
  if (elapsedEl) {
    elapsedEl.textContent = fmtElapsed(currentState.player.startedAt);
  }
}, 1000);

bindAddSongModal({
  getVoices: () => voices,
  onAdded: () => {
    void refresh(true);
  },
});

void getVoices()
  .then((list) => {
    voices = list;
  })
  .catch(() => {
    // Voices list stays empty; modal still works for songs without podcast text
  });

void refresh(true);

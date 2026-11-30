import { create } from 'zustand';

export type Panel = 'build' | 'upgrades' | 'chronicle' | 'council' | 'spies' | null;

export type Modal =
  | { kind: 'replay'; battle: number }
  | { kind: 'history'; battle: number }
  | { kind: 'leader'; faction: string }
  | { kind: 'counter'; counter: string }
  | { kind: 'help' }
  | { kind: 'over' }
  | null;

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
  action?: { label: string; run: () => void };
  at: number;
}

export interface Hint {
  id: string;
  title: string;
  text: string;
}

const HINTS_KEY = 'hf-hints-seen';

function loadSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(HINTS_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
}

interface UiState {
  screen: 'title' | 'game';
  /** Bumped a few times a second so components re-read the running game. */
  tick: number;
  selected: number;
  selectedFront: number;
  panel: Panel;
  modal: Modal;
  /** Leader shown in the leader card when browsing a line of succession. */
  leaderPick: string | null;
  ratio: number;
  speed: number;
  paused: boolean;
  toasts: Toast[];
  hint: Hint | null;
  hintQueue: Hint[];
  seenHints: Set<string>;
  setScreen(s: UiState['screen']): void;
  sync(): void;
  select(cell: number): void;
  selectFront(id: number): void;
  clearSelection(): void;
  openPanel(p: Panel): void;
  openModal(m: Modal): void;
  setLeaderPick(id: string | null): void;
  setRatio(r: number): void;
  setSpeed(s: number): void;
  togglePause(): void;
  toast(text: string, tone?: Toast['tone'], action?: Toast['action']): void;
  dropToast(id: number): void;
  showHint(h: Hint): void;
  dismissHint(): void;
  resetHints(): void;
}

let toastId = 1;

export const useUi = create<UiState>((set, get) => ({
  screen: 'title',
  tick: 0,
  selected: -1,
  selectedFront: -1,
  panel: null,
  modal: null,
  leaderPick: null,
  ratio: 0.3,
  speed: 1,
  paused: false,
  toasts: [],
  hint: null,
  hintQueue: [],
  seenHints: loadSeen(),
  setScreen: (screen) => set({ screen, selected: -1, selectedFront: -1, panel: null, modal: null, toasts: [], paused: false }),
  sync: () => {
    const now = performance.now();
    const toasts = get().toasts.filter((t) => now - t.at < (t.action ? 9000 : 5500));
    set({ tick: get().tick + 1, toasts });
  },
  select: (cell) => set({ selected: cell, selectedFront: -1, panel: get().panel === 'build' ? 'build' : null }),
  selectFront: (id) => set({ selectedFront: id, selected: -1 }),
  clearSelection: () => set({ selected: -1, selectedFront: -1 }),
  openPanel: (panel) => set({ panel: get().panel === panel ? null : panel }),
  openModal: (modal) => set({ modal, leaderPick: null }),
  setLeaderPick: (leaderPick) => set({ leaderPick }),
  setRatio: (ratio) => set({ ratio }),
  setSpeed: (speed) => set({ speed, paused: false }),
  togglePause: () => set({ paused: !get().paused }),
  toast: (text, tone = 'info', action) => {
    const t: Toast = { id: toastId++, text, tone, action, at: performance.now() };
    set({ toasts: [...get().toasts.slice(-3), t] });
  },
  dropToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  showHint: (h) => {
    const { seenHints, hint, hintQueue } = get();
    if (seenHints.has(h.id) || hint?.id === h.id || hintQueue.some((q) => q.id === h.id)) return;
    if (hint) set({ hintQueue: [...hintQueue, h] });
    else set({ hint: h });
  },
  dismissHint: () => {
    const { hint, hintQueue, seenHints } = get();
    if (hint) {
      seenHints.add(hint.id);
      try {
        localStorage.setItem(HINTS_KEY, JSON.stringify([...seenHints]));
      } catch {
        // Hints will simply show again next visit.
      }
    }
    const resume = hint?.id.startsWith('start-') ? { paused: false } : {};
    set({ hint: hintQueue[0] ?? null, hintQueue: hintQueue.slice(1), ...resume });
  },
  resetHints: () => {
    try {
      localStorage.removeItem(HINTS_KEY);
    } catch {
      // Nothing stored to clear.
    }
    set({ seenHints: new Set() });
  },
}));

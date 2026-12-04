import { create } from 'zustand';

export type DrawerTab = 'army' | 'diplomacy' | 'chronicle' | 'game';

export type Modal =
  | { kind: 'replay'; battle: number }
  | { kind: 'history'; battle: number }
  | { kind: 'leader'; faction: string }
  | { kind: 'counter'; counter: string }
  | { kind: 'over' }
  | null;

export interface Notice {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
  priority: number;
  action?: { label: string; run: () => void };
  at: number;
}

export interface Radial {
  x: number;
  y: number;
  cell: number;
}

export type HintId = 'attack' | 'build' | 'strike';

export const STRENGTHS = [0.15, 0.3, 0.5, 1] as const;

const NOTICE_MS = 4500;
/** Nothing pops up while a new player is finding their feet. */
export const QUIET_START_MS = 30_000;

const STRENGTH_KEY = 'hf-strength';
const HINTS_KEY = 'hf-hints';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private windows may refuse storage; the setting just lasts for this visit.
  }
}

interface UiState {
  screen: 'title' | 'game';
  /** Bumped a few times a second so components re-read the running game. */
  tick: number;
  startedAt: number;
  strength: number;
  drawer: DrawerTab | null;
  modal: Modal;
  leaderPick: string | null;
  speed: number;
  paused: boolean;
  notice: Notice | null;
  radial: Radial | null;
  hint: HintId | null;
  seenHints: HintId[];
  historyCard: number | null;
  chronicleBadge: boolean;
  setScreen(s: UiState['screen']): void;
  sync(): void;
  setStrength(s: number): void;
  stepStrength(dir: 1 | -1): void;
  openDrawer(tab: DrawerTab | null): void;
  openModal(m: Modal): void;
  setLeaderPick(id: string | null): void;
  setSpeed(s: number): void;
  togglePause(): void;
  notify(text: string, tone?: Notice['tone'], priority?: number, action?: Notice['action']): void;
  /** The answer to something the player just clicked: shown at once, even in the quiet start. */
  say(text: string, tone?: Notice['tone']): void;
  dismissNotice(): void;
  openRadial(r: Radial | null): void;
  showHint(id: HintId): void;
  dismissHint(): void;
  resetHints(): void;
  setHistoryCard(id: number | null): void;
  setChronicleBadge(on: boolean): void;
}

let noticeId = 1;

export const useUi = create<UiState>((set, get) => ({
  screen: 'title',
  tick: 0,
  startedAt: 0,
  strength: read(STRENGTH_KEY, 0.3),
  drawer: null,
  modal: null,
  leaderPick: null,
  speed: 1,
  paused: false,
  notice: null,
  radial: null,
  hint: null,
  seenHints: read<HintId[]>(HINTS_KEY, []),
  historyCard: null,
  chronicleBadge: false,
  setScreen: (screen) =>
    set({ screen, startedAt: performance.now(), drawer: null, modal: null, notice: null, radial: null, hint: null, historyCard: null, paused: false, speed: 1 }),
  sync: () => {
    const { notice } = get();
    const expired = notice && performance.now() - notice.at > NOTICE_MS;
    set({ tick: get().tick + 1, ...(expired ? { notice: null } : {}) });
  },
  setStrength: (strength) => {
    write(STRENGTH_KEY, strength);
    set({ strength });
  },
  stepStrength: (dir) => {
    const i = STRENGTHS.indexOf(get().strength as (typeof STRENGTHS)[number]);
    const next = STRENGTHS[Math.max(0, Math.min(STRENGTHS.length - 1, (i < 0 ? 1 : i) + dir))];
    get().setStrength(next);
  },
  openDrawer: (drawer) => set({ drawer, radial: null, ...(drawer === 'chronicle' ? { chronicleBadge: false } : {}) }),
  openModal: (modal) => set({ modal, leaderPick: null, radial: null }),
  setLeaderPick: (leaderPick) => set({ leaderPick }),
  setSpeed: (speed) => set({ speed, paused: false }),
  togglePause: () => set({ paused: !get().paused }),
  notify: (text, tone = 'info', priority = 1, action) => {
    const now = performance.now();
    if (now - get().startedAt < QUIET_START_MS) return;
    const current = get().notice;
    // One notice at a time: a new one only replaces a less urgent or older one.
    if (current && current.priority > priority && now - current.at < NOTICE_MS) return;
    set({ notice: { id: noticeId++, text, tone, priority, action, at: now } });
  },
  say: (text, tone = 'info') => set({ notice: { id: noticeId++, text, tone, priority: 5, at: performance.now() } }),
  dismissNotice: () => set({ notice: null }),
  openRadial: (radial) => set({ radial }),
  showHint: (id) => {
    const { seenHints, hint } = get();
    if (seenHints.includes(id) || hint === id) return;
    if (id !== 'attack' && performance.now() - get().startedAt < QUIET_START_MS) return;
    set({ hint: id });
  },
  dismissHint: () => {
    const { hint, seenHints } = get();
    if (!hint) return;
    const next = [...seenHints, hint];
    write(HINTS_KEY, next);
    set({ hint: null, seenHints: next });
  },
  resetHints: () => {
    write(HINTS_KEY, []);
    set({ seenHints: [] });
  },
  setHistoryCard: (historyCard) => set({ historyCard }),
  setChronicleBadge: (chronicleBadge) => set({ chronicleBadge }),
}));

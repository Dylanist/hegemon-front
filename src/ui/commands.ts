import { haptic, sfx } from '../audio/sfx';
import type { Attack } from '../engine/combat';
import { type BuildingKind, type Game, NEUTRAL, NONE } from '../engine/game';
import { useUi } from '../game/store';

export type ActResult = { kind: 'attack'; troops: number } | { kind: 'cancel' } | { kind: 'error'; message: string } | { kind: 'none' };

export function ownerName(game: Game, owner: number): string {
  if (owner === NEUTRAL) return game.sc.core.neutral.name;
  if (owner === NONE) return 'Nobody';
  return game.faction(owner).def.name;
}

export function troopsToSend(game: Game): number {
  return Math.floor((game.player?.troops ?? 0) * useUi.getState().strength);
}

/** The player's front against an owner, if one is still pushing or holding ground. */
export function frontAgainst(game: Game, owner: number): Attack | undefined {
  const me = game.player?.idx;
  return game.attacks.find((a) => a.attacker === me && a.target === owner && a.state !== 'withdrawing');
}

/**
 * The player's front whose newly taken, unsettled ground is at or right next to
 * this cell. Clicking the land you just attacked usually lands on ground that is
 * already yours, and that click should still stop the attack.
 */
export function frontTaking(game: Game, cell: number): Attack | undefined {
  const me = game.player?.idx;
  const w = game.w;
  const near = new Set<number>();
  const cx = cell % w;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const x = cx + dx;
      const c = cell + dy * w + dx;
      if (x >= 0 && x < w && c >= 0 && c < game.n) near.add(c);
    }
  return game.attacks.find((a) => {
    if (a.attacker !== me || a.state === 'withdrawing') return false;
    for (let i = a.freshHead; i < a.fresh.length; i++) if (near.has(a.fresh[i])) return true;
    return false;
  });
}

/** Left click or tap on the map: attack that land, or stop the attack already aimed at it. */
export function act(game: Game, cell: number): ActResult {
  const me = game.player;
  if (!me || !me.alive || game.over) return { kind: 'none' };
  const owner = game.owner[cell];
  if (owner === NONE) return { kind: 'none' };
  const front = owner === me.idx ? frontTaking(game, cell) : frontAgainst(game, owner);
  if (owner === me.idx && !front) return { kind: 'none' };
  if (front) {
    game.withdraw(me.idx, front.id);
    sfx.play('click');
    return { kind: 'cancel' };
  }
  const troops = troopsToSend(game);
  const result = game.attack(me.idx, cell, troops);
  if (typeof result === 'string') {
    sfx.play('deny');
    return { kind: 'error', message: result };
  }
  sfx.play('launch');
  haptic(15);
  const ui = useUi.getState();
  if (ui.hint === 'attack') ui.dismissHint();
  return { kind: 'attack', troops };
}

/** Esc: pull back the most recently opened front. */
export function cancelLatest(game: Game): boolean {
  const me = game.player?.idx;
  const fronts = game.attacks.filter((a) => a.attacker === me && a.state !== 'withdrawing').sort((a, b) => b.startTick - a.startTick);
  if (!fronts.length || me === undefined) return false;
  game.withdraw(me, fronts[0].id);
  sfx.play('click');
  return true;
}

export interface RadialOption {
  id: string;
  label: string;
  cost?: number;
  desc: string;
  icon: 'city' | 'factory' | 'port' | 'battery' | 'strike' | 'stop' | 'leader';
  disabled?: string;
  run: () => void;
}

const BUILD_ORDER: BuildingKind[] = ['city', 'factory', 'port', 'battery'];

/** What a right click or long press offers on a cell. */
export function radialOptions(game: Game, cell: number): RadialOption[] {
  const me = game.player;
  if (!me || !me.alive || game.over) return [];
  const owner = game.owner[cell];
  const close = () => useUi.getState().openRadial(null);
  if (owner === me.idx) {
    return BUILD_ORDER.map((kind) => ({
      id: kind,
      label: game.buildingName(kind),
      cost: game.buildCost(me.idx, kind),
      desc: game.buildingDesc(kind),
      icon: kind,
      disabled: game.canBuild(me.idx, kind, cell) ?? undefined,
      run: () => {
        const err = game.build(me.idx, kind, cell);
        close();
        if (err) return;
        sfx.play('build');
        haptic(25);
        const ui = useUi.getState();
        if (ui.hint === 'build') ui.dismissHint();
        if (kind === 'battery') ui.showHint('strike');
      },
    }));
  }
  if (owner === NONE) return [];
  const options: RadialOption[] = [];
  const front = frontAgainst(game, owner);
  if (owner !== NEUTRAL) {
    const s = game.sc.core.strike;
    options.push({
      id: 'strike',
      label: s.verb,
      cost: s.cost,
      desc: s.desc,
      icon: 'strike',
      disabled: game.canStrike(me.idx, cell) ?? undefined,
      run: () => {
        close();
        if (game.strike(me.idx, cell)) return;
        haptic(40);
        const ui = useUi.getState();
        if (ui.hint === 'strike') ui.dismissHint();
      },
    });
  }
  if (front)
    options.push({
      id: 'stop',
      label: 'Pull back',
      desc: 'Most of the troops come home; ground that has not settled is given up.',
      icon: 'stop',
      run: () => {
        game.withdraw(me.idx, front.id);
        sfx.play('click');
        close();
      },
    });
  if (owner !== NEUTRAL && game.history && game.faction(owner).def.leaders.length)
    options.push({
      id: 'leader',
      label: 'Who leads them',
      desc: 'Their lord, how they fight and how history beat them.',
      icon: 'leader',
      run: () => useUi.getState().openModal({ kind: 'leader', faction: game.faction(owner).def.id }),
    });
  return options;
}

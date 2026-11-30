import { sfx } from '../audio/sfx';
import { findLanding } from '../engine/combat';
import { type Game, NEUTRAL, NONE } from '../engine/game';
import { useUi } from '../game/store';
import { fmt } from './format';

export interface ContextAction {
  kind: 'attack' | 'withdraw' | 'build' | 'none';
  label: string;
  detail: string;
  enabled: boolean;
  run: () => void;
}

const routeCache = new Map<string, boolean>();

/** Whether the player can reach the owner of a cell by land or by sea. */
export function canReach(game: Game, me: number, target: number, cell: number): boolean {
  if (game.adjacency.has(me * 256 + target)) return true;
  const key = `${game.tick >> 6}:${me}:${target}`;
  if (!routeCache.has(key)) {
    if (routeCache.size > 50) routeCache.clear();
    routeCache.set(key, findLanding(game, me, target, cell) !== null);
  }
  return routeCache.get(key)!;
}

export function ownerName(game: Game, owner: number): string {
  if (owner === NEUTRAL) return game.sc.core.neutral.name;
  if (owner === NONE) return 'Nobody';
  return game.faction(owner).def.name;
}

export function attackTroops(game: Game, ratio: number): number {
  return Math.floor((game.player?.troops ?? 0) * ratio);
}

export function contextAction(game: Game): ContextAction {
  const ui = useUi.getState();
  const me = game.player;
  const none: ContextAction = { kind: 'none', label: 'Choose a region', detail: 'Tap the map to act', enabled: false, run: () => {} };
  if (!me || !me.alive || game.over) return none;

  if (ui.selectedFront >= 0) {
    const a = game.attackById.get(ui.selectedFront);
    if (a && a.attacker === me.idx && a.state !== 'withdrawing') {
      return {
        kind: 'withdraw',
        label: 'Withdraw front',
        detail: `${fmt(a.troops)} troops come home, unsettled ground is lost`,
        enabled: true,
        run: () => {
          const err = game.withdraw(me.idx, a.id);
          if (err) ui.toast(err, 'bad');
          ui.clearSelection();
        },
      };
    }
    if (a && a.attacker !== me.idx && a.state !== 'withdrawing') {
      // Striking a front aims at the newest ground it holds, where it is thinnest.
      let focus = -1;
      for (let k = a.fresh.length - 1; k >= a.freshHead; k--) {
        if (game.owner[a.fresh[k]] === a.attacker) {
          focus = a.fresh[k];
          break;
        }
      }
      if (focus < 0) return none;
      const troops = attackTroops(game, ui.ratio);
      const name = ownerName(game, a.attacker);
      const blocked = game.politics?.attackBlocked(me.idx, a.attacker) ?? null;
      const reachable = canReach(game, me.idx, a.attacker, focus);
      return {
        kind: 'attack',
        label: `Strike the ${name} front`,
        detail: blocked ?? (reachable ? `Send ${fmt(troops)} troops at its newest ground` : 'No border, and no coast within sailing range'),
        enabled: !blocked && reachable && troops >= 50,
        run: () => {
          sfx.unlock();
          const result = game.attack(me.idx, focus, troops);
          if (typeof result === 'string') ui.toast(result, 'bad');
        },
      };
    }
    return none;
  }

  const cell = ui.selected;
  if (cell < 0) return none;
  const owner = game.owner[cell];
  if (owner === NONE) return none;

  if (owner === me.idx) {
    return {
      kind: 'build',
      label: 'Build here',
      detail: 'City, market or post',
      enabled: true,
      run: () => ui.openPanel('build'),
    };
  }

  const troops = attackTroops(game, ui.ratio);
  const reachable = canReach(game, me.idx, owner, cell);
  const blocked = game.politics?.attackBlocked(me.idx, owner) ?? null;
  const name = ownerName(game, owner);
  if (blocked) return { kind: 'attack', label: `Attack ${name}`, detail: blocked, enabled: false, run: () => {} };
  if (!reachable)
    return { kind: 'attack', label: `Attack ${name}`, detail: 'No border, and no coast within sailing range', enabled: false, run: () => {} };
  const naval = !game.adjacency.has(me.idx * 256 + owner);
  return {
    kind: 'attack',
    label: `Attack ${name}`,
    detail: `${naval ? 'Land' : 'Send'} ${fmt(troops)} troops${naval ? ' by sea' : ''}`,
    enabled: troops >= 50,
    run: () => {
      sfx.unlock();
      const result = game.attack(me.idx, cell, troops);
      if (typeof result === 'string') ui.toast(result, 'bad');
    },
  };
}


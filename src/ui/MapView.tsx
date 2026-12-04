import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { haptic, sfx } from '../audio/sfx';
import { NONE } from '../engine/game';
import type { GameRunner } from '../game/runner';
import { STRENGTHS, useUi } from '../game/store';
import { formatTroops } from '../render/MapRenderer';
import { act, cancelLatest, radialOptions } from './commands';

/** The cell under the mouse, for the hover card. Kept outside the main store so moves stay cheap. */
export const useHover = create<{ cell: number; x: number; y: number; set(cell: number, x: number, y: number): void }>((set) => ({
  cell: -1,
  x: 0,
  y: 0,
  set: (cell, x, y) => set({ cell, x, y }),
}));

const LONG_PRESS_MS = 420;

export function MapView({ runner }: { runner: GameRunner }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    runner.attach(canvas);
    const game = runner.game;
    const onResize = () => runner.resize();
    window.addEventListener('resize', onResize);

    const pointers = new Map<number, { x: number; y: number }>();
    let down: { x: number; y: number } | null = null;
    let moved = false;
    let longPressed = false;
    let pressTimer = 0;
    let pinchDist = 0;

    const local = (e: PointerEvent | WheelEvent | MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const openRadialAt = (x: number, y: number) => {
      const r = runner.renderer;
      if (!r) return;
      const cell = r.screenToCell(x, y);
      if (cell < 0 || radialOptions(game, cell).length === 0) return;
      useUi.getState().openRadial({ x, y, cell });
      sfx.play('click');
    };

    const onDown = (e: PointerEvent) => {
      sfx.unlock();
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      const p = local(e);
      pointers.set(e.pointerId, p);
      if (pointers.size === 1) {
        down = p;
        moved = false;
        longPressed = false;
        if (e.pointerType !== 'mouse')
          pressTimer = window.setTimeout(() => {
            if (moved || !down) return;
            longPressed = true;
            haptic(20);
            openRadialAt(down.x, down.y);
          }, LONG_PRESS_MS);
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        moved = true;
        clearTimeout(pressTimer);
      }
    };

    const onMove = (e: PointerEvent) => {
      const r = runner.renderer;
      if (!r) return;
      const p = local(e);
      const prev = pointers.get(e.pointerId);
      if (!prev) {
        if (e.pointerType === 'mouse') {
          const cell = r.screenToCell(p.x, p.y);
          r.hover = cell;
          useHover.getState().set(cell, p.x, p.y);
          const owner = cell >= 0 ? game.owner[cell] : NONE;
          const me = game.player?.idx ?? -1;
          const attackable = owner !== NONE && owner !== me && !game.politics?.attackBlocked(me, owner);
          canvas.style.cursor = attackable ? 'pointer' : 'grab';
        }
        return;
      }
      pointers.set(e.pointerId, p);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDist > 0) r.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinchDist);
        pinchDist = d;
        return;
      }
      if (down && Math.hypot(p.x - down.x, p.y - down.y) > 8) {
        moved = true;
        clearTimeout(pressTimer);
      }
      if (moved) {
        r.pan(p.x - prev.x, p.y - prev.y);
        canvas.style.cursor = 'grabbing';
      }
    };

    const onUp = (e: PointerEvent) => {
      clearTimeout(pressTimer);
      const r = runner.renderer;
      const single = pointers.size === 1;
      pointers.delete(e.pointerId);
      if (!r || !single || moved || longPressed) return;
      const ui = useUi.getState();
      if (ui.radial) {
        ui.openRadial(null);
        return;
      }
      const p = local(e);
      const cell = r.screenToCell(p.x, p.y);
      if (cell < 0) return;
      const result = act(game, cell);
      if (result.kind === 'attack') r.floatAtScreen(p.x, p.y, formatTroops(result.troops), '#2b1e17');
      else if (result.kind === 'cancel') r.floatAtScreen(p.x, p.y, 'Pulled back', '#5a4535');
      else if (result.kind === 'error') r.floatAtScreen(p.x, p.y, result.message, '#b3361f');
    };

    const onContext = (e: MouseEvent) => {
      e.preventDefault();
      const p = local(e);
      openRadialAt(p.x, p.y);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.shiftKey) {
        useUi.getState().stepStrength(e.deltaY > 0 ? -1 : 1);
        return;
      }
      const p = local(e);
      runner.renderer?.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
    };

    const onLeave = () => {
      if (runner.renderer) runner.renderer.hover = -1;
      useHover.getState().set(-1, 0, 0);
    };

    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, [role="dialog"]')) return;
      const ui = useUi.getState();
      const r = runner.renderer;
      if (e.key >= '1' && e.key <= '4') {
        ui.setStrength(STRENGTHS[Number(e.key) - 1]);
        return;
      }
      switch (e.key) {
        case ' ':
          e.preventDefault();
          ui.togglePause();
          break;
        case 'Escape':
          if (ui.radial) ui.openRadial(null);
          else if (ui.drawer) ui.openDrawer(null);
          else cancelLatest(game);
          break;
        case 'm':
        case 'M':
          ui.openDrawer(ui.drawer ? null : 'army');
          break;
        case '+':
        case '=':
          if (r) r.zoomAt(r.width / 2, r.height / 2, 1.25);
          break;
        case '-':
          if (r) r.zoomAt(r.width / 2, r.height / 2, 0.8);
          break;
      }
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('contextmenu', onContext);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    return () => {
      runner.detach();
      clearTimeout(pressTimer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('contextmenu', onContext);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [runner]);

  return (
    <canvas
      ref={ref}
      className="absolute inset-0 h-full w-full touch-none select-none"
      aria-label="Map. Click land next to yours to attack it; right-click or long-press to build or strike."
      data-testid="map"
    />
  );
}

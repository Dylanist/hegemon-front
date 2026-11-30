import { useEffect, useRef } from 'react';
import { sfx } from '../audio/sfx';
import type { GameRunner } from '../game/runner';
import { useUi } from '../game/store';
import { contextAction } from './actions';

export function MapView({ runner }: { runner: GameRunner }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    runner.attach(canvas);
    const onResize = () => runner.resize();
    window.addEventListener('resize', onResize);

    const pointers = new Map<number, { x: number; y: number }>();
    let downAt: { x: number; y: number; t: number } | null = null;
    let moved = false;
    let pinchDist = 0;

    const local = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const onDown = (e: PointerEvent) => {
      sfx.unlock();
      canvas.setPointerCapture(e.pointerId);
      const p = local(e);
      pointers.set(e.pointerId, p);
      if (pointers.size === 1) {
        downAt = { ...p, t: performance.now() };
        moved = false;
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        moved = true;
      }
    };

    const onMove = (e: PointerEvent) => {
      const r = runner.renderer;
      if (!r) return;
      const p = local(e);
      const prev = pointers.get(e.pointerId);
      if (!prev) {
        if (e.pointerType === 'mouse') r.hover = r.screenToCell(p.x, p.y);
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
      if (downAt && Math.hypot(p.x - downAt.x, p.y - downAt.y) > 6) moved = true;
      if (moved) r.pan(p.x - prev.x, p.y - prev.y);
    };

    const onUp = (e: PointerEvent) => {
      const r = runner.renderer;
      const wasSingle = pointers.size === 1;
      pointers.delete(e.pointerId);
      if (!r || !wasSingle || moved) return;
      const p = local(e);
      const ui = useUi.getState();
      const marker = r.markerAt(p.x, p.y);
      if (marker >= 0) {
        ui.selectFront(marker);
        sfx.play('click');
        return;
      }
      const cell = r.screenToCell(p.x, p.y);
      if (cell < 0 || runner.game.owner[cell] === 255) {
        ui.clearSelection();
        return;
      }
      ui.select(cell);
      // On phones the detail sheet covers the lower half; keep the selection in view.
      if (r.width < 640 && p.y > r.height * 0.42) r.pan(0, r.height * 0.3 - p.y);
      sfx.play('click');
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      runner.renderer?.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
    };

    const onLeave = () => {
      if (runner.renderer) runner.renderer.hover = -1;
    };

    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, [role="slider"]')) return;
      const ui = useUi.getState();
      const r = runner.renderer;
      switch (e.key) {
        case ' ':
          e.preventDefault();
          ui.togglePause();
          break;
        case 'Escape':
          if (ui.modal) ui.openModal(null);
          else if (ui.panel) ui.openPanel(null);
          else ui.clearSelection();
          break;
        case '1':
        case '2':
        case '3':
          ui.setSpeed([1, 2, 4][Number(e.key) - 1]);
          break;
        case '+':
        case '=':
          if (r) r.zoomAt(r.width / 2, r.height / 2, 1.25);
          break;
        case '-':
          if (r) r.zoomAt(r.width / 2, r.height / 2, 0.8);
          break;
        case 'a':
        case 'Enter': {
          const action = contextAction(runner.game);
          if (action.enabled && (action.kind === 'attack' || e.key === 'Enter')) action.run();
          break;
        }
      }
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    return () => {
      runner.detach();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [runner]);

  return (
    <canvas
      ref={ref}
      className="absolute inset-0 h-full w-full touch-none select-none"
      aria-label="Map of central Japan. Tap a region to select it."
      data-testid="map"
    />
  );
}

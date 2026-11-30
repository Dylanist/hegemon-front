import type { ReactNode } from 'react';
import { Icon } from './Icons';

/**
 * Side scroll on wide screens, bottom sheet on phones. Only one is open at a
 * time so the map is never buried under panels.
 */
export function Sheet({ title, kanji, onClose, children, testId }: { title: ReactNode; kanji?: string; onClose: () => void; children: ReactNode; testId?: string }) {
  return (
    <aside
      className="leaf unfold scroll-thin pointer-events-auto absolute inset-x-2 bottom-[170px] z-10 max-h-[42vh] overflow-y-auto rounded-[22px] px-4 pb-4 pt-3 shadow-[0_8px_30px_rgb(30_20_10/0.35)] ring-1 ring-leaf-deep/40 sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-[86px] sm:max-h-[calc(100dvh-210px)] sm:w-[340px]"
      data-testid={testId}
    >
      <div className="sticky -top-3 z-10 -mx-4 mb-2 flex items-start gap-3 bg-leaf-pale/95 px-4 pb-2 pt-3">
        <h2 className="flex-1 font-display text-[21px] font-bold leading-tight">
          {title}
          {kanji && <span className="ml-2 align-middle text-[15px] font-medium text-lacquer-soft">{kanji}</span>}
        </h2>
        <button className="-mr-1 grid size-8 shrink-0 place-items-center rounded-full hover:bg-lacquer/10" onClick={onClose} aria-label="Close">
          <Icon.Close size={16} />
        </button>
      </div>
      {children}
    </aside>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-[14px]">
      <span className="text-lacquer-soft">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}

export function Note({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'warn' | 'good' }) {
  const cls = tone === 'warn' ? 'border-cinnabar text-cinnabar' : tone === 'good' ? 'border-malachite' : 'border-lacquer/30';
  return <p className={`my-2 border-l-2 pl-3 text-[13px] leading-snug ${cls}`}>{children}</p>;
}

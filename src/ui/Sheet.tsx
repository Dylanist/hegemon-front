import type { ReactNode } from 'react';

/** One section of the menu drawer. */
export function Sheet({ title, kanji, children, testId }: { title: ReactNode; kanji?: string; children: ReactNode; testId?: string }) {
  return (
    <section className="pb-4" data-testid={testId}>
      <h2 className="mb-2 font-display text-[20px] font-bold leading-tight">
        {title}
        {kanji && <span className="ml-2 align-middle text-[15px] font-medium text-lacquer-soft">{kanji}</span>}
      </h2>
      {children}
    </section>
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

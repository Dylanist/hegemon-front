import * as RDialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { Icon } from './Icons';

/** Modal framed in lacquer around a gold-leaf sheet. */
export function Dialog({
  open,
  onClose,
  title,
  kanji,
  children,
  wide = false,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  kanji?: string;
  children: ReactNode;
  wide?: boolean;
  testId?: string;
}) {
  return (
    <RDialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-lacquer/55" />
        <RDialog.Content
          className={`rise fixed left-1/2 top-1/2 z-50 max-h-[92dvh] w-[calc(100vw-20px)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[22px] bg-lacquer p-1.5 shadow-2xl outline-none ${wide ? 'max-w-[760px]' : 'max-w-[520px]'}`}
          data-testid={testId}
          aria-describedby={undefined}
        >
          <div className="leaf scroll-thin max-h-[calc(92dvh-12px)] overflow-y-auto rounded-[17px] px-5 pb-5 pt-4">
            <div className="mb-3 flex items-start gap-3">
              <RDialog.Title className="flex-1 font-display text-[24px] font-bold leading-tight">
                {title}
                {kanji && <span className="ml-2 text-[17px] font-medium text-lacquer-soft">{kanji}</span>}
              </RDialog.Title>
              <RDialog.Close className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-lacquer/10" aria-label="Close">
                <Icon.Close size={18} />
              </RDialog.Close>
            </div>
            {children}
          </div>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
